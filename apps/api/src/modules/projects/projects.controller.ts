import type {
  CreateProjectInput,
  CreateProjectMilestoneInput,
  DeleteProjectQuery,
  ListProjectsQuery,
  ProjectIdParams,
  ProjectMilestoneParams,
  UpdateProjectInput,
  UpdateProjectMilestoneInput,
} from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { sendNoContent, sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedBody, getValidatedParams, getValidatedQuery } from "../../utils/request.js";
import type { ProjectsService } from "./projects.service.js";

export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListProjectsQuery>(req);
      const result = await this.projectsService.listProjects(actor, query);
      sendSuccess(res, req, result.items, 200, {
        page: query.page,
        limit: query.limit,
        total: result.total,
      });
    } catch (error) {
      next(error);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<CreateProjectInput>(req);
      const project = await this.projectsService.createProject(actor, body);
      sendSuccess(res, req, project, 201);
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { projectId } = getValidatedParams<ProjectIdParams>(req);
      const project = await this.projectsService.getProjectById(actor, projectId);
      sendSuccess(res, req, project, 200);
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { projectId } = getValidatedParams<ProjectIdParams>(req);
      const body = getValidatedBody<UpdateProjectInput>(req);
      const project = await this.projectsService.updateProject(actor, projectId, body);
      sendSuccess(res, req, project, 200);
    } catch (error) {
      next(error);
    }
  };

  archive = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { projectId } = getValidatedParams<ProjectIdParams>(req);
      const project = await this.projectsService.archiveProject(actor, projectId);
      sendSuccess(res, req, project, 200);
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { projectId } = getValidatedParams<ProjectIdParams>(req);
      const { taskDisposition } = getValidatedQuery<DeleteProjectQuery>(req);
      await this.projectsService.deleteProject(actor, projectId, taskDisposition);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  };

  createMilestone = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { projectId } = getValidatedParams<ProjectIdParams>(req);
      const body = getValidatedBody<CreateProjectMilestoneInput>(req);
      const milestone = await this.projectsService.createMilestone(actor, projectId, body);
      sendSuccess(res, req, milestone, 201);
    } catch (error) {
      next(error);
    }
  };

  updateMilestone = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { projectId, milestoneId } = getValidatedParams<ProjectMilestoneParams>(req);
      const body = getValidatedBody<UpdateProjectMilestoneInput>(req);
      const milestone = await this.projectsService.updateMilestone(
        actor,
        projectId,
        milestoneId,
        body,
      );
      sendSuccess(res, req, milestone, 200);
    } catch (error) {
      next(error);
    }
  };

  deleteMilestone = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { projectId, milestoneId } = getValidatedParams<ProjectMilestoneParams>(req);
      await this.projectsService.deleteMilestone(actor, projectId, milestoneId);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  };
}
