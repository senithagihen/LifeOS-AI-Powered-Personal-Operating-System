import {
  CreateCalendarEventToolInputSchema,
  CreateGoalToolInputSchema,
  CreateProjectToolInputSchema,
  CreateTaskToolInputSchema,
  GetProjectDetailsToolInputSchema,
  GetTaskDetailsToolInputSchema,
  GetUpcomingEventsToolInputSchema,
  LogHabitToolInputSchema,
  SearchNotesToolInputSchema,
  SearchTasksToolInputSchema,
  UpdateTaskToolInputSchema,
  type LifeOsToolName,
  type ToolDomain,
} from "@lifeos/shared";
import { z } from "zod";
import type { AiToolDeclaration } from "../provider.types.js";
import type { LifeOsToolDefinition, ToolSelectionOptions } from "./tool.types.js";

const DOMAIN_HINTS: Record<ToolDomain, readonly string[]> = {
  TASKS: ["task", "tasks", "todo", "subtask", "backlog", "priority", "overdue", "inbox", "action"],
  PROJECTS: ["project", "projects", "milestone", "roadmap", "initiative", "launch", "deliverable"],
  CALENDAR: [
    "calendar",
    "schedule",
    "event",
    "events",
    "meeting",
    "block",
    "slot",
    "time",
    "today",
    "tomorrow",
    "week",
    "morning",
    "afternoon",
  ],
  GOALS: ["goal", "goals", "objective", "target", "okr", "quarterly", "annual", "milestone"],
  HABITS: ["habit", "habits", "streak", "routine", "check-in", "checkin", "daily", "log"],
  NOTES: ["note", "notes", "knowledge", "doc", "summary", "meeting notes", "journal", "remember"],
};

const CORE_READ_TOOLS: readonly LifeOsToolName[] = [
  "searchTasks",
  "getUpcomingEvents",
  "searchNotes",
];

function stripUnsupportedJsonSchemaKeys(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(stripUnsupportedJsonSchemaKeys);
  }
  if (!node || typeof node !== "object") {
    return node;
  }
  const obj = node as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (key === "$schema" || key === "additionalProperties") {
      continue;
    }
    cleaned[key] = stripUnsupportedJsonSchemaKeys(value);
  }
  return cleaned;
}

export function zodToGeminiParametersSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema, {
    target: "draft-2020-12",
    unrepresentable: "any",
  });
  const sanitized = stripUnsupportedJsonSchemaKeys(jsonSchema);
  if (!sanitized || typeof sanitized !== "object" || Array.isArray(sanitized)) {
    return { type: "object", properties: {} };
  }
  return sanitized as Record<string, unknown>;
}

