import {
  CreateProjectMilestoneSchema,
  CreateProjectSchema,
  DeleteProjectQuerySchema,
  ListProjectsQuerySchema,
  ProjectDtoSchema,
  ProjectIdParamsSchema,
  ProjectMilestoneDtoSchema,
  ProjectMilestoneParamsSchema,
  UpdateProjectMilestoneSchema,
  UpdateProjectSchema,
} from "@lifeos/shared";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerProjectsOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("Project", ProjectDtoSchema);
  registry.registerSchema("ProjectMilestone", ProjectMilestoneDtoSchema);

  registry.registerEndpoint({
    method: "get",
    path: "/projects",
    tags: ["Projects"],
    summary: "List authenticated user's projects",
    querySchema: ListProjectsQuerySchema,
    responses: { 200: { description: "Paginated project list" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/projects",
    tags: ["Projects"],
    summary: "Create a project and assign creator as OWNER",
    bodySchema: CreateProjectSchema,
    responses: { 201: { description: "Project created", schema: ProjectDtoSchema } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/projects/:projectId",
    tags: ["Projects"],
    summary: "Get project by ID",
    paramsSchema: ProjectIdParamsSchema,
    responses: {
      200: { description: "Project details", schema: ProjectDtoSchema },
      404: { description: "Project not found" },
    },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/projects/:projectId",
    tags: ["Projects"],
    summary: "Update a project",
    paramsSchema: ProjectIdParamsSchema,
    bodySchema: UpdateProjectSchema,
    responses: { 200: { description: "Project updated", schema: ProjectDtoSchema } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/projects/:projectId/archive",
    tags: ["Projects"],
    summary: "Archive a project",
    paramsSchema: ProjectIdParamsSchema,
    responses: { 200: { description: "Project archived", schema: ProjectDtoSchema } },
  });

  registry.registerEndpoint({
    method: "delete",
    path: "/projects/:projectId",
    tags: ["Projects"],
    summary: "Soft-delete a project with task disposition",
    paramsSchema: ProjectIdParamsSchema,
    querySchema: DeleteProjectQuerySchema,
    responses: { 204: { description: "Project deleted" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/projects/:projectId/milestones",
    tags: ["Projects"],
    summary: "Add a milestone to a project",
    paramsSchema: ProjectIdParamsSchema,
    bodySchema: CreateProjectMilestoneSchema,
    responses: { 201: { description: "Milestone created", schema: ProjectMilestoneDtoSchema } },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/projects/:projectId/milestones/:milestoneId",
    tags: ["Projects"],
    summary: "Update a project milestone",
    paramsSchema: ProjectMilestoneParamsSchema,
    bodySchema: UpdateProjectMilestoneSchema,
    responses: { 200: { description: "Milestone updated", schema: ProjectMilestoneDtoSchema } },
  });

  registry.registerEndpoint({
    method: "delete",
    path: "/projects/:projectId/milestones/:milestoneId",
    tags: ["Projects"],
    summary: "Delete a project milestone",
    paramsSchema: ProjectMilestoneParamsSchema,
    responses: { 204: { description: "Milestone deleted" } },
  });
}
