import type { Request, Response, NextFunction } from "express";
import { ulid } from "ulid";

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.headers["x-request-id"];
  const id = typeof incoming === "string" && incoming.length ? incoming : ulid();
  req.id = id;
  res.setHeader("X-Request-Id", id);
  next();
}
