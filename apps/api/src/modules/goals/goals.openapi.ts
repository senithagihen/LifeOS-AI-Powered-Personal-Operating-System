import {
  CreateGoalCheckInSchema,
  CreateGoalSchema,
  GoalCheckInDtoSchema,
  GoalDtoSchema,
  GoalIdParamsSchema,
  ListGoalsQuerySchema,
  UpdateGoalSchema,
} from "@lifeos/shared";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerGoalsOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("Goal", GoalDtoSchema);
  registry.registerSchema("GoalCheckIn", GoalCheckInDtoSchema);

  registry.registerEndpoint({
    method: "get",
    path: "/goals",
    tags: ["Goals"],
    summary: "List authenticated user's goals",
    querySchema: ListGoalsQuerySchema,
    responses: { 200: { description: "Paginated goals" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/goals",
    tags: ["Goals"],
    summary: "Create a personal goal",
    bodySchema: CreateGoalSchema,
    responses: { 201: { description: "Goal created", schema: GoalDtoSchema } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/goals/:goalId",
    tags: ["Goals"],
    summary: "Get goal by ID",
    paramsSchema: GoalIdParamsSchema,
    responses: { 200: { description: "Goal details", schema: GoalDtoSchema } },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/goals/:goalId",
    tags: ["Goals"],
    summary: "Update a goal",
    paramsSchema: GoalIdParamsSchema,
    bodySchema: UpdateGoalSchema,
    responses: { 200: { description: "Goal updated", schema: GoalDtoSchema } },
  });

  registry.registerEndpoint({
    method: "delete",
    path: "/goals/:goalId",
    tags: ["Goals"],
    summary: "Soft-delete a goal",
    paramsSchema: GoalIdParamsSchema,
    responses: { 204: { description: "Goal deleted" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/goals/:goalId/check-ins",
    tags: ["Goals"],
    summary: "Log a goal confidence check-in transactionally",
    paramsSchema: GoalIdParamsSchema,
    bodySchema: CreateGoalCheckInSchema,
    responses: { 201: { description: "Check-in logged", schema: GoalCheckInDtoSchema } },
  });
}
