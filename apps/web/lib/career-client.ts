const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

let applicantToken: string | null = null;
export const setApplicantToken = (t: string | null) => {
  applicantToken = t;
  if (typeof window !== "undefined") {
    if (t) window.localStorage.setItem("applicantToken", t);
    else window.localStorage.removeItem("applicantToken");
  }
};
export const getApplicantToken = () => {
  if (applicantToken) return applicantToken;
  if (typeof window !== "undefined") {
    applicantToken = window.localStorage.getItem("applicantToken");
  }
  return applicantToken;
};

export class CareerApiError extends Error {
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

export async function careerApi<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type") && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const token = getApplicantToken();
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
    throw new CareerApiError(
      res.status,
      (json && (json.detail || json.title)) || res.statusText,
      json?.code,
      json?.details,
    );
  }
  return json as T;
}

function safeParse(s: string): any {
  try { return JSON.parse(s); } catch { return null; }
}
