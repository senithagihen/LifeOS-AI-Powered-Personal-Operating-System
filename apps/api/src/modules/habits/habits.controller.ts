import type {
  CreateHabitInput,
  HabitIdParams,
  HabitLogParams,
  ListHabitLogsQuery,
  ListHabitsQuery,
  UpdateHabitInput,
  UpsertHabitLogSchema,
} from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { sendNoContent, sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedBody, getValidatedParams, getValidatedQuery } from "../../utils/request.js";
import type { HabitsService } from "./habits.service.js";

type UpsertHabitLogBody = z.infer<typeof UpsertHabitLogSchema>;

export class HabitsController {
  constructor(private readonly habitsService: HabitsService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListHabitsQuery>(req);
      const result = await this.habitsService.listHabits(actor, query);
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
      const body = getValidatedBody<CreateHabitInput>(req);
      const habit = await this.habitsService.createHabit(actor, body);
      sendSuccess(res, req, habit, 201);
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { habitId } = getValidatedParams<HabitIdParams>(req);
      const habit = await this.habitsService.getHabitById(actor, habitId);
      sendSuccess(res, req, habit, 200);
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { habitId } = getValidatedParams<HabitIdParams>(req);
      const body = getValidatedBody<UpdateHabitInput>(req);
      const habit = await this.habitsService.updateHabit(actor, habitId, body);
      sendSuccess(res, req, habit, 200);
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { habitId } = getValidatedParams<HabitIdParams>(req);
      await this.habitsService.deleteHabit(actor, habitId);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  };

  upsertLog = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { habitId, localDate } = getValidatedParams<HabitLogParams>(req);
      const body = getValidatedBody<UpsertHabitLogBody>(req);
      const log = await this.habitsService.logHabitCheckIn(actor, habitId, localDate, body);
      sendSuccess(res, req, log, 200);
    } catch (error) {
      next(error);
    }
  };

  listLogs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { habitId } = getValidatedParams<HabitIdParams>(req);
      const query = getValidatedQuery<ListHabitLogsQuery>(req);
      const logs = await this.habitsService.listHabitLogs(actor, habitId, query);
      sendSuccess(res, req, logs, 200);
    } catch (error) {
      next(error);
    }
  };
}
