import type {
  BulkUpdateTasksInput,
  CreateTaskInput,
  ListTasksQuery,
  TaskIdParams,
  UpdateTaskInput,
} from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { sendNoContent, sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedBody, getValidatedParams, getValidatedQuery } from "../../utils/request.js";
import type { TasksService } from "./tasks.service.js";

export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListTasksQuery>(req);
      const result = await this.tasksService.listTasks(actor, query);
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
      const body = getValidatedBody<CreateTaskInput>(req);
      const task = await this.tasksService.createTask(actor, body);
      sendSuccess(res, req, task, 201);
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { taskId } = getValidatedParams<TaskIdParams>(req);
      const task = await this.tasksService.getTaskById(actor, taskId);
      sendSuccess(res, req, task, 200);
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { taskId } = getValidatedParams<TaskIdParams>(req);
      const body = getValidatedBody<UpdateTaskInput>(req);
      const task = await this.tasksService.updateTask(actor, taskId, body);
      sendSuccess(res, req, task, 200);
    } catch (error) {
      next(error);
    }
  };

  bulkUpdate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<BulkUpdateTasksInput>(req);
      const result = await this.tasksService.bulkUpdateTasks(actor, body);
      sendSuccess(res, req, result, 200);
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { taskId } = getValidatedParams<TaskIdParams>(req);
      await this.tasksService.deleteTask(actor, taskId);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  };
}
