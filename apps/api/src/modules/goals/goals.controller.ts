import type {
  CreateGoalCheckInInput,
  CreateGoalInput,
  GoalIdParams,
  ListGoalsQuery,
  UpdateGoalInput,
} from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { sendNoContent, sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedBody, getValidatedParams, getValidatedQuery } from "../../utils/request.js";
import type { GoalsService } from "./goals.service.js";

export class GoalsController {
  constructor(private readonly goalsService: GoalsService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListGoalsQuery>(req);
      const result = await this.goalsService.listGoals(actor, query);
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
      const body = getValidatedBody<CreateGoalInput>(req);
      const goal = await this.goalsService.createGoal(actor, body);
      sendSuccess(res, req, goal, 201);
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { goalId } = getValidatedParams<GoalIdParams>(req);
      const goal = await this.goalsService.getGoalById(actor, goalId);
      sendSuccess(res, req, goal, 200);
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { goalId } = getValidatedParams<GoalIdParams>(req);
      const body = getValidatedBody<UpdateGoalInput>(req);
      const goal = await this.goalsService.updateGoal(actor, goalId, body);
      sendSuccess(res, req, goal, 200);
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { goalId } = getValidatedParams<GoalIdParams>(req);
      await this.goalsService.deleteGoal(actor, goalId);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  };

  logCheckIn = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { goalId } = getValidatedParams<GoalIdParams>(req);
      const body = getValidatedBody<CreateGoalCheckInInput>(req);
      const checkIn = await this.goalsService.logCheckIn(actor, goalId, body);
      sendSuccess(res, req, checkIn, 201);
    } catch (error) {
      next(error);
    }
  };
}
