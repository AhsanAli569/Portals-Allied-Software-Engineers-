import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

/**
 * Shared Redis client for non-pub/sub usage (e.g. readiness checks, future
 * cache layers). Returns `null` when REDIS_URL is unset so callers can degrade
 * gracefully. The Socket.IO adapter creates its own dedicated pub/sub clients
 * in `realtime/io.ts` to avoid blocking the main connection.
 */
type RedisClient = Awaited<ReturnType<typeof importAndConnect>> | null;

let client: RedisClient = null;
let connecting: Promise<RedisClient> | null = null;

async function importAndConnect() {
  if (!env.REDIS_URL) return null;
  const { createClient } = await import("redis");
  const c = createClient({ url: env.REDIS_URL });
  c.on("error", (err) => logger.warn({ err }, "redis_client_error"));
  await c.connect();
  return c;
}

export async function getRedisClient() {
  if (client) return client;
  if (!env.REDIS_URL) return null;
  if (!connecting) {
    connecting = importAndConnect()
      .then((c) => {
        client = c;
        return c;
      })
      .catch((err) => {
        logger.warn({ err }, "redis_connect_failed");
        connecting = null;
        return null;
      });
  }
  return connecting;
}

export async function disconnectRedis() {
  if (client) {
    try {
      await client.quit();
    } catch {
      /* ignore */
    }
    client = null;
  }
}
