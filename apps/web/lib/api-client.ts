const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

let accessToken: string | null = null;
export const setAccessToken = (t: string | null) => {
  accessToken = t;
  if (typeof window !== "undefined") {
    if (t) window.localStorage.setItem("accessToken", t);
    else window.localStorage.removeItem("accessToken");
  }
  // Keep the WebSocket auth in lockstep with the REST token. On logout we
  // disconnect; on token rotation we re-handshake with the new token.
  if (typeof window !== "undefined") {
    // Dynamic import keeps SSR-safe & avoids a circular dep with lib/socket.
    void import("./socket").then((m) => {
      if (t === null) m.disconnectSocket();
      else m.refreshSocketAuth();
    }).catch(() => {});
  }
};
export const getAccessToken = () => {
  if (accessToken) return accessToken;
  if (typeof window !== "undefined") {
    accessToken = window.localStorage.getItem("accessToken");
  }
  return accessToken;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const json = text ? safeParse(text) : null;

  if (!res.ok) {
    throw new ApiError(
      res.status,
      (json && (json.detail || json.title)) || res.statusText,
      json?.code,
      json?.details,
    );
  }
  return json as T;
}

function safeParse(s: string): any {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
