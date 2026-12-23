import type {
  CalendarEventDto,
  GoalDto,
  McpGetCalendarEventsInput,
  McpGetGoalProgressInput,
  McpSearchNotesInput,
  McpSearchProjectsInput,
  McpSearchTasksInput,
  NoteDto,
  ProjectDto,
  TaskDto,
} from "@lifeos/shared";
import { BackendServiceError, type LifeOsBackendPort } from "../ports/lifeos-backend.port.js";
import type { McpUserAuthContext } from "../security/auth.js";

interface ApiEnvelope<T> {
  data: T;
  meta?: { total?: number };
  error?: { code?: string; message?: string };
}

export class HttpLifeOsBackendClient implements LifeOsBackendPort {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs: number = 10_000,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async requestJson<T>(
    token: string,
    path: string,
    query?: Record<string, string | number | boolean | undefined>,
  ): Promise<ApiEnvelope<T>> {
    const url = new URL(`${this.baseUrl}/api/v1${path}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined) {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const res = await this.fetchFn(url.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const body = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;
    if (!res.ok) {
      throw new BackendServiceError(
        res.status,
        body.error?.code ?? "BACKEND_ERROR",
        body.error?.message ?? `LifeOS API request failed with status ${res.status}`,
      );
    }

    return body;
  }

  async verifyUserToken(token: string): Promise<McpUserAuthContext | null> {
    if (!token.trim()) return null;
    try {
      const res = await this.requestJson<{ id: string; timezone?: string }>(token, "/users/me");
      if (!res.data?.id) return null;
      return {
        userId: res.data.id,
        token,
        scopes: ["mcp:read"],
        timezone: res.data.timezone ?? "UTC",
      };
    } catch (error) {
      if (
        error instanceof BackendServiceError &&
        (error.statusCode === 401 || error.statusCode === 403)
      ) {
        return null;
      }
      throw error;
    }
  }

  async searchTasks(
    auth: McpUserAuthContext,
    input: McpSearchTasksInput,
  ): Promise<{ items: TaskDto[]; total: number }> {
    const res = await this.requestJson<TaskDto[]>(auth.token, "/tasks", {
      search: input.query,
      view: input.view,
      status: input.status,
      priority: input.priority,
      projectId: input.projectId,
      overdue: input.overdue,
      limit: input.limit,
    });
    return { items: res.data ?? [], total: res.meta?.total ?? res.data?.length ?? 0 };
  }

  async getTaskDetails(auth: McpUserAuthContext, taskId: string): Promise<TaskDto | null> {
    try {
      const res = await this.requestJson<TaskDto>(auth.token, `/tasks/${taskId}`);
      return res.data ?? null;
    } catch (error) {
      if (error instanceof BackendServiceError && error.statusCode === 404) return null;
      throw error;
    }
  }

  async searchProjects(
    auth: McpUserAuthContext,
    input: McpSearchProjectsInput,
  ): Promise<{ items: ProjectDto[]; total: number }> {
    const res = await this.requestJson<ProjectDto[]>(auth.token, "/projects", {
      search: input.query,
      status: input.status,
      goalId: input.goalId,
      includeArchived: input.includeArchived,
      limit: input.limit,
    });
    return { items: res.data ?? [], total: res.meta?.total ?? res.data?.length ?? 0 };
  }

  async getProjectDetails(auth: McpUserAuthContext, projectId: string): Promise<ProjectDto | null> {
    try {
      const res = await this.requestJson<ProjectDto>(auth.token, `/projects/${projectId}`);
      return res.data ?? null;
    } catch (error) {
      if (error instanceof BackendServiceError && error.statusCode === 404) return null;
      throw error;
    }
  }

  async getCalendarEvents(
    auth: McpUserAuthContext,
    input: McpGetCalendarEventsInput,
  ): Promise<{ items: CalendarEventDto[]; total: number }> {
    const startAt = input.startAt ?? new Date().toISOString();
    const endAt =
      input.endAt ??
      new Date(new Date(startAt).getTime() + input.daysAhead * 24 * 60 * 60 * 1000).toISOString();

    const res = await this.requestJson<CalendarEventDto[]>(auth.token, "/calendar-events", {
      startAt,
      endAt,
      eventType: input.eventType,
      limit: input.limit,
    });
    return { items: res.data ?? [], total: res.meta?.total ?? res.data?.length ?? 0 };
  }

  async searchNotes(
    auth: McpUserAuthContext,
    input: McpSearchNotesInput,
  ): Promise<{ items: NoteDto[]; total: number }> {
    const res = await this.requestJson<NoteDto[]>(auth.token, "/notes", {
      search: input.query,
      folder: input.folder,
      tag: input.tag,
      isArchived: input.includeArchived,
      limit: input.limit,
    });
    return { items: res.data ?? [], total: res.meta?.total ?? res.data?.length ?? 0 };
  }

  async getNoteDetails(auth: McpUserAuthContext, noteId: string): Promise<NoteDto | null> {
    try {
      const res = await this.requestJson<NoteDto>(auth.token, `/notes/${noteId}`);
      return res.data ?? null;
    } catch (error) {
      if (error instanceof BackendServiceError && error.statusCode === 404) return null;
      throw error;
    }
  }

  async getGoalProgress(
    auth: McpUserAuthContext,
    input: McpGetGoalProgressInput,
  ): Promise<{ items: GoalDto[]; total: number }> {
    const res = await this.requestJson<GoalDto[]>(auth.token, "/goals", {
      status: input.status,
      category: input.category,
      timeframe: input.timeframe,
      limit: input.limit,
    });
    return { items: res.data ?? [], total: res.meta?.total ?? res.data?.length ?? 0 };
  }
}
