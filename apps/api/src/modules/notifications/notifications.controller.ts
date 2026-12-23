import type {
  ListNotificationsQuery,
  NotificationIdParams,
  NotificationTypeParams,
  RegisterPushDeviceInput,
  UpdateNotificationPreferenceInput,
} from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedBody, getValidatedParams, getValidatedQuery } from "../../utils/request.js";
import type { NotificationsService } from "./notifications.service.js";

export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListNotificationsQuery>(req);
      const result = await this.notificationsService.listNotifications(actor, query);
      sendSuccess(res, req, { items: result.items, unreadCount: result.unreadCount }, 200, {
        page: query.page,
        limit: query.limit,
        total: result.total,
      });
    } catch (error) {
      next(error);
    }
  };

  markRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { notificationId } = getValidatedParams<NotificationIdParams>(req);
      const updated = await this.notificationsService.markAsRead(actor, notificationId);
      sendSuccess(res, req, updated, 200);
    } catch (error) {
      next(error);
    }
  };

  markAllRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const result = await this.notificationsService.markAllAsRead(actor);
      sendSuccess(res, req, result, 200);
    } catch (error) {
      next(error);
    }
  };

  listPreferences = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const prefs = await this.notificationsService.listPreferences(actor);
      sendSuccess(res, req, prefs, 200);
    } catch (error) {
      next(error);
    }
  };

  updatePreference = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { type } = getValidatedParams<NotificationTypeParams>(req);
      const body = getValidatedBody<UpdateNotificationPreferenceInput>(req);
      const pref = await this.notificationsService.updatePreference(actor, type, body);
      sendSuccess(res, req, pref, 200);
    } catch (error) {
      next(error);
    }
  };

  registerDevice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<RegisterPushDeviceInput>(req);
      const device = await this.notificationsService.registerPushDevice(actor, body);
      sendSuccess(res, req, device, 201);
    } catch (error) {
      next(error);
    }
  };
}
