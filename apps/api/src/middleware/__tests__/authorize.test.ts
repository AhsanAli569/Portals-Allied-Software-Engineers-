import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { authorize } from "../authorize.js";
import { HttpError } from "../../utils/errors.js";
import type { AccessTokenPayload } from "../../utils/jwt.js";

const makeReq = (user?: AccessTokenPayload) => ({ user }) as unknown as Request;
const res = {} as Response;

describe("authorize", () => {
  it("passes through when the role holds every required permission", () => {
    const next = vi.fn();
    authorize("user:create", "user:read")(
      makeReq({ sub: "1", role: "ADMIN_HR", email: "hr@x.com" }),
      res,
      next,
    );
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(); // no error argument
  });

  it("responds 401 when there is no authenticated user", () => {
    const next = vi.fn();
    authorize("user:read")(makeReq(undefined), res, next);
    const err = next.mock.calls[0]![0] as HttpError;
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(401);
    expect(err.code).toBe("UNAUTHORIZED");
  });

  it("responds 403 when the role is missing a required permission", () => {
    const next = vi.fn();
    authorize("user:create")(
      makeReq({ sub: "2", role: "INTERN", email: "intern@x.com" }),
      res,
      next,
    );
    const err = next.mock.calls[0]![0] as HttpError;
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(403);
    expect(err.code).toBe("RBAC_DENIED");
    expect(err.message).toBe("Insufficient permissions");
  });

  it("allows any authenticated user when no permissions are required", () => {
    const next = vi.fn();
    authorize()(makeReq({ sub: "3", role: "APPLICANT", email: "a@x.com" }), res, next);
    expect(next).toHaveBeenCalledWith();
  });
});
