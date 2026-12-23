import { CreateProjectSchema, type ProjectStatus } from "@lifeos/shared";
import { useRouter } from "expo-router";
import * as React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppBadge } from "@/components/ui/badge";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, ScreenContainer } from "@/components/ui/screen";
import { Radii, Spacing } from "@/constants/theme";
import { useCreateProject, useProjects } from "@/hooks/use-projects";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { triggerSuccessHaptic } from "@/services/haptics";

function statusBadgeVariant(
  status: ProjectStatus,
): "brand" | "success" | "warning" | "info" | "neutral" {
  switch (status) {
    case "ACTIVE":
      return "brand";
    case "COMPLETED":
      return "success";
    case "ON_HOLD":
      return "warning";
    case "PLANNING":
      return "info";
    default:
      return "neutral";
  }
}

export default function ProjectsIndexScreen() {
  const router = useRouter();
  const { tokens, reducedMotion } = useLifeOsTheme();
  const projectsQuery = useProjects({ limit: 100 });
  const createProject = useCreateProject();

  const [createOpen, setCreateOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);

  const handleCreate = async () => {
    setFormError(null);
    const parsed = CreateProjectSchema.safeParse({
      title,
      description: description.trim() || undefined,
      status: "ACTIVE",
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Enter a project title.");
      return;
    }
    await createProject.mutateAsync(parsed.data);
    await triggerSuccessHaptic(reducedMotion);
    setTitle("");
    setDescription("");
    setCreateOpen(false);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await projectsQuery.refetch();
    setRefreshing(false);
  };

  const projects = projectsQuery.data?.data ?? [];

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={() => void handleRefresh()}>
      <View style={styles.rowBetween}>
        <AppText variant="h2">Active Initiatives</AppText>
        <AppButton label="New Project" size="sm" onPress={() => setCreateOpen(true)} />
      </View>

      {projectsQuery.isLoading ? (
        <LoadingState label="Loading projects..." />
      ) : projectsQuery.isError ? (
        <ErrorState
          message={projectsQuery.error.message}
          onRetry={() => void projectsQuery.refetch()}
        />
      ) : projects.length === 0 ? (
        <EmptyState
          icon="folder-open-outline"
          title="No projects yet"
          description="Create a project to coordinate tasks and milestones."
        />
      ) : (
        projects.map((project) => (
          <Pressable
            key={project.id}
            onPress={() => router.push(`/projects/${project.id}`)}
            accessibilityRole="button"
          >
            <AppCard style={{ gap: Spacing.sm }}>
              <View style={styles.rowBetween}>
                <AppText variant="h3" style={styles.flexItem}>
                  {project.title}
                </AppText>
                <AppBadge
                  label={project.status.replace("_", " ")}
                  variant={statusBadgeVariant(project.status)}
                />
              </View>
              {project.description ? (
                <AppText variant="caption" color="secondary" numberOfLines={2}>
                  {project.description}
                </AppText>
              ) : null}
              <View style={styles.rowBetween}>
                <AppText variant="caption" color="muted" tabularNums>
                  {project.progress.completedTasks}/{project.progress.totalTasks} tasks •{" "}
                  {project.progress.completedMilestones}/{project.progress.totalMilestones}{" "}
                  milestones
                </AppText>
                <AppText variant="mono" tabularNums>
                  {project.progress.percentage}%
                </AppText>
              </View>
              <View style={[styles.track, { backgroundColor: tokens.bg.elevated }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      backgroundColor: tokens.accent.primary,
                      width: `${project.progress.percentage}%`,
                    },
                  ]}
                />
              </View>
            </AppCard>
          </Pressable>
        ))
      )}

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
            <AppText variant="h2">New Project</AppText>
            <AppInput
              label="Title"
              placeholder="LifeOS Mobile v1"
              value={title}
              onChangeText={setTitle}
              error={formError}
            />
            <AppInput
              label="Description (optional)"
              placeholder="Key outcomes and milestones"
              value={description}
              onChangeText={setDescription}
              multiline
            />
            <View style={styles.rowGap}>
              <AppButton
                label="Cancel"
                variant="secondary"
                onPress={() => setCreateOpen(false)}
                style={styles.flexItem}
              />
              <AppButton
                label="Create"
                variant="primary"
                loading={createProject.isPending}
                onPress={() => void handleCreate()}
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
  flexItem: {
    flex: 1,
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
});
