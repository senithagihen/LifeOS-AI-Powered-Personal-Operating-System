import { z } from "zod";
import {
  IsoDateSchema,
  PaginationQuerySchema,
  SortOrderSchema,
  UuidSchema,
} from "./common.schema.js";

export const GOAL_CATEGORIES = ["CAREER", "HEALTH", "LEARNING", "FINANCE", "PERSONAL"] as const;
export const GoalCategorySchema = z.enum(GOAL_CATEGORIES);
export type GoalCategory = z.infer<typeof GoalCategorySchema>;

export const GOAL_TIMEFRAMES = ["QUARTERLY", "ANNUAL", "CUSTOM"] as const;
export const GoalTimeframeSchema = z.enum(GOAL_TIMEFRAMES);
export type GoalTimeframe = z.infer<typeof GoalTimeframeSchema>;

export const GOAL_METRIC_TYPES = ["BOOLEAN", "NUMERIC", "PROJECT_ROLLUP"] as const;
export const GoalMetricTypeSchema = z.enum(GOAL_METRIC_TYPES);
export type GoalMetricType = z.infer<typeof GoalMetricTypeSchema>;

export const GOAL_CONFIDENCES = ["ON_TRACK", "AT_RISK", "OFF_TRACK"] as const;
export const GoalConfidenceSchema = z.enum(GOAL_CONFIDENCES);
export type GoalConfidence = z.infer<typeof GoalConfidenceSchema>;

export const GOAL_STATUSES = ["ACTIVE", "ACHIEVED", "ABANDONED"] as const;
export const GoalStatusSchema = z.enum(GOAL_STATUSES);
export type GoalStatus = z.infer<typeof GoalStatusSchema>;

export const GoalIdParamsSchema = z.object({
  goalId: UuidSchema,
});
export type GoalIdParams = z.infer<typeof GoalIdParamsSchema>;

export const CreateGoalSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    motivation: z.string().max(5000).optional(),
    category: GoalCategorySchema.default("PERSONAL"),
    timeframe: GoalTimeframeSchema.default("QUARTERLY"),
    targetDate: IsoDateSchema.optional(),
    metricType: GoalMetricTypeSchema.default("PROJECT_ROLLUP"),
    startValue: z.number().finite().optional(),
    targetValue: z.number().finite().optional(),
    currentValue: z.number().finite().optional(),
    unit: z.string().trim().min(1).max(40).optional(),
    confidence: GoalConfidenceSchema.default("ON_TRACK"),
  })
  .superRefine((data, ctx) => {
    if (data.metricType === "NUMERIC") {
      const start = data.startValue ?? 0;
      if (data.targetValue === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["targetValue"],
          message: "targetValue is required for NUMERIC goals",
        });
      } else if (data.targetValue === start) {
        ctx.addIssue({
          code: "custom",
          path: ["targetValue"],
          message: "targetValue must differ from startValue",
        });
      }
    }
  });
export type CreateGoalInput = z.infer<typeof CreateGoalSchema>;

export const UpdateGoalSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  motivation: z.string().max(5000).nullable().optional(),
  category: GoalCategorySchema.optional(),
  timeframe: GoalTimeframeSchema.optional(),
  targetDate: IsoDateSchema.nullable().optional(),
  metricType: GoalMetricTypeSchema.optional(),
  startValue: z.number().finite().nullable().optional(),
  targetValue: z.number().finite().nullable().optional(),
  currentValue: z.number().finite().nullable().optional(),
  unit: z.string().trim().min(1).max(40).nullable().optional(),
  confidence: GoalConfidenceSchema.optional(),
  status: GoalStatusSchema.optional(),
});
export type UpdateGoalInput = z.infer<typeof UpdateGoalSchema>;

export const CreateGoalCheckInSchema = z.object({
  confidence: GoalConfidenceSchema,
  recordedValue: z.number().finite().optional(),
  note: z.string().trim().min(1).max(5000),
  localDate: IsoDateSchema.optional(),
});
export type CreateGoalCheckInInput = z.infer<typeof CreateGoalCheckInSchema>;

export const ListGoalsQuerySchema = PaginationQuerySchema.extend({
  status: GoalStatusSchema.optional(),
  category: GoalCategorySchema.optional(),
  timeframe: GoalTimeframeSchema.optional(),
  confidence: GoalConfidenceSchema.optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(["targetDate", "updatedAt", "createdAt", "title"]).default("updatedAt"),
  sortOrder: SortOrderSchema.default("desc"),
});
export type ListGoalsQuery = z.infer<typeof ListGoalsQuerySchema>;

export const GoalCheckInDtoSchema = z.object({
  id: UuidSchema,
  goalId: UuidSchema,
  confidence: GoalConfidenceSchema,
  recordedValue: z.number().nullable(),
  note: z.string(),
  localDate: z.string(),
  createdAt: z.string(),
});
export type GoalCheckInDto = z.infer<typeof GoalCheckInDtoSchema>;

export const GoalDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  title: z.string(),
  motivation: z.string().nullable(),
  category: GoalCategorySchema,
  timeframe: GoalTimeframeSchema,
  targetDate: z.string().nullable(),
  metricType: GoalMetricTypeSchema,
  startValue: z.number().nullable(),
  targetValue: z.number().nullable(),
  currentValue: z.number().nullable(),
  unit: z.string().nullable(),
  confidence: GoalConfidenceSchema,
  status: GoalStatusSchema,
  progressPercentage: z.number().int().min(0).max(100),
  linkedProjectCount: z.number().int().min(0),
  linkedHabitCount: z.number().int().min(0),
  checkIns: z.array(GoalCheckInDtoSchema).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type GoalDto = z.infer<typeof GoalDtoSchema>;
