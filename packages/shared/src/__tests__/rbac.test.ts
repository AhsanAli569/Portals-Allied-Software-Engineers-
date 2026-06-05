import { describe, it, expect } from "vitest";
import { hasPermission, hasAll, PERMISSIONS_BY_ROLE, Permissions } from "../rbac.js";

describe("RBAC", () => {
  it("CEO has every permission", () => {
    for (const p of Permissions) {
      expect(hasPermission("CEO", p)).toBe(true);
    }
  });

  it("APPLICANT has no permissions", () => {
    for (const p of Permissions) {
      expect(hasPermission("APPLICANT", p)).toBe(false);
    }
  });

  it("INTERN can read assignments but not create them", () => {
    expect(hasPermission("INTERN", "assignment:read")).toBe(true);
    expect(hasPermission("INTERN", "assignment:create")).toBe(false);
  });

  it("SUPERVISOR can mark attendance but cannot modify it", () => {
    expect(hasPermission("SUPERVISOR", "attendance:mark")).toBe(true);
    expect(hasPermission("SUPERVISOR", "attendance:modify")).toBe(false);
  });

  it("ADMIN_HR can hire applicants", () => {
    expect(hasPermission("ADMIN_HR", "applicant:hire")).toBe(true);
  });

  it("AUTOMATION can issue certificates", () => {
    expect(hasPermission("AUTOMATION", "certificate:issue")).toBe(true);
  });

  it("hasAll returns false if any permission missing", () => {
    expect(hasAll("INTERN", ["assignment:read", "user:create"])).toBe(false);
    expect(hasAll("INTERN", ["assignment:read", "submission:read"])).toBe(true);
  });

  it("every role is registered in PERMISSIONS_BY_ROLE", () => {
    expect(Object.keys(PERMISSIONS_BY_ROLE).sort()).toEqual(
      ["ADMIN_HR", "APPLICANT", "AUTOMATION", "CEO", "DIRECTOR", "INTERN", "SUPERVISOR"].sort(),
    );
  });
});
