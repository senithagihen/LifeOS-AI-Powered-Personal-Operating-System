import { z } from "zod";
import { IsoDateSchema } from "./common.schema.js";

export const ANALYTICS_RANGES = ["7d", "30d", "90d"] as const;
export const AnalyticsRangeSchema = z.enum(ANALYTICS_RANGES);
export type AnalyticsRange = z.infer<typeof AnalyticsRangeSchema>;

export const AnalyticsSummaryQuerySchema = z.object({
  range: AnalyticsRangeSchema.default("7d"),
  fromDate: IsoDateSchema.optional(),
  toDate: IsoDateSchema.optional(),
});
export type AnalyticsSummaryQuery = z.infer<typeof AnalyticsSummaryQuerySchema>;

export const AnalyticsSummaryDtoSchema = z.object({
  period: z.object({
    range: AnalyticsRangeSchema,
    fromDate: z.string(),
    toDate: z.string(),
    timezone: z.string(),
  }),
  tasks: z.object({
    planned: z.number().int().min(0),
    completed: z.number().int().min(0),
    completionRate: z.number().int().min(0).max(100),
    overdue: z.number().int().min(0),
  }),
  calendar: z.object({
    scheduledMinutes: z.number().int().min(0),
    completedMinutes: z.number().int().min(0),
    minutesByType: z.object({
      FOCUS: z.number().int().min(0),
      MEETING: z.number().int().min(0),
      PERSONAL: z.number().int().min(0),
      HABIT: z.number().int().min(0),
      BREAK: z.number().int().min(0),
    }),
  }),
  habits: z.object({
    activeCount: z.number().int().min(0),
    completedLogsInPeriod: z.number().int().min(0),
    adherenceRate: z.number().int().min(0).max(100),
  }),
  goals: z.object({
    activeCount: z.number().int().min(0),
    achievedCount: z.number().int().min(0),
    byConfidence: z.object({
      ON_TRACK: z.number().int().min(0),
      AT_RISK: z.number().int().min(0),
      OFF_TRACK: z.number().int().min(0),
    }),
  }),
  projects: z.object({
    activeCount: z.number().int().min(0),
    completedCount: z.number().int().min(0),
  }),
});
export type AnalyticsSummaryDto = z.infer<typeof AnalyticsSummaryDtoSchema>;
