import { z } from "zod";

export const AssignSupervisorSchema = z.object({
  supervisorId: z.string().uuid(),
  internId: z.string().uuid(),
});

export const AssignmentCreateSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().min(1).max(20000),
  audience: z.enum(["INTERN_INDIVIDUAL", "INTERN_GROUP", "ALL_INTERNS"]),
  internIds: z.array(z.string().uuid()).optional(), // required when audience != ALL_INTERNS
  maxMarks: z.coerce.number().positive().max(1000).default(100),
  dueAt: z.coerce.date(),
  publishNow: z.boolean().optional(),
});
export type AssignmentCreateInput = z.infer<typeof AssignmentCreateSchema>;

export const AssignmentUpdateSchema = AssignmentCreateSchema.partial().omit({
  internIds: true,
  publishNow: true,
});

export const GradeSubmissionSchema = z.object({
  marks: z.coerce.number().min(0),
  feedback: z.string().max(5000).optional(),
  status: z.enum(["GRADED", "RESUBMIT"]).default("GRADED"),
});
export type GradeSubmissionInput = z.infer<typeof GradeSubmissionSchema>;

export const SubmissionTextSchema = z.object({
  text: z.string().max(20000).optional(),
});
