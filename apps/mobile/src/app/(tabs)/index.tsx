import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as React from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppBadge } from "@/components/ui/badge";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, ScreenContainer } from "@/components/ui/screen";
import { MinTouchTarget, Radii, Spacing } from "@/constants/theme";
import { useCalendarEvents } from "@/hooks/use-calendar";
import { useGoals } from "@/hooks/use-goals";
import { useHabits, useLogHabitCheckIn } from "@/hooks/use-habits";
import { useTasks, useUpdateTask } from "@/hooks/use-tasks";
import { useUserProfile } from "@/hooks/use-user-profile";
import { useLifeOsTheme } from "@/providers/theme-provider";
import {
  formatLocalDateInTimezone,
  formatTimeRange,
  getDayBoundsIso,
  getGreetingForTimezone,
} from "@/services/date-utils";
import { triggerLightHaptic } from "@/services/haptics";

export default function TodayDashboardScreen() {
  const router = useRouter();
  const { tokens, reducedMotion } = useLifeOsTheme();
  const profileQuery = useUserProfile();
  const tz = profileQuery.data?.timezone ?? "UTC";
  const localToday = React.useMemo(() => formatLocalDateInTimezone(tz, 0), [tz]);
  const bounds = React.useMemo(() => getDayBoundsIso(localToday), [localToday]);

  const tasksQuery = useTasks({ view: "today", limit: 15 });
  const habitsQuery = useHabits({ limit: 12 });
  const calendarQuery = useCalendarEvents({
    startAt: bounds.startAt,
    endAt: bounds.endAt,
    limit: 10,
    sortOrder: "asc",
  });
  const goalsQuery = useGoals({ status: "ACTIVE", limit: 5 });

  const updateTask = useUpdateTask();
  const logHabit = useLogHabitCheckIn();

  const [refreshing, setRefreshing] = React.useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([
      profileQuery.refetch(),
      tasksQuery.refetch(),
      habitsQuery.refetch(),
      calendarQuery.refetch(),
      goalsQuery.refetch(),
    ]);
    setRefreshing(false);
  };

  const greeting = React.useMemo(() => getGreetingForTimezone(tz), [tz]);
  const tasks = tasksQuery.data?.data ?? [];
  const habits = habitsQuery.data?.data ?? [];
  const events = calendarQuery.data?.data ?? [];
  const goals = goalsQuery.data?.data ?? [];
  const nextEvent = events[0] ?? null;

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={() => void handleRefresh()}>
      {/* Greeting Header */}
      <View style={styles.greetingBlock}>
        <AppText variant="h1">
          {greeting}
          {profileQuery.data?.displayName ? `, ${profileQuery.data.displayName}` : ""}
        </AppText>
        <AppText variant="caption" color="secondary" tabularNums>
          {localToday} • {tz}
        </AppText>
      </View>

      {/* AI Assistant Launch Card */}
      <AppCard variant="ai" style={styles.aiBriefCard}>
        <View style={styles.rowBetween}>
          <View style={styles.rowGap}>
            <Ionicons name="sparkles" size={16} color={tokens.ai.accent} />
            <AppText variant="h3" color="ai">
              AI Assistant Ready
            </AppText>
          </View>
          <AppBadge label="Human Approval" variant="ai" />
        </View>
        <AppText variant="body" color="secondary">
          Ask LifeOS to prioritize Today, find open focus windows, or plan around your{" "}
          {tasks.length} due tasks.
        </AppText>
        <AppButton
          label="Ask AI to Plan Today"
          variant="ai"
          size="sm"
          onPress={() => router.push("/(tabs)/assistant")}
        />
      </AppCard>

      {/* Quick Hubs Row */}
      <View style={styles.hubsRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/projects")}
          style={[
            styles.hubTile,
            { backgroundColor: tokens.bg.surface, borderColor: tokens.border.subtle },
          ]}
        >
          <Ionicons name="folder-outline" size={20} color={tokens.accent.primary} />
          <AppText variant="caption">Projects</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/notes")}
          style={[
            styles.hubTile,
            { backgroundColor: tokens.bg.surface, borderColor: tokens.border.subtle },
          ]}
        >
          <Ionicons name="document-text-outline" size={20} color={tokens.accent.primary} />
          <AppText variant="caption">Notes</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/analytics")}
          style={[
            styles.hubTile,
            { backgroundColor: tokens.bg.surface, borderColor: tokens.border.subtle },
          ]}
        >
          <Ionicons name="bar-chart-outline" size={20} color={tokens.accent.primary} />
          <AppText variant="caption">Analytics</AppText>
        </Pressable>
      </View>

      {/* Habit Check-In Strip */}
      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <AppText variant="h2">Daily Habits</AppText>
          <Pressable onPress={() => router.push("/(tabs)/habits")} accessibilityRole="link">
            <AppText variant="caption" color="brand">
              See all
            </AppText>
          </Pressable>
        </View>
        {habitsQuery.isLoading ? (
          <LoadingState label="Loading habits..." />
        ) : habitsQuery.isError ? (
          <ErrorState
            message={habitsQuery.error.message}
            onRetry={() => void habitsQuery.refetch()}
          />
        ) : habits.length === 0 ? (
          <EmptyState
            icon="flame-outline"
            title="No habits yet"
            description="Create a habit routine from the Habits tab."
          />
        ) : (
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={habits}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.horizontalList}
            renderItem={({ item }) => {
              const done = item.stats.completedToday;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ checked: done }}
                  accessibilityLabel={`Check in habit ${item.title}`}
                  onPress={() => {
                    void triggerLightHaptic(reducedMotion);
                    void logHabit.mutateAsync({
                      habitId: item.id,
                      localDate: localToday,
                      input: {
                        completedCount: done ? 0 : item.targetCountPerPeriod,
                        isCompleted: !done,
                      },
                    });
                  }}
                  style={[
                    styles.habitPill,
                    {
                      backgroundColor: done ? tokens.status.successSubtle : tokens.bg.surface,
                      borderColor: done ? tokens.status.success : tokens.border.subtle,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <AppText variant="bodyMedium" numberOfLines={1} style={styles.habitTitle}>
                      {item.title}
                    </AppText>
                    <Ionicons
                      name={done ? "checkmark-circle" : "ellipse-outline"}
                      size={20}
                      color={done ? tokens.status.success : tokens.text.muted}
                    />
                  </View>
                  <AppText variant="caption" color="secondary" tabularNums>
                    {item.stats.currentStreak}d streak • {item.stats.completionRate30d}% 30d
                  </AppText>
                </Pressable>
              );
            }}
          />
        )}
      </View>

      {/* Up Next Calendar Card */}
      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <AppText variant="h2">Up Next</AppText>
          <Pressable onPress={() => router.push("/(tabs)/calendar")} accessibilityRole="link">
            <AppText variant="caption" color="brand">
              Calendar
            </AppText>
          </Pressable>
        </View>
        {calendarQuery.isLoading ? (
          <LoadingState label="Loading schedule..." />
        ) : calendarQuery.isError ? (
          <ErrorState
            message={calendarQuery.error.message}
            onRetry={() => void calendarQuery.refetch()}
          />
        ) : !nextEvent ? (
          <EmptyState
            icon="calendar-outline"
            title="Clear schedule today"
            description="Block focused time on your Calendar tab."
          />
        ) : (
          <AppCard
            style={{
              borderLeftWidth: 4,
              borderLeftColor: tokens.categoryTints[nextEvent.eventType].border,
              gap: Spacing.xs,
            }}
          >
            <View style={styles.rowBetween}>
              <AppText variant="h3">{nextEvent.title}</AppText>
              <AppBadge label={nextEvent.eventType} variant="brand" />
            </View>
            <AppText variant="mono" color="secondary" tabularNums>
              {formatTimeRange(nextEvent.startAt, nextEvent.endAt)}
            </AppText>
          </AppCard>
        )}
      </View>

      {/* Today's Focus Tasks */}
      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <AppText variant="h2">Today&apos;s Tasks</AppText>
          <Pressable onPress={() => router.push("/(tabs)/tasks")} accessibilityRole="link">
            <AppText variant="caption" color="brand">
              All Tasks
            </AppText>
          </Pressable>
        </View>
        {tasksQuery.isLoading ? (
          <LoadingState label="Loading tasks..." />
        ) : tasksQuery.isError ? (
          <ErrorState
            message={tasksQuery.error.message}
            onRetry={() => void tasksQuery.refetch()}
          />
        ) : tasks.length === 0 ? (
          <EmptyState
            icon="checkmark-done-outline"
            title="Today is clear"
            description="Tap the + button below to capture a task for today."
          />
        ) : (
          <AppCard padded={false}>
            {tasks.map((task, idx) => {
              const done = task.status === "DONE";
              return (
                <View
                  key={task.id}
                  style={[
                    styles.taskRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: tokens.border.subtle },
                  ]}
                >
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: done }}
                    accessibilityLabel={`Complete task ${task.title}`}
                    onPress={() => {
                      void triggerLightHaptic(reducedMotion);
                      void updateTask.mutateAsync({
                        taskId: task.id,
                        input: { status: done ? "TODO" : "DONE" },
                      });
                    }}
                    style={styles.checkboxHit}
                  >
                    <Ionicons
                      name={done ? "checkmark-circle" : "ellipse-outline"}
                      size={22}
                      color={done ? tokens.status.success : tokens.text.muted}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => router.push(`/tasks/${task.id}`)}
                    style={styles.taskTitleArea}
                  >
                    <AppText
                      variant="bodyMedium"
                      color={done ? "muted" : "primary"}
                      numberOfLines={1}
                      style={done ? styles.strike : undefined}
                    >
                      {task.title}
                    </AppText>
                  </Pressable>
                  <AppBadge
                    label={task.priority}
                    variant={
                      task.priority === "URGENT" || task.priority === "HIGH" ? "danger" : "neutral"
                    }
                  />
                </View>
              );
            })}
          </AppCard>
        )}
      </View>

      {/* Active Goals Snapshot */}
      {goals.length > 0 ? (
        <View style={styles.section}>
          <AppText variant="h2">Active Goals</AppText>
          <AppCard style={{ gap: Spacing.md }}>
            {goals.map((goal) => (
              <View key={goal.id} style={{ gap: Spacing.xs }}>
                <View style={styles.rowBetween}>
                  <AppText variant="bodyMedium" numberOfLines={1} style={styles.flexItem}>
                    {goal.title}
                  </AppText>
                  <AppText variant="mono" color="secondary" tabularNums>
                    {goal.progressPercentage}%
                  </AppText>
                </View>
                <View style={[styles.progressTrack, { backgroundColor: tokens.bg.elevated }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: tokens.accent.primary,
                        width: `${goal.progressPercentage}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </AppCard>
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  greetingBlock: {
    gap: 2,
  },
  aiBriefCard: {
    gap: Spacing.sm,
  },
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
  hubsRow: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  hubTile: {
    flex: 1,
    minHeight: 68,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xs,
  },
  section: {
    gap: Spacing.sm,
  },
  horizontalList: {
    gap: Spacing.sm,
  },
  habitPill: {
    width: 196,
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  habitTitle: {
    flex: 1,
  },
  taskRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.md,
    minHeight: MinTouchTarget + 6,
    gap: Spacing.sm,
  },
  checkboxHit: {
    minWidth: MinTouchTarget,
    minHeight: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  taskTitleArea: {
    flex: 1,
    minHeight: MinTouchTarget,
    justifyContent: "center",
  },
  strike: {
    textDecorationLine: "line-through",
  },
  flexItem: {
    flex: 1,
  },
  progressTrack: {
    height: 6,
    borderRadius: Radii.full,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: Radii.full,
  },
});
