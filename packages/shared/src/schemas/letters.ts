import { z } from "zod";

/**
 * Offer / employment-confirmation letter. Theme is fixed (printable template);
 * Automation can only edit these labeled fields.
 */
export const IssueLetterSchema = z.object({
  subject: z.string().min(3).max(120),
  subjectUserId: z.string().uuid().optional(),
  applicantId: z.string().uuid().optional(),
  recipientName: z.string().min(2).max(120),
  recipientCnic: z.string().max(20).optional(),
  designation: z.string().max(80).optional(),
  salary: z.string().max(80).optional(),
  body: z.string().min(10).max(5000),
  bullets: z.array(z.string().min(2).max(500)).max(20).optional(),
  dated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type IssueLetterInput = z.infer<typeof IssueLetterSchema>;

export const RevokeLetterSchema = z.object({
  reason: z.string().min(3).max(500),
});
export type RevokeLetterInput = z.infer<typeof RevokeLetterSchema>;
