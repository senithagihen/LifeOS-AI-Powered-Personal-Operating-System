import type {
  BulkUpdateTasksInput,
  CreateTaskInput,
  ListTasksQuery,
  TaskDto,
  UpdateTaskInput,
} from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { NotFoundError, ValidationError } from "../../utils/errors.js";
import type { TaskListResult, TaskRepositoryPort } from "./tasks.repository.js";

export class TasksService {
  constructor(private readonly taskRepo: TaskRepositoryPort) {}

  async createTask(actor: AuthenticatedUserContext, input: CreateTaskInput): Promise<TaskDto> {
    let resolvedProjectId = input.projectId ?? null;

    if (input.parentTaskId) {
      const parent = await this.taskRepo.findParentForUser(input.parentTaskId, actor.userId);
      if (!parent) {
        throw new NotFoundError("Parent task not found");
      }
      if (parent.parentTaskId !== null) {
        throw new ValidationError("Subtasks cannot be nested more than 1 level", [
          { path: "parentTaskId", message: "Parent task is already a subtask" },
        ]);
      }
      if (!resolvedProjectId && parent.projectId) {
        resolvedProjectId = parent.projectId;
      }
    }

    if (resolvedProjectId) {
      const hasProjectAccess = await this.taskRepo.verifyProjectWriteAccess(
        resolvedProjectId,
        actor.userId,
      );
      if (!hasProjectAccess) {
        throw new NotFoundError("Project not found");
      }
    }

    return this.taskRepo.create(actor.userId, input, resolvedProjectId);
  }

  async listTasks(actor: AuthenticatedUserContext, query: ListTasksQuery): Promise<TaskListResult> {
    return this.taskRepo.list(actor.userId, actor.timezone, query);
  }

  async getTaskById(actor: AuthenticatedUserContext, taskId: string): Promise<TaskDto> {
    const task = await this.taskRepo.findByIdForUser(taskId, actor.userId);
    if (!task) {
      throw new NotFoundError("Task not found");
    }
    return task;
  }

  async updateTask(
    actor: AuthenticatedUserContext,
    taskId: string,
    input: UpdateTaskInput,
  ): Promise<TaskDto> {
    const existing = await this.taskRepo.findExistingForUser(taskId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Task not found");
    }

    if (input.projectId) {
      const hasProjectAccess = await this.taskRepo.verifyProjectWriteAccess(
        input.projectId,
        actor.userId,
      );
      if (!hasProjectAccess) {
        throw new NotFoundError("Project not found");
      }
    }

    let completedAtUpdate: Date | null | undefined = undefined;
    if (input.status !== undefined) {
      if (input.status === "DONE" && existing.status !== "DONE") {
        completedAtUpdate = new Date();
      } else if (input.status !== "DONE" && existing.status === "DONE") {
        completedAtUpdate = null;
      }
    }

    return this.taskRepo.update(taskId, actor.userId, input, completedAtUpdate);
  }

  async bulkUpdateTasks(
    actor: AuthenticatedUserContext,
    input: BulkUpdateTasksInput,
  ): Promise<{ updatedCount: number }> {
    if (input.projectId) {
      const hasProjectAccess = await this.taskRepo.verifyProjectWriteAccess(
        input.projectId,
        actor.userId,
      );
      if (!hasProjectAccess) {
        throw new NotFoundError("Project not found");
      }
    }

    const result = await this.taskRepo.bulkUpdateForUser(actor.userId, input);
    if (result.updatedCount < 0) {
      throw new NotFoundError("One or more tasks were not found");
    }
    return result;
  }

  async deleteTask(actor: AuthenticatedUserContext, taskId: string): Promise<void> {
    const existing = await this.taskRepo.findExistingForUser(taskId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Task not found");
    }
    await this.taskRepo.softDeleteWithSubtasksAndUnlink(taskId, actor.userId);
  }
}
