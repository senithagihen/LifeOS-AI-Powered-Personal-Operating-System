import type {
  ListNotificationsQuery,
  NotificationDto,
  NotificationPreferenceDto,
  NotificationType,
  UpdateNotificationPreferenceInput,
} from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mobileQueryKeys } from "@/services/query-keys";
import { useMobileApiClient } from "./use-api-client";

export interface NotificationListData {
  items: NotificationDto[];
  unreadCount: number;
}

export function useNotifications(query: Partial<ListNotificationsQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.notifications(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<NotificationListData>("/notifications", query);
      return res.data;
    },
  });
}

export function useMarkNotificationRead() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (notificationId: string) => {
      const res = await api.patch<NotificationDto>(`/notifications/${notificationId}/read`);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const res = await api.post<{ updatedCount: number }>("/notifications/read-all");
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

export function useNotificationPreferences() {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.notificationPreferences,
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<NotificationPreferenceDto[]>("/notifications/preferences");
      return res.data;
    },
  });
}

export function useUpdateNotificationPreference() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      type,
      input,
    }: {
      type: NotificationType;
      input: UpdateNotificationPreferenceInput;
    }) => {
      const res = await api.put<NotificationPreferenceDto>(
        `/notifications/preferences/${type}`,
        input,
      );
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.notificationPreferences });
    },
  });
}
