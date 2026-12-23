import { z } from "zod";
import { CalendarEventTypeSchema } from "./calendar.schema.js";
import { HexColorSchema, IsoDateSchema, IsoDateTimeSchema, UuidSchema } from "./common.schema.js";
import {
  GoalCategorySchema,
  GoalConfidenceSchema,
  GoalMetricTypeSchema,
  GoalTimeframeSchema,
} from "./goal.schema.js";
import { ProjectStatusSchema } from "./project.schema.js";
import { TaskPrioritySchema, TaskStatusSchema, TaskViewSchema } from "./task.schema.js";

export const LIFEOS_TOOL_NAMES = [
  "createTask",
  "updateTask",
  "searchTasks",
  "getTaskDetails",
  "createProject",
  "getProjectDetails",
  "createCalendarEvent",
  "getUpcomingEvents",
  "createGoal",
  "logHabit",
  "searchNotes",
] as const;

export const LifeOsToolNameSchema = z.enum(LIFEOS_TOOL_NAMES);
export type LifeOsToolName = z.infer<typeof LifeOsToolNameSchema>;

export const TOOL_APPROVAL_TIERS = ["TIER_0_READ", "TIER_1_WRITE", "TIER_2_SENSITIVE"] as const;
export const ToolApprovalTierSchema = z.enum(TOOL_APPROVAL_TIERS);
export type ToolApprovalTier = z.infer<typeof ToolApprovalTierSchema>;

export const TOOL_CALL_STATUSES = [
  "PROPOSED",
  "EXECUTED",
  "REJECTED",
  "FAILED",
  "SKIPPED",
] as const;
export const ToolCallStatusSchema = z.enum(TOOL_CALL_STATUSES);
export type ToolCallStatus = z.infer<typeof ToolCallStatusSchema>;

export const APPROVAL_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
  "EXECUTED",
  "PARTIALLY_FAILED",
] as const;
export const ApprovalStatusSchema = z.enum(APPROVAL_STATUSES);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export const TOOL_DOMAINS = ["TASKS", "PROJECTS", "CALENDAR", "GOALS", "HABITS", "NOTES"] as const;
export const ToolDomainSchema = z.enum(TOOL_DOMAINS);
export type ToolDomain = z.infer<typeof ToolDomainSchema>;

export const ToolIdempotencyKeySchema = z
  .string()
  .trim()
  .min(8, "idempotencyKey must be at least 8 characters")
  .max(128)
  .regex(/^[a-zA-Z0-9._:-]+$/, "idempotencyKey contains unsupported characters")
  .describe("Optional deterministic key to make retries idempotent for write operations.");

// ============================================================================
// 11 STRICT TOOL INPUT SCHEMAS (Model-callable; never include userId)
// ============================================================================

export const CreateTaskToolInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200).describe("Short actionable title of the task."),
    description: z.string().max(20_000).optional().describe("Detailed task notes or checklist."),
    priority: TaskPrioritySchema.default("MEDIUM").describe("Priority: LOW, MEDIUM, HIGH, URGENT."),
    dueAt: IsoDateTimeSchema.optional().describe("Optional ISO-8601 UTC deadline timestamp."),
    scheduledDate: IsoDateSchema.optional().describe("Optional YYYY-MM-DD planned execution date."),
    estimatedMinutes: z
      .number()
      .int()
      .min(1)
      .max(1440)
      .optional()
      .describe("Estimated effort in minutes."),
    projectId: UuidSchema.optional().describe("Optional UUID of the owning project."),
    parentTaskId: UuidSchema.optional().describe("Optional parent task UUID for a subtask."),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]).describe("Short labels."),
    idempotencyKey: ToolIdempotencyKeySchema.optional(),
  })
  .strict();
export type CreateTaskToolInput = z.infer<typeof CreateTaskToolInputSchema>;

