"use client";

import { io, type Socket } from "socket.io-client";
import { getAccessToken } from "./api-client";

/**
 * Browser Socket.IO singleton. Uses the same access token as the REST API,
 * so authentication is symmetric. The connection is created lazily on first
 * {@link getSocket} call and re-used across pages.
 *
 * If the access token rotates (e.g. after `/auth/refresh`), call
 * {@link refreshSocketAuth} to push the new token without dropping the line.
 */

// API base for REST: http://localhost:4000/api/v1
// Socket.IO server lives at the same origin without the `/api/v1` path.
const WS_URL = (() => {
  const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";
  try {
    const u = new URL(api);
    return `${u.protocol}//${u.host}`;
  } catch {
    return "http://localhost:4000";
  }
})();

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (socket && socket.connected) return socket;
  if (socket) {
    socket.connect();
    return socket;
  }
  socket = io(WS_URL, {
    path: "/socket.io",
    withCredentials: true,
    transports: ["websocket"],
    auth: (cb) => cb({ token: getAccessToken() ?? "" }),
    autoConnect: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
  return socket;
}

export function disconnectSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

export function refreshSocketAuth(): void {
  if (!socket) return;
  (socket.auth as any) = { token: getAccessToken() ?? "" };
  socket.disconnect().connect();
}
