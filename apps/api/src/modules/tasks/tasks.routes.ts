import {
  BulkUpdateTasksSchema,
  CreateTaskSchema,
  ListTasksQuerySchema,
  TaskIdParamsSchema,
  UpdateTaskSchema,
} from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { TasksController } from "./tasks.controller.js";

export function createTasksRouter(
  controller: TasksController,
  requireAuth: RequestHandler[],
): Router {
  const router = Router();

  router.use(...requireAuth);

  router.get("/", validateRequest({ query: ListTasksQuerySchema }), controller.list);
  router.post("/", validateRequest({ body: CreateTaskSchema }), controller.create);
  router.patch("/bulk", validateRequest({ body: BulkUpdateTasksSchema }), controller.bulkUpdate);
  router.get("/:taskId", validateRequest({ params: TaskIdParamsSchema }), controller.getById);
  router.patch(
    "/:taskId",
    validateRequest({ params: TaskIdParamsSchema, body: UpdateTaskSchema }),
    controller.update,
  );
  router.delete("/:taskId", validateRequest({ params: TaskIdParamsSchema }), controller.delete);

  return router;
}
