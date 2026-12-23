import { z } from "zod";
import {
  BooleanQueryParamSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  PaginationQuerySchema,
  SortOrderSchema,
  UuidSchema,
} from "./common.schema.js";

export const TASK_STATUSES = ["TODO", "IN_PROGRESS", "DONE", "CANCELLED"] as const;
export const TaskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const TaskPrioritySchema = z.enum(TASK_PRIORITIES);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TASK_VIEWS = ["inbox", "today", "upcoming", "all", "completed"] as const;
export const TaskViewSchema = z.enum(TASK_VIEWS);
export type TaskView = z.infer<typeof TaskViewSchema>;

export const TaskIdParamsSchema = z.object({
  taskId: UuidSchema,
});
export type TaskIdParams = z.infer<typeof TaskIdParamsSchema>;

export const CreateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20_000).optional(),
  status: TaskStatusSchema.default("TODO"),
  priority: TaskPrioritySchema.default("MEDIUM"),
  dueAt: IsoDateTimeSchema.optional(),
  scheduledDate: IsoDateSchema.optional(),
  estimatedMinutes: z.number().int().min(1).max(1440).optional(),
  projectId: UuidSchema.optional(),
  parentTaskId: UuidSchema.optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
});
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;

export const UpdateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(20_000).nullable().optional(),
  status: TaskStatusSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  dueAt: IsoDateTimeSchema.nullable().optional(),
  scheduledDate: IsoDateSchema.nullable().optional(),
  estimatedMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  projectId: UuidSchema.nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  sortOrder: z.number().int().min(0).max(100_000).optional(),
});
export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;

export const BulkUpdateTasksSchema = z
  .object({
    taskIds: z.array(UuidSchema).min(1).max(100),
    status: TaskStatusSchema.optional(),
    priority: TaskPrioritySchema.optional(),
    projectId: UuidSchema.nullable().optional(),
    dueAt: IsoDateTimeSchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.status === undefined &&
      data.priority === undefined &&
      data.projectId === undefined &&
      data.dueAt === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        message: "At least one update field (status, priority, projectId, or dueAt) is required",
      });
    }
  });
export type BulkUpdateTasksInput = z.infer<typeof BulkUpdateTasksSchema>;

export const ListTasksQuerySchema = PaginationQuerySchema.extend({
  view: TaskViewSchema.default("all"),
  status: TaskStatusSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  projectId: UuidSchema.optional(),
  tag: z.string().trim().min(1).max(40).optional(),
  overdue: BooleanQueryParamSchema.optional(),
  search: z.string().trim().max(120).optional(),
  includeSubtasks: BooleanQueryParamSchema.default(false),
  sortBy: z.enum(["dueAt", "priority", "createdAt", "updatedAt", "sortOrder"]).default("createdAt"),
  sortOrder: SortOrderSchema.default("desc"),
});
export type ListTasksQuery = z.infer<typeof ListTasksQuerySchema>;

export const TaskDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  projectId: UuidSchema.nullable(),
  parentTaskId: UuidSchema.nullable(),
  title: z.string(),
  description: z.string().nullable(),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  dueAt: z.string().nullable(),
  scheduledDate: z.string().nullable(),
  estimatedMinutes: z.number().int().nullable(),
  completedAt: z.string().nullable(),
  tags: z.array(z.string()),
  sortOrder: z.number().int(),
  subtaskStats: z
    .object({
      total: z.number().int().min(0),
      completed: z.number().int().min(0),
    })
    .optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type TaskDto = z.infer<typeof TaskDtoSchema>;