export const UpdateTaskToolInputSchema = z
  .object({
    taskId: UuidSchema.describe("UUID of the existing task to update."),
    title: z.string().trim().min(1).max(200).optional().describe("Updated task title."),
    description: z.string().max(20_000).nullable().optional().describe("Updated description."),
    status: TaskStatusSchema.optional().describe(
      "Updated status: TODO, IN_PROGRESS, DONE, CANCELLED.",
    ),
    priority: TaskPrioritySchema.optional().describe(
      "Updated priority: LOW, MEDIUM, HIGH, URGENT.",
    ),
    dueAt: IsoDateTimeSchema.nullable()
      .optional()
      .describe("Updated ISO-8601 UTC due timestamp or null."),
    scheduledDate: IsoDateSchema.nullable().optional().describe("Updated YYYY-MM-DD date or null."),
    estimatedMinutes: z.number().int().min(1).max(1440).nullable().optional(),
    projectId: UuidSchema.nullable()
      .optional()
      .describe("Reassign project UUID or null for Inbox."),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasChanges =
      data.title !== undefined ||
      data.description !== undefined ||
      data.status !== undefined ||
      data.priority !== undefined ||
      data.dueAt !== undefined ||
      data.scheduledDate !== undefined ||
      data.estimatedMinutes !== undefined ||
      data.projectId !== undefined ||
      data.tags !== undefined;
    if (!hasChanges) {
      ctx.addIssue({
        code: "custom",
        message: "At least one field to update must be specified",
      });
    }
  });
export type UpdateTaskToolInput = z.infer<typeof UpdateTaskToolInputSchema>;

export const SearchTasksToolInputSchema = z
  .object({
    query: z.string().trim().min(1).max(120).optional().describe("Optional keyword search text."),
    view: TaskViewSchema.default("all").describe(
      "Task view filter: inbox, today, upcoming, all, completed.",
    ),
    status: TaskStatusSchema.optional().describe("Filter by task status."),
    priority: TaskPrioritySchema.optional().describe("Filter by task priority."),
    projectId: UuidSchema.optional().describe("Filter tasks belonging to a specific project UUID."),
    tag: z.string().trim().min(1).max(40).optional().describe("Filter by a single tag."),
    overdue: z.boolean().optional().describe("If true, restrict to overdue tasks."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(25)
      .default(10)
      .describe("Maximum number of tasks to return."),
  })
  .strict();
export type SearchTasksToolInput = z.infer<typeof SearchTasksToolInputSchema>;

export const GetTaskDetailsToolInputSchema = z
  .object({
    taskId: UuidSchema.describe("UUID of the task to inspect."),
  })
  .strict();
export type GetTaskDetailsToolInput = z.infer<typeof GetTaskDetailsToolInputSchema>;

export const CreateProjectToolInputSchema = z
  .object({
    title: z.string().trim().min(1).max(160).describe("Project title."),
    description: z.string().max(10_000).optional().describe("Project scope and summary."),
    goalId: UuidSchema.optional().describe("Optional parent goal UUID."),
    status: ProjectStatusSchema.default("PLANNING").describe(
      "Initial status: PLANNING, ACTIVE, ON_HOLD.",
    ),
    targetStartDate: IsoDateSchema.optional().describe("Planned start date (YYYY-MM-DD)."),
    targetEndDate: IsoDateSchema.optional().describe(
      "Planned target completion date (YYYY-MM-DD).",
    ),
    colorHex: HexColorSchema.optional().describe("Hex accent color (e.g. #2563EB)."),
    icon: z.string().trim().min(1).max(40).optional().describe("Optional icon identifier."),
    idempotencyKey: ToolIdempotencyKeySchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.targetStartDate && data.targetEndDate && data.targetEndDate < data.targetStartDate) {
      ctx.addIssue({
        code: "custom",
        path: ["targetEndDate"],
        message: "targetEndDate must be on or after targetStartDate",
      });
    }
  });
export type CreateProjectToolInput = z.infer<typeof CreateProjectToolInputSchema>;

export const GetProjectDetailsToolInputSchema = z
  .object({
    projectId: UuidSchema.describe("UUID of the project to inspect."),
  })
  .strict();
export type GetProjectDetailsToolInput = z.infer<typeof GetProjectDetailsToolInputSchema>;