const TOOL_DEFINITIONS: readonly LifeOsToolDefinition[] = [
  {
    name: "createTask",
    domain: "TASKS",
    description:
      "Propose creating a new personal task for the authenticated user (with optional projectId, parentTaskId, dueAt, scheduledDate, priority, estimatedMinutes, tags, and idempotencyKey). Requires explicit user approval before execution.",
    approvalTier: "TIER_1_WRITE",
    supportsIdempotency: true,
    defaultTimeoutMs: 8000,
    affectedEntityType: "TASK",
    keywords: ["create task", "add task", "new task", "todo", "remind me", "action item"],
    inputSchema: CreateTaskToolInputSchema,
  },
  {
    name: "updateTask",
    domain: "TASKS",
    description:
      "Propose updating an existing user-owned task by taskId (title, description, status, priority, dueAt, scheduledDate, estimatedMinutes, projectId, tags). Always lookup the real taskId with searchTasks or getTaskDetails first. Requires explicit user approval before execution.",
    approvalTier: "TIER_2_SENSITIVE",
    supportsIdempotency: false,
    defaultTimeoutMs: 8000,
    affectedEntityType: "TASK",
    keywords: [
      "update task",
      "complete task",
      "mark done",
      "reschedule task",
      "edit task",
      "change priority",
    ],
    inputSchema: UpdateTaskToolInputSchema,
  },
  {
    name: "searchTasks",
    domain: "TASKS",
    description:
      "Search and list the authenticated user's tasks by query keyword, view (inbox/today/upcoming/all/completed), status, priority, projectId, tag, or overdue filter. Safe read-only operation.",
    approvalTier: "TIER_0_READ",
    supportsIdempotency: false,
    defaultTimeoutMs: 5000,
    affectedEntityType: "TASK",
    keywords: [
      "search tasks",
      "find tasks",
      "list tasks",
      "what tasks",
      "overdue",
      "today tasks",
      "backlog",
    ],
    inputSchema: SearchTasksToolInputSchema,
  },
  {
    name: "getTaskDetails",
    domain: "TASKS",
    description:
      "Fetch full details (description, due date, tags, projectId, subtask stats) for a single user-owned task by its UUID.",
    approvalTier: "TIER_0_READ",
    supportsIdempotency: false,
    defaultTimeoutMs: 5000,
    affectedEntityType: "TASK",
    keywords: ["task details", "inspect task", "get task", "subtasks"],
    inputSchema: GetTaskDetailsToolInputSchema,
  },
  {
    name: "createProject",
    domain: "PROJECTS",
    description:
      "Propose creating a new project owned by the authenticated user (optionally linked to a goalId with target dates and initial status). Requires explicit user approval before execution.",
    approvalTier: "TIER_1_WRITE",
    supportsIdempotency: true,
    defaultTimeoutMs: 8000,
    affectedEntityType: "PROJECT",
    keywords: ["create project", "new project", "start project", "initiative"],
    inputSchema: CreateProjectToolInputSchema,
  },
  {
    name: "getProjectDetails",
    domain: "PROJECTS",
    description:
      "Retrieve details, milestones, and progress metrics for a single project owned by or shared with the user by projectId UUID.",
    approvalTier: "TIER_0_READ",
    supportsIdempotency: false,
    defaultTimeoutMs: 5000,
    affectedEntityType: "PROJECT",
    keywords: ["project details", "project status", "milestones", "progress", "get project"],
    inputSchema: GetProjectDetailsToolInputSchema,
  },
  {
    name: "createCalendarEvent",
    domain: "CALENDAR",
    description:
      "Propose scheduling a new calendar event or focus time-block with startAt/endAt ISO timestamps (minimum 5 minutes unless isAllDay). Check getUpcomingEvents first to avoid double-booking. Requires explicit user approval before execution.",
    approvalTier: "TIER_1_WRITE",
    supportsIdempotency: true,
    defaultTimeoutMs: 8000,
    affectedEntityType: "CALENDAR_EVENT",
    keywords: ["schedule", "time block", "calendar event", "book", "meeting", "focus block"],
    inputSchema: CreateCalendarEventToolInputSchema,
  },
  {
    name: "getUpcomingEvents",
    domain: "CALENDAR",
    description:
      "Read the user's upcoming scheduled calendar events within an ISO time window (or next N daysAhead). Safe read-only operation.",
    approvalTier: "TIER_0_READ",
    supportsIdempotency: false,
    defaultTimeoutMs: 5000,
    affectedEntityType: "CALENDAR_EVENT",
    keywords: ["upcoming events", "calendar", "free", "availability", "meetings", "schedule"],
    inputSchema: GetUpcomingEventsToolInputSchema,
  },
  {
    name: "createGoal",
    domain: "GOALS",
    description:
      "Propose creating a long-term measurable goal (BOOLEAN, NUMERIC with targetValue, or PROJECT_ROLLUP) with category, timeframe, and targetDate. Requires explicit user approval before execution.",
    approvalTier: "TIER_1_WRITE",
    supportsIdempotency: true,
    defaultTimeoutMs: 8000,
    affectedEntityType: "GOAL",
    keywords: ["create goal", "new goal", "set goal", "target", "okr"],
    inputSchema: CreateGoalToolInputSchema,
  },
  {
    name: "logHabit",
    domain: "HABITS",
    description:
      "Propose recording a habit check-in for today or a recent localDate (YYYY-MM-DD, up to 7 days back) with completedCount and optional reflection note. Requires explicit user approval before execution.",
    approvalTier: "TIER_1_WRITE",
    supportsIdempotency: true,
    defaultTimeoutMs: 8000,
    affectedEntityType: "HABIT_LOG",
    keywords: ["log habit", "habit check-in", "completed habit", "streak", "mark habit"],
    inputSchema: LogHabitToolInputSchema,
  },
  {
    name: "searchNotes",
    domain: "NOTES",
    description:
      "Search the user's personal notes using semantic RAG similarity and keyword matching, optionally filtered by folder or tags. Safe read-only operation.",
    approvalTier: "TIER_0_READ",
    supportsIdempotency: false,
    defaultTimeoutMs: 6000,
    affectedEntityType: "NOTE",
    keywords: ["search notes", "find note", "notes", "knowledge", "what did i write", "remember"],
    inputSchema: SearchNotesToolInputSchema,
  },
];

