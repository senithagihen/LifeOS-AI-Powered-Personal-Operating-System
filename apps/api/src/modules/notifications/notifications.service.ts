import type {
  ListNotificationsQuery,
  NotificationDto,
  NotificationPreferenceDto,
  NotificationType,
  PushDeviceDto,
  RegisterPushDeviceInput,
  UpdateNotificationPreferenceInput,
} from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { NotFoundError } from "../../utils/errors.js";
import type {
  NotificationListResult,
  NotificationRepositoryPort,
} from "./notifications.repository.js";

export class NotificationsService {
  constructor(private readonly notifRepo: NotificationRepositoryPort) {}

  async listNotifications(
    actor: AuthenticatedUserContext,
    query: ListNotificationsQuery,
  ): Promise<NotificationListResult> {
    return this.notifRepo.list(actor.userId, query);
  }

  async markAsRead(
    actor: AuthenticatedUserContext,
    notificationId: string,
  ): Promise<NotificationDto> {
    const updated = await this.notifRepo.markRead(notificationId, actor.userId);
    if (!updated) {
      throw new NotFoundError("Notification not found");
    }
    return updated;
  }

  async markAllAsRead(actor: AuthenticatedUserContext): Promise<{ updatedCount: number }> {
    return this.notifRepo.markAllRead(actor.userId);
  }

  async listPreferences(actor: AuthenticatedUserContext): Promise<NotificationPreferenceDto[]> {
    return this.notifRepo.listPreferences(actor.userId);
  }

  async updatePreference(
    actor: AuthenticatedUserContext,
    type: NotificationType,
    input: UpdateNotificationPreferenceInput,
  ): Promise<NotificationPreferenceDto> {
    return this.notifRepo.upsertPreference(actor.userId, type, input);
  }

  async registerPushDevice(
    actor: AuthenticatedUserContext,
    input: RegisterPushDeviceInput,
  ): Promise<PushDeviceDto> {
    return this.notifRepo.registerPushDevice(actor.userId, input);
  }
}
