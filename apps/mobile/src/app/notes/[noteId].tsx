import { CreateNoteLinkSchema, UpdateNoteSchema } from "@lifeos/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as React from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppBadge } from "@/components/ui/badge";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import { ErrorState, LoadingState, ScreenContainer } from "@/components/ui/screen";
import { Radii, Spacing } from "@/constants/theme";
import {
  useDeleteNote,
  useLinkNoteEntity,
  useNote,
  useRestoreNote,
  useUnlinkNoteEntity,
  useUpdateNote,
} from "@/hooks/use-notes";
import { useTasks } from "@/hooks/use-tasks";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { triggerSuccessHaptic } from "@/services/haptics";

export default function NoteDetailScreen() {
  const { noteId } = useLocalSearchParams<{ noteId: string }>();
  const router = useRouter();
  const { tokens, reducedMotion } = useLifeOsTheme();

  const noteQuery = useNote(noteId ?? "");
  const tasksQuery = useTasks({ view: "all", limit: 20 });
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();
  const restoreNote = useRestoreNote();
  const linkEntity = useLinkNoteEntity();
  const unlinkEntity = useUnlinkNoteEntity();

  const note = noteQuery.data;

  const [title, setTitle] = React.useState("");
  const [contentMarkdown, setContentMarkdown] = React.useState("");
  const [tagsInput, setTagsInput] = React.useState("");
  const [preview, setPreview] = React.useState(false);
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [savedNotice, setSavedNotice] = React.useState(false);

  const syncedKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!note) return;
    const key = `${note.id}:${note.updatedAt}`;
    if (syncedKeyRef.current === key) return;
    syncedKeyRef.current = key;
    setTitle(note.title);
    setContentMarkdown(note.contentMarkdown);
    setTagsInput(note.tags.map((t) => t.name).join(", "));
  }, [note]);

  if (noteQuery.isLoading) {
    return (
      <ScreenContainer>
        <LoadingState label="Loading note..." />
      </ScreenContainer>
    );
  }

  if (noteQuery.isError || !note) {
    return (
      <ScreenContainer>
        <ErrorState
          message={noteQuery.error?.message ?? "Note not found"}
          onRetry={() => void noteQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const appendSnippet = (snippet: string) => {
    setContentMarkdown((prev) => (prev ? `${prev}\n${snippet}` : snippet));
  };

  const handleSave = async () => {
    setValidationError(null);
    setSavedNotice(false);
    const tags = tagsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const parsed = UpdateNoteSchema.safeParse({
      title,
      contentMarkdown,
      tags,
    });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? "Note title is required.");
      return;
    }
    await updateNote.mutateAsync({ noteId: note.id, input: parsed.data });
    await triggerSuccessHaptic(reducedMotion);
    setSavedNotice(true);
  };

  const handleQuickLinkTask = async (taskId: string) => {
    const parsed = CreateNoteLinkSchema.safeParse({ targetType: "TASK", targetId: taskId });
    if (!parsed.success) return;
    await linkEntity.mutateAsync({ noteId: note.id, input: parsed.data });
  };

  const handleDelete = () => {
    Alert.alert(
      note.deletedAt ? "Delete Permanently" : "Move to Trash",
      note.deletedAt ? "Permanently remove this note?" : "Notes remain in Trash for 30 days.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: note.deletedAt ? "Delete Forever" : "Move to Trash",
          style: "destructive",
          onPress: async () => {
            await deleteNote.mutateAsync({ noteId: note.id, permanent: Boolean(note.deletedAt) });
            router.back();
          },
        },
      ],
    );
  };

  const recentTasks = (tasksQuery.data?.data ?? []).slice(0, 4);

  return (
    <ScreenContainer keyboardAvoiding>
      <View style={styles.toolbar}>
        <AppButton
          label={preview ? "Edit" : "Preview"}
          size="sm"
          variant="secondary"
          onPress={() => setPreview((p) => !p)}
        />
        <AppButton
          label={note.isPinned ? "Unpin" : "Pin"}
          size="sm"
          variant="secondary"
          onPress={() =>
            void updateNote.mutateAsync({
              noteId: note.id,
              input: { isPinned: !note.isPinned },
            })
          }
        />
        {note.deletedAt ? (
          <AppButton
            label="Restore"
            size="sm"
            variant="secondary"
            onPress={() => void restoreNote.mutateAsync(note.id)}
          />
        ) : null}
        <AppButton label="Delete" size="sm" variant="destructive" onPress={handleDelete} />
      </View>

      <AppCard style={styles.card}>
        {preview ? (
          <>
            <AppText variant="h1">{title}</AppText>
            <AppText variant="body">{contentMarkdown || "Empty note."}</AppText>
          </>
        ) : (
          <>
            <AppInput label="Title" value={title} onChangeText={setTitle} />
            <AppInput
              label="Tags (comma separated)"
              placeholder="architecture, roadmap"
              value={tagsInput}
              onChangeText={setTagsInput}
            />
            <View style={styles.fmtBar}>
              {[
                { label: "# Heading", snippet: "## " },
                { label: "Bold", snippet: "**bold text**" },
                { label: "Checklist", snippet: "- [ ] Action item" },
                { label: "Code", snippet: "`code`" },
              ].map((btn) => (
                <Pressable
                  key={btn.label}
                  onPress={() => appendSnippet(btn.snippet)}
                  style={[
                    styles.fmtChip,
                    { backgroundColor: tokens.bg.elevated, borderColor: tokens.border.subtle },
                  ]}
                >
                  <AppText variant="caption" color="secondary">
                    {btn.label}
                  </AppText>
                </Pressable>
              ))}
            </View>
            <AppInput
              label="Markdown Body"
              value={contentMarkdown}
              onChangeText={setContentMarkdown}
              multiline
              style={styles.bodyInput}
            />
          </>
        )}

        {validationError ? (
          <AppText variant="caption" color="danger">
            {validationError}
          </AppText>
        ) : null}
        {savedNotice ? (
          <AppText variant="caption" color="success">
            Note saved.
          </AppText>
        ) : null}

        {!preview ? (
          <AppButton
            label="Save Note"
            variant="primary"
            loading={updateNote.isPending}
            onPress={() => void handleSave()}
          />
        ) : null}
      </AppCard>

      {/* Linked Work Items */}
      <AppCard style={styles.card}>
        <AppText variant="h3">Linked Work ({note.links.length})</AppText>
        {note.links.map((link) => (
          <View key={link.id} style={styles.linkRow}>
            <AppBadge
              label={`${link.targetType}: ${link.targetId.slice(0, 8)}`}
              variant="neutral"
            />
            <AppButton
              label="Unlink"
              size="sm"
              variant="ghost"
              onPress={() => void unlinkEntity.mutateAsync({ noteId: note.id, linkId: link.id })}
            />
          </View>
        ))}
        {recentTasks.length > 0 ? (
          <View style={styles.quickLinkWrap}>
            <AppText variant="caption" color="secondary">
              Quick link a task:
            </AppText>
            <View style={styles.fmtBar}>
              {recentTasks.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => void handleQuickLinkTask(t.id)}
                  style={[
                    styles.fmtChip,
                    { backgroundColor: tokens.bg.elevated, borderColor: tokens.border.subtle },
                  ]}
                >
                  <AppText variant="caption" color="brand" numberOfLines={1}>
                    + {t.title}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.xs,
  },
  card: {
    gap: Spacing.md,
  },
  fmtBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.xs,
  },
  fmtChip: {
    minHeight: 34,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.full,
    borderWidth: 1,
    justifyContent: "center",
    maxWidth: 200,
  },
  bodyInput: {
    minHeight: 180,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  quickLinkWrap: {
    gap: Spacing.xs,
  },
});
