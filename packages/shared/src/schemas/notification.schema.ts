import { z } from "zod";
import {
  BooleanQueryParamSchema,
  PaginationQuerySchema,
  TimeOfDaySchema,
  UuidSchema,
} from "./common.schema.js";

export const NOTIFICATION_TYPES = [
  "TASK_DUE",
  "EVENT_STARTING",
  "HABIT_REMINDER",
  "AI_ACTION_COMPLETED",
  "WEEKLY_REVIEW_READY",
] as const;
export const NotificationTypeSchema = z.enum(NOTIFICATION_TYPES);
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

export const DEVICE_PLATFORMS = ["IOS", "ANDROID"] as const;
export const DevicePlatformSchema = z.enum(DEVICE_PLATFORMS);
export type DevicePlatform = z.infer<typeof DevicePlatformSchema>;

export const NotificationIdParamsSchema = z.object({
  notificationId: UuidSchema,
});
export type NotificationIdParams = z.infer<typeof NotificationIdParamsSchema>;

export const NotificationTypeParamsSchema = z.object({
  type: NotificationTypeSchema,
});
export type NotificationTypeParams = z.infer<typeof NotificationTypeParamsSchema>;

export const ListNotificationsQuerySchema = PaginationQuerySchema.extend({
  unreadOnly: BooleanQueryParamSchema.default(false),
  type: NotificationTypeSchema.optional(),
});
export type ListNotificationsQuery = z.infer<typeof ListNotificationsQuerySchema>;

export const UpdateNotificationPreferenceSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  leadTimeMinutes: z.number().int().min(0).max(1440).optional(),
  quietHoursStart: TimeOfDaySchema.nullable().optional(),
  quietHoursEnd: TimeOfDaySchema.nullable().optional(),
});
export type UpdateNotificationPreferenceInput = z.infer<typeof UpdateNotificationPreferenceSchema>;

export const RegisterPushDeviceSchema = z.object({
  expoPushToken: z.string().trim().min(1).max(255),
  platform: DevicePlatformSchema,
});
export type RegisterPushDeviceInput = z.infer<typeof RegisterPushDeviceSchema>;

export const NotificationDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  type: NotificationTypeSchema,
  title: z.string(),
  body: z.string(),
  targetEntityType: z.string().nullable(),
  targetEntityId: UuidSchema.nullable(),
  isRead: z.boolean(),
  readAt: z.string().nullable(),
  scheduledFor: z.string(),
  deliveredAt: z.string().nullable(),
  createdAt: z.string(),
});
export type NotificationDto = z.infer<typeof NotificationDtoSchema>;

export const NotificationPreferenceDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  type: NotificationTypeSchema,
  inAppEnabled: z.boolean(),
  pushEnabled: z.boolean(),
  leadTimeMinutes: z.number().int(),
  quietHoursStart: z.string().nullable(),
  quietHoursEnd: z.string().nullable(),
});
export type NotificationPreferenceDto = z.infer<typeof NotificationPreferenceDtoSchema>;

export const PushDeviceDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  expoPushToken: z.string(),
  platform: DevicePlatformSchema,
  isActive: z.boolean(),
  lastSeenAt: z.string(),
});
export type PushDeviceDto = z.infer<typeof PushDeviceDtoSchema>;
