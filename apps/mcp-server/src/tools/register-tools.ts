import {
  McpGetCalendarEventsInputSchema,
  McpGetGoalProgressInputSchema,
  McpGetTaskDetailsInputSchema,
  McpSearchNotesInputSchema,
  McpSearchProjectsInputSchema,
  McpSearchTasksInputSchema,
} from "@lifeos/shared";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ErrorCode, McpError, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { McpLoggerPort } from "../logging/mcp-logger.js";
import { BackendServiceError, type LifeOsBackendPort } from "../ports/lifeos-backend.port.js";
import {
  extractAuthContextFromExtra,
  isProjectApprovedForUser,
  requireScope,
  type McpUserAuthContext,
} from "../security/auth.js";
import {
  sanitizeCalendarEvent,
  sanitizeGoalProgress,
  sanitizeNoteExcerpt,
  sanitizeProjectSummary,
  sanitizeTaskDetails,
  sanitizeTaskSummary,
} from "../security/sanitizer.js";

function toToolErrorResult(toolName: string, error: unknown): CallToolResult {
  if (error instanceof McpError) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({
            error: {
              code: error.code === ErrorCode.InvalidRequest ? "UNAUTHORIZED" : "MCP_ERROR",
              toolName,
              message: error.message,
            },
          }),
        },
      ],
    };
  }

  if (error instanceof BackendServiceError) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({
            error: {
              code: error.code,
              statusCode: error.statusCode,
              toolName,
              message: error.message,
            },
          }),
        },
      ],
    };
  }

  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify({
          error: {
            code: "INTERNAL_ERROR",
            toolName,
            message: `Tool '${toolName}' failed unexpectedly`,
          },
        }),
      },
    ],
  };
}

export function registerLifeOsTools(params: {
  server: McpServer;
  backend: LifeOsBackendPort;
  logger: McpLoggerPort;
  fallbackAuth?: McpUserAuthContext | null;
}): void {
  const { server, backend, logger, fallbackAuth } = params;

  const withAuthorizedTool = <TInput>(
    toolName: string,
    handler: (
      auth: McpUserAuthContext,
      args: TInput,
    ) => Promise<{ count?: number; payload: unknown }>,
  ) => {
    return async (
      args: TInput,
      extra: {
        authInfo?: import("@modelcontextprotocol/sdk/server/auth/types.js").AuthInfo;
        sessionId?: string;
      },
    ): Promise<CallToolResult> => {
      const startedAt = Date.now();
      let auth: McpUserAuthContext | undefined;
      try {
        auth = extractAuthContextFromExtra(extra, fallbackAuth);
        requireScope(auth, "mcp:read");

        const result = await handler(auth, args);
        const durationMs = Math.max(0, Date.now() - startedAt);
        logger.info(
          {
            event: "mcp.tool.executed",
            userId: auth.userId,
            sessionId: extra.sessionId,
            toolName,
            status: "ok",
            resultCount: result.count,
            durationMs,
          },
          "MCP tool executed",
        );

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result.payload, null, 2),
            },
          ],
        };
      } catch (error) {
        const durationMs = Math.max(0, Date.now() - startedAt);
        const isDenied = error instanceof McpError;
        logger.warn(
          {
            event: "mcp.tool.failed",
            userId: auth?.userId,
            sessionId: extra.sessionId,
            toolName,
            status: isDenied ? "denied" : "error",
            errorCode:
              error instanceof BackendServiceError
                ? error.code
                : isDenied
                  ? "UNAUTHORIZED"
                  : "TOOL_ERROR",
            durationMs,
          },
          "MCP tool failed",
        );
        return toToolErrorResult(toolName, error);
      }
    };
  };

  server.registerTool(
    "search_tasks",
    {
      title: "Search LifeOS Tasks",
      description:
        "Search and filter the authenticated user's personal tasks by query, view, status, priority, projectId, or overdue flag. Read-only.",
      inputSchema: McpSearchTasksInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withAuthorizedTool("search_tasks", async (auth, input) => {
      if (input.projectId && !isProjectApprovedForUser(auth, input.projectId)) {
        throw new McpError(
          ErrorCode.InvalidRequest,
          "Forbidden: projectId is not in the approved project scope for this MCP client",
        );
      }
      const res = await backend.searchTasks(auth, input);
      const visible = res.items.filter(
        (t) => !t.projectId || isProjectApprovedForUser(auth, t.projectId),
      );
      return {
        count: visible.length,
        payload: {
          total: visible.length,
          tasks: visible.map(sanitizeTaskSummary),
        },
      };
    }),
  );

  server.registerTool(
    "get_task_details",
    {
      title: "Get LifeOS Task Details",
      description:
        "Retrieve full details, metadata, and sanitized notes for a single user-owned task by taskId.",
      inputSchema: McpGetTaskDetailsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withAuthorizedTool("get_task_details", async (auth, input) => {
      const task = await backend.getTaskDetails(auth, input.taskId);
      if (!task) {
        throw new BackendServiceError(404, "TASK_NOT_FOUND", "Task not found or inaccessible");
      }
      if (task.projectId && !isProjectApprovedForUser(auth, task.projectId)) {
        throw new McpError(
          ErrorCode.InvalidRequest,
          "Forbidden: parent project is outside the approved MCP project scope",
        );
      }
      return {
        count: 1,
        payload: { task: sanitizeTaskDetails(task) },
      };
    }),
  );

  server.registerTool(
    "search_projects",
    {
      title: "Search LifeOS Projects",
      description:
        "Search projects owned by or approved for the authenticated user, returning progress, milestones, and target dates. Read-only.",
      inputSchema: McpSearchProjectsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withAuthorizedTool("search_projects", async (auth, input) => {
      const res = await backend.searchProjects(auth, input);
      const approved = res.items.filter((p) => isProjectApprovedForUser(auth, p.id));
      return {
        count: approved.length,
        payload: {
          total: approved.length,
          projects: approved.map(sanitizeProjectSummary),
        },
      };
    }),
  );

  server.registerTool(
    "get_calendar_events",
    {
      title: "Retrieve LifeOS Calendar Events",
      description:
        "Retrieve the authenticated user's scheduled calendar events and focus blocks within a time range. Read-only.",
      inputSchema: McpGetCalendarEventsInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withAuthorizedTool("get_calendar_events", async (auth, input) => {
      const res = await backend.getCalendarEvents(auth, input);
      return {
        count: res.items.length,
        payload: {
          total: res.total,
          timezone: auth.timezone,
          events: res.items.map(sanitizeCalendarEvent),
        },
      };
    }),
  );

  server.registerTool(
    "search_notes",
    {
      title: "Search Personal Notes",
      description:
        "Search the authenticated user's personal notes by keyword, folder, or tag and return bounded, secret-redacted excerpts. Read-only.",
      inputSchema: McpSearchNotesInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withAuthorizedTool("search_notes", async (auth, input) => {
      const res = await backend.searchNotes(auth, input);
      return {
        count: res.items.length,
        payload: {
          total: res.total,
          notes: res.items.map(sanitizeNoteExcerpt),
        },
      };
    }),
  );

  server.registerTool(
    "get_goal_progress",
    {
      title: "Retrieve Goal Progress",
      description:
        "Retrieve progress metrics, confidence status, and target dates for the authenticated user's goals. Read-only.",
      inputSchema: McpGetGoalProgressInputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withAuthorizedTool("get_goal_progress", async (auth, input) => {
      const res = await backend.getGoalProgress(auth, input);
      return {
        count: res.items.length,
        payload: {
          total: res.total,
          goals: res.items.map(sanitizeGoalProgress),
        },
      };
    }),
  );
}
