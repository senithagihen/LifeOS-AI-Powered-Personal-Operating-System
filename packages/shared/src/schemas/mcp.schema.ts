import { z } from "zod";
import { CalendarEventTypeSchema } from "./calendar.schema.js";
import { IsoDateSchema, IsoDateTimeSchema, UuidSchema } from "./common.schema.js";
import { GoalCategorySchema, GoalStatusSchema, GoalTimeframeSchema } from "./goal.schema.js";
import { ProjectStatusSchema } from "./project.schema.js";
import { TaskPrioritySchema, TaskStatusSchema, TaskViewSchema } from "./task.schema.js";

// ============================================================================
// MCP TOOL INPUT SCHEMAS (Strict read-only contracts; never expose userId/SQL)
// ============================================================================

export const McpSearchTasksInputSchema = z
  .object({
    query: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional()
      .describe("Keyword search across task titles."),
    view: TaskViewSchema.default("all").describe(
      "View scope: inbox, today, upcoming, all, completed.",
    ),
    status: TaskStatusSchema.optional().describe("Filter by task status."),
    priority: TaskPrioritySchema.optional().describe("Filter by task priority."),
    projectId: UuidSchema.optional().describe("Filter tasks belonging to a specific project UUID."),
    overdue: z.boolean().optional().describe("If true, filter to overdue tasks."),
    limit: z.number().int().min(1).max(25).default(10).describe("Maximum tasks to return."),
  })
  .strict();
export type McpSearchTasksInput = z.infer<typeof McpSearchTasksInputSchema>;

export const McpGetTaskDetailsInputSchema = z
  .object({
    taskId: UuidSchema.describe("UUID of the task to inspect."),
  })
  .strict();
export type McpGetTaskDetailsInput = z.infer<typeof McpGetTaskDetailsInputSchema>;

export const McpSearchProjectsInputSchema = z
  .object({
    query: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional()
      .describe("Search query across project titles."),
    status: ProjectStatusSchema.optional().describe("Filter by project status."),
    goalId: UuidSchema.optional().describe("Filter projects linked to a specific goal UUID."),
    includeArchived: z.boolean().default(false).describe("Include archived projects when true."),
    limit: z.number().int().min(1).max(25).default(10).describe("Maximum projects to return."),
  })
  .strict();
export type McpSearchProjectsInput = z.infer<typeof McpSearchProjectsInputSchema>;

export const McpGetCalendarEventsInputSchema = z
  .object({
    startAt: IsoDateTimeSchema.optional().describe("Window start ISO timestamp; defaults to now."),
    endAt: IsoDateTimeSchema.optional().describe(
      "Window end ISO timestamp; defaults to startAt + daysAhead.",
    ),
    daysAhead: z
      .number()
      .int()
      .min(1)
      .max(30)
      .default(7)
      .describe("Days ahead if endAt is omitted."),
    eventType: CalendarEventTypeSchema.optional().describe("Filter by event type."),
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
export type McpGetCalendarEventsInput = z.infer<typeof McpGetCalendarEventsInputSchema>;

export const McpSearchNotesInputSchema = z
  .object({
    query: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe("Search query across personal notes."),
    folder: z.string().trim().min(1).max(120).optional().describe("Filter by note folder."),
    tag: z.string().trim().min(1).max(64).optional().describe("Filter by note tag slug."),
    includeArchived: z.boolean().default(false).describe("Include archived notes when true."),
    limit: z.number().int().min(1).max(15).default(5).describe("Maximum note results to return."),
  })
  .strict();
export type McpSearchNotesInput = z.infer<typeof McpSearchNotesInputSchema>;

export const McpGetGoalProgressInputSchema = z
  .object({
    status: GoalStatusSchema.default("ACTIVE").describe(
      "Filter by goal status: ACTIVE, ACHIEVED, ABANDONED.",
    ),
    category: GoalCategorySchema.optional().describe("Filter by goal category."),
    timeframe: GoalTimeframeSchema.optional().describe(
      "Filter by timeframe: QUARTERLY, ANNUAL, CUSTOM.",
    ),
    limit: z.number().int().min(1).max(25).default(10).describe("Maximum goals to return."),
  })
  .strict();
export type McpGetGoalProgressInput = z.infer<typeof McpGetGoalProgressInputSchema>;

// ============================================================================
// MCP PROMPT ARGUMENT SCHEMAS
// ============================================================================

export const DailyPlanningPromptArgsSchema = z.object({
  targetDate: IsoDateSchema.optional().describe(
    "Target planning date (YYYY-MM-DD); defaults to today.",
  ),
  focusGoal: z.string().trim().max(160).optional().describe("Optional primary priority for today."),
  energyLevel: z.enum(["low", "medium", "high"]).optional().describe("Current energy capacity."),
});
export type DailyPlanningPromptArgs = z.infer<typeof DailyPlanningPromptArgsSchema>;

export const WeeklyReviewPromptArgsSchema = z.object({
  weekStartDate: IsoDateSchema.optional().describe(
    "Start date of the week under review (YYYY-MM-DD).",
  ),
  includeCompleted: z
    .enum(["true", "false"])
    .optional()
    .describe("Whether to review completed tasks."),
});
export type WeeklyReviewPromptArgs = z.infer<typeof WeeklyReviewPromptArgsSchema>;

export const TaskPrioritizationPromptArgsSchema = z.object({
  maxTasks: z.string().regex(/^\d+$/).optional().describe("Maximum top tasks to highlight."),
  constraintNote: z
    .string()
    .trim()
    .max(240)
    .optional()
    .describe("Scheduling or capacity constraints."),
});
export type TaskPrioritizationPromptArgs = z.infer<typeof TaskPrioritizationPromptArgsSchema>;

export const GoalProgressReviewPromptArgsSchema = z.object({
  category: GoalCategorySchema.optional().describe(
    "Optional category focus (CAREER, HEALTH, etc.).",
  ),
});
export type GoalProgressReviewPromptArgs = z.infer<typeof GoalProgressReviewPromptArgsSchema>;

export const McpCapabilitiesDtoSchema = z.object({
  serverName: z.string(),
  version: z.string(),
  protocol: z.literal("Model Context Protocol"),
  accessModel: z.object({
    mode: z.literal("read_only_discovery"),
    databaseAccess: z.literal("none_direct"),
    mutationsRequireApproval: z.literal(true),
  }),
  tools: z.array(z.object({ name: z.string(), description: z.string() })),
  resources: z.array(z.object({ uri: z.string(), description: z.string() })),
  prompts: z.array(z.object({ name: z.string(), description: z.string() })),
});
export type McpCapabilitiesDto = z.infer<typeof McpCapabilitiesDtoSchema>;
