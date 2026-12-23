import { Ionicons } from "@expo/vector-icons";
import { CreateNoteSchema } from "@lifeos/shared";
import { useRouter } from "expo-router";
import * as React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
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
import { Radii, Spacing } from "@/constants/theme";
import { useCreateNote, useNoteTags, useNotes } from "@/hooks/use-notes";
import { useLifeOsTheme } from "@/providers/theme-provider";

export default function NotesIndexScreen() {
  const router = useRouter();
  const { tokens } = useLifeOsTheme();

  const [view, setView] = React.useState<"all" | "pinned" | "trash">("all");
  const [selectedTag, setSelectedTag] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [refreshing, setRefreshing] = React.useState(false);

  const notesQuery = useNotes({
    search: search.trim() || undefined,
    tag: selectedTag || undefined,
    isPinned: view === "pinned" ? true : undefined,
    includeDeleted: view === "trash",
    limit: 100,
  });
  const tagsQuery = useNoteTags();
  const createNote = useCreateNote();

  const notes = React.useMemo(() => {
    const raw = notesQuery.data?.data ?? [];
    return view === "trash"
      ? raw.filter((n) => n.deletedAt !== null)
      : raw.filter((n) => n.deletedAt === null);
  }, [notesQuery.data?.data, view]);

  const handleCreate = async () => {
    const payload = CreateNoteSchema.parse({
      title: "Untitled Note",
      contentMarkdown: "",
      isPinned: view === "pinned",
      tags: selectedTag ? [selectedTag] : [],
    });
    const created = await createNote.mutateAsync(payload);
    router.push(`/notes/${created.id}`);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([notesQuery.refetch(), tagsQuery.refetch()]);
    setRefreshing(false);
  };

  const tags = tagsQuery.data ?? [];

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={() => void handleRefresh()}>
      <View style={styles.rowBetween}>
        <SegmentedTabs
          value={view}
          onChange={setView}
          options={[
            { value: "all", label: "All" },
            { value: "pinned", label: "Pinned" },
            { value: "trash", label: "Trash" },
          ]}
        />
      </View>

      <View style={styles.rowGap}>
        <View style={styles.flexItem}>
          <AppInput
            placeholder="Search notes..."
            value={search}
            onChangeText={setSearch}
            accessibilityLabel="Search notes"
          />
        </View>
        <AppButton
          label="New"
          size="md"
          loading={createNote.isPending}
          onPress={() => void handleCreate()}
          icon={<Ionicons name="add" size={16} color={tokens.text.inverse} />}
        />
      </View>

      {tags.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {tags.map((t) => {
            const active = selectedTag === t.slug;
            return (
              <Pressable
                key={t.id}
                onPress={() => setSelectedTag(active ? "" : t.slug)}
                style={[
                  styles.tagChip,
                  {
                    backgroundColor: active ? tokens.accent.primarySubtle : tokens.bg.surface,
                    borderColor: active ? tokens.accent.primary : tokens.border.subtle,
                  },
                ]}
              >
                <AppText variant="caption" color={active ? "brand" : "secondary"}>
                  #{t.name}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {notesQuery.isLoading ? (
        <LoadingState label="Loading notes..." />
      ) : notesQuery.isError ? (
        <ErrorState message={notesQuery.error.message} onRetry={() => void notesQuery.refetch()} />
      ) : notes.length === 0 ? (
        <EmptyState
          icon="document-text-outline"
          title="No notes found"
          description="Tap New to draft a Markdown note or search another view."
        />
      ) : (
        notes.map((note) => (
          <Pressable
            key={note.id}
            onPress={() => router.push(`/notes/${note.id}`)}
            accessibilityRole="button"
          >
            <AppCard style={{ gap: Spacing.xs }}>
              <View style={styles.rowBetween}>
                <AppText variant="h3" style={styles.flexItem} numberOfLines={1}>
                  {note.title}
                </AppText>
                {note.isPinned ? (
                  <Ionicons name="pin" size={16} color={tokens.accent.primary} />
                ) : null}
              </View>
              <AppText variant="caption" color="secondary" numberOfLines={2}>
                {note.contentMarkdown || "Empty note"}
              </AppText>
              <AppText variant="mono" color="muted" tabularNums>
                {note.updatedAt.slice(0, 10)}
              </AppText>
            </AppCard>
          </Pressable>
        ))
      )}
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
  chipsRow: {
    gap: Spacing.xs,
  },
  tagChip: {
    minHeight: 34,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.full,
    borderWidth: 1,
    justifyContent: "center",
  },
});
