import { Ionicons } from "@expo/vector-icons";
import { CreateProjectMilestoneSchema } from "@lifeos/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as React from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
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
import { MinTouchTarget, Spacing } from "@/constants/theme";
import {
  useArchiveProject,
  useCreateMilestone,
  useDeleteProject,
  useProject,
  useUpdateMilestone,
} from "@/hooks/use-projects";
import { useTasks, useUpdateTask } from "@/hooks/use-tasks";
import { useLifeOsTheme } from "@/providers/theme-provider";

export default function ProjectDetailScreen() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const { tokens } = useLifeOsTheme();

  const projectQuery = useProject(projectId ?? "");
  const tasksQuery = useTasks({ projectId: projectId ?? "", limit: 100 });
  const archiveProject = useArchiveProject();
  const deleteProject = useDeleteProject();
  const createMilestone = useCreateMilestone();
  const updateMilestone = useUpdateMilestone();
  const updateTask = useUpdateTask();

  const [tab, setTab] = React.useState<"tasks" | "milestones">("tasks");
  const [milestoneTitle, setMilestoneTitle] = React.useState("");

  const project = projectQuery.data;

  if (projectQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState label="Loading project..." />
      </ScreenContainer>
    );
  }

  if (projectQuery.isError || !project) {
    return (
      <ScreenContainer>
        <ErrorState
          message={projectQuery.error?.message ?? "Project not found"}
          onRetry={() => void projectQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const tasks = (tasksQuery.data?.data ?? []).filter((t) => !t.parentTaskId);
  const milestones = project.milestones ?? [];

  const handleAddMilestone = async () => {
    const parsed = CreateProjectMilestoneSchema.safeParse({
      title: milestoneTitle,
      sortOrder: milestones.length,
    });
    if (!parsed.success) return;
    await createMilestone.mutateAsync({ projectId: project.id, input: parsed.data });
    setMilestoneTitle("");
  };

  const confirmDelete = () => {
    Alert.alert("Delete Project", "Choose what happens to tasks inside this project:", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Move Tasks to Inbox",
        onPress: async () => {
          await deleteProject.mutateAsync({
            projectId: project.id,
            taskDisposition: "MOVE_TO_INBOX",
          });
          router.back();
        },
      },
      {
        text: "Delete Project & Tasks",
        style: "destructive",
        onPress: async () => {
          await deleteProject.mutateAsync({
            projectId: project.id,
            taskDisposition: "DELETE_TASKS",
          });
          router.back();
        },
      },
    ]);
  };

  return (
    <ScreenContainer keyboardAvoiding>
      <AppCard style={{ gap: Spacing.xs }}>
        <View style={styles.rowBetween}>
          <AppText variant="h1" style={styles.flexItem}>
            {project.title}
          </AppText>
          <AppBadge label={project.status.replace("_", " ")} variant="brand" />
        </View>
        {project.description ? (
          <AppText variant="body" color="secondary">
            {project.description}
          </AppText>
        ) : null}
        <AppText variant="mono" color="muted" tabularNums>
          {project.progress.percentage}% complete • {project.progress.completedTasks}/
          {project.progress.totalTasks} tasks
        </AppText>
      </AppCard>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: "tasks", label: `Tasks (${tasks.length})` },
          { value: "milestones", label: `Milestones (${milestones.length})` },
        ]}
      />

      {tab === "tasks" ? (
        tasks.length === 0 ? (
          <EmptyState
            icon="checkbox-outline"
            title="No project tasks"
            description="Assign tasks to this project from Task Details."
          />
        ) : (
          <AppCard padded={false}>
            {tasks.map((task, idx) => {
              const done = task.status === "DONE";
              return (
                <View
                  key={task.id}
                  style={[
                    styles.listRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: tokens.border.subtle },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      void updateTask.mutateAsync({
                        taskId: task.id,
                        input: { status: done ? "TODO" : "DONE" },
                      })
                    }
                    style={styles.touchTarget}
                  >
                    <Ionicons
                      name={done ? "checkmark-circle" : "ellipse-outline"}
                      size={22}
                      color={done ? tokens.status.success : tokens.text.muted}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => router.push(`/tasks/${task.id}`)}
                    style={styles.flexItem}
                  >
                    <AppText variant="bodyMedium" color={done ? "muted" : "primary"}>
                      {task.title}
                    </AppText>
                  </Pressable>
                </View>
              );
            })}
          </AppCard>
        )
      ) : (
        <AppCard style={{ gap: Spacing.md }}>
          <View style={styles.rowGap}>
            <View style={styles.flexItem}>
              <AppInput
                placeholder="Add milestone..."
                value={milestoneTitle}
                onChangeText={setMilestoneTitle}
              />
            </View>
            <AppButton
              label="Add"
              variant="secondary"
              loading={createMilestone.isPending}
              disabled={!milestoneTitle.trim()}
              onPress={() => void handleAddMilestone()}
            />
          </View>
          {milestones.map((m) => (
            <Pressable
              key={m.id}
              onPress={() =>
                void updateMilestone.mutateAsync({
                  projectId: project.id,
                  milestoneId: m.id,
                  input: { isCompleted: !m.isCompleted },
                })
              }
              style={styles.listRow}
            >
              <Ionicons
                name={m.isCompleted ? "checkmark-circle" : "ellipse-outline"}
                size={20}
                color={m.isCompleted ? tokens.status.success : tokens.text.muted}
              />
              <AppText
                variant="body"
                color={m.isCompleted ? "muted" : "primary"}
                style={styles.flexItem}
              >
                {m.title}
              </AppText>
            </Pressable>
          ))}
        </AppCard>
      )}

      <View style={styles.rowGap}>
        <AppButton
          label={project.status === "ARCHIVED" ? "Archived" : "Archive"}
          variant="secondary"
          disabled={project.status === "ARCHIVED" || archiveProject.isPending}
          onPress={() => void archiveProject.mutateAsync(project.id)}
          style={styles.flexItem}
        />
        <AppButton
          label="Delete"
          variant="destructive"
          loading={deleteProject.isPending}
          onPress={confirmDelete}
          style={styles.flexItem}
        />
      </View>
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
    alignItems: "flex-end",
    gap: Spacing.sm,
  },
  flexItem: {
    flex: 1,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: MinTouchTarget + 4,
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
  },
  touchTarget: {
    minWidth: MinTouchTarget,
    minHeight: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
