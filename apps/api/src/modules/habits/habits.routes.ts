import {
  CreateHabitSchema,
  HabitIdParamsSchema,
  HabitLogParamsSchema,
  ListHabitLogsQuerySchema,
  ListHabitsQuerySchema,
  UpdateHabitSchema,
  UpsertHabitLogSchema,
} from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { HabitsController } from "./habits.controller.js";

export function createHabitsRouter(
  controller: HabitsController,
  requireAuth: RequestHandler[],
): Router {
  const router = Router();

  router.use(...requireAuth);

  router.get("/", validateRequest({ query: ListHabitsQuerySchema }), controller.list);
  router.post("/", validateRequest({ body: CreateHabitSchema }), controller.create);
  router.get("/:habitId", validateRequest({ params: HabitIdParamsSchema }), controller.getById);
  router.patch(
    "/:habitId",
    validateRequest({ params: HabitIdParamsSchema, body: UpdateHabitSchema }),
    controller.update,
  );
  router.delete("/:habitId", validateRequest({ params: HabitIdParamsSchema }), controller.delete);
  router.put(
    "/:habitId/logs/:localDate",
    validateRequest({ params: HabitLogParamsSchema, body: UpsertHabitLogSchema }),
    controller.upsertLog,
  );
  router.get(
    "/:habitId/logs",
    validateRequest({ params: HabitIdParamsSchema, query: ListHabitLogsQuerySchema }),
    controller.listLogs,
  );

  return router;
}
