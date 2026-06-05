import type { Request, Response, NextFunction } from "express";
import { verifyApplicantAccessToken, type ApplicantTokenPayload } from "../utils/jwt.js";
import { unauthorized } from "../utils/errors.js";

export function authenticateApplicant(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return next(unauthorized("Missing bearer token"));
  }
  const token = header.slice("Bearer ".length).trim();
  try {
    req.applicant = verifyApplicantAccessToken(token);
    next();
  } catch {
    next(unauthorized("Invalid or expired token"));
  }
}
