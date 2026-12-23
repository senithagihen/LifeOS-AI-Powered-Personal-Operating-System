import {
  CreateGoalCheckInSchema,
  CreateGoalSchema,
  GoalIdParamsSchema,
  ListGoalsQuerySchema,
  UpdateGoalSchema,
} from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { GoalsController } from "./goals.controller.js";

export function createGoalsRouter(
  controller: GoalsController,
  requireAuth: RequestHandler[],
): Router {
  const router = Router();

  router.use(...requireAuth);

  router.get("/", validateRequest({ query: ListGoalsQuerySchema }), controller.list);
  router.post("/", validateRequest({ body: CreateGoalSchema }), controller.create);
  router.get("/:goalId", validateRequest({ params: GoalIdParamsSchema }), controller.getById);
  router.patch(
    "/:goalId",
    validateRequest({ params: GoalIdParamsSchema, body: UpdateGoalSchema }),
    controller.update,
  );
  router.delete("/:goalId", validateRequest({ params: GoalIdParamsSchema }), controller.delete);
  router.post(
    "/:goalId/check-ins",
    validateRequest({ params: GoalIdParamsSchema, body: CreateGoalCheckInSchema }),
    controller.logCheckIn,
  );

  return router;
}
