import type {
  CalendarEventIdParams,
  CreateCalendarEventInput,
  FindFreeSlotsQuery,
  ListCalendarEventsQuery,
  UpdateCalendarEventInput,
} from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { sendNoContent, sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedBody, getValidatedParams, getValidatedQuery } from "../../utils/request.js";
import type { CalendarService } from "./calendar.service.js";

export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListCalendarEventsQuery>(req);
      const result = await this.calendarService.listEvents(actor, query);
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
      const body = getValidatedBody<CreateCalendarEventInput>(req);
      const event = await this.calendarService.createEvent(actor, body);
      sendSuccess(res, req, event, 201);
    } catch (error) {
      next(error);
    }
  };

  freeSlots = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<FindFreeSlotsQuery>(req);
      const slots = await this.calendarService.findFreeSlots(actor, query);
      sendSuccess(res, req, slots, 200);
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { eventId } = getValidatedParams<CalendarEventIdParams>(req);
      const event = await this.calendarService.getEventById(actor, eventId);
      sendSuccess(res, req, event, 200);
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { eventId } = getValidatedParams<CalendarEventIdParams>(req);
      const body = getValidatedBody<UpdateCalendarEventInput>(req);
      const event = await this.calendarService.updateEvent(actor, eventId, body);
      sendSuccess(res, req, event, 200);
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { eventId } = getValidatedParams<CalendarEventIdParams>(req);
      await this.calendarService.deleteEvent(actor, eventId);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  };
}
