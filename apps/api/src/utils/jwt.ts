import jwt, { type SignOptions } from "jsonwebtoken";
import crypto from "node:crypto";
import { env } from "../config/env.js";
import type { Role } from "@portals/shared";

export type AccessTokenPayload = {
  sub: string;       // userId
  role: Role;
  email: string;
};

export function signAccessToken(payload: AccessTokenPayload): string {
  const opts: SignOptions = { expiresIn: env.ACCESS_TOKEN_TTL as SignOptions["expiresIn"] };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, opts);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload & {
    aud?: string;
  };
  // Applicant tokens are signed with the same secret but carry aud:"applicant".
  // Reject them here so a career-portal token can never satisfy staff auth.
  if ((decoded as { aud?: string }).aud === "applicant") {
    throw new Error("wrong_audience");
  }
  return decoded;
}

export function generateRefreshToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(48).toString("base64url");
  const hash = crypto.createHmac("sha256", env.JWT_REFRESH_SECRET).update(token).digest("hex");
  return { token, hash };
}

export function hashRefreshToken(token: string): string {
  return crypto.createHmac("sha256", env.JWT_REFRESH_SECRET).update(token).digest("hex");
}

export type ApplicantTokenPayload = {
  sub: string;        // applicantId
  aud: "applicant";
  email: string;
};

export function signApplicantAccessToken(payload: Omit<ApplicantTokenPayload, "aud">): string {
  const opts: SignOptions = { expiresIn: env.ACCESS_TOKEN_TTL as SignOptions["expiresIn"] };
  return jwt.sign({ ...payload, aud: "applicant" }, env.JWT_ACCESS_SECRET, opts);
}

export function verifyApplicantAccessToken(token: string): ApplicantTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as ApplicantTokenPayload;
  if (decoded.aud !== "applicant") throw new Error("wrong_audience");
  return decoded;
}

export function refreshTokenExpiry(): Date {
  // parse e.g. "7d" / "12h" / "30m"
  const m = env.REFRESH_TOKEN_TTL.match(/^(\d+)([smhd])$/);
  if (!m) return new Date(Date.now() + 7 * 24 * 3600_000);
  const n = Number(m[1]);
  const unit = m[2];
  const mult = unit === "s" ? 1000 : unit === "m" ? 60_000 : unit === "h" ? 3_600_000 : 86_400_000;
  return new Date(Date.now() + n * mult);
}
