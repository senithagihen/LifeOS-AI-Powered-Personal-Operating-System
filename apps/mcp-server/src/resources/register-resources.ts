import {
  APP_NAME,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_VIEWS,
  type McpCapabilitiesDto,
} from "@lifeos/shared";
import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import type { McpLoggerPort } from "../logging/mcp-logger.js";
import type { LifeOsBackendPort } from "../ports/lifeos-backend.port.js";
import {
  extractAuthContextFromExtra,
  isProjectApprovedForUser,
  requireScope,
  type McpUserAuthContext,
} from "../security/auth.js";
import { redactSensitivePatterns, sanitizeProjectSummary } from "../security/sanitizer.js";

const CAPABILITIES_SNAPSHOT: McpCapabilitiesDto = {
  serverName: `${APP_NAME.toLowerCase()}-mcp-server`,
  version: "0.1.0",
  protocol: "Model Context Protocol",
  accessModel: {
    mode: "read_only_discovery",
    databaseAccess: "none_direct",
    mutationsRequireApproval: true,
  },
  tools: [
    { name: "search_tasks", description: "Search and filter owned tasks" },
    { name: "get_task_details", description: "Inspect a single owned task by UUID" },
    { name: "search_projects", description: "List user-approved projects and progress" },
    { name: "get_calendar_events", description: "Retrieve scheduled events in a time window" },
    { name: "search_notes", description: "Search personal notes with bounded excerpts" },
    { name: "get_goal_progress", description: "Retrieve goal progress percentages and confidence" },
  ],
  resources: [
    {
      uri: "lifeos://capabilities",
      description: "Application capability descriptions and security policy",
    },
    {
      uri: "lifeos://tasks/metadata",
      description: "Authorized task statuses, priorities, views, and user tag taxonomy",
    },
    {
      uri: "lifeos://projects/{projectId}",
      description: "User-approved project overview and milestones",
    },
    {
      uri: "lifeos://knowledge/notes/{noteId}",
      description: "Non-archived user-owned personal knowledge note",
    },
  ],
  prompts: [
    { name: "daily_planning", description: "Daily planning workflow prompt" },
    { name: "weekly_review", description: "Weekly retrospective review prompt" },
    { name: "task_prioritization", description: "Task prioritization workflow prompt" },
    { name: "goal_progress_review", description: "Goal progress check-in prompt" },
  ],
};

