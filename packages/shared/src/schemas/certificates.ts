import { z } from "zod";

export const CertificateTypeEnum = z.enum([
  "INTERNSHIP",
  "APPRECIATION",
  "EMPLOYMENT",
  "EXPERIENCE",
]);
export type CertificateTypeValue = z.infer<typeof CertificateTypeEnum>;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

/**
 * Issue a certificate. Automation/CEO only.
 *   - For INTERNSHIP: subjectUserId is required and intern must satisfy evaluation thresholds.
 *   - For other types: free-form name is accepted (e.g. ex-employees).
 *   - Theme/template is fixed; only the labeled fields below are user-editable.
 */
export const IssueCertificateSchema = z.object({
  type: CertificateTypeEnum,
  subjectUserId: z.string().uuid().optional(),
  recipientName: z.string().min(2).max(120),
  recipientCnic: z.string().max(20).optional(),
  field: z.string().max(80).optional(),
  role: z.string().max(80).optional(),
  fromDate: isoDate.optional(),
  toDate: isoDate.optional(),
  bodyOverride: z.string().max(2000).optional(),
});
export type IssueCertificateInput = z.infer<typeof IssueCertificateSchema>;

export const RevokeCertificateSchema = z.object({
  reason: z.string().min(3).max(500),
});
export type RevokeCertificateInput = z.infer<typeof RevokeCertificateSchema>;
