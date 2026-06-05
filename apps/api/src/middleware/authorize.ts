import type { Request, Response, NextFunction } from "express";
import { hasAll, type Permission } from "@portals/shared";
import { forbidden, unauthorized } from "../utils/errors.js";

export function authorize(...required: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(unauthorized());
    if (!hasAll(req.user.role, required)) return next(forbidden("Insufficient permissions"));
    next();
  };
}
