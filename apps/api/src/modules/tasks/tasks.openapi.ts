import {
  BulkUpdateTasksSchema,
  CreateTaskSchema,
  ListTasksQuerySchema,
  TaskDtoSchema,
  TaskIdParamsSchema,
  UpdateTaskSchema,
} from "@lifeos/shared";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerTasksOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("Task", TaskDtoSchema);

  registry.registerEndpoint({
    method: "get",
    path: "/tasks",
    tags: ["Tasks"],
    summary: "List authenticated user's tasks with view, filtering, sorting, and pagination",
    querySchema: ListTasksQuerySchema,
    responses: { 200: { description: "Paginated task list" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/tasks",
    tags: ["Tasks"],
    summary: "Create a task or 1-level subtask",
    bodySchema: CreateTaskSchema,
    responses: { 201: { description: "Task created", schema: TaskDtoSchema } },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/tasks/bulk",
    tags: ["Tasks"],
    summary: "Bulk update multiple tasks transactionally",
    bodySchema: BulkUpdateTasksSchema,
    responses: { 200: { description: "Bulk update count" } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/tasks/:taskId",
    tags: ["Tasks"],
    summary: "Get task by ID",
    paramsSchema: TaskIdParamsSchema,
    responses: {
      200: { description: "Task details", schema: TaskDtoSchema },
      404: { description: "Task not found" },
    },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/tasks/:taskId",
    tags: ["Tasks"],
    summary: "Update task properties and status",
    paramsSchema: TaskIdParamsSchema,
    bodySchema: UpdateTaskSchema,
    responses: { 200: { description: "Task updated", schema: TaskDtoSchema } },
  });

  registry.registerEndpoint({
    method: "delete",
    path: "/tasks/:taskId",
    tags: ["Tasks"],
    summary: "Soft-delete task, subtasks, and unlink calendar blocks",
    paramsSchema: TaskIdParamsSchema,
    responses: { 204: { description: "Task deleted" } },
  });
}
