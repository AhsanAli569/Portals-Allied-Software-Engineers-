import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { errorHandler, notFoundHandler } from "../errorHandler.js";
import { badRequest, HttpError } from "../../utils/errors.js";

// Silence the structured error log emitted on the 5xx path so test output
// stays clean; we assert on the response body, not the log.
vi.mock("../../config/logger.js", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

function makeRes() {
  const res = {} as Response & {
    status: ReturnType<typeof vi.fn>;
    type: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
  res.status = vi.fn().mockReturnValue(res);
  res.type = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

const req = { id: "req-1", method: "GET", originalUrl: "/api/v1/thing" } as Request;
const next = (() => {}) as NextFunction;

beforeEach(() => vi.clearAllMocks());

describe("notFoundHandler", () => {
  it("returns an RFC7807 404 body with the trace id", () => {
    const res = makeRes();
    notFoundHandler(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.type).toHaveBeenCalledWith("application/problem+json");
    const body = res.json.mock.calls[0]![0];
    expect(body).toMatchObject({
      status: 404,
      code: "NOT_FOUND",
      traceId: "req-1",
      detail: "No route for GET /api/v1/thing",
    });
  });
});

describe("errorHandler", () => {
  it("maps an HttpError to its status/code with details", () => {
    const res = makeRes();
    errorHandler(badRequest("nope", { field: "email" }), req, res, next);
    expect(res.status).toHaveBeenCalledWith(400);
    const body = res.json.mock.calls[0]![0];
    expect(body).toMatchObject({
      status: 400,
      code: "BAD_REQUEST",
      detail: "nope",
      details: { field: "email" },
      traceId: "req-1",
    });
  });

  it("uses the error code as the title for generic HttpError instances", () => {
    const res = makeRes();
    errorHandler(new HttpError(409, "CONFLICT", "dup"), req, res, next);
    const body = res.json.mock.calls[0]![0];
    expect(body.title).toBe("CONFLICT");
  });

  it("maps an unknown error to a sanitised 500 response", () => {
    const res = makeRes();
    errorHandler(new Error("kaboom"), req, res, next);
    expect(res.status).toHaveBeenCalledWith(500);
    const body = res.json.mock.calls[0]![0];
    expect(body).toMatchObject({
      status: 500,
      code: "INTERNAL",
      detail: "An unexpected error occurred.",
      traceId: "req-1",
    });
    // Internal error messages must never leak to the client.
    expect(JSON.stringify(body)).not.toContain("kaboom");
  });
});
