import type { AccessTokenPayload, ApplicantTokenPayload } from "../utils/jwt.js";

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
      applicant?: ApplicantTokenPayload;
      id?: string;
    }
  }
}

export {};
