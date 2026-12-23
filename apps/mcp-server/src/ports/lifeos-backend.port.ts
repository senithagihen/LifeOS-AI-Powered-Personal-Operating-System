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
import type { McpUserAuthContext } from "../security/auth.js";

export class BackendServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "BackendServiceError";
  }
}

export interface LifeOsBackendPort {
  verifyUserToken(token: string): Promise<McpUserAuthContext | null>;
  searchTasks(
    auth: McpUserAuthContext,
    input: McpSearchTasksInput,
  ): Promise<{ items: TaskDto[]; total: number }>;
  getTaskDetails(auth: McpUserAuthContext, taskId: string): Promise<TaskDto | null>;
  searchProjects(
    auth: McpUserAuthContext,
    input: McpSearchProjectsInput,
  ): Promise<{ items: ProjectDto[]; total: number }>;
  getProjectDetails(auth: McpUserAuthContext, projectId: string): Promise<ProjectDto | null>;
  getCalendarEvents(
    auth: McpUserAuthContext,
    input: McpGetCalendarEventsInput,
  ): Promise<{ items: CalendarEventDto[]; total: number }>;
  searchNotes(
    auth: McpUserAuthContext,
    input: McpSearchNotesInput,
  ): Promise<{ items: NoteDto[]; total: number }>;
  getNoteDetails(auth: McpUserAuthContext, noteId: string): Promise<NoteDto | null>;
  getGoalProgress(
    auth: McpUserAuthContext,
    input: McpGetGoalProgressInput,
  ): Promise<{ items: GoalDto[]; total: number }>;
}
