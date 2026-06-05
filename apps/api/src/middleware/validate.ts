import type { Request, Response, NextFunction } from "express";
import type { ZodTypeAny, infer as ZInfer } from "zod";
import { badRequest } from "../utils/errors.js";

export function validateBody<S extends ZodTypeAny>(schema: S) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(badRequest("Validation failed", result.error.flatten()));
    }
    (req as Request & { validated: ZInfer<S> }).validated = result.data;
    next();
  };
}
