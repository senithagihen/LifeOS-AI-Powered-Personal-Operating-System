import { Ionicons } from "@expo/vector-icons";
import {
  CreateGoalCheckInSchema,
  CreateGoalSchema,
  CreateHabitSchema,
  GOAL_CONFIDENCES,
  type GoalConfidence,
  type GoalDto,
  type HabitDto,
} from "@lifeos/shared";
import * as React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppBadge } from "@/components/ui/badge";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenContainer,
  SegmentedTabs,
} from "@/components/ui/screen";
import { MinTouchTarget, Radii, Spacing } from "@/constants/theme";
import { useCreateGoal, useGoals, useLogGoalCheckIn } from "@/hooks/use-goals";
import { useCreateHabit, useHabitLogs, useHabits, useLogHabitCheckIn } from "@/hooks/use-habits";
import { useUserProfile } from "@/hooks/use-user-profile";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { formatLocalDateInTimezone } from "@/services/date-utils";
import { triggerLightHaptic, triggerSuccessHaptic } from "@/services/haptics";

export default function HabitsAndGoalsTabScreen() {
  const { tokens, reducedMotion } = useLifeOsTheme();
  const profileQuery = useUserProfile();
  const tz = profileQuery.data?.timezone ?? "UTC";
  const localToday = React.useMemo(() => formatLocalDateInTimezone(tz, 0), [tz]);
  const last7Dates = React.useMemo(
    () => Array.from({ length: 7 }, (_, i) => formatLocalDateInTimezone(tz, -i)),
    [tz],
  );

  const [section, setSection] = React.useState<"habits" | "goals">("habits");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState("");
  const [newTargetCount, setNewTargetCount] = React.useState("1");
  const [formError, setFormError] = React.useState<string | null>(null);

  const [historyHabit, setHistoryHabit] = React.useState<HabitDto | null>(null);
  const [checkInGoal, setCheckInGoal] = React.useState<GoalDto | null>(null);
  const [checkInNote, setCheckInNote] = React.useState("");
  const [checkInConfidence, setCheckInConfidence] = React.useState<GoalConfidence>("ON_TRACK");
  const [checkInError, setCheckInError] = React.useState<string | null>(null);

  const habitsQuery = useHabits({ limit: 100 });
  const goalsQuery = useGoals({ status: "ACTIVE", limit: 100 });
  const habitLogsQuery = useHabitLogs(historyHabit?.id ?? "", {
    fromDate: last7Dates[6],
    toDate: last7Dates[0],
  });

  const createHabit = useCreateHabit();
  const logHabit = useLogHabitCheckIn();
  const createGoal = useCreateGoal();
  const logGoalCheckIn = useLogGoalCheckIn();

  const [refreshing, setRefreshing] = React.useState(false);
  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([habitsQuery.refetch(), goalsQuery.refetch()]);
    setRefreshing(false);
  };

  const habits = habitsQuery.data?.data ?? [];
  const goals = goalsQuery.data?.data ?? [];
  const completedToday = habits.filter((h) => h.stats.completedToday).length;
  const logMap = React.useMemo(
    () => new Map((habitLogsQuery.data ?? []).map((l) => [l.localDate, l])),
    [habitLogsQuery.data],
  );

  const handleCreate = async () => {
    setFormError(null);
    if (section === "habits") {
      const parsed = CreateHabitSchema.safeParse({
        title: newTitle,
        frequencyType: "DAILY",
        targetDaysOfWeek: [],
        targetCountPerPeriod: Math.max(1, Number(newTargetCount) || 1),
        preferredWindow: "ANYTIME",
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? "Enter a habit title.");
        return;
      }
      await createHabit.mutateAsync(parsed.data);
    } else {
      const parsed = CreateGoalSchema.safeParse({
        title: newTitle,
        category: "PERSONAL",
        timeframe: "QUARTERLY",
        metricType: "PROJECT_ROLLUP",
        confidence: "ON_TRACK",
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? "Enter a goal title.");
        return;
      }
      await createGoal.mutateAsync(parsed.data);
    }
    await triggerSuccessHaptic(reducedMotion);
    setNewTitle("");
    setNewTargetCount("1");
    setCreateOpen(false);
  };

  const handleSaveGoalCheckIn = async () => {
    if (!checkInGoal) return;
    setCheckInError(null);
    const parsed = CreateGoalCheckInSchema.safeParse({
      confidence: checkInConfidence,
      note: checkInNote,
    });
    if (!parsed.success) {
      setCheckInError(parsed.error.issues[0]?.message ?? "Enter a short check-in note.");
      return;
    }
    await logGoalCheckIn.mutateAsync({ goalId: checkInGoal.id, input: parsed.data });
    await triggerSuccessHaptic(reducedMotion);
    setCheckInNote("");
    setCheckInGoal(null);
  };

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={() => void handleRefresh()}>
      <SegmentedTabs
        value={section}
        onChange={setSection}
        options={[
          { value: "habits", label: `Habits (${completedToday}/${habits.length})` },
          { value: "goals", label: `Goals (${goals.length})` },
        ]}
      />

      <View style={styles.rowBetween}>
        <AppText variant="h2">
          {section === "habits" ? `Today (${localToday})` : "Active Goals"}
        </AppText>
        <AppButton
          label={section === "habits" ? "New Habit" : "New Goal"}
          size="sm"
          onPress={() => {
            setFormError(null);
            setCreateOpen(true);
          }}
        />
      </View>

      {section === "habits" ? (
        habitsQuery.isLoading ? (
          <LoadingState label="Loading habits..." />
        ) : habitsQuery.isError ? (
          <ErrorState
            message={habitsQuery.error.message}
            onRetry={() => void habitsQuery.refetch()}
          />
        ) : habits.length === 0 ? (
          <EmptyState
            icon="flame-outline"
            title="No habits tracked"
            description="Build daily or counted routines to maintain momentum."
          />
        ) : (
          <View style={styles.listGap}>
            {habits.map((habit) => {
              const done = habit.stats.completedToday;
              const counted = habit.targetCountPerPeriod > 1;
              return (
                <AppCard key={habit.id} style={styles.habitCard}>
                  <Pressable onPress={() => setHistoryHabit(habit)} style={styles.flexItem}>
                    <AppText variant="h3">{habit.title}</AppText>
                    <AppText variant="caption" color="secondary" tabularNums>
                      {habit.preferredWindow} • {habit.stats.currentStreak}d streak •{" "}
                      {habit.stats.completionRate30d}% 30d
                    </AppText>
                  </Pressable>

                  {!counted ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ checked: done }}
                      accessibilityLabel={`Toggle ${habit.title}`}
                      onPress={() => {
                        void triggerLightHaptic(reducedMotion);
                        void logHabit.mutateAsync({
                          habitId: habit.id,
                          localDate: localToday,
                          input: { completedCount: done ? 0 : 1, isCompleted: !done },
                        });
                      }}
                      style={[
                        styles.checkCircle,
                        {
                          backgroundColor: done ? tokens.status.success : tokens.bg.elevated,
                          borderColor: done ? tokens.status.success : tokens.border.strong,
                        },
                      ]}
                    >
                      <Ionicons
                        name={done ? "checkmark" : "add"}
                        size={20}
                        color={done ? tokens.text.inverse : tokens.text.secondary}
                      />
                    </Pressable>
                  ) : (
                    <View style={styles.stepper}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Increment ${habit.title}`}
                        onPress={() => {
                          const next = habit.stats.todayCount + 1;
                          void triggerLightHaptic(reducedMotion);
                          void logHabit.mutateAsync({
                            habitId: habit.id,
                            localDate: localToday,
                            input: {
                              completedCount: next,
                              isCompleted: next >= habit.targetCountPerPeriod,
                            },
                          });
                        }}
                        style={[
                          styles.stepperBtn,
                          { backgroundColor: tokens.accent.primarySubtle },
                        ]}
                      >
                        <AppText variant="caption" color="brand" tabularNums>
                          {habit.stats.todayCount}/{habit.targetCountPerPeriod} +1
                        </AppText>
                      </Pressable>
                    </View>
                  )}
                </AppCard>
              );
            })}
          </View>
        )
      ) : goalsQuery.isLoading ? (
        <LoadingState label="Loading goals..." />
      ) : goalsQuery.isError ? (
        <ErrorState message={goalsQuery.error.message} onRetry={() => void goalsQuery.refetch()} />
      ) : goals.length === 0 ? (
        <EmptyState
          icon="trophy-outline"
          title="No active goals"
          description="Create quarterly or annual outcomes to guide your projects."
        />
      ) : (
        <View style={styles.listGap}>
          {goals.map((goal) => (
            <AppCard key={goal.id} style={{ gap: Spacing.sm }}>
              <View style={styles.rowBetween}>
                <AppBadge label={goal.category} variant="neutral" />
                <AppBadge
                  label={goal.confidence.replace("_", " ")}
                  variant={
                    goal.confidence === "ON_TRACK"
                      ? "success"
                      : goal.confidence === "AT_RISK"
                        ? "warning"
                        : "danger"
                  }
                />
              </View>
              <AppText variant="h3">{goal.title}</AppText>
              <View style={styles.rowBetween}>
                <AppText variant="caption" color="secondary">
                  {goal.timeframe} • {goal.linkedProjectCount} projects
                </AppText>
                <AppText variant="mono" tabularNums>
                  {goal.progressPercentage}%
                </AppText>
              </View>
              <View style={[styles.track, { backgroundColor: tokens.bg.elevated }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      backgroundColor: tokens.accent.primary,
                      width: `${goal.progressPercentage}%`,
                    },
                  ]}
                />
              </View>
              <AppButton
                label="Log Check-In"
                variant="secondary"
                size="sm"
                onPress={() => {
                  setCheckInConfidence(goal.confidence);
                  setCheckInNote("");
                  setCheckInError(null);
                  setCheckInGoal(goal);
                }}
              />
            </AppCard>
          ))}
        </View>
      )}

      {/* Create Habit / Goal Modal */}
      <Modal
        visible={createOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateOpen(false)}
      >
        <KeyboardAvoidingView
          style={[styles.overlay, { backgroundColor: tokens.bg.overlay }]}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.flexItem} onPress={() => setCreateOpen(false)} />
          <View
            style={[
              styles.sheet,
              { backgroundColor: tokens.bg.surface, borderColor: tokens.border.subtle },
            ]}
          >
            <AppText variant="h2">{section === "habits" ? "Create Habit" : "Create Goal"}</AppText>
            <AppInput
              label="Title"
              placeholder={section === "habits" ? "Morning walk 20m" : "Ship LifeOS v1"}
              value={newTitle}
              onChangeText={setNewTitle}
              error={formError}
            />
            {section === "habits" ? (
              <AppInput
                label="Daily target count"
                keyboardType="number-pad"
                value={newTargetCount}
                onChangeText={setNewTargetCount}
              />
            ) : null}
            <View style={styles.rowGap}>
              <AppButton
                label="Cancel"
                variant="secondary"
                onPress={() => setCreateOpen(false)}
                style={styles.flexItem}
              />
              <AppButton
                label="Save"
                variant="primary"
                loading={createHabit.isPending || createGoal.isPending}
                onPress={() => void handleCreate()}
                style={styles.flexItem}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 7-Day Habit Backfill Modal */}
      <Modal
        visible={Boolean(historyHabit)}
        transparent
        animationType="slide"
        onRequestClose={() => setHistoryHabit(null)}
      >
        <View style={[styles.overlay, { backgroundColor: tokens.bg.overlay }]}>
          <Pressable style={styles.flexItem} onPress={() => setHistoryHabit(null)} />
          <View
            style={[
              styles.sheet,
              { backgroundColor: tokens.bg.surface, borderColor: tokens.border.subtle },
            ]}
          >
            <AppText variant="h2">{historyHabit?.title ?? "7-Day Logs"}</AppText>
            {habitLogsQuery.isLoading ? (
              <LoadingState label="Loading 7-day logs..." />
            ) : historyHabit ? (
              last7Dates.map((d) => {
                const done = Boolean(logMap.get(d)?.isCompleted);
                return (
                  <View key={d} style={styles.rowBetween}>
                    <AppText variant="mono" tabularNums>
                      {d}
                    </AppText>
                    <AppButton
                      label={done ? "Completed" : "Mark Done"}
                      variant={done ? "primary" : "secondary"}
                      size="sm"
                      onPress={() =>
                        void logHabit.mutateAsync({
                          habitId: historyHabit.id,
                          localDate: d,
                          input: {
                            completedCount: done ? 0 : historyHabit.targetCountPerPeriod,
                            isCompleted: !done,
                          },
                        })
                      }
                    />
                  </View>
                );
              })
            ) : null}
            <AppButton label="Close" variant="secondary" onPress={() => setHistoryHabit(null)} />
          </View>
        </View>
      </Modal>

      {/* Goal Check-In Modal */}
      <Modal
        visible={Boolean(checkInGoal)}
        transparent
        animationType="slide"
        onRequestClose={() => setCheckInGoal(null)}
      >
        <KeyboardAvoidingView
          style={[styles.overlay, { backgroundColor: tokens.bg.overlay }]}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.flexItem} onPress={() => setCheckInGoal(null)} />
          <View
            style={[
              styles.sheet,
              { backgroundColor: tokens.bg.surface, borderColor: tokens.border.subtle },
            ]}
          >
            <AppText variant="h2">{checkInGoal?.title}</AppText>
            <View style={styles.rowGap}>
              {GOAL_CONFIDENCES.map((c) => {
                const active = c === checkInConfidence;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setCheckInConfidence(c)}
                    style={[
                      styles.confPill,
                      {
                        backgroundColor: active ? tokens.accent.primarySubtle : tokens.bg.elevated,
                        borderColor: active ? tokens.accent.primary : tokens.border.subtle,
                      },
                    ]}
                  >
                    <AppText variant="caption" color={active ? "brand" : "secondary"}>
                      {c.replace("_", " ")}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <AppInput
              label="Check-in note"
              placeholder="Progress summary or blockers..."
              value={checkInNote}
              onChangeText={setCheckInNote}
              multiline
              error={checkInError}
            />
            <View style={styles.rowGap}>
              <AppButton
                label="Cancel"
                variant="secondary"
                onPress={() => setCheckInGoal(null)}
                style={styles.flexItem}
              />
              <AppButton
                label="Save Check-In"
                variant="primary"
                loading={logGoalCheckIn.isPending}
                onPress={() => void handleSaveGoalCheckIn()}
                style={styles.flexItem}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    gap: Spacing.sm,
  },
  listGap: {
    gap: Spacing.sm,
  },
  habitCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.md,
  },
  flexItem: {
    flex: 1,
  },
  checkCircle: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    borderRadius: Radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
  },
  stepperBtn: {
    minHeight: MinTouchTarget,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.md,
    justifyContent: "center",
  },
  track: {
    height: 6,
    borderRadius: Radii.full,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: Radii.full,
  },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: Radii.lg,
    borderTopRightRadius: Radii.lg,
    borderTopWidth: 1,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  confPill: {
    flex: 1,
    minHeight: 38,
    borderRadius: Radii.sm,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
