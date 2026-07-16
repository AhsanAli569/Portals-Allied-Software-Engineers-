import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { authenticate } from "../authenticate.js";
import { signAccessToken } from "../../utils/jwt.js";
import { HttpError } from "../../utils/errors.js";

const res = {} as Response;
const makeReq = (authorization?: string) =>
  ({ headers: authorization ? { authorization } : {} }) as Request;

describe("authenticate", () => {
  it("populates req.user for a valid bearer token", () => {
    const token = signAccessToken({ sub: "u1", role: "CEO", email: "ceo@x.com" });
    const req = makeReq(`Bearer ${token}`);
    const next = vi.fn();

    authenticate(req, res, next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toMatchObject({ sub: "u1", role: "CEO", email: "ceo@x.com" });
  });

  it("rejects a missing Authorization header", () => {
    const next = vi.fn();
    authenticate(makeReq(undefined), res, next);
    const err = next.mock.calls[0]![0] as HttpError;
    expect(err.status).toBe(401);
    expect(err.message).toBe("Missing bearer token");
  });

  it("rejects a non-Bearer scheme", () => {
    const next = vi.fn();
    authenticate(makeReq("Basic abc123"), res, next);
    const err = next.mock.calls[0]![0] as HttpError;
    expect(err.status).toBe(401);
    expect(err.message).toBe("Missing bearer token");
  });

  it("rejects an invalid/expired token", () => {
    const next = vi.fn();
    authenticate(makeReq("Bearer garbage.token.value"), res, next);
    const err = next.mock.calls[0]![0] as HttpError;
    expect(err.status).toBe(401);
    expect(err.message).toBe("Invalid or expired token");
  });
});
