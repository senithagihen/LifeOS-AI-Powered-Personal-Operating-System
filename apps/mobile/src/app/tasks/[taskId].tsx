import { Ionicons } from "@expo/vector-icons";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  UpdateTaskSchema,
  type TaskPriority,
  type TaskStatus,
} from "@lifeos/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as React from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import { ErrorState, LoadingState, ScreenContainer } from "@/components/ui/screen";
import { MinTouchTarget, Radii, Spacing } from "@/constants/theme";
import { useProjects } from "@/hooks/use-projects";
import { useCreateTask, useDeleteTask, useTask, useTasks, useUpdateTask } from "@/hooks/use-tasks";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { triggerLightHaptic, triggerSuccessHaptic } from "@/services/haptics";

export default function TaskDetailScreen() {
  const { taskId } = useLocalSearchParams<{ taskId: string }>();
  const router = useRouter();
  const { tokens, reducedMotion } = useLifeOsTheme();

  const taskQuery = useTask(taskId ?? "");
  const allTasksQuery = useTasks({ view: "all", includeSubtasks: true, limit: 100 });
  const projectsQuery = useProjects({ limit: 100 });

  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const createTask = useCreateTask();

  const task = taskQuery.data;

  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [status, setStatus] = React.useState<TaskStatus>("TODO");
  const [priority, setPriority] = React.useState<TaskPriority>("MEDIUM");
  const [dueDate, setDueDate] = React.useState("");
  const [estimatedMinutes, setEstimatedMinutes] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [newSubtask, setNewSubtask] = React.useState("");
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [savedNotice, setSavedNotice] = React.useState(false);

  const syncedKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!task) return;
    const key = `${task.id}:${task.updatedAt}`;
    if (syncedKeyRef.current === key) return;
    syncedKeyRef.current = key;
    setTitle(task.title);
    setDescription(task.description ?? "");
    setStatus(task.status);
    setPriority(task.priority);
    setDueDate(task.dueAt ? task.dueAt.slice(0, 10) : "");
    setEstimatedMinutes(task.estimatedMinutes ? String(task.estimatedMinutes) : "");
    setProjectId(task.projectId ?? "");
  }, [task]);

  const subtasks = React.useMemo(
    () => (allTasksQuery.data?.data ?? []).filter((t) => t.parentTaskId === taskId),
    [allTasksQuery.data?.data, taskId],
  );

  if (taskQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState label="Loading task details..." />
      </ScreenContainer>
    );
  }

  if (taskQuery.isError || !task) {
    return (
      <ScreenContainer>
        <ErrorState
          message={taskQuery.error?.message ?? "Task not found"}
          onRetry={() => void taskQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const handleSave = async () => {
    setValidationError(null);
    setSavedNotice(false);
    const parsedMinutes = estimatedMinutes.trim() ? Number(estimatedMinutes) : null;
    const parsed = UpdateTaskSchema.safeParse({
      title,
      description: description.trim() ? description.trim() : null,
      status,
      priority,
      dueAt: dueDate.trim() ? `${dueDate.trim()}T17:00:00.000Z` : null,
      estimatedMinutes:
        parsedMinutes !== null && Number.isFinite(parsedMinutes) ? Math.round(parsedMinutes) : null,
      projectId: projectId || null,
    });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? "Invalid task fields.");
      return;
    }
    await updateTask.mutateAsync({ taskId: task.id, input: parsed.data });
    await triggerSuccessHaptic(reducedMotion);
    setSavedNotice(true);
  };

  const handleAddSubtask = async () => {
    if (!newSubtask.trim()) return;
    await createTask.mutateAsync({
      title: newSubtask.trim(),
      parentTaskId: task.id,
      projectId: task.projectId ?? undefined,
      status: "TODO",
      priority: "MEDIUM",
      tags: [],
      sortOrder: subtasks.length,
    });
    setNewSubtask("");
  };

  const confirmDelete = () => {
    Alert.alert("Delete Task", "This soft-deletes the task. Continue?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await deleteTask.mutateAsync(task.id);
          router.back();
        },
      },
    ]);
  };

  const projects = projectsQuery.data?.data ?? [];

  return (
    <ScreenContainer keyboardAvoiding>
      <AppCard style={styles.card}>
        <AppInput label="Title" value={title} onChangeText={setTitle} />
        <AppInput label="Description" value={description} onChangeText={setDescription} multiline />

        <AppText variant="caption" color="secondary">
          Status
        </AppText>
        <View style={styles.chipsWrap}>
          {TASK_STATUSES.map((s) => {
            const active = s === status;
            return (
              <Pressable
                key={s}
                onPress={() => setStatus(s)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? tokens.accent.primarySubtle : tokens.bg.elevated,
                    borderColor: active ? tokens.accent.primary : tokens.border.subtle,
                  },
                ]}
              >
                <AppText variant="caption" color={active ? "brand" : "secondary"}>
                  {s.replace("_", " ")}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        <AppText variant="caption" color="secondary">
          Priority
        </AppText>
        <View style={styles.chipsWrap}>
          {TASK_PRIORITIES.map((p) => {
            const active = p === priority;
            return (
              <Pressable
                key={p}
                onPress={() => setPriority(p)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? tokens.accent.primarySubtle : tokens.bg.elevated,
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
        </View>

        <View style={styles.rowGap}>
          <View style={styles.flexItem}>
            <AppInput
              label="Due Date (YYYY-MM-DD)"
              placeholder="2026-12-30"
              value={dueDate}
              onChangeText={setDueDate}
            />
          </View>
          <View style={styles.flexItem}>
            <AppInput
              label="Estimate (min)"
              keyboardType="number-pad"
              placeholder="45"
              value={estimatedMinutes}
              onChangeText={setEstimatedMinutes}
            />
          </View>
        </View>

        <AppText variant="caption" color="secondary">
          Project
        </AppText>
        <View style={styles.chipsWrap}>
          <Pressable
            onPress={() => setProjectId("")}
            style={[
              styles.chip,
              {
                backgroundColor:
                  projectId === "" ? tokens.accent.primarySubtle : tokens.bg.elevated,
                borderColor: projectId === "" ? tokens.accent.primary : tokens.border.subtle,
              },
            ]}
          >
            <AppText variant="caption" color={projectId === "" ? "brand" : "secondary"}>
              Inbox
            </AppText>
          </Pressable>
          {projects.map((p) => {
            const active = p.id === projectId;
            return (
              <Pressable
                key={p.id}
                onPress={() => setProjectId(p.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? tokens.accent.primarySubtle : tokens.bg.elevated,
                    borderColor: active ? tokens.accent.primary : tokens.border.subtle,
                  },
                ]}
              >
                <AppText variant="caption" color={active ? "brand" : "secondary"}>
                  {p.title}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        {validationError ? (
          <AppText variant="caption" color="danger">
            {validationError}
          </AppText>
        ) : null}
        {savedNotice ? (
          <AppText variant="caption" color="success">
            Changes saved.
          </AppText>
        ) : null}

        <AppButton
          label="Save Changes"
          variant="primary"
          loading={updateTask.isPending}
          onPress={() => void handleSave()}
        />
      </AppCard>

      {!task.parentTaskId ? (
        <AppCard style={styles.card}>
          <AppText variant="h3">Subtasks ({subtasks.length})</AppText>
          <View style={styles.rowGap}>
            <View style={styles.flexItem}>
              <AppInput
                placeholder="Add a subtask..."
                value={newSubtask}
                onChangeText={setNewSubtask}
              />
            </View>
            <AppButton
              label="Add"
              variant="secondary"
              loading={createTask.isPending}
              disabled={!newSubtask.trim()}
              onPress={() => void handleAddSubtask()}
            />
          </View>
          {subtasks.map((sub) => {
            const done = sub.status === "DONE";
            return (
              <Pressable
                key={sub.id}
                onPress={() => {
                  void triggerLightHaptic(reducedMotion);
                  void updateTask.mutateAsync({
                    taskId: sub.id,
                    input: { status: done ? "TODO" : "DONE" },
                  });
                }}
                style={styles.subtaskRow}
              >
                <Ionicons
                  name={done ? "checkmark-circle" : "ellipse-outline"}
                  size={20}
                  color={done ? tokens.status.success : tokens.text.muted}
                />
                <AppText variant="body" color={done ? "muted" : "primary"} style={styles.flexItem}>
                  {sub.title}
                </AppText>
              </Pressable>
            );
          })}
        </AppCard>
      ) : null}

      <AppButton
        label="Delete Task"
        variant="destructive"
        loading={deleteTask.isPending}
        onPress={confirmDelete}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.md,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.xs,
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.full,
    borderWidth: 1,
    justifyContent: "center",
  },
  rowGap: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: Spacing.sm,
  },
  flexItem: {
    flex: 1,
  },
  subtaskRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: MinTouchTarget,
    gap: Spacing.sm,
  },
});
