import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { CalendarEventDto, GoalDto, NoteDto, ProjectDto, TaskDto } from "@lifeos/shared";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import {
  createAuthenticatedMcpHttpServer,
  createLifeOsMcpServer,
  HttpLifeOsBackendClient,
  type LifeOsBackendPort,
  type McpLoggerPort,
  type McpLogMetadata,
  type McpUserAuthContext,
} from "../index.js";

function readToolText(result: unknown): string {
  if (!result || typeof result !== "object" || !("content" in result)) return "";
  const content = (result as { content?: unknown }).content;
  const arr = Array.isArray(content) ? content : [];
  const first = arr[0] as { text?: string } | undefined;
  return first?.text ?? "";
}

const USER_A: McpUserAuthContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  token: "tok-user-a",
  scopes: ["mcp:read"],
  timezone: "America/New_York",
};

const USER_B: McpUserAuthContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  token: "tok-user-b",
  scopes: ["mcp:read"],
  timezone: "UTC",
};

function createTestBackend(): {
  backend: LifeOsBackendPort;
  approvedProjectId: string;
  unapprovedProjectId: string;
  userATaskId: string;
  userBTaskId: string;
  userANoteId: string;
  userAArchivedNoteId: string;
} {
  const now = "2026-12-23T08:00:00.000Z";
  const approvedProjectId = "aaaa1111-1111-4111-8111-111111111111";
  const unapprovedProjectId = "aaaa2222-2222-4222-8222-222222222222";
  const userBProjectId = "bbbb1111-1111-4111-8111-111111111111";
  const userATaskId = "1111aaaa-1111-4111-8111-111111111111";
  const userBTaskId = "2222bbbb-2222-4222-8222-222222222222";
  const userANoteId = "3333cccc-3333-4333-8333-333333333333";
  const userAArchivedNoteId = "4444dddd-4444-4444-8444-444444444444";

  const projects: ProjectDto[] = [
    {
      id: approvedProjectId,
      userId: USER_A.userId,
      goalId: null,
      title: "LifeOS MCP Launch",
      description: "Approved public-facing MCP server project",
      status: "ACTIVE",
      targetStartDate: "2026-12-01",
      targetEndDate: "2026-12-31",
      colorHex: "#2563EB",
      icon: "rocket",
      archivedAt: null,
      progress: {
        totalTasks: 2,
        completedTasks: 1,
        totalMilestones: 1,
        completedMilestones: 0,
        percentage: 50,
      },
      milestones: [
        {
          id: randomUUID(),
          projectId: approvedProjectId,
          title: "Complete STDIO + HTTP transports",
          dueDate: "2026-12-28",
          isCompleted: false,
          completedAt: null,
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: unapprovedProjectId,
      userId: USER_A.userId,
      goalId: null,
      title: "Private Tax Planning",
      description: "Restricted project",
      status: "ACTIVE",
      targetStartDate: null,
      targetEndDate: null,
      colorHex: null,
      icon: null,
      archivedAt: null,
      progress: {
        totalTasks: 1,
        completedTasks: 0,
        totalMilestones: 0,
        completedMilestones: 0,
        percentage: 0,
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: userBProjectId,
      userId: USER_B.userId,
      goalId: null,
      title: "USER_B_SECRET_PROJECT",
      description: null,
      status: "ACTIVE",
      targetStartDate: null,
      targetEndDate: null,
      colorHex: null,
      icon: null,
      archivedAt: null,
      progress: {
        totalTasks: 0,
        completedTasks: 0,
        totalMilestones: 0,
        completedMilestones: 0,
        percentage: 0,
      },
      createdAt: now,
      updatedAt: now,
    },
  ];

  const tasks: TaskDto[] = [
    {
      id: userATaskId,
      userId: USER_A.userId,
      projectId: approvedProjectId,
      parentTaskId: null,
      title: "Implement MCP capabilities resource",
      description: "Avoid logging sk_live_should_never_leak in outputs",
      status: "IN_PROGRESS",
      priority: "HIGH",
      dueAt: "2026-12-25T17:00:00.000Z",
      scheduledDate: "2026-12-24",
      estimatedMinutes: 60,
      completedAt: null,
      tags: ["mcp", "security"],
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: randomUUID(),
      userId: USER_A.userId,
      projectId: unapprovedProjectId,
      parentTaskId: null,
      title: "Confidential filing task",
      description: null,
      status: "TODO",
      priority: "LOW",
      dueAt: null,
      scheduledDate: null,
      estimatedMinutes: 30,
      completedAt: null,
      tags: ["finance"],
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: userBTaskId,
      userId: USER_B.userId,
      projectId: userBProjectId,
      parentTaskId: null,
      title: "USER_B_PRIVATE_TASK",
      description: null,
      status: "TODO",
      priority: "URGENT",
      dueAt: null,
      scheduledDate: null,
      estimatedMinutes: 45,
      completedAt: null,
      tags: [],
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const events: CalendarEventDto[] = [
    {
      id: randomUUID(),
      userId: USER_A.userId,
      taskId: userATaskId,
      projectId: approvedProjectId,
      habitId: null,
      title: "MCP Security Review",
      description: null,
      startAt: "2026-12-24T14:00:00.000Z",
      endAt: "2026-12-24T15:00:00.000Z",
      isAllDay: false,
      eventType: "MEETING",
      status: "SCHEDULED",
      location: "Meet",
      createdAt: now,
      updatedAt: now,
    },
  ];

  const notes: NoteDto[] = [
    {
      id: userANoteId,
      userId: USER_A.userId,
      title: "Architecture Guidelines",
      contentMarkdown: "SECRET_QUERY_NOTE_CONTENT zero Prisma inside MCP server.",
      folder: "Engineering",
      isPinned: true,
      isArchived: false,
      deletedAt: null,
      tags: [{ id: randomUUID(), name: "architecture", slug: "architecture", colorHex: null }],
      links: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: userAArchivedNoteId,
      userId: USER_A.userId,
      title: "Archived Sensitive Note",
      contentMarkdown: "Should not be returned when archived",
      folder: "Archive",
      isPinned: false,
      isArchived: true,
      deletedAt: null,
      tags: [],
      links: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const goals: GoalDto[] = [
    {
      id: randomUUID(),
      userId: USER_A.userId,
      title: "Deliver Production MCP Integration",
      motivation: "Enable secure client discovery",
      category: "CAREER",
      timeframe: "QUARTERLY",
      targetDate: "2026-12-31",
      metricType: "PROJECT_ROLLUP",
      startValue: null,
      targetValue: null,
      currentValue: null,
      unit: null,
      confidence: "ON_TRACK",
      status: "ACTIVE",
      progressPercentage: 65,
      linkedProjectCount: 1,
      linkedHabitCount: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const backend: LifeOsBackendPort = {
    async verifyUserToken(token) {
      if (token === USER_A.token) return USER_A;
      if (token === USER_B.token) return USER_B;
      return null;
    },
    async searchTasks(auth, input) {
      const owned = tasks.filter(
        (t) =>
          t.userId === auth.userId &&
          (!input.query || t.title.toLowerCase().includes(input.query.toLowerCase())) &&
          (!input.projectId || t.projectId === input.projectId),
      );
      return { items: owned.slice(0, input.limit), total: owned.length };
    },
    async getTaskDetails(auth, taskId) {
      return tasks.find((t) => t.id === taskId && t.userId === auth.userId) ?? null;
    },
    async searchProjects(auth, input) {
      const owned = projects.filter(
        (p) =>
          p.userId === auth.userId &&
          (!input.query || p.title.toLowerCase().includes(input.query.toLowerCase())),
      );
      return { items: owned.slice(0, input.limit), total: owned.length };
    },
    async getProjectDetails(auth, projectId) {
      return projects.find((p) => p.id === projectId && p.userId === auth.userId) ?? null;
    },
    async getCalendarEvents(auth, input) {
      const owned = events.filter((e) => e.userId === auth.userId);
      return { items: owned.slice(0, input.limit), total: owned.length };
    },
    async searchNotes(auth, input) {
      const owned = notes.filter(
        (n) =>
          n.userId === auth.userId &&
          (input.includeArchived || !n.isArchived) &&
          (!input.query ||
            n.title.toLowerCase().includes(input.query.toLowerCase()) ||
            n.contentMarkdown.toLowerCase().includes(input.query.toLowerCase())),
      );
      return { items: owned.slice(0, input.limit), total: owned.length };
    },
    async getNoteDetails(auth, noteId) {
      return notes.find((n) => n.id === noteId && n.userId === auth.userId) ?? null;
    },
    async getGoalProgress(auth, input) {
      const owned = goals.filter(
        (g) => g.userId === auth.userId && (!input.status || g.status === input.status),
      );
      return { items: owned.slice(0, input.limit), total: owned.length };
    },
  };

  return {
    backend,
    approvedProjectId,
    unapprovedProjectId,
    userATaskId,
    userBTaskId,
    userANoteId,
    userAArchivedNoteId,
  };
}

describe("LifeOS Dedicated MCP Server (Tools, Resources, Prompts, Security & Transports)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it("discovers tools, resources, and prompts and executes authorized reads with approval scoping and secret redaction", async () => {
    const fx = createTestBackend();
    const recordedLogs: McpLogMetadata[] = [];
    const logger: McpLoggerPort = {
      info: (meta) => recordedLogs.push(meta),
      warn: (meta) => recordedLogs.push(meta),
      error: (meta) => recordedLogs.push(meta),
    };

    const scopedAuth: McpUserAuthContext = {
      ...USER_A,
      approvedProjectIds: [fx.approvedProjectId],
    };

    const server = createLifeOsMcpServer({
      backend: fx.backend,
      logger,
      fallbackAuth: scopedAuth,
    });
    const client = new Client({ name: "test-mcp-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await server.connect(serverTransport);
    await client.connect(clientTransport);
    cleanups.push(async () => {
      await client.close();
      await server.close();
    });

    // 1. Tool discovery (strictly the 6 read-only tools)
    const toolsList = await client.listTools();
    expect(toolsList.tools.map((t) => t.name).sort()).toEqual([
      "get_calendar_events",
      "get_goal_progress",
      "get_task_details",
      "search_notes",
      "search_projects",
      "search_tasks",
    ]);
    for (const t of toolsList.tools) {
      expect(t.annotations?.readOnlyHint).toBe(true);
      expect(t.annotations?.destructiveHint).toBe(false);
    }

    // 2. Execute all 6 tools cleanly
    const searchTasksRes = await client.callTool({
      name: "search_tasks",
      arguments: { limit: 10 },
    });
    expect(searchTasksRes.isError).toBeFalsy();
    const searchTasksJson = JSON.parse(readToolText(searchTasksRes));
    expect(searchTasksJson.tasks).toHaveLength(1);
    expect(searchTasksJson.tasks[0].title).toBe("Implement MCP capabilities resource");
    expect(JSON.stringify(searchTasksJson)).not.toContain("Confidential filing task");
    expect(JSON.stringify(searchTasksJson)).not.toContain("USER_B_PRIVATE_TASK");

    const taskDetailRes = await client.callTool({
      name: "get_task_details",
      arguments: { taskId: fx.userATaskId },
    });
    const taskDetailText = readToolText(taskDetailRes);
    expect(taskDetailText).toContain("[REDACTED]");
    expect(taskDetailText).not.toContain("sk_live_should_never_leak");

    // Cross-user IDOR attempt fails with TASK_NOT_FOUND
    const idorTaskRes = await client.callTool({
      name: "get_task_details",
      arguments: { taskId: fx.userBTaskId },
    });
    expect(idorTaskRes.isError).toBe(true);
    expect(readToolText(idorTaskRes)).toContain("TASK_NOT_FOUND");

    // Unapproved project scope rejected
    const forbiddenProjectSearch = await client.callTool({
      name: "search_tasks",
      arguments: { projectId: fx.unapprovedProjectId },
    });
    expect(forbiddenProjectSearch.isError).toBe(true);

    const searchProjectsRes = await client.callTool({ name: "search_projects", arguments: {} });
    const projectsJson = JSON.parse(readToolText(searchProjectsRes));
    expect(projectsJson.projects).toHaveLength(1);
    expect(projectsJson.projects[0].id).toBe(fx.approvedProjectId);

    const eventsRes = await client.callTool({
      name: "get_calendar_events",
      arguments: { daysAhead: 7 },
    });
    const eventsJson = JSON.parse(readToolText(eventsRes));
    expect(eventsJson.events).toHaveLength(1);

    const notesRes = await client.callTool({
      name: "search_notes",
      arguments: { query: "Prisma" },
    });
    const notesJson = JSON.parse(readToolText(notesRes));
    expect(notesJson.notes).toHaveLength(1);
    expect(notesJson.notes[0].title).toBe("Architecture Guidelines");

    const goalsRes = await client.callTool({ name: "get_goal_progress", arguments: {} });
    const goalsJson = JSON.parse(readToolText(goalsRes));
    expect(goalsJson.goals).toHaveLength(1);
    expect(goalsJson.goals[0].progressPercentage).toBe(65);

    // 3. Resources discovery & reads
    const resList = await client.listResources();
    const resUris = resList.resources.map((r) => r.uri);
    expect(resUris).toContain("lifeos://capabilities");
    expect(resUris).toContain("lifeos://tasks/metadata");
    expect(resUris).toContain(`lifeos://projects/${fx.approvedProjectId}`);
    expect(resUris).not.toContain(`lifeos://projects/${fx.unapprovedProjectId}`);

    const capRead = await client.readResource({ uri: "lifeos://capabilities" });
    expect((capRead.contents[0] as { text: string }).text).toContain("read_only_discovery");

    const taskMetaRead = await client.readResource({ uri: "lifeos://tasks/metadata" });
    expect((taskMetaRead.contents[0] as { text: string }).text).toContain("IN_PROGRESS");

    const projectRead = await client.readResource({
      uri: `lifeos://projects/${fx.approvedProjectId}`,
    });
    expect((projectRead.contents[0] as { text: string }).text).toContain("LifeOS MCP Launch");

    await expect(
      client.readResource({ uri: `lifeos://projects/${fx.unapprovedProjectId}` }),
    ).rejects.toThrow(/Forbidden/);

    const noteRead = await client.readResource({
      uri: `lifeos://knowledge/notes/${fx.userANoteId}`,
    });
    expect((noteRead.contents[0] as { text: string }).text).toContain("Architecture Guidelines");

    await expect(
      client.readResource({ uri: `lifeos://knowledge/notes/${fx.userAArchivedNoteId}` }),
    ).rejects.toThrow(/not found or archived/i);

    // 4. Prompts discovery & retrieval
    const promptsList = await client.listPrompts();
    expect(promptsList.prompts.map((p) => p.name).sort()).toEqual([
      "daily_planning",
      "goal_progress_review",
      "task_prioritization",
      "weekly_review",
    ]);

    const dailyPrompt = await client.getPrompt({
      name: "daily_planning",
      arguments: { targetDate: "2026-12-23", energyLevel: "high" },
    });
    expect(dailyPrompt.messages[0]?.content).toMatchObject({ type: "text" });

    // 5. Privacy audit log verification: zero raw note contents or tokens in structured logs
    const serializedLogs = JSON.stringify(recordedLogs);
    expect(serializedLogs).toContain("mcp.tool.executed");
    expect(serializedLogs).not.toContain("SECRET_QUERY_NOTE_CONTENT");
    expect(serializedLogs).not.toContain(USER_A.token);
  });

  it("fails closed when user authorization is missing on InMemory/STDIO connections", async () => {
    const fx = createTestBackend();
    const server = createLifeOsMcpServer({
      backend: fx.backend,
      fallbackAuth: null,
    });
    const client = new Client({ name: "unauth-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await server.connect(serverTransport);
    await client.connect(clientTransport);
    cleanups.push(async () => {
      await client.close();
      await server.close();
    });

    // Non-PII capabilities remain discoverable
    const capRead = await client.readResource({ uri: "lifeos://capabilities" });
    expect((capRead.contents[0] as { text: string }).text).toContain("lifeos-mcp-server");

    // User-specific tools and resources fail closed
    const toolRes = await client.callTool({ name: "search_tasks", arguments: {} });
    expect(toolRes.isError).toBe(true);
    expect(readToolText(toolRes)).toContain("UNAUTHORIZED");

    await expect(client.readResource({ uri: "lifeos://tasks/metadata" })).rejects.toThrow(
      /Unauthorized/,
    );
  });

  it("enforces Bearer auth, origin checks, and cross-user session isolation on Streamable HTTP transport", async () => {
    const fx = createTestBackend();
    const { httpServer, closeAll } = createAuthenticatedMcpHttpServer({
      backend: fx.backend,
      logger: { info: () => {}, warn: () => {}, error: () => {} },
      allowedOrigins: ["http://localhost:3000"],
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", resolve);
    });
    cleanups.push(closeAll);

    const address = httpServer.address() as AddressInfo;
    const mcpUrl = `http://127.0.0.1:${address.port}/mcp`;
    const healthUrl = `http://127.0.0.1:${address.port}/health`;

    // Health check passes cleanly
    const healthRes = await fetch(healthUrl);
    expect(healthRes.status).toBe(200);

    // Unauthenticated & invalid bearer tokens rejected with 401
    const unauthPost = await fetch(mcpUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
    });
    expect(unauthPost.status).toBe(401);

    const badTokenPost = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer invalid-token",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
    });
    expect(badTokenPost.status).toBe(401);

    // Disallowed origin rejected with 403
    const badOriginPost = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example.com",
        Authorization: `Bearer ${USER_A.token}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
    });
    expect(badOriginPost.status).toBe(403);

    // Authenticated MCP client connects over StreamableHTTPClientTransport & executes user-scoped tool
    const transportA = new StreamableHTTPClientTransport(new URL(mcpUrl), {
      requestInit: {
        headers: { Authorization: `Bearer ${USER_A.token}` },
      },
    });
    const clientA = new Client({ name: "http-client-a", version: "1.0.0" });
    await clientA.connect(transportA);
    cleanups.push(async () => {
      await clientA.close();
      await transportA.close();
    });

    const goalsRes = await clientA.callTool({ name: "get_goal_progress", arguments: {} });
    expect(goalsRes.isError).toBeFalsy();
    expect(readToolText(goalsRes)).toContain("Deliver Production MCP Integration");

    // Cross-user session hijack attempt using User A's mcp-session-id + User B's token must be rejected (403)
    const sessionId = transportA.sessionId!;
    expect(sessionId).toBeTruthy();

    const hijackRes = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${USER_B.token}`,
        "mcp-session-id": sessionId,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/list" }),
    });
    expect(hijackRes.status).toBe(403);
  });

  it("enforces non-empty mcp:read scopes and routes HttpLifeOsBackendClient to /api/v1/calendar-events", async () => {
    const requestedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      requestedUrls.push(url);
      if (url.includes("/users/me")) {
        return new Response(JSON.stringify({ data: { id: USER_A.userId, timezone: "UTC" } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ data: [], meta: { total: 0 } }), { status: 200 });
    };

    const httpClient = new HttpLifeOsBackendClient("http://localhost:4000", 5000, mockFetch);
    await httpClient.verifyUserToken("tok-1");
    await httpClient.getCalendarEvents(USER_A, { daysAhead: 3, limit: 5 });

    expect(requestedUrls.some((u) => u.includes("/api/v1/users/me"))).toBe(true);
    expect(requestedUrls.some((u) => u.includes("/api/v1/calendar-events"))).toBe(true);
    expect(requestedUrls.some((u) => u.includes("/api/v1/calendar/events"))).toBe(false);

    // Fail-closed scope enforcement when verifier returns empty scopes []
    const fx = createTestBackend();
    const zeroScopeAuth: McpUserAuthContext = {
      ...USER_A,
      scopes: [],
    };
    const zeroScopeServer = createLifeOsMcpServer({
      backend: fx.backend,
      fallbackAuth: zeroScopeAuth,
    });
    const client = new Client({ name: "zero-scope-client", version: "1.0.0" });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await zeroScopeServer.connect(st);
    await client.connect(ct);
    cleanups.push(async () => {
      await client.close();
      await zeroScopeServer.close();
    });

    const denied = await client.callTool({ name: "search_tasks", arguments: {} });
    expect(denied.isError).toBe(true);
    expect(readToolText(denied)).toContain("Forbidden");
  });
});
