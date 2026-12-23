import {
  CreateHabitSchema,
  HabitDtoSchema,
  HabitIdParamsSchema,
  HabitLogDtoSchema,
  HabitLogParamsSchema,
  ListHabitLogsQuerySchema,
  ListHabitsQuerySchema,
  UpdateHabitSchema,
  UpsertHabitLogSchema,
} from "@lifeos/shared";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerHabitsOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("Habit", HabitDtoSchema);
  registry.registerSchema("HabitLog", HabitLogDtoSchema);

  registry.registerEndpoint({
    method: "get",
    path: "/habits",
    tags: ["Habits"],
    summary: "List authenticated user's habits with streak statistics",
    querySchema: ListHabitsQuerySchema,
    responses: { 200: { description: "Paginated habits" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/habits",
    tags: ["Habits"],
    summary: "Create a habit",
    bodySchema: CreateHabitSchema,
    responses: { 201: { description: "Habit created", schema: HabitDtoSchema } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/habits/:habitId",
    tags: ["Habits"],
    summary: "Get habit by ID with streak statistics",
    paramsSchema: HabitIdParamsSchema,
    responses: { 200: { description: "Habit details", schema: HabitDtoSchema } },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/habits/:habitId",
    tags: ["Habits"],
    summary: "Update a habit",
    paramsSchema: HabitIdParamsSchema,
    bodySchema: UpdateHabitSchema,
    responses: { 200: { description: "Habit updated", schema: HabitDtoSchema } },
  });

  registry.registerEndpoint({
    method: "delete",
    path: "/habits/:habitId",
    tags: ["Habits"],
    summary: "Soft-delete a habit",
    paramsSchema: HabitIdParamsSchema,
    responses: { 204: { description: "Habit deleted" } },
  });

  registry.registerEndpoint({
    method: "put",
    path: "/habits/:habitId/logs/:localDate",
    tags: ["Habits"],
    summary: "Idempotently log or backfill a habit check-in for a localDate",
    paramsSchema: HabitLogParamsSchema,
    bodySchema: UpsertHabitLogSchema,
    responses: { 200: { description: "Habit log saved", schema: HabitLogDtoSchema } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/habits/:habitId/logs",
    tags: ["Habits"],
    summary: "List habit logs for consistency grids",
    paramsSchema: HabitIdParamsSchema,
    querySchema: ListHabitLogsQuerySchema,
    responses: { 200: { description: "Habit logs list" } },
  });
}
