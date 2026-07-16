import type { Server as HttpServer } from "http";
import { Server as IOServer } from "socket.io";
import { verifyAccessToken } from "../utils/jwt.js";
import { corsOrigins, env } from "../config/env.js";
import { logger } from "../config/logger.js";

/**
 * Singleton Socket.IO instance. Constructed during server bootstrap via
 * {@link attachRealtime}. Components publish to it via {@link emitToUser} or
 * {@link emitBroadcast} — both no-op cleanly when the server has not yet been
 * attached (e.g. during scripts / migrations / tests).
 */
let io: IOServer | null = null;

/** Per-user room name (one socket may join more than one connection). */
const userRoom = (userId: string) => `u:${userId}`;
const ROLE_ROOM_PREFIX = "r:";

/**
 * Wire Socket.IO onto the already-listening HTTP server.
 *
 * Auth model: clients send the short-lived access token either as
 * `auth.token` (browser-friendly) or as a `cookie: access_token=…` header
 * (same flow as the REST API). We verify it with the same secret as the
 * Express middleware so authorization is symmetric across transports.
 *
 * Redis adapter is enabled only when REDIS_URL is set — supports horizontal
 * scaling across multiple API instances. The dynamic require keeps the
 * dependency optional in dev / CI.
 */
export async function attachRealtime(server: HttpServer): Promise<IOServer> {
  io = new IOServer(server, {
    path: "/socket.io",
    cors: { origin: corsOrigins, credentials: true },
    serveClient: false,
  });

  if (env.REDIS_URL) {
    try {
      const { createAdapter } = await import("@socket.io/redis-adapter");
      const { createClient } = await import("redis");
      const pub = createClient({ url: env.REDIS_URL });
      const sub = pub.duplicate();
      await Promise.all([pub.connect(), sub.connect()]);
      io.adapter(createAdapter(pub, sub));
      logger.info({ url: env.REDIS_URL }, "realtime_redis_adapter_attached");
    } catch (err) {
      logger.warn({ err }, "realtime_redis_adapter_unavailable_falling_back_to_memory");
    }
  }

  io.use((socket, next) => {
    try {
      // Browser clients pass the token in handshake auth; native clients may
      // also pass it via Authorization header.
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        parseCookie(socket.handshake.headers.cookie || "", "access_token") ||
        extractBearer(socket.handshake.headers.authorization);
      if (!token) return next(new Error("unauthorized"));
      const payload = verifyAccessToken(token);
      (socket.data as any).user = payload;
      next();
    } catch (err) {
      logger.debug({ err, sid: socket.id }, "ws_auth_rejected");
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const u = (socket.data as any).user as { sub: string; role: string };
    socket.join(userRoom(u.sub));
    socket.join(`${ROLE_ROOM_PREFIX}${u.role}`);
    logger.debug({ userId: u.sub, role: u.role, sid: socket.id }, "ws_connected");
    socket.on("disconnect", (reason) => {
      logger.debug({ userId: u.sub, sid: socket.id, reason }, "ws_disconnected");
    });
  });

  logger.info("realtime_attached");
  return io;
}

export function getIO(): IOServer | null {
  return io;
}

/** Emit a `notification:new` (or any custom) event to a single user. */
export function emitToUser(userId: string, event: string, payload: unknown) {
  if (!io) return;
  io.to(userRoom(userId)).emit(event, payload);
}

/** Emit to many users at once (efficient: a single fan-out call). */
export function emitToUsers(userIds: string[], event: string, payload: unknown) {
  if (!io || userIds.length === 0) return;
  io.to(userIds.map(userRoom)).emit(event, payload);
}

/** Emit to every connected socket of a given role (e.g. all INTERN sessions). */
export function emitToRole(role: string, event: string, payload: unknown) {
  if (!io) return;
  io.to(`${ROLE_ROOM_PREFIX}${role}`).emit(event, payload);
}

/** Emit to every connected client. Use sparingly (system banners, results day). */
export function emitBroadcast(event: string, payload: unknown) {
  if (!io) return;
  io.emit(event, payload);
}

/* ------------------------------ helpers ------------------------------ */

function parseCookie(header: string, name: string): string | undefined {
  const m = header.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : undefined;
}

function extractBearer(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const m = /^Bearer\s+(.+)$/i.exec(header);
  return m ? m[1] : undefined;
}
