import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import * as React from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { QuickCaptureModal } from "@/components/layout/quick-capture-modal";
import { TabHeaderActions } from "@/components/layout/tab-header-actions";
import { Radii, Spacing } from "@/constants/theme";
import { useLifeOsTheme } from "@/providers/theme-provider";

export default function MainTabsLayout() {
  const { tokens } = useLifeOsTheme();
  const insets = useSafeAreaInsets();
  const [quickCaptureVisible, setQuickCaptureVisible] = React.useState(false);

  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: tokens.bg.surface },
          headerTintColor: tokens.text.primary,
          headerShadowVisible: false,
          headerRight: () => <TabHeaderActions />,
          tabBarActiveTintColor: tokens.accent.primary,
          tabBarInactiveTintColor: tokens.text.muted,
          tabBarStyle: {
            backgroundColor: tokens.bg.surface,
            borderTopColor: tokens.border.subtle,
            borderTopWidth: 1,
            height: (Platform.OS === "ios" ? 56 : 60) + insets.bottom,
            paddingBottom: insets.bottom > 0 ? insets.bottom : 6,
            paddingTop: 6,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: "600",
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Today",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="sunny-outline" size={size} color={String(color)} />
            ),
          }}
        />
        <Tabs.Screen
          name="tasks"
          options={{
            title: "Tasks",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="checkbox-outline" size={size} color={String(color)} />
            ),
          }}
        />
        <Tabs.Screen
          name="calendar"
          options={{
            title: "Calendar",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="calendar-outline" size={size} color={String(color)} />
            ),
          }}
        />
        <Tabs.Screen
          name="habits"
          options={{
            title: "Habits",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="flame-outline" size={size} color={String(color)} />
            ),
          }}
        />
        <Tabs.Screen
          name="assistant"
          options={{
            title: "Assistant",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="sparkles-outline" size={size} color={String(color)} />
            ),
          }}
        />
      </Tabs>

      {/* Persistent Quick Capture FAB */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Quick capture task, note, or AI prompt"
        onPress={() => setQuickCaptureVisible(true)}
        style={({ pressed }) => [
          styles.fab,
          {
            bottom: (Platform.OS === "ios" ? 72 : 76) + insets.bottom,
            backgroundColor: tokens.accent.primary,
            opacity: pressed ? 0.88 : 1,
          },
        ]}
      >
        <Ionicons name="add" size={26} color={tokens.text.inverse} />
      </Pressable>

      <QuickCaptureModal
        visible={quickCaptureVisible}
        onClose={() => setQuickCaptureVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  fab: {
    position: "absolute",
    right: Spacing.lg,
    width: 52,
    height: 52,
    borderRadius: Radii.full,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
});
