import { describe, it, expect } from "vitest";
import jwt from "jsonwebtoken";
import {
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  signApplicantAccessToken,
  verifyApplicantAccessToken,
  refreshTokenExpiry,
  type AccessTokenPayload,
} from "../jwt.js";

const payload: AccessTokenPayload = {
  sub: "user_123",
  role: "CEO",
  email: "ceo@allied.example",
};

describe("access tokens", () => {
  it("round-trips a signed access token", () => {
    const token = signAccessToken(payload);
    expect(typeof token).toBe("string");
    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe(payload.sub);
    expect(decoded.role).toBe(payload.role);
    expect(decoded.email).toBe(payload.email);
  });

  it("rejects a token signed with the wrong secret", () => {
    const bad = jwt.sign(payload, "some_other_secret_that_is_long_enough_1234");
    expect(() => verifyAccessToken(bad)).toThrow();
  });

  it("rejects a malformed token", () => {
    expect(() => verifyAccessToken("not-a-jwt")).toThrow();
  });
});

describe("refresh tokens", () => {
  it("generates a token plus a matching HMAC hash", () => {
    const { token, hash } = generateRefreshToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/); // base64url
    expect(hash).toMatch(/^[a-f0-9]{64}$/); // sha256 hex
    expect(hashRefreshToken(token)).toBe(hash);
  });

  it("produces unique tokens across calls", () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a.token).not.toBe(b.token);
    expect(a.hash).not.toBe(b.hash);
  });

  it("hashRefreshToken is deterministic", () => {
    expect(hashRefreshToken("abc")).toBe(hashRefreshToken("abc"));
    expect(hashRefreshToken("abc")).not.toBe(hashRefreshToken("abd"));
  });
});

describe("applicant tokens", () => {
  it("round-trips and stamps the applicant audience", () => {
    const token = signApplicantAccessToken({ sub: "app_1", email: "a@x.com" });
    const decoded = verifyApplicantAccessToken(token);
    expect(decoded.sub).toBe("app_1");
    expect(decoded.email).toBe("a@x.com");
    expect(decoded.aud).toBe("applicant");
  });

  it("rejects a non-applicant token via audience check", () => {
    const staff = signAccessToken(payload);
    expect(() => verifyApplicantAccessToken(staff)).toThrow(/wrong_audience/);
  });
});

describe("refreshTokenExpiry", () => {
  it("parses days/hours/minutes/seconds units", () => {
    const now = Date.now();
    const approx = (d: Date) => d.getTime() - now;
    expect(approx(refreshTokenExpiry())).toBeGreaterThan(6.9 * 24 * 3600_000);
  });

  it("returns a window ~7 days out for the default '7d' TTL", () => {
    const delta = refreshTokenExpiry().getTime() - Date.now();
    const sevenDays = 7 * 24 * 3600_000;
    expect(Math.abs(delta - sevenDays)).toBeLessThan(2000);
  });
});
