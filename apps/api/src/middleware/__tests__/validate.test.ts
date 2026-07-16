import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { validateBody } from "../validate.js";
import { HttpError } from "../../utils/errors.js";

const schema = z.object({ email: z.string().email(), age: z.coerce.number().int() });

const res = {} as Response;

describe("validateBody", () => {
  it("attaches parsed data to req.validated and calls next on success", () => {
    const req = { body: { email: "a@b.com", age: "42" } } as Request;
    const next = vi.fn();

    validateBody(schema)(req, res, next);

    expect(next).toHaveBeenCalledWith();
    const validated = (req as Request & { validated: z.infer<typeof schema> }).validated;
    expect(validated).toEqual({ email: "a@b.com", age: 42 });
  });

  it("forwards a 400 BAD_REQUEST with flattened issues on failure", () => {
    const req = { body: { email: "not-an-email" } } as Request;
    const next = vi.fn();

    validateBody(schema)(req, res, next);

    const err = next.mock.calls[0]![0] as HttpError;
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(400);
    expect(err.code).toBe("BAD_REQUEST");
    const details = err.details as { fieldErrors: Record<string, string[]> };
    expect(details.fieldErrors.email).toBeDefined();
    expect(details.fieldErrors.age).toBeDefined();
  });

  it("does not set req.validated when validation fails", () => {
    const req = { body: {} } as Request;
    const next = vi.fn();

    validateBody(schema)(req, res, next);

    expect((req as Request & { validated?: unknown }).validated).toBeUndefined();
  });
});
