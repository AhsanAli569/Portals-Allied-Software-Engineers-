import { describe, it, expect } from "vitest";
import {
  HttpError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  unprocessable,
} from "../errors.js";

describe("HttpError", () => {
  it("captures status, code, message and details", () => {
    const err = new HttpError(418, "TEAPOT", "I'm a teapot", { foo: "bar" });
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(418);
    expect(err.code).toBe("TEAPOT");
    expect(err.message).toBe("I'm a teapot");
    expect(err.details).toEqual({ foo: "bar" });
  });

  it("leaves details undefined when not provided", () => {
    const err = new HttpError(500, "INTERNAL", "boom");
    expect(err.details).toBeUndefined();
  });
});

describe("error factories", () => {
  it("badRequest defaults and honours overrides", () => {
    const def = badRequest();
    expect(def.status).toBe(400);
    expect(def.code).toBe("BAD_REQUEST");
    expect(def.message).toBe("Bad request");
    expect(def.details).toBeUndefined();

    const custom = badRequest("Nope", { field: "email" });
    expect(custom.message).toBe("Nope");
    expect(custom.details).toEqual({ field: "email" });
  });

  it("unauthorized maps to 401/UNAUTHORIZED", () => {
    const err = unauthorized();
    expect(err.status).toBe(401);
    expect(err.code).toBe("UNAUTHORIZED");
    expect(err.message).toBe("Unauthorized");
    expect(unauthorized("nope").message).toBe("nope");
  });

  it("forbidden maps to 403/RBAC_DENIED", () => {
    const err = forbidden();
    expect(err.status).toBe(403);
    expect(err.code).toBe("RBAC_DENIED");
    expect(err.message).toBe("Forbidden");
  });

  it("notFound maps to 404/NOT_FOUND", () => {
    const err = notFound();
    expect(err.status).toBe(404);
    expect(err.code).toBe("NOT_FOUND");
  });

  it("conflict maps to 409/CONFLICT", () => {
    const err = conflict();
    expect(err.status).toBe(409);
    expect(err.code).toBe("CONFLICT");
  });

  it("unprocessable maps to 422/UNPROCESSABLE and carries details", () => {
    const err = unprocessable("bad", { issues: 2 });
    expect(err.status).toBe(422);
    expect(err.code).toBe("UNPROCESSABLE");
    expect(err.details).toEqual({ issues: 2 });
  });
});
