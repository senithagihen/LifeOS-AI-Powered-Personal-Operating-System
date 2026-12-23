import type {
  ListNotificationsQuery,
  NotificationDto,
  NotificationPreferenceDto,
  NotificationType,
  PushDeviceDto,
  RegisterPushDeviceInput,
  UpdateNotificationPreferenceInput,
} from "@lifeos/shared";
import type { PrismaClient } from "@prisma/client";

export interface NotificationListResult {
  items: NotificationDto[];
  total: number;
  unreadCount: number;
}

export interface NotificationRepositoryPort {
  list(userId: string, query: ListNotificationsQuery): Promise<NotificationListResult>;
  markRead(notificationId: string, userId: string): Promise<NotificationDto | null>;
  markAllRead(userId: string): Promise<{ updatedCount: number }>;
  listPreferences(userId: string): Promise<NotificationPreferenceDto[]>;
  upsertPreference(
    userId: string,
    type: NotificationType,
    input: UpdateNotificationPreferenceInput,
  ): Promise<NotificationPreferenceDto>;
  registerPushDevice(userId: string, input: RegisterPushDeviceInput): Promise<PushDeviceDto>;
}

export class NotificationRepository implements NotificationRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async list(userId: string, query: ListNotificationsQuery): Promise<NotificationListResult> {
    const where = {
      userId,
      ...(query.unreadOnly ? { isRead: false } : {}),
      ...(query.type ? { type: query.type } : {}),
    };

    const [rows, total, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { scheduledFor: "desc" },
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      items: rows.map((row) => this.mapNotification(row)),
      total,
      unreadCount,
    };
  }

  async markRead(notificationId: string, userId: string): Promise<NotificationDto | null> {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) {
      return null;
    }

    const updated = await this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        isRead: true,
        readAt: existing.readAt ?? new Date(),
      },
    });
    return this.mapNotification(updated);
  }

  async markAllRead(userId: string): Promise<{ updatedCount: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updatedCount: result.count };
  }

  async listPreferences(userId: string): Promise<NotificationPreferenceDto[]> {
    const prefs = await this.prisma.notificationPreference.findMany({
      where: { userId },
      orderBy: { type: "asc" },
    });
    return prefs.map((p) => this.mapPreference(p));
  }

  async upsertPreference(
    userId: string,
    type: NotificationType,
    input: UpdateNotificationPreferenceInput,
  ): Promise<NotificationPreferenceDto> {
    const pref = await this.prisma.notificationPreference.upsert({
      where: { userId_type: { userId, type } },
      update: {
        ...(input.inAppEnabled !== undefined ? { inAppEnabled: input.inAppEnabled } : {}),
        ...(input.pushEnabled !== undefined ? { pushEnabled: input.pushEnabled } : {}),
        ...(input.leadTimeMinutes !== undefined ? { leadTimeMinutes: input.leadTimeMinutes } : {}),
        ...(input.quietHoursStart !== undefined ? { quietHoursStart: input.quietHoursStart } : {}),
        ...(input.quietHoursEnd !== undefined ? { quietHoursEnd: input.quietHoursEnd } : {}),
      },
      create: {
        userId,
        type,
        inAppEnabled: input.inAppEnabled ?? true,
        pushEnabled: input.pushEnabled ?? true,
        leadTimeMinutes: input.leadTimeMinutes ?? 15,
        quietHoursStart: input.quietHoursStart ?? null,
        quietHoursEnd: input.quietHoursEnd ?? null,
      },
    });
    return this.mapPreference(pref);
  }

  async registerPushDevice(userId: string, input: RegisterPushDeviceInput): Promise<PushDeviceDto> {
    const device = await this.prisma.pushDevice.upsert({
      where: { expoPushToken: input.expoPushToken },
      update: {
        userId,
        platform: input.platform,
        isActive: true,
        lastSeenAt: new Date(),
      },
      create: {
        userId,
        expoPushToken: input.expoPushToken,
        platform: input.platform,
        isActive: true,
      },
    });

    return {
      id: device.id,
      userId: device.userId,
      expoPushToken: device.expoPushToken,
      platform: device.platform,
      isActive: device.isActive,
      lastSeenAt: device.lastSeenAt.toISOString(),
    };
  }

  private mapNotification(row: {
    id: string;
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    targetEntityType: string | null;
    targetEntityId: string | null;
    isRead: boolean;
    readAt: Date | null;
    scheduledFor: Date;
    deliveredAt: Date | null;
    createdAt: Date;
  }): NotificationDto {
    return {
      id: row.id,
      userId: row.userId,
      type: row.type,
      title: row.title,
      body: row.body,
      targetEntityType: row.targetEntityType,
      targetEntityId: row.targetEntityId,
      isRead: row.isRead,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      scheduledFor: row.scheduledFor.toISOString(),
      deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapPreference(row: {
    id: string;
    userId: string;
    type: NotificationType;
    inAppEnabled: boolean;
    pushEnabled: boolean;
    leadTimeMinutes: number;
    quietHoursStart: string | null;
    quietHoursEnd: string | null;
  }): NotificationPreferenceDto {
    return {
      id: row.id,
      userId: row.userId,
      type: row.type,
      inAppEnabled: row.inAppEnabled,
      pushEnabled: row.pushEnabled,
      leadTimeMinutes: row.leadTimeMinutes,
      quietHoursStart: row.quietHoursStart,
      quietHoursEnd: row.quietHoursEnd,
    };
  }
}
