import { z } from "zod";
import { Roles } from "../enums.js";

const RoleEnum = z.enum(Roles);

/**
 * Announcement payloads (Phase 6).
 *
 *  - audience: EVERYONE (visible to every signed-in user)
 *              ROLES    (only users in `audienceRoles`)
 *              USERS    (only the explicit user IDs)
 *  - pinned   announcements render as a banner above the dashboard
 *  - expiresAt optional auto-hide
 */
export const AnnouncementAudienceEnum = z.enum(["EVERYONE", "ROLES", "USERS"]);

export const CreateAnnouncementSchema = z
  .object({
    title: z.string().min(3).max(200),
    body: z.string().min(1).max(10_000),
    audience: AnnouncementAudienceEnum.default("EVERYONE"),
    audienceRoles: z.array(RoleEnum).default([]),
    audienceUserIds: z.array(z.string().uuid()).default([]),
    pinned: z.boolean().default(false),
    expiresAt: z.coerce.date().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.audience === "ROLES" && data.audienceRoles.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["audienceRoles"],
        message: "At least one role is required when audience is ROLES",
      });
    }
    if (data.audience === "USERS" && data.audienceUserIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["audienceUserIds"],
        message: "At least one user id is required when audience is USERS",
      });
    }
    if (data.expiresAt && data.expiresAt.getTime() < Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expiresAt"],
        message: "Expiry must be in the future",
      });
    }
  });

export const UpdateAnnouncementSchema = z.object({
  title: z.string().min(3).max(200).optional(),
  body: z.string().min(1).max(10_000).optional(),
  pinned: z.boolean().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
});

export type CreateAnnouncementInput = z.infer<typeof CreateAnnouncementSchema>;
export type UpdateAnnouncementInput = z.infer<typeof UpdateAnnouncementSchema>;
