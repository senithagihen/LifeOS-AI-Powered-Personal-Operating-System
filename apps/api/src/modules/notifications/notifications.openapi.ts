import {
  ListNotificationsQuerySchema,
  NotificationDtoSchema,
  NotificationIdParamsSchema,
  NotificationPreferenceDtoSchema,
  NotificationTypeParamsSchema,
  PushDeviceDtoSchema,
  RegisterPushDeviceSchema,
  UpdateNotificationPreferenceSchema,
} from "@lifeos/shared";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerNotificationsOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("Notification", NotificationDtoSchema);
  registry.registerSchema("NotificationPreference", NotificationPreferenceDtoSchema);
  registry.registerSchema("PushDevice", PushDeviceDtoSchema);

  registry.registerEndpoint({
    method: "get",
    path: "/notifications",
    tags: ["Notifications"],
    summary: "List user notifications with unread count",
    querySchema: ListNotificationsQuerySchema,
    responses: { 200: { description: "Paginated notifications" } },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/notifications/:notificationId/read",
    tags: ["Notifications"],
    summary: "Mark a notification as read",
    paramsSchema: NotificationIdParamsSchema,
    responses: { 200: { description: "Notification marked read", schema: NotificationDtoSchema } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/notifications/read-all",
    tags: ["Notifications"],
    summary: "Mark all unread notifications as read",
    responses: { 200: { description: "All notifications marked read" } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/notifications/preferences",
    tags: ["Notifications"],
    summary: "List notification preferences",
    responses: { 200: { description: "Preferences list" } },
  });

  registry.registerEndpoint({
    method: "put",
    path: "/notifications/preferences/:type",
    tags: ["Notifications"],
    summary: "Update preference for a notification type",
    paramsSchema: NotificationTypeParamsSchema,
    bodySchema: UpdateNotificationPreferenceSchema,
    responses: {
      200: { description: "Preference updated", schema: NotificationPreferenceDtoSchema },
    },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/notifications/devices",
    tags: ["Notifications"],
    summary: "Register Expo push notification token for a mobile device",
    bodySchema: RegisterPushDeviceSchema,
    responses: { 201: { description: "Push device registered", schema: PushDeviceDtoSchema } },
  });
}
