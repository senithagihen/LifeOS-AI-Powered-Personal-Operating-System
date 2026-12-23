import {
  ListNotificationsQuerySchema,
  NotificationIdParamsSchema,
  NotificationTypeParamsSchema,
  RegisterPushDeviceSchema,
  UpdateNotificationPreferenceSchema,
} from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { NotificationsController } from "./notifications.controller.js";

export function createNotificationsRouter(
  controller: NotificationsController,
  requireAuth: RequestHandler[],
): Router {
  const router = Router();

  router.use(...requireAuth);

  router.get("/", validateRequest({ query: ListNotificationsQuerySchema }), controller.list);
  router.post("/read-all", controller.markAllRead);
  router.get("/preferences", controller.listPreferences);
  router.put(
    "/preferences/:type",
    validateRequest({
      params: NotificationTypeParamsSchema,
      body: UpdateNotificationPreferenceSchema,
    }),
    controller.updatePreference,
  );
  router.post(
    "/devices",
    validateRequest({ body: RegisterPushDeviceSchema }),
    controller.registerDevice,
  );
  router.patch(
    "/:notificationId/read",
    validateRequest({ params: NotificationIdParamsSchema }),
    controller.markRead,
  );

  return router;
}