export const CreateCalendarEventToolInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200).describe("Calendar event or time-block title."),
    description: z.string().max(10_000).optional().describe("Optional event notes."),
    startAt: IsoDateTimeSchema.describe("Start timestamp in ISO-8601 format (UTC or offset)."),
    endAt: IsoDateTimeSchema.describe("End timestamp in ISO-8601 format, strictly after startAt."),
    isAllDay: z.boolean().default(false).describe("Whether this is an all-day event."),
    eventType: CalendarEventTypeSchema.default("FOCUS").describe(
      "FOCUS, MEETING, PERSONAL, HABIT, BREAK.",
    ),
    location: z.string().trim().max(255).optional().describe("Meeting link or physical location."),
    taskId: UuidSchema.optional().describe("Optional linked task UUID."),
    projectId: UuidSchema.optional().describe("Optional linked project UUID."),
    habitId: UuidSchema.optional().describe("Optional linked habit UUID."),
    idempotencyKey: ToolIdempotencyKeySchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const startMs = new Date(data.startAt).getTime();
    const endMs = new Date(data.endAt).getTime();
    if (endMs <= startMs) {
      ctx.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "endAt must be strictly after startAt",
      });
    } else if (!data.isAllDay && endMs - startMs < 5 * 60 * 1000) {
      ctx.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "Event duration must be at least 5 minutes",
      });
    }
  });
export type CreateCalendarEventToolInput = z.infer<typeof CreateCalendarEventToolInputSchema>;

export const GetUpcomingEventsToolInputSchema = z
  .object({
    startAt: IsoDateTimeSchema.optional().describe("Range start timestamp; defaults to now."),
    endAt: IsoDateTimeSchema.optional().describe(
      "Range end timestamp; defaults to startAt + daysAhead.",
    ),
    daysAhead: z
      .number()
      .int()
      .min(1)
      .max(30)
      .default(7)
      .describe("Days ahead to inspect if endAt is omitted."),
    eventType: CalendarEventTypeSchema.optional().describe("Filter by calendar event type."),
    limit: z.number().int().min(1).max(25).default(15).describe("Maximum events to return."),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.startAt &&
      data.endAt &&
      new Date(data.endAt).getTime() <= new Date(data.startAt).getTime()
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "endAt must be strictly after startAt",
      });
    }
  });
export type GetUpcomingEventsToolInput = z.infer<typeof GetUpcomingEventsToolInputSchema>;

export const CreateGoalToolInputSchema = z
  .object({
    title: z.string().trim().min(1).max(160).describe("Measurable goal title."),
    motivation: z.string().max(5000).optional().describe("Why this goal matters."),
    category: GoalCategorySchema.default("PERSONAL").describe(
      "CAREER, HEALTH, LEARNING, FINANCE, PERSONAL.",
    ),
    timeframe: GoalTimeframeSchema.default("QUARTERLY").describe("QUARTERLY, ANNUAL, CUSTOM."),
    targetDate: IsoDateSchema.optional().describe("Optional target date (YYYY-MM-DD)."),
    metricType: GoalMetricTypeSchema.default("PROJECT_ROLLUP").describe(
      "BOOLEAN, NUMERIC, PROJECT_ROLLUP.",
    ),
    startValue: z.number().finite().optional().describe("Starting numeric baseline."),
    targetValue: z
      .number()
      .finite()
      .optional()
      .describe("Numeric target value (required for NUMERIC)."),
    currentValue: z.number().finite().optional().describe("Initial numeric progress value."),
    unit: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .optional()
      .describe("Measurement unit (e.g. km, pages)."),
    confidence: GoalConfidenceSchema.default("ON_TRACK").describe("ON_TRACK, AT_RISK, OFF_TRACK."),
    idempotencyKey: ToolIdempotencyKeySchema.optional(),
  })
  .strict()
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
export type CreateGoalToolInput = z.infer<typeof CreateGoalToolInputSchema>;

