import { Ionicons } from "@expo/vector-icons";
import { CreateNoteSchema, CreateTaskSchema } from "@lifeos/shared";
import { useRouter } from "expo-router";
import * as React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppButton } from "@/components/ui/button";
import { AppInput } from "@/components/ui/input";
import { SegmentedTabs } from "@/components/ui/screen";
import { Radii, Spacing } from "@/constants/theme";
import { useCreateNote } from "@/hooks/use-notes";
import { useCreateTask } from "@/hooks/use-tasks";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { triggerSuccessHaptic } from "@/services/haptics";

interface QuickCaptureModalProps {
  visible: boolean;
  onClose: () => void;
}

export function QuickCaptureModal({ visible, onClose }: QuickCaptureModalProps) {
  const router = useRouter();
  const { tokens, reducedMotion } = useLifeOsTheme();
  const createTask = useCreateTask();
  const createNote = useCreateNote();

  const [mode, setMode] = React.useState<"task" | "note">("task");
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const handleSave = async () => {
    setError(null);
    if (mode === "task") {
      const parsed = CreateTaskSchema.safeParse({
        title,
        description: body.trim() || undefined,
        status: "TODO",
        priority: "MEDIUM",
        tags: [],
        sortOrder: 0,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Task title is required");
        return;
      }
      await createTask.mutateAsync(parsed.data);
    } else {
      const parsed = CreateNoteSchema.safeParse({
        title,
        contentMarkdown: body,
        isPinned: false,
        tags: [],
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Note title is required");
        return;
      }
      await createNote.mutateAsync(parsed.data);
    }

    await triggerSuccessHaptic(reducedMotion);
    setTitle("");
    setBody("");
    onClose();
  };

  const handleAskAi = () => {
    onClose();
    router.push("/(tabs)/assistant");
  };

  const busy = createTask.isPending || createNote.isPending;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: tokens.bg.overlay }]}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Pressable
          style={styles.backdropDismiss}
          onPress={onClose}
          accessibilityLabel="Close quick capture"
        />
        <View
          style={[
            styles.sheet,
            { backgroundColor: tokens.bg.surface, borderColor: tokens.border.subtle },
          ]}
        >
          <View style={styles.sheetHeader}>
            <AppText variant="h2">Quick Capture</AppText>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Dismiss quick capture"
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={22} color={tokens.text.secondary} />
            </Pressable>
          </View>

          <SegmentedTabs
            value={mode}
            onChange={(next) => {
              setMode(next);
              setError(null);
            }}
            options={[
              { value: "task", label: "New Task" },
              { value: "note", label: "New Note" },
            ]}
          />

          <AppInput
            label={mode === "task" ? "Task title" : "Note title"}
            placeholder={mode === "task" ? "Prepare weekly review..." : "Architecture notes..."}
            value={title}
            onChangeText={setTitle}
            error={error}
          />

          <AppInput
            label={mode === "task" ? "Notes (optional)" : "Markdown content"}
            placeholder="Add context..."
            value={body}
            onChangeText={setBody}
            multiline
          />

          {createTask.error || createNote.error ? (
            <AppText variant="caption" color="danger">
              {(createTask.error ?? createNote.error)?.message}
            </AppText>
          ) : null}

          <View style={styles.actions}>
            <AppButton
              label="Ask AI"
              variant="ai"
              size="md"
              onPress={handleAskAi}
              icon={<Ionicons name="sparkles" size={16} color={tokens.text.inverse} />}
              style={styles.flexBtn}
            />
            <AppButton
              label={mode === "task" ? "Save Task" : "Save Note"}
              variant="primary"
              size="md"
              loading={busy}
              onPress={() => void handleSave()}
              style={styles.flexBtn}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: Radii.lg,
    borderTopRightRadius: Radii.lg,
    borderTopWidth: 1,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  flexBtn: {
    flex: 1,
  },
});