export function registerLifeOsResources(params: {
  server: McpServer;
  backend: LifeOsBackendPort;
  logger: McpLoggerPort;
  fallbackAuth?: McpUserAuthContext | null;
}): void {
  const { server, backend, logger, fallbackAuth } = params;

  // 1. Application capability descriptions (non-PII static specification)
  server.registerResource(
    "application-capabilities",
    "lifeos://capabilities",
    {
      title: "LifeOS MCP Capabilities & Security Policy",
      description:
        "Describes available LifeOS MCP tools, resources, prompts, and zero-trust approval rules.",
      mimeType: "application/json",
    },
    async (uri, extra) => {
      logger.info(
        {
          event: "mcp.resource.read",
          sessionId: extra.sessionId,
          resourceUri: uri.toString(),
          status: "ok",
        },
        "Read application capabilities resource",
      );
      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: "application/json",
            text: JSON.stringify(CAPABILITIES_SNAPSHOT, null, 2),
          },
        ],
      };
    },
  );

  // 2. Available task metadata (requires authorization; exposes user's active tags/counts + enums without note leaks)
  server.registerResource(
    "available-task-metadata",
    "lifeos://tasks/metadata",
    {
      title: "Available Task Metadata",
      description:
        "Authenticated user task schema enums, views, active tag taxonomy, and open status breakdown.",
      mimeType: "application/json",
    },
    async (uri, extra) => {
      const auth = extractAuthContextFromExtra(extra, fallbackAuth);
      requireScope(auth, "mcp:read");

      const tasksRes = await backend.searchTasks(auth, { view: "all", limit: 25 });
      const tagSet = new Set<string>();
      const countsByStatus: Record<string, number> = {
        TODO: 0,
        IN_PROGRESS: 0,
        DONE: 0,
        CANCELLED: 0,
      };
      for (const task of tasksRes.items) {
        countsByStatus[task.status] = (countsByStatus[task.status] ?? 0) + 1;
        for (const tag of task.tags) {
          tagSet.add(tag);
        }
      }

      logger.info(
        {
          event: "mcp.resource.read",
          userId: auth.userId,
          sessionId: extra.sessionId,
          resourceUri: uri.toString(),
          status: "ok",
        },
        "Read task metadata resource",
      );

      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: "application/json",
            text: JSON.stringify(
              {
                statuses: TASK_STATUSES,
                priorities: TASK_PRIORITIES,
                views: TASK_VIEWS,
                userTimezone: auth.timezone,
                totalIndexedTasks: tasksRes.total,
                countsByStatus,
                knownTags: [...tagSet].sort(),
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // 3. User-approved project information
  server.registerResource(
    "user-approved-project",
    new ResourceTemplate("lifeos://projects/{projectId}", {
      list: async (extra) => {
        try {
          const auth = extractAuthContextFromExtra(extra, fallbackAuth);
          requireScope(auth, "mcp:read");
          const res = await backend.searchProjects(auth, { includeArchived: false, limit: 25 });
          const approved = res.items.filter((p) => isProjectApprovedForUser(auth, p.id));
          return {
            resources: approved.map((p) => ({
              uri: `lifeos://projects/${p.id}`,
              name: `project-${p.id}`,
              title: redactSensitivePatterns(p.title),
              description: `Project (${p.status}) — ${p.progress.percentage}% complete`,
              mimeType: "application/json",
            })),
          };
        } catch {
          return { resources: [] };
        }
      },
    }),
    {
      title: "User-Approved Project Information",
      description: "Read-only project progress, milestones, and target timeline.",
      mimeType: "application/json",
    },
    async (uri, variables, extra) => {
      const auth = extractAuthContextFromExtra(extra, fallbackAuth);
      requireScope(auth, "mcp:read");

      const projectId = String(variables.projectId ?? "").trim();
      if (!projectId) {
        throw new McpError(ErrorCode.InvalidParams, "Missing projectId parameter");
      }
      if (!isProjectApprovedForUser(auth, projectId)) {
        logger.warn(
          {
            event: "mcp.resource.denied",
            userId: auth.userId,
            sessionId: extra.sessionId,
            resourceUri: uri.toString(),
            status: "denied",
          },
          "Blocked unapproved project resource read",
        );
        throw new McpError(
          ErrorCode.InvalidRequest,
          "Forbidden: project is not approved for MCP access",
        );
      }

      const project = await backend.getProjectDetails(auth, projectId);
      if (!project || project.status === "ARCHIVED") {
        throw new McpError(ErrorCode.InvalidParams, "Project not found or archived");
      }

      logger.info(
        {
          event: "mcp.resource.read",
          userId: auth.userId,
          sessionId: extra.sessionId,
          resourceUri: uri.toString(),
          status: "ok",
        },
        "Read approved project resource",
      );

      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: "application/json",
            text: JSON.stringify(sanitizeProjectSummary(project), null, 2),
          },
        ],
      };
    },
  );

  // 4. Relevant knowledge resources (non-archived personal notes, privacy redacted)
  server.registerResource(
    "knowledge-note",
    new ResourceTemplate("lifeos://knowledge/notes/{noteId}", {
      list: async (extra) => {
        try {
          const auth = extractAuthContextFromExtra(extra, fallbackAuth);
          requireScope(auth, "mcp:read");
          const res = await backend.searchNotes(auth, { includeArchived: false, limit: 15 });
          return {
            resources: res.items.map((n) => ({
              uri: `lifeos://knowledge/notes/${n.id}`,
              name: `note-${n.id}`,
              title: redactSensitivePatterns(n.title),
              description: n.folder ? `Folder: ${n.folder}` : "Personal knowledge note",
              mimeType: "text/markdown",
            })),
          };
        } catch {
          return { resources: [] };
        }
      },
    }),
    {
      title: "Personal Knowledge Resource",
      description: "Non-archived user-owned Markdown knowledge note.",
      mimeType: "text/markdown",
    },
    async (uri, variables, extra) => {
      const auth = extractAuthContextFromExtra(extra, fallbackAuth);
      requireScope(auth, "mcp:read");

      const noteId = String(variables.noteId ?? "").trim();
      if (!noteId) {
        throw new McpError(ErrorCode.InvalidParams, "Missing noteId parameter");
      }

      const note = await backend.getNoteDetails(auth, noteId);
      if (!note || note.isArchived) {
        throw new McpError(ErrorCode.InvalidParams, "Knowledge resource not found or archived");
      }

      logger.info(
        {
          event: "mcp.resource.read",
          userId: auth.userId,
          sessionId: extra.sessionId,
          resourceUri: uri.toString(),
          status: "ok",
        },
        "Read knowledge note resource",
      );

      const safeMarkdown = `# ${redactSensitivePatterns(note.title)}\n\n${redactSensitivePatterns(note.contentMarkdown).slice(0, 4000)}`;

      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: "text/markdown",
            text: safeMarkdown,
          },
        ],
      };
    },
  );
}
