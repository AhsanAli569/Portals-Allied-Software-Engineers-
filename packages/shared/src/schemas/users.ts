import { z } from "zod";
import { Roles } from "../enums.js";

const cnic = z.string().regex(/^\d{5}-?\d{7}-?\d$/, "Invalid CNIC format");
const mobile = z.string().regex(/^\+?\d{10,15}$/, "Invalid mobile number");

export const CreateUserBaseSchema = z.object({
  email: z.string().email().max(254),
  role: z.enum(Roles).refine(
    (r) => r !== "APPLICANT",
    { message: "Cannot create APPLICANT via admin; use career portal" },
  ),
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  fatherName: z.string().min(1).max(120),
  cnic: cnic,
  dob: z.coerce.date(),
  mobile: mobile,
});

/**
 * Intern session is fixed at 8 weeks. The end date is mandatory because
 * attendance % and final evaluation are calculated against the working days
 * inside that window.
 */
export const INTERN_SESSION_WEEKS = 8;
export const INTERN_SESSION_DAYS = INTERN_SESSION_WEEKS * 7;

export const CreateInternSchema = CreateUserBaseSchema.extend({
  role: z.literal("INTERN"),
  programTrack: z.string().min(1).max(80),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
});

// All non-applicant employee roles are accepted by the schema. The service
// layer enforces who-can-create-what:
//   - HR / anyone else: can create ADMIN_HR / AUTOMATION / SUPERVISOR
//   - CEO actor only: can additionally create CEO and DIRECTOR
export const CreateEmployeeSchema = CreateUserBaseSchema.extend({
  role: z.enum(["CEO", "DIRECTOR", "ADMIN_HR", "AUTOMATION", "SUPERVISOR"]),
  designation: z.string().min(1).max(120),
  department: z.string().min(1).max(120),
  joinedAt: z.coerce.date(),
});

// `discriminatedUnion` requires plain ZodObjects per branch, so the
// 8-week tenure check is layered on top via `superRefine` after the union.
export const CreateUserSchema = z
  .discriminatedUnion("role", [CreateInternSchema, CreateEmployeeSchema])
  .superRefine((val, ctx) => {
    if (val.role !== "INTERN") return;
    const start = val.startDate.getTime();
    const end = val.endDate.getTime();
    if (end <= start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "End date must be after start date",
      });
      return;
    }
    const diffDays = Math.round((end - start) / (1000 * 60 * 60 * 24));
    // Allow ±3 days slack so HR can pick a Friday/Monday close to the
    // 8-week mark, but reject anything materially shorter or longer.
    if (Math.abs(diffDays - INTERN_SESSION_DAYS) > 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: `Session must be ~${INTERN_SESSION_WEEKS} weeks (${INTERN_SESSION_DAYS} days). Got ${diffDays} days.`,
      });
    }
  });

export type CreateUserInput = z.infer<typeof CreateUserSchema>;
export type CreateInternInput = z.infer<typeof CreateInternSchema>;
export type CreateEmployeeInput = z.infer<typeof CreateEmployeeSchema>;