export const LogHabitToolInputSchema = z
  .object({
    habitId: UuidSchema.describe("UUID of the habit to log."),
    localDate: IsoDateSchema.optional().describe(
      "YYYY-MM-DD date in user's local timezone; defaults to today.",
    ),
    completedCount: z
      .number()
      .int()
      .min(0)
      .max(1000)
      .default(1)
      .describe("Completed count for the date."),
    isCompleted: z.boolean().optional().describe("Explicit completion override."),
    note: z.string().max(1000).optional().describe("Optional reflection note."),
    idempotencyKey: ToolIdempotencyKeySchema.optional(),
  })
  .strict();
export type LogHabitToolInput = z.infer<typeof LogHabitToolInputSchema>;

export const SearchNotesToolInputSchema = z
  .object({
    query: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .describe("Semantic or keyword search query across personal notes."),
    folder: z.string().trim().min(1).max(120).optional().describe("Optional note folder filter."),
    tags: z
      .array(z.string().trim().min(1).max(64))
      .max(10)
      .optional()
      .describe("Optional tag slug filter."),
    includeArchived: z.boolean().default(false).describe("Include archived notes if true."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(10)
      .default(5)
      .describe("Maximum matching note results to return."),
  })
  .strict();
export type SearchNotesToolInput = z.infer<typeof SearchNotesToolInputSchema>;

// ============================================================================
// TOOL AUDIT, APPROVAL & API DTOS
// ============================================================================

export const ProposedToolActionDtoSchema = z.object({
  id: UuidSchema,
  toolCallId: UuidSchema,
  toolName: LifeOsToolNameSchema,
  approvalTier: ToolApprovalTierSchema,
  summary: z.string(),
  arguments: z.record(z.string(), z.unknown()),
  idempotencyKey: z.string().nullable().optional(),
  status: ToolCallStatusSchema,
  affectedEntityType: z.string().nullable().optional(),
  affectedEntityId: UuidSchema.nullable().optional(),
  errorMessage: z.string().nullable().optional(),
});
export type ProposedToolActionDto = z.infer<typeof ProposedToolActionDtoSchema>;

export const ApprovalRequestDtoSchema = z.object({
  id: UuidSchema,
  conversationId: UuidSchema,
  agentRunId: UuidSchema,
  status: ApprovalStatusSchema,
  summary: z.string(),
  actions: z.array(ProposedToolActionDtoSchema),
  executionIdempotencyKey: UuidSchema,
  expiresAt: IsoDateTimeSchema,
  decidedAt: IsoDateTimeSchema.nullable(),
  executedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type ApprovalRequestDto = z.infer<typeof ApprovalRequestDtoSchema>;

export const ToolCallRecordDtoSchema = z.object({
  id: UuidSchema,
  agentRunId: UuidSchema,
  agentExecutionId: UuidSchema,
  approvalRequestId: UuidSchema.nullable(),
  toolName: z.string(),
  approvalTier: ToolApprovalTierSchema,
  status: ToolCallStatusSchema,
  idempotencyKey: z.string().nullable().optional(),
  input: z.record(z.string(), z.unknown()),
  output: z.record(z.string(), z.unknown()).nullable(),
  affectedEntityType: z.string().nullable(),
  affectedEntityId: UuidSchema.nullable(),
  errorMessage: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  executedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});
export type ToolCallRecordDto = z.infer<typeof ToolCallRecordDtoSchema>;

export const ApprovalIdParamsSchema = z.object({
  approvalId: UuidSchema,
});
export type ApprovalIdParams = z.infer<typeof ApprovalIdParamsSchema>;

export const ApprovalDecisionRequestSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(500).optional(),
  idempotencyKey: ToolIdempotencyKeySchema.optional(),
});
export type ApprovalDecisionRequest = z.infer<typeof ApprovalDecisionRequestSchema>;

export const ListApprovalsQuerySchema = z.object({
  status: ApprovalStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListApprovalsQuery = z.infer<typeof ListApprovalsQuerySchema>;

export const ListToolCallsQuerySchema = z.object({
  toolName: LifeOsToolNameSchema.optional(),
  status: ToolCallStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ListToolCallsQuery = z.infer<typeof ListToolCallsQuerySchema>;
