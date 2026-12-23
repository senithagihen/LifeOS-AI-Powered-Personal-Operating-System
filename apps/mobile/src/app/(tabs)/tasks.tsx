import { Ionicons } from "@expo/vector-icons";
import {
  CreateTaskSchema,
  TASK_PRIORITIES,
  type TaskPriority,
  type TaskView,
} from "@lifeos/shared";
import { useRouter } from "expo-router";
import * as React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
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
import { useProjects } from "@/hooks/use-projects";
import { useCreateTask, useDeleteTask, useTasks, useUpdateTask } from "@/hooks/use-tasks";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { triggerLightHaptic, triggerSuccessHaptic } from "@/services/haptics";

export default function TasksTabScreen() {
  const router = useRouter();
  const { tokens, reducedMotion } = useLifeOsTheme();
  const [view, setView] = React.useState<TaskView>("today");
  const [priorityFilter, setPriorityFilter] = React.useState<TaskPriority | "">("");
  const [search, setSearch] = React.useState("");
  const [quickTitle, setQuickTitle] = React.useState("");

  const tasksQuery = useTasks({
    view,
    priority: priorityFilter || undefined,
    search: search.trim() || undefined,
    limit: 100,
  });
  const projectsQuery = useProjects({ limit: 50 });
  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();

  const [refreshing, setRefreshing] = React.useState(false);

  const projectMap = React.useMemo(
    () => new Map((projectsQuery.data?.data ?? []).map((p) => [p.id, p])),
    [projectsQuery.data?.data],
  );

  const tasks = React.useMemo(
    () => (tasksQuery.data?.data ?? []).filter((t) => !t.parentTaskId),
    [tasksQuery.data?.data],
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await tasksQuery.refetch();
    setRefreshing(false);
  };

  const handleQuickAdd = async () => {
    const parsed = CreateTaskSchema.safeParse({
      title: quickTitle,
      status: "TODO",
      priority: priorityFilter || "MEDIUM",
      dueAt: view === "today" ? new Date().toISOString() : undefined,
      tags: [],
      sortOrder: 0,
    });
    if (!parsed.success) return;
    await createTask.mutateAsync(parsed.data);
    await triggerSuccessHaptic(reducedMotion);
    setQuickTitle("");
  };

  return (
    <ScreenContainer
      keyboardAvoiding
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
    >
      <SegmentedTabs
        value={view}
        onChange={setView}
        options={[
          { value: "today", label: "Today" },
          { value: "inbox", label: "Inbox" },
          { value: "upcoming", label: "Upcoming" },
          { value: "all", label: "All" },
        ]}
      />

      {/* Search + Priority chips */}
      <View style={styles.filterBlock}>
        <AppInput
          placeholder="Search tasks..."
          value={search}
          onChangeText={setSearch}
          accessibilityLabel="Search tasks"
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <Pressable
            onPress={() => setPriorityFilter("")}
            style={[
              styles.filterChip,
              {
                backgroundColor:
                  priorityFilter === "" ? tokens.accent.primarySubtle : tokens.bg.surface,
                borderColor: priorityFilter === "" ? tokens.accent.primary : tokens.border.subtle,
              },
            ]}
          >
            <AppText variant="caption" color={priorityFilter === "" ? "brand" : "secondary"}>
              All Priorities
            </AppText>
          </Pressable>
          {TASK_PRIORITIES.map((p) => {
            const active = priorityFilter === p;
            return (
              <Pressable
                key={p}
                onPress={() => setPriorityFilter(active ? "" : p)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? tokens.accent.primarySubtle : tokens.bg.surface,
                    borderColor: active ? tokens.accent.primary : tokens.border.subtle,
                  },
                ]}
              >
                <AppText variant="caption" color={active ? "brand" : "secondary"}>
                  {p}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Inline Quick Add */}
      <View style={styles.quickAddRow}>
        <View style={styles.flexItem}>
          <AppInput
            placeholder={`Add task to ${view}...`}
            value={quickTitle}
            onChangeText={setQuickTitle}
            returnKeyType="done"
            onSubmitEditing={() => void handleQuickAdd()}
          />
        </View>
        <AppButton
          label="Add"
          size="md"
          loading={createTask.isPending}
          disabled={!quickTitle.trim()}
          onPress={() => void handleQuickAdd()}
        />
      </View>

      {/* Task List */}
      {tasksQuery.isLoading ? (
        <LoadingState label="Loading tasks..." />
      ) : tasksQuery.isError ? (
        <ErrorState message={tasksQuery.error.message} onRetry={() => void tasksQuery.refetch()} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon="checkbox-outline"
          title={`No tasks in ${view}`}
          description="Add a task above or switch views to browse your backlog."
        />
      ) : (
        <AppCard padded={false}>
          {tasks.map((task, idx) => {
            const done = task.status === "DONE";
            const project = task.projectId ? projectMap.get(task.projectId) : null;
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
                  accessibilityLabel={`Toggle ${task.title}`}
                  onPress={() => {
                    void triggerLightHaptic(reducedMotion);
                    void updateTask.mutateAsync({
                      taskId: task.id,
                      input: { status: done ? "TODO" : "DONE" },
                    });
                  }}
                  style={styles.touchIcon}
                >
                  <Ionicons
                    name={done ? "checkmark-circle" : "ellipse-outline"}
                    size={22}
                    color={done ? tokens.status.success : tokens.text.muted}
                  />
                </Pressable>

                <Pressable onPress={() => router.push(`/tasks/${task.id}`)} style={styles.taskBody}>
                  <AppText
                    variant="bodyMedium"
                    color={done ? "muted" : "primary"}
                    style={done ? styles.strike : undefined}
                  >
                    {task.title}
                  </AppText>
                  <View style={styles.metaRow}>
                    {project ? (
                      <AppText variant="caption" color="secondary">
                        {project.title}
                      </AppText>
                    ) : null}
                    {task.dueAt ? (
                      <AppText variant="mono" color="muted" tabularNums>
                        Due {task.dueAt.slice(0, 10)}
                      </AppText>
                    ) : null}
                    {task.subtaskStats && task.subtaskStats.total > 0 ? (
                      <AppText variant="mono" color="muted" tabularNums>
                        {task.subtaskStats.completed}/{task.subtaskStats.total}
                      </AppText>
                    ) : null}
                  </View>
                </Pressable>

                <AppBadge
                  label={task.priority}
                  variant={
                    task.priority === "URGENT"
                      ? "danger"
                      : task.priority === "HIGH"
                        ? "warning"
                        : "neutral"
                  }
                />

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${task.title}`}
                  onPress={() => void deleteTask.mutateAsync(task.id)}
                  style={styles.touchIcon}
                >
                  <Ionicons name="trash-outline" size={18} color={tokens.text.muted} />
                </Pressable>
              </View>
            );
          })}
        </AppCard>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  filterBlock: {
    gap: Spacing.sm,
  },
  chipsRow: {
    gap: Spacing.xs,
  },
  filterChip: {
    minHeight: 34,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.full,
    borderWidth: 1,
    justifyContent: "center",
  },
  quickAddRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: Spacing.sm,
  },
  flexItem: {
    flex: 1,
  },
  taskRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  touchIcon: {
    minWidth: MinTouchTarget,
    minHeight: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  taskBody: {
    flex: 1,
    gap: 2,
    paddingVertical: Spacing.xs,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  strike: {
    textDecorationLine: "line-through",
  },
});
