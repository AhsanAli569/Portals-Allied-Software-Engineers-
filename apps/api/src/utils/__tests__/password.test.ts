import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword, generateTempPassword } from "../password.js";

describe("password hashing", () => {
  it("hashes and verifies a correct password", async () => {
    const hash = await hashPassword("s3cret-Pass!");
    expect(hash).not.toBe("s3cret-Pass!");
    expect(hash).toMatch(/^\$2[aby]\$/); // bcrypt prefix
    expect(await verifyPassword("s3cret-Pass!", hash)).toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword("correct-horse");
    expect(await verifyPassword("battery-staple", hash)).toBe(false);
  });

  it("produces distinct hashes for the same input (salted)", async () => {
    const a = await hashPassword("same");
    const b = await hashPassword("same");
    expect(a).not.toBe(b);
  });
});

describe("generateTempPassword", () => {
  it("uses the requested length", () => {
    expect(generateTempPassword(14)).toHaveLength(14);
    expect(generateTempPassword(20)).toHaveLength(20);
    expect(generateTempPassword()).toHaveLength(14); // default
  });

  it("always includes at least one upper, lower, digit and symbol", () => {
    for (let i = 0; i < 50; i++) {
      const pw = generateTempPassword();
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/[0-9]/);
      expect(pw).toMatch(/[!@#$%^&*]/);
    }
  });

  it("avoids visually ambiguous characters (0, O, 1, l, I)", () => {
    for (let i = 0; i < 50; i++) {
      expect(generateTempPassword(24)).not.toMatch(/[0O1lI]/);
    }
  });

  it("returns different passwords across calls", () => {
    const set = new Set(Array.from({ length: 20 }, () => generateTempPassword()));
    expect(set.size).toBeGreaterThan(1);
  });
});
