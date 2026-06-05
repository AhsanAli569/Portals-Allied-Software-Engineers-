import { z } from "zod";

export const TaskStatusEnum = z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "IN_REVIEW", "DONE", "CANCELLED"]);
export const TaskPriorityEnum = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

/** Allowed status transitions — used both client- and server-side. */
export const TASK_STATUS_TRANSITIONS: Record<z.infer<typeof TaskStatusEnum>, z.infer<typeof TaskStatusEnum>[]> = {
  TODO: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
  IN_PROGRESS: ["BLOCKED", "IN_REVIEW", "DONE", "CANCELLED"],
  BLOCKED: ["TODO", "IN_PROGRESS", "CANCELLED"],
  IN_REVIEW: ["IN_PROGRESS", "DONE", "CANCELLED"],
  DONE: ["IN_PROGRESS"], // re-open
  CANCELLED: ["TODO"],   // re-open
};

export const CreateTaskSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().max(5_000).optional(),
  status: TaskStatusEnum.default("TODO"),
  priority: TaskPriorityEnum.default("MEDIUM"),
  tag: z.string().max(60).optional(),
  dueAt: z.coerce.date().optional(),
  assigneeUserIds: z.array(z.string().uuid()).default([]),
  watcherUserIds: z.array(z.string().uuid()).default([]),
});

export const UpdateTaskSchema = z.object({
  title: z.string().min(3).max(200).optional(),
  description: z.string().max(5_000).nullable().optional(),
  priority: TaskPriorityEnum.optional(),
  tag: z.string().max(60).nullable().optional(),
  dueAt: z.coerce.date().nullable().optional(),
});

export const ChangeTaskStatusSchema = z.object({
  status: TaskStatusEnum,
});

export const TaskCommentSchema = z.object({
  body: z.string().min(1).max(5_000),
});

export const TaskAssignSchema = z.object({
  userId: z.string().uuid(),
  isWatcher: z.boolean().default(false),
});

export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;
export type TaskStatus = z.infer<typeof TaskStatusEnum>;
export type TaskPriority = z.infer<typeof TaskPriorityEnum>;