export type ToolValidationOutcome<T = unknown> =
  | { valid: true; data: T }
  | {
      valid: false;
      errorCode: "UNKNOWN_TOOL" | "VALIDATION_ERROR";
      message: string;
      issues: Array<{ path: string; message: string }>;
    };

export class LifeOsToolRegistry {
  private readonly toolsByName = new Map<string, LifeOsToolDefinition>();

  constructor(definitions: readonly LifeOsToolDefinition[] = TOOL_DEFINITIONS) {
    for (const def of definitions) {
      if (this.toolsByName.has(def.name)) {
        throw new Error(`Duplicate tool registration attempted for '${def.name}'`);
      }
      this.toolsByName.set(def.name, def);
    }
  }

  listTools(): LifeOsToolDefinition[] {
    return [...this.toolsByName.values()];
  }

  getTool(name: string): LifeOsToolDefinition | undefined {
    return this.toolsByName.get(name);
  }

  isReadOnlyTool(name: string): boolean {
    const def = this.toolsByName.get(name);
    return def?.approvalTier === "TIER_0_READ";
  }

  selectToolsForQuery(query: string, options: ToolSelectionOptions = {}): LifeOsToolDefinition[] {
    const allowedDomainSet =
      options.allowedDomains && options.allowedDomains.length > 0
        ? new Set<ToolDomain>(options.allowedDomains)
        : null;
    const maxTools = Math.max(
      1,
      Math.min(options.maxTools ?? this.toolsByName.size, this.toolsByName.size),
    );
    const lowerQuery = query.toLowerCase();

    const eligible = this.listTools().filter((tool) => {
      if (allowedDomainSet && !allowedDomainSet.has(tool.domain)) return false;
      if (options.readOnlyOnly && tool.approvalTier !== "TIER_0_READ") return false;
      return true;
    });

    if (eligible.length <= maxTools) {
      return eligible;
    }

    const scored = eligible.map((tool) => {
      let score = CORE_READ_TOOLS.includes(tool.name) ? 1 : 0;
      const domainTerms = DOMAIN_HINTS[tool.domain] ?? [];
      for (const term of domainTerms) {
        if (lowerQuery.includes(term)) score += 3;
      }
      for (const kw of tool.keywords) {
        if (lowerQuery.includes(kw)) score += 6;
      }
      if (tool.approvalTier === "TIER_0_READ") score += 0.5;
      return { tool, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, maxTools).map((entry) => entry.tool);
  }

  toGeminiDeclarations(tools: readonly LifeOsToolDefinition[]): AiToolDeclaration[] {
    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: zodToGeminiParametersSchema(tool.inputSchema),
    }));
  }

  validateToolArguments(toolName: string, rawArgs: unknown): ToolValidationOutcome {
    const def = this.toolsByName.get(toolName);
    if (!def) {
      return {
        valid: false,
        errorCode: "UNKNOWN_TOOL",
        message: `Tool '${toolName}' is not registered in LifeOS`,
        issues: [{ path: "toolName", message: "Unknown tool" }],
      };
    }

    const normalizedArgs =
      rawArgs !== null && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : {};
    const parsed = def.inputSchema.safeParse(normalizedArgs);

    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        path: issue.path.length > 0 ? issue.path.join(".") : "input",
        message: issue.message,
      }));
      return {
        valid: false,
        errorCode: "VALIDATION_ERROR",
        message: `Invalid arguments for tool '${toolName}': ${issues
          .map((i) => `${i.path}: ${i.message}`)
          .join("; ")}`,
        issues,
      };
    }

    return {
      valid: true,
      data: parsed.data,
    };
  }
}

export const defaultLifeOsToolRegistry = new LifeOsToolRegistry();
