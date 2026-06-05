export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (msg = "Bad request", details?: unknown) =>
  new HttpError(400, "BAD_REQUEST", msg, details);
export const unauthorized = (msg = "Unauthorized") => new HttpError(401, "UNAUTHORIZED", msg);
export const forbidden = (msg = "Forbidden") => new HttpError(403, "RBAC_DENIED", msg);
export const notFound = (msg = "Not found") => new HttpError(404, "NOT_FOUND", msg);
export const conflict = (msg = "Conflict") => new HttpError(409, "CONFLICT", msg);
export const unprocessable = (msg = "Unprocessable", details?: unknown) =>
  new HttpError(422, "UNPROCESSABLE", msg, details);
