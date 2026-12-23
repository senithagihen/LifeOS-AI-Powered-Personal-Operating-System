import { z } from "zod";
import {
  BooleanQueryParamSchema,
  IsoDateSchema,
  PaginationQuerySchema,
  SortOrderSchema,
  UuidSchema,
} from "./common.schema.js";

export const HABIT_FREQUENCY_TYPES = ["DAILY", "SPECIFIC_DAYS", "WEEKLY_COUNT"] as const;
export const HabitFrequencyTypeSchema = z.enum(HABIT_FREQUENCY_TYPES);
export type HabitFrequencyType = z.infer<typeof HabitFrequencyTypeSchema>;

export const HABIT_WINDOWS = ["MORNING", "AFTERNOON", "EVENING", "ANYTIME"] as const;
export const HabitWindowSchema = z.enum(HABIT_WINDOWS);
export type HabitWindow = z.infer<typeof HabitWindowSchema>;

export const HabitIdParamsSchema = z.object({
  habitId: UuidSchema,
});
export type HabitIdParams = z.infer<typeof HabitIdParamsSchema>;

export const HabitLogParamsSchema = z.object({
  habitId: UuidSchema,
  localDate: IsoDateSchema,
});
export type HabitLogParams = z.infer<typeof HabitLogParamsSchema>;

export const CreateHabitSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: z.string().max(5000).optional(),
    frequencyType: HabitFrequencyTypeSchema.default("DAILY"),
    targetDaysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    targetCountPerPeriod: z.number().int().min(1).max(100).default(1),
    unit: z.string().trim().min(1).max(40).optional(),
    preferredWindow: HabitWindowSchema.default("ANYTIME"),
    goalId: UuidSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.frequencyType === "SPECIFIC_DAYS" && data.targetDaysOfWeek.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["targetDaysOfWeek"],
        message: "targetDaysOfWeek must include at least one day (0-6) for SPECIFIC_DAYS",
      });
    }
  });
export type CreateHabitInput = z.infer<typeof CreateHabitSchema>;

export const UpdateHabitSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().max(5000).nullable().optional(),
  frequencyType: HabitFrequencyTypeSchema.optional(),
  targetDaysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  targetCountPerPeriod: z.number().int().min(1).max(100).optional(),
  unit: z.string().trim().min(1).max(40).nullable().optional(),
  preferredWindow: HabitWindowSchema.optional(),
  goalId: UuidSchema.nullable().optional(),
  isArchived: z.boolean().optional(),
});
export type UpdateHabitInput = z.infer<typeof UpdateHabitSchema>;

export const UpsertHabitLogSchema = z.object({
  completedCount: z.number().int().min(0).max(1000).default(1),
  isCompleted: z.boolean().optional(),
  note: z.string().max(1000).optional(),
});
export type UpsertHabitLogInput = z.infer<typeof UpsertHabitLogSchema>;

export const ListHabitsQuerySchema = PaginationQuerySchema.extend({
  includeArchived: BooleanQueryParamSchema.default(false),
  goalId: UuidSchema.optional(),
  preferredWindow: HabitWindowSchema.optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(["createdAt", "updatedAt", "title"]).default("createdAt"),
  sortOrder: SortOrderSchema.default("asc"),
});
export type ListHabitsQuery = z.infer<typeof ListHabitsQuerySchema>;

export const ListHabitLogsQuerySchema = z.object({
  fromDate: IsoDateSchema.optional(),
  toDate: IsoDateSchema.optional(),
});
export type ListHabitLogsQuery = z.infer<typeof ListHabitLogsQuerySchema>;

export const HabitLogDtoSchema = z.object({
  id: UuidSchema,
  habitId: UuidSchema,
  localDate: z.string(),
  completedCount: z.number().int(),
  isCompleted: z.boolean(),
  note: z.string().nullable(),
  loggedAt: z.string(),
});
export type HabitLogDto = z.infer<typeof HabitLogDtoSchema>;

export const HabitStatsDtoSchema = z.object({
  currentStreak: z.number().int().min(0),
  longestStreak: z.number().int().min(0),
  completionRate30d: z.number().int().min(0).max(100),
  completedToday: z.boolean(),
  todayCount: z.number().int().min(0),
});
export type HabitStatsDto = z.infer<typeof HabitStatsDtoSchema>;

export const HabitDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  goalId: UuidSchema.nullable(),
  title: z.string(),
  description: z.string().nullable(),
  frequencyType: HabitFrequencyTypeSchema,
  targetDaysOfWeek: z.array(z.number().int()),
  targetCountPerPeriod: z.number().int(),
  unit: z.string().nullable(),
  preferredWindow: HabitWindowSchema,
  isArchived: z.boolean(),
  stats: HabitStatsDtoSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type HabitDto = z.infer<typeof HabitDtoSchema>;
