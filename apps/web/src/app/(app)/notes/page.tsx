"use client";

import {
  CreateNoteLinkSchema,
  CreateNoteSchema,
  NOTE_LINK_TARGET_TYPES,
  UpdateNoteSchema,
  type NoteDto,
  type NoteLinkTargetType,
} from "@lifeos/shared";
import {
  Archive,
  Eye,
  FileText,
  Link2,
  Loader2,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  Unlink,
} from "lucide-react";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { Textarea } from "@/components/ui/textarea";
import { useGoals } from "@/hooks/use-goals";
import {
  useCreateNote,
  useDeleteNote,
  useLinkNoteEntity,
  useNoteTags,
  useNotes,
  useRestoreNote,
  useUnlinkNoteEntity,
  useUpdateNote,
} from "@/hooks/use-notes";
import { useProjects } from "@/hooks/use-projects";
import { useTasks } from "@/hooks/use-tasks";
import { cn } from "@/lib/cn";

type NoteViewFilter = "all" | "pinned" | "archived" | "trash";

/**
 * Safe pure-React Markdown preview renderer (no HTML injection or javascript: URLs).
 */
function SafeMarkdownPreview({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  return (
    <div className="space-y-2 text-sm leading-relaxed text-ink">
      {lines.map((line, index) => {
        if (line.startsWith("### ")) {
          return (
            <h3 key={index} className="pt-2 text-sm font-semibold text-ink">
              {line.slice(4)}
            </h3>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h2 key={index} className="pt-2 text-base font-semibold text-ink">
              {line.slice(3)}
            </h2>
          );
        }
        if (line.startsWith("# ")) {
          return (
            <h1 key={index} className="pt-2 text-lg font-semibold text-ink">
              {line.slice(2)}
            </h1>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={index} className="flex gap-2 pl-2">
              <span className="text-ink-muted">•</span>
              <span>{line.slice(2)}</span>
            </div>
          );
        }
        if (!line.trim()) {
          return <div key={index} className="h-2" />;
        }
        return <p key={index}>{line}</p>;
      })}
    </div>
  );
}

interface NoteEditorBodyProps {
  selectedNote: NoteDto;
  previewMode: boolean;
  setPreviewMode: (value: boolean) => void;
  entityChoicesByType: Record<NoteLinkTargetType, Array<{ id: string; label: string }>>;
  entityLookup: Map<string, string>;
}

function NoteEditorBody({
  selectedNote,
  previewMode,
  setPreviewMode,
  entityChoicesByType,
  entityLookup,
}: NoteEditorBodyProps) {
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();
  const restoreNote = useRestoreNote();
  const linkEntity = useLinkNoteEntity();
  const unlinkEntity = useUnlinkNoteEntity();

  const [title, setTitle] = React.useState(selectedNote.title);
  const [folder, setFolder] = React.useState(selectedNote.folder ?? "");
  const [tagsInput, setTagsInput] = React.useState(selectedNote.tags.map((t) => t.name).join(", "));
  const [contentMarkdown, setContentMarkdown] = React.useState(selectedNote.contentMarkdown);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const [linkTargetType, setLinkTargetType] = React.useState<NoteLinkTargetType>("TASK");
  const [linkTargetId, setLinkTargetId] = React.useState("");

  const entityChoices = entityChoicesByType[linkTargetType];

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();

    const tags = tagsInput
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const parsed = UpdateNoteSchema.safeParse({
      title,
      contentMarkdown,
      folder: folder.trim() ? folder.trim() : null,
      tags,
    });

    if (!parsed.success) {
      setSaveError(parsed.error.issues[0]?.message ?? "Invalid note fields");
      return;
    }

    setSaveError(null);
    await updateNote.mutateAsync({ noteId: selectedNote.id, input: parsed.data });
  };

  const handleAddLink = async () => {
    if (!linkTargetId) return;
    const parsed = CreateNoteLinkSchema.safeParse({
      targetType: linkTargetType,
      targetId: linkTargetId,
    });
    if (!parsed.success) return;
    await linkEntity.mutateAsync({ noteId: selectedNote.id, input: parsed.data });
    setLinkTargetId("");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={previewMode ? "secondary" : "primary"}
            onClick={() => setPreviewMode(false)}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
          <Button
            size="sm"
            variant={previewMode ? "primary" : "secondary"}
            onClick={() => setPreviewMode(true)}
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!selectedNote.deletedAt ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                aria-label={selectedNote.isPinned ? "Unpin note" : "Pin note"}
                onClick={() =>
                  void updateNote.mutateAsync({
                    noteId: selectedNote.id,
                    input: { isPinned: !selectedNote.isPinned },
                  })
                }
              >
                <Pin
                  className={cn(
                    "h-3.5 w-3.5",
                    selectedNote.isPinned ? "text-brand" : "text-ink-muted",
                  )}
                />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={selectedNote.isArchived ? "Unarchive note" : "Archive note"}
                onClick={() =>
                  void updateNote.mutateAsync({
                    noteId: selectedNote.id,
                    input: { isArchived: !selectedNote.isArchived },
                  })
                }
              >
                <Archive className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Move note to trash"
                onClick={() =>
                  void deleteNote.mutateAsync({
                    noteId: selectedNote.id,
                    permanent: false,
                  })
                }
              >
                <Trash2 className="h-3.5 w-3.5 text-danger" />
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void restoreNote.mutateAsync(selectedNote.id)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() =>
                  void deleteNote.mutateAsync({
                    noteId: selectedNote.id,
                    permanent: true,
                  })
                }
              >
                Delete Forever
              </Button>
            </>
          )}
        </div>
      </div>

      {previewMode ? (
        <div className="space-y-4">
          <h2 className="text-xl font-semibold text-ink">{title}</h2>
          <SafeMarkdownPreview markdown={contentMarkdown} />
        </div>
      ) : (
        <form onSubmit={handleSaveNote} className="space-y-3">
          <div>
            <label htmlFor="note-title" className="mb-1 block text-xs text-ink-secondary">
              Title
            </label>
            <Input id="note-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="note-folder" className="mb-1 block text-xs text-ink-secondary">
                Folder
              </label>
              <Input
                id="note-folder"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="Architecture / Weekly Reviews"
              />
            </div>
            <div>
              <label htmlFor="note-tags" className="mb-1 block text-xs text-ink-secondary">
                Tags (comma separated)
              </label>
              <Input
                id="note-tags"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="roadmap, q1"
              />
            </div>
          </div>

          <div>
            <label htmlFor="note-body" className="mb-1 block text-xs text-ink-secondary">
              Markdown Content
            </label>
            <Textarea
              id="note-body"
              rows={10}
              value={contentMarkdown}
              onChange={(e) => setContentMarkdown(e.target.value)}
              className="font-mono text-xs"
            />
          </div>

          {saveError ? (
            <p role="alert" className="text-xs text-danger">
              {saveError}
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={updateNote.isPending}>
              {updateNote.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save Note
            </Button>
          </div>
        </form>
      )}

      {/* Entity Links */}
      <div className="space-y-2.5 border-t border-line pt-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
          <Link2 className="h-3.5 w-3.5" />
          Linked Work Items
        </div>

        <div className="flex flex-wrap gap-2">
          <Select
            aria-label="Entity type to link"
            value={linkTargetType}
            onChange={(e) => {
              setLinkTargetType(e.target.value as NoteLinkTargetType);
              setLinkTargetId("");
            }}
            className="w-32"
          >
            {NOTE_LINK_TARGET_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Entity target to link"
            value={linkTargetId}
            onChange={(e) => setLinkTargetId(e.target.value)}
            className="min-w-[180px] flex-1"
          >
            <option value="">Choose {linkTargetType.toLowerCase()}...</option>
            {entityChoices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!linkTargetId || linkEntity.isPending}
            onClick={() => void handleAddLink()}
          >
            Link
          </Button>
        </div>

        {selectedNote.links.length === 0 ? (
          <p className="text-xs text-ink-muted">No linked tasks, projects, or goals.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {selectedNote.links.map((link) => (
              <Badge key={link.id} variant="neutral" className="gap-1.5 py-1">
                <span>
                  {link.targetType}:{" "}
                  {entityLookup.get(`${link.targetType}:${link.targetId}`) ??
                    link.targetId.slice(0, 8)}
                </span>
                <button
                  type="button"
                  aria-label={`Unlink ${link.id}`}
                  onClick={() =>
                    void unlinkEntity.mutateAsync({
                      noteId: selectedNote.id,
                      linkId: link.id,
                    })
                  }
                  className="text-ink-muted hover:text-danger"
                >
                  <Unlink className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function NotesPage() {
  const [view, setView] = React.useState<NoteViewFilter>("all");
  const [selectedTag, setSelectedTag] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [selectedNoteId, setSelectedNoteId] = React.useState<string | null>(null);
  const [previewMode, setPreviewMode] = React.useState(false);

  const notesQuery = useNotes({
    search: search.trim() || undefined,
    tag: selectedTag || undefined,
    isPinned: view === "pinned" ? true : undefined,
    isArchived: view === "archived",
    includeDeleted: view === "trash",
    limit: 100,
  });
  const tagsQuery = useNoteTags();
  const tasksQuery = useTasks({ view: "all", limit: 100 });
  const projectsQuery = useProjects({ limit: 100 });
  const goalsQuery = useGoals({ limit: 100 });
  const createNote = useCreateNote();

  const rawNotes = React.useMemo(() => notesQuery.data?.data ?? [], [notesQuery.data?.data]);
  const notes = React.useMemo(
    () =>
      view === "trash"
        ? rawNotes.filter((n) => n.deletedAt !== null)
        : rawNotes.filter((n) => n.deletedAt === null),
    [rawNotes, view],
  );

  const selectedNote: NoteDto | null = React.useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? notes[0] ?? null,
    [notes, selectedNoteId],
  );

  const entityChoicesByType = React.useMemo(
    () => ({
      TASK: (tasksQuery.data?.data ?? []).map((t) => ({ id: t.id, label: t.title })),
      PROJECT: (projectsQuery.data?.data ?? []).map((p) => ({ id: p.id, label: p.title })),
      GOAL: (goalsQuery.data?.data ?? []).map((g) => ({ id: g.id, label: g.title })),
    }),
    [tasksQuery.data?.data, projectsQuery.data?.data, goalsQuery.data?.data],
  );

  const entityLookup = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasksQuery.data?.data ?? []) map.set(`TASK:${t.id}`, t.title);
    for (const p of projectsQuery.data?.data ?? []) map.set(`PROJECT:${p.id}`, p.title);
    for (const g of goalsQuery.data?.data ?? []) map.set(`GOAL:${g.id}`, g.title);
    return map;
  }, [tasksQuery.data?.data, projectsQuery.data?.data, goalsQuery.data?.data]);

  const handleCreateNote = async () => {
    const payload = CreateNoteSchema.parse({
      title: "Untitled Note",
      contentMarkdown: "",
      isPinned: view === "pinned",
      tags: selectedTag ? [selectedTag] : [],
    });
    const created = await createNote.mutateAsync(payload);
    setSelectedNoteId(created.id);
    setPreviewMode(false);
  };

  const tags = tagsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notes"
        description="Capture Markdown knowledge docs, organize with tags, and link directly to work."
        actions={
          <Button size="sm" disabled={createNote.isPending} onClick={() => void handleCreateNote()}>
            {createNote.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            New Note
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Pane 1: Views & Tags */}
        <Card className="lg:col-span-3">
          <CardContent className="space-y-5 p-4">
            <div className="space-y-1">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Library
              </p>
              {(
                [
                  { id: "all", label: "All Notes", icon: FileText },
                  { id: "pinned", label: "Pinned", icon: Pin },
                  { id: "archived", label: "Archived", icon: Archive },
                  { id: "trash", label: "Trash", icon: Trash2 },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setView(item.id);
                      setSelectedNoteId(null);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-xs font-medium transition-colors",
                      view === item.id
                        ? "bg-brand-subtle text-brand"
                        : "text-ink-secondary hover:bg-elevated hover:text-ink",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5 border-t border-line pt-4">
              <div className="flex items-center justify-between px-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Tags
                </p>
                {selectedTag ? (
                  <button
                    type="button"
                    onClick={() => setSelectedTag("")}
                    className="text-[11px] text-brand hover:underline"
                  >
                    Clear
                  </button>
                ) : null}
              </div>

              {tags.length === 0 ? (
                <p className="px-2 text-xs text-ink-muted">No tags yet</p>
              ) : (
                <div className="flex flex-wrap gap-1.5 px-1">
                  {tags.map((tag) => (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => setSelectedTag((prev) => (prev === tag.slug ? "" : tag.slug))}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                        selectedTag === tag.slug
                          ? "border-brand bg-brand-subtle text-brand"
                          : "border-line bg-surface text-ink-secondary hover:bg-elevated",
                      )}
                    >
                      <Tag className="h-2.5 w-2.5" />
                      {tag.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Pane 2: Note List */}
        <Card className="lg:col-span-3">
          <CardContent className="space-y-3 p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes..."
                aria-label="Search notes"
                className="pl-8"
              />
            </div>

            {notesQuery.isLoading ? (
              <CardListSkeleton rows={4} />
            ) : notesQuery.isError ? (
              <ErrorState
                message={notesQuery.error.message}
                onRetry={() => void notesQuery.refetch()}
              />
            ) : notes.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No notes here"
                description="Create a new note or switch views to browse existing knowledge."
              />
            ) : (
              <ul className="space-y-1.5">
                {notes.map((note) => {
                  const active = selectedNote?.id === note.id;
                  return (
                    <li key={note.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedNoteId(note.id)}
                        className={cn(
                          "w-full rounded-[8px] border p-2.5 text-left transition-colors",
                          active
                            ? "border-brand bg-brand-subtle/60"
                            : "border-line bg-surface hover:bg-elevated/60",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-ink">
                            {note.title}
                          </span>
                          {note.isPinned ? <Pin className="h-3 w-3 shrink-0 text-brand" /> : null}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] text-ink-secondary">
                          {note.contentMarkdown || "Empty note"}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Pane 3: Editor & Entity Links */}
        <Card className="lg:col-span-6">
          <CardContent className="p-5">
            {!selectedNote ? (
              <EmptyState
                icon={FileText}
                title="Select or create a note"
                description="Choose a note from the list or start a fresh document."
              />
            ) : (
              <NoteEditorBody
                key={`${selectedNote.id}:${selectedNote.updatedAt}`}
                selectedNote={selectedNote}
                previewMode={previewMode}
                setPreviewMode={setPreviewMode}
                entityChoicesByType={entityChoicesByType}
                entityLookup={entityLookup}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
