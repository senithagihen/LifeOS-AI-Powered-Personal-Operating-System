import {
  CreateProjectMilestoneSchema,
  CreateProjectSchema,
  DeleteProjectQuerySchema,
  ListProjectsQuerySchema,
  ProjectIdParamsSchema,
  ProjectMilestoneParamsSchema,
  UpdateProjectMilestoneSchema,
  UpdateProjectSchema,
} from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { ProjectsController } from "./projects.controller.js";

export function createProjectsRouter(
  controller: ProjectsController,
  requireAuth: RequestHandler[],
): Router {
  const router = Router();

  router.use(...requireAuth);

  router.get("/", validateRequest({ query: ListProjectsQuerySchema }), controller.list);
  router.post("/", validateRequest({ body: CreateProjectSchema }), controller.create);
  router.get("/:projectId", validateRequest({ params: ProjectIdParamsSchema }), controller.getById);
  router.patch(
    "/:projectId",
    validateRequest({ params: ProjectIdParamsSchema, body: UpdateProjectSchema }),
    controller.update,
  );
  router.post(
    "/:projectId/archive",
    validateRequest({ params: ProjectIdParamsSchema }),
    controller.archive,
  );
  router.delete(
    "/:projectId",
    validateRequest({ params: ProjectIdParamsSchema, query: DeleteProjectQuerySchema }),
    controller.delete,
  );

  router.post(
    "/:projectId/milestones",
    validateRequest({ params: ProjectIdParamsSchema, body: CreateProjectMilestoneSchema }),
    controller.createMilestone,
  );
  router.patch(
    "/:projectId/milestones/:milestoneId",
    validateRequest({ params: ProjectMilestoneParamsSchema, body: UpdateProjectMilestoneSchema }),
    controller.updateMilestone,
  );
  router.delete(
    "/:projectId/milestones/:milestoneId",
    validateRequest({ params: ProjectMilestoneParamsSchema }),
    controller.deleteMilestone,
  );

  return router;
}
