import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { requestId } from "../requestId.js";

function makeCtx(headers: Record<string, unknown> = {}) {
  const req = { headers } as unknown as Request;
  const setHeader = vi.fn();
  const res = { setHeader } as unknown as Response;
  const next = vi.fn();
  return { req, res, next, setHeader };
}

describe("requestId", () => {
  it("reuses an incoming x-request-id header", () => {
    const { req, res, next, setHeader } = makeCtx({ "x-request-id": "incoming-123" });
    requestId(req, res, next);
    expect(req.id).toBe("incoming-123");
    expect(setHeader).toHaveBeenCalledWith("X-Request-Id", "incoming-123");
    expect(next).toHaveBeenCalledWith();
  });

  it("generates a ULID when the header is absent", () => {
    const { req, res, next, setHeader } = makeCtx();
    requestId(req, res, next);
    expect(req.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/); // Crockford base32 ULID
    expect(setHeader).toHaveBeenCalledWith("X-Request-Id", req.id);
  });

  it("generates a new id when the header is empty", () => {
    const { req } = makeCtx({ "x-request-id": "" });
    const { res, next } = makeCtx();
    requestId(req, res, next);
    expect(req.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it("generates a new id when the header is an array", () => {
    const { req, res, next } = makeCtx({ "x-request-id": ["a", "b"] });
    requestId(req, res, next);
    expect(req.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });
});
