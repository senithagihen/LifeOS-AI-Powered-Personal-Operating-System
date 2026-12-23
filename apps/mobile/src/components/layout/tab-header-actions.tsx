import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { MinTouchTarget, Radii, Spacing } from "@/constants/theme";
import { useNotifications } from "@/hooks/use-notifications";
import { useUserProfile } from "@/hooks/use-user-profile";
import { useLifeOsTheme } from "@/providers/theme-provider";

export function TabHeaderActions() {
  const router = useRouter();
  const { tokens } = useLifeOsTheme();
  const notificationsQuery = useNotifications({ unreadOnly: true, limit: 10 });
  const profileQuery = useUserProfile();

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const initials = (profileQuery.data?.displayName || "L").slice(0, 1).toUpperCase();

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
        onPress={() => router.push("/notifications")}
        style={styles.iconButton}
      >
        <Ionicons name="notifications-outline" size={22} color={tokens.text.primary} />
        {unreadCount > 0 ? (
          <View style={[styles.badge, { backgroundColor: tokens.accent.primary }]}>
            <AppText variant="caption" color="inverse" style={styles.badgeText}>
              {unreadCount > 9 ? "9+" : unreadCount}
            </AppText>
          </View>
        ) : null}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Profile and Settings"
        onPress={() => router.push("/settings")}
        style={styles.iconButton}
      >
        <View
          style={[
            styles.avatar,
            { backgroundColor: tokens.accent.primarySubtle, borderColor: tokens.accent.primary },
          ]}
        >
          <AppText variant="caption" color="brand">
            {initials}
          </AppText>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    paddingRight: Spacing.sm,
  },
  iconButton: {
    minWidth: MinTouchTarget,
    minHeight: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    borderRadius: Radii.full,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 12,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: Radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
