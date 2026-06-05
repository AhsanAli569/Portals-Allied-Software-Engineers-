import { describe, it, expect } from "vitest";
import { LoginSchema, ChangePasswordSchema } from "../schemas/auth.js";

describe("LoginSchema", () => {
  it("accepts valid input", () => {
    expect(LoginSchema.safeParse({ email: "a@b.co", password: "12345678" }).success).toBe(true);
  });

  it("rejects invalid email", () => {
    expect(LoginSchema.safeParse({ email: "not-an-email", password: "12345678" }).success).toBe(false);
  });

  it("rejects short password", () => {
    expect(LoginSchema.safeParse({ email: "a@b.co", password: "short" }).success).toBe(false);
  });
});

describe("ChangePasswordSchema", () => {
  it("rejects when new equals current", () => {
    const r = ChangePasswordSchema.safeParse({ currentPassword: "samepassw0", newPassword: "samepassw0" });
    expect(r.success).toBe(false);
  });

  it("accepts distinct strong passwords", () => {
    const r = ChangePasswordSchema.safeParse({ currentPassword: "old-pass-1!", newPassword: "new-pass-1!" });
    expect(r.success).toBe(true);
  });

  it("rejects short newPassword", () => {
    const r = ChangePasswordSchema.safeParse({ currentPassword: "old-pass-1!", newPassword: "shorty" });
    expect(r.success).toBe(false);
  });
});
