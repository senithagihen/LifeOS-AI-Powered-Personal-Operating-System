import { Ionicons } from "@expo/vector-icons";
import type { NotificationDto } from "@lifeos/shared";
import { useRouter } from "expo-router";
import * as React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppBadge } from "@/components/ui/badge";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, ScreenContainer } from "@/components/ui/screen";
import { Radii, Spacing } from "@/constants/theme";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from "@/hooks/use-notifications";
import { useLifeOsTheme } from "@/providers/theme-provider";

export default function NotificationsScreen() {
  const router = useRouter();
  const { tokens } = useLifeOsTheme();
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);

  const notificationsQuery = useNotifications({ unreadOnly, limit: 50 });
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const handleOpenNotification = async (item: NotificationDto) => {
    if (!item.isRead) {
      await markRead.mutateAsync(item.id);
    }
    if (item.targetEntityType === "TASK" && item.targetEntityId) {
      router.push(`/tasks/${item.targetEntityId}`);
    } else if (item.targetEntityType === "PROJECT" && item.targetEntityId) {
      router.push(`/projects/${item.targetEntityId}`);
    } else if (item.targetEntityType === "NOTE" && item.targetEntityId) {
      router.push(`/notes/${item.targetEntityId}`);
    } else if (item.type === "HABIT_REMINDER") {
      router.push("/(tabs)/habits");
    } else if (item.type === "EVENT_STARTING") {
      router.push("/(tabs)/calendar");
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await notificationsQuery.refetch();
    setRefreshing(false);
  };

  const items = notificationsQuery.data?.items ?? [];
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={() => void handleRefresh()}>
      <View style={styles.rowBetween}>
        <Pressable
          onPress={() => setUnreadOnly((prev) => !prev)}
          style={[
            styles.filterChip,
            {
              backgroundColor: unreadOnly ? tokens.accent.primarySubtle : tokens.bg.surface,
              borderColor: unreadOnly ? tokens.accent.primary : tokens.border.subtle,
            },
          ]}
        >
          <AppText variant="caption" color={unreadOnly ? "brand" : "secondary"}>
            {unreadOnly ? "Unread Only" : `All (${unreadCount} unread)`}
          </AppText>
        </Pressable>

        <AppButton
          label="Mark all read"
          size="sm"
          variant="secondary"
          disabled={unreadCount === 0 || markAllRead.isPending}
          onPress={() => void markAllRead.mutateAsync()}
        />
      </View>

      {notificationsQuery.isLoading ? (
        <LoadingState label="Loading notifications..." />
      ) : notificationsQuery.isError ? (
        <ErrorState
          message={notificationsQuery.error.message}
          onRetry={() => void notificationsQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon="notifications-off-outline"
          title="All caught up"
          description="Reminders for due tasks, calendar events, and habits appear here."
        />
      ) : (
        items.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => void handleOpenNotification(item)}
            accessibilityRole="button"
          >
            <AppCard
              style={{
                borderLeftWidth: item.isRead ? 1 : 3,
                borderLeftColor: item.isRead ? tokens.border.subtle : tokens.accent.primary,
                gap: Spacing.xs,
              }}
            >
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Ionicons
                    name={item.isRead ? "mail-open-outline" : "notifications"}
                    size={16}
                    color={item.isRead ? tokens.text.muted : tokens.accent.primary}
                  />
                  <AppBadge label={item.type.replaceAll("_", " ")} variant="neutral" />
                </View>
                <AppText variant="mono" color="muted" tabularNums>
                  {item.createdAt.slice(0, 10)}
                </AppText>
              </View>
              <AppText variant="h3">{item.title}</AppText>
              <AppText variant="body" color="secondary">
                {item.body}
              </AppText>
            </AppCard>
          </Pressable>
        ))
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.sm,
  },
  rowGap: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  filterChip: {
    minHeight: 36,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.full,
    borderWidth: 1,
    justifyContent: "center",
  },
});
