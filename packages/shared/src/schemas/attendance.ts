import { z } from "zod";

export const AttendanceMarkEnum = z.enum(["PRESENT", "ABSENT", "LEAVE"]);
export type AttendanceMarkValue = z.infer<typeof AttendanceMarkEnum>;

// ISO date (yyyy-mm-dd) — server normalizes to date-only at midnight UTC
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

/**
 * Supervisor marks an intern for a given date.
 *  - date must be today, OR a previous working day within last 7 days (server enforces).
 *  - Already-marked records cannot be touched here — supervisor only fills gaps.
 */
export const MarkAttendanceSchema = z.object({
  internId: z.string().uuid(),
  date: isoDate,
  mark: AttendanceMarkEnum,
  note: z.string().max(500).optional(),
});
export type MarkAttendanceInput = z.infer<typeof MarkAttendanceSchema>;

/**
 * Bulk shortcut — supervisor marks several pending rows at once for the same date.
 */
export const BulkMarkAttendanceSchema = z.object({
  date: isoDate,
  entries: z
    .array(
      z.object({
        internId: z.string().uuid(),
        mark: AttendanceMarkEnum,
      }),
    )
    .min(1)
    .max(200),
});
export type BulkMarkAttendanceInput = z.infer<typeof BulkMarkAttendanceSchema>;

/**
 * CEO / Automation override — can create or modify any attendance row, including locked or already-marked.
 */
export const OverrideAttendanceSchema = z.object({
  internId: z.string().uuid(),
  date: isoDate,
  mark: AttendanceMarkEnum,
  note: z.string().min(3).max(500),
});
export type OverrideAttendanceInput = z.infer<typeof OverrideAttendanceSchema>;
