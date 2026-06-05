export const Roles = [
  "CEO",
  "DIRECTOR",
  "ADMIN_HR",
  "AUTOMATION",
  "SUPERVISOR",
  "INTERN",
  "APPLICANT",
] as const;
export type Role = (typeof Roles)[number];

export const IdentityKeys = ["INTERN_ROLL", "EMPLOYEE_ID"] as const;
export type IdentityKey = (typeof IdentityKeys)[number];

export const IDENTITY_SEEDS: Record<IdentityKey, number> = {
  INTERN_ROLL: 16112005,
  EMPLOYEE_ID: 18032005,
};
