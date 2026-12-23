"use client";

import {
  CreateProjectMilestoneSchema,
  PROJECT_STATUSES,
  UpdateProjectSchema,
  type ProjectStatus,
  type TaskDto,
  type TaskStatus,
} from "@lifeos/shared";
import {
  Archive,
  ArrowLeft,
  Check,
  CheckSquare,
  FileText,
  Flag,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import * as React from "react";
import { CreateTaskDialog } from "@/components/tasks/create-task-dialog";
import { TaskDetailDialog } from "@/components/tasks/task-detail-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { Textarea } from "@/components/ui/textarea";
import { useNotes } from "@/hooks/use-notes";
import {
  useArchiveProject,
  useCreateMilestone,
  useDeleteMilestone,
  useDeleteProject,
  useProject,
  useUpdateMilestone,
  useUpdateProject,
} from "@/hooks/use-projects";
import { useTasks, useUpdateTask } from "@/hooks/use-tasks";
import { cn } from "@/lib/cn";

type ProjectTab = "tasks" | "milestones" | "notes";
type TaskLayout = "list" | "board";

const BOARD_COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "TODO", label: "To Do" },
  { status: "IN_PROGRESS", label: "In Progress" },
  { status: "DONE", label: "Done" },
];

export default function ProjectDetailPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = params.projectId;

  const projectQuery = useProject(projectId);
  const tasksQuery = useTasks({ projectId, includeSubtasks: true, limit: 100 });
  const notesQuery = useNotes({ limit: 100 });

  const updateProject = useUpdateProject();
  const archiveProject = useArchiveProject();
  const deleteProject = useDeleteProject();
  const createMilestone = useCreateMilestone();
  const updateMilestone = useUpdateMilestone();
  const deleteMilestone = useDeleteMilestone();
  const updateTask = useUpdateTask();

  const [tab, setTab] = React.useState<ProjectTab>("tasks");
  const [taskLayout, setTaskLayout] = React.useState<TaskLayout>("list");
  const [activeTaskId, setActiveTaskId] = React.useState<string | null>(null);

  const [editOpen, setEditOpen] = React.useState(false);
  const [editTitle, setEditTitle] = React.useState("");
  const [editDesc, setEditDesc] = React.useState("");
  const [editStatus, setEditStatus] = React.useState<ProjectStatus>("ACTIVE");

  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [taskDisposition, setTaskDisposition] = React.useState<"MOVE_TO_INBOX" | "DELETE_TASKS">(
    "MOVE_TO_INBOX",
  );

  const [milestoneTitle, setMilestoneTitle] = React.useState("");
  const [milestoneDue, setMilestoneDue] = React.useState("");
  const [milestoneError, setMilestoneError] = React.useState<string | null>(null);

  const project = projectQuery.data;

  const allTasks = React.useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data?.data]);
  const topLevelTasks = React.useMemo(() => allTasks.filter((t) => !t.parentTaskId), [allTasks]);
  const activeTask: TaskDto | null = React.useMemo(
    () => allTasks.find((t) => t.id === activeTaskId) ?? null,
    [allTasks, activeTaskId],
  );
  const activeSubtasks = React.useMemo(
    () => (activeTask ? allTasks.filter((t) => t.parentTaskId === activeTask.id) : []),
    [allTasks, activeTask],
  );

  const linkedNotes = React.useMemo(
    () =>
      (notesQuery.data?.data ?? []).filter((note) =>
        note.links.some((link) => link.targetType === "PROJECT" && link.targetId === projectId),
      ),
    [notesQuery.data?.data, projectId],
  );

  if (projectQuery.isLoading) {
    return <CardListSkeleton rows={4} />;
  }

  if (projectQuery.isError || !project) {
    return (
      <ErrorState
        message={projectQuery.error?.message ?? "Project not found"}
        onRetry={() => void projectQuery.refetch()}
      />
    );
  }

  const milestones = project.milestones ?? [];

  const handleSaveProject = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = UpdateProjectSchema.safeParse({
      title: editTitle,
      description: editDesc.trim() ? editDesc.trim() : null,
      status: editStatus,
    });
    if (!parsed.success) return;
    await updateProject.mutateAsync({ projectId, input: parsed.data });
    setEditOpen(false);
  };

  const handleAddMilestone = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = CreateProjectMilestoneSchema.safeParse({
      title: milestoneTitle,
      dueDate: milestoneDue || undefined,
      sortOrder: milestones.length,
    });
    if (!parsed.success) {
      setMilestoneError(parsed.error.issues[0]?.message ?? "Invalid milestone");
      return;
    }
    setMilestoneError(null);
    await createMilestone.mutateAsync({ projectId, input: parsed.data });
    setMilestoneTitle("");
    setMilestoneDue("");
  };

  const handleDeleteProject = async () => {
    await deleteProject.mutateAsync({ projectId, taskDisposition });
    setDeleteOpen(false);
    router.push("/projects");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-xs text-ink-secondary">
        <Link href="/projects" className="inline-flex items-center gap-1 hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Projects
        </Link>
      </div>

      <PageHeader
        title={project.title}
        description={project.description ?? "Project workspace, deliverables, and milestones"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CreateTaskDialog projects={[project]} defaultProjectId={project.id} />

            <Dialog
              open={editOpen}
              onOpenChange={(nextOpen) => {
                if (nextOpen) {
                  setEditTitle(project.title);
                  setEditDesc(project.description ?? "");
                  setEditStatus(project.status);
                }
                setEditOpen(nextOpen);
              }}
            >
              <DialogTrigger asChild>
                <Button size="sm" variant="secondary">
                  Edit Project
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Edit project</DialogTitle>
                  <DialogDescription>
                    Update project metadata or lifecycle status.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSaveProject} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="edit-proj-title"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Title
                    </label>
                    <Input
                      id="edit-proj-title"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-proj-desc"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Description
                    </label>
                    <Textarea
                      id="edit-proj-desc"
                      rows={3}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-proj-status"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Status
                    </label>
                    <Select
                      id="edit-proj-status"
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as ProjectStatus)}
                    >
                      {PROJECT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s.replace("_", " ")}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <DialogFooter>
                    <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={updateProject.isPending}>
                      Save Changes
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>

            <Button
              size="sm"
              variant="secondary"
              disabled={archiveProject.isPending || project.status === "ARCHIVED"}
              onClick={() => void archiveProject.mutateAsync(projectId)}
            >
              <Archive className="h-3.5 w-3.5" />
              {project.status === "ARCHIVED" ? "Archived" : "Archive"}
            </Button>

            <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="destructive">
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete project</DialogTitle>
                  <DialogDescription>
                    Choose what should happen to tasks assigned to this project.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-2.5 text-xs">
                  <label className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-line p-3">
                    <input
                      type="radio"
                      name="disposition"
                      checked={taskDisposition === "MOVE_TO_INBOX"}
                      onChange={() => setTaskDisposition("MOVE_TO_INBOX")}
                    />
                    <span>Move project tasks to Inbox (recommended)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-danger/30 bg-danger-subtle/40 p-3">
                    <input
                      type="radio"
                      name="disposition"
                      checked={taskDisposition === "DELETE_TASKS"}
                      onChange={() => setTaskDisposition("DELETE_TASKS")}
                    />
                    <span>Permanently soft-delete tasks with this project</span>
                  </label>
                </div>
                <DialogFooter>
                  <Button type="button" variant="secondary" onClick={() => setDeleteOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={deleteProject.isPending}
                    onClick={() => void handleDeleteProject()}
                  >
                    {deleteProject.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Confirm Delete
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        }
      />

      {/* Progress Strip */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="flex items-center gap-3">
            <Badge variant="brand">{project.status.replace("_", " ")}</Badge>
            <span className="text-xs text-ink-secondary tabular-nums">
              {project.progress.completedTasks}/{project.progress.totalTasks} tasks •{" "}
              {project.progress.completedMilestones}/{project.progress.totalMilestones} milestones
            </span>
          </div>
          <div className="flex min-w-[200px] items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-elevated">
              <div
                className="h-full rounded-full bg-brand transition-all"
                style={{ width: `${project.progress.percentage}%` }}
              />
            </div>
            <span className="font-mono text-xs font-semibold text-ink tabular-nums">
              {project.progress.percentage}%
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Project sections" className="flex gap-1.5">
          {(
            [
              { id: "tasks", label: `Tasks (${topLevelTasks.length})` },
              { id: "milestones", label: `Milestones (${milestones.length})` },
              { id: "notes", label: `Linked Notes (${linkedNotes.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                "rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors",
                tab === item.id
                  ? "bg-brand text-white"
                  : "border border-line bg-surface text-ink-secondary hover:bg-elevated",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === "tasks" ? (
          <div className="flex items-center gap-1 rounded-[8px] border border-line bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setTaskLayout("list")}
              aria-label="List view"
              className={cn(
                "rounded-[6px] px-2 py-1 text-xs",
                taskLayout === "list" ? "bg-elevated text-ink font-medium" : "text-ink-muted",
              )}
            >
              <List className="inline h-3.5 w-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setTaskLayout("board")}
              aria-label="Board view"
              className={cn(
                "rounded-[6px] px-2 py-1 text-xs",
                taskLayout === "board" ? "bg-elevated text-ink font-medium" : "text-ink-muted",
              )}
            >
              <LayoutGrid className="inline h-3.5 w-3.5" /> Board
            </button>
          </div>
        ) : null}
      </div>

      {/* Tasks Tab */}
      {tab === "tasks" ? (
        tasksQuery.isLoading ? (
          <CardListSkeleton rows={3} />
        ) : tasksQuery.isError ? (
          <ErrorState
            message={tasksQuery.error.message}
            onRetry={() => void tasksQuery.refetch()}
          />
        ) : topLevelTasks.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title="No tasks in this project"
            description="Create a task linked to this project to start tracking deliverables."
          />
        ) : taskLayout === "list" ? (
          <Card>
            <CardContent className="divide-y divide-line p-0">
              {topLevelTasks.map((task) => {
                const done = task.status === "DONE";
                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-elevated/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <button
                        type="button"
                        aria-label={`Toggle ${task.title}`}
                        onClick={() =>
                          void updateTask.mutateAsync({
                            taskId: task.id,
                            input: { status: done ? "TODO" : "DONE" },
                          })
                        }
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                          done ? "border-success bg-success text-white" : "border-line-strong",
                        )}
                      >
                        {done ? <Check className="h-3 w-3" /> : null}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTaskId(task.id)}
                        className={cn(
                          "truncate text-left text-sm font-medium",
                          done ? "text-ink-muted line-through" : "text-ink hover:text-brand",
                        )}
                      >
                        {task.title}
                      </button>
                    </div>
                    <Badge variant="neutral">{task.status.replace("_", " ")}</Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {BOARD_COLUMNS.map((col) => {
              const colTasks = topLevelTasks.filter((t) => t.status === col.status);
              return (
                <Card key={col.status}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm">{col.label}</CardTitle>
                      <Badge variant="neutral" className="tabular-nums">
                        {colTasks.length}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {colTasks.length === 0 ? (
                      <p className="py-4 text-center text-xs text-ink-muted">No tasks</p>
                    ) : (
                      colTasks.map((task) => (
                        <div
                          key={task.id}
                          className="rounded-[8px] border border-line bg-elevated/50 p-3 space-y-2"
                        >
                          <button
                            type="button"
                            onClick={() => setActiveTaskId(task.id)}
                            className="text-left text-xs font-medium text-ink hover:text-brand"
                          >
                            {task.title}
                          </button>
                          <div className="flex items-center justify-between">
                            <Badge variant="neutral">{task.priority}</Badge>
                            <Select
                              aria-label={`Change status for ${task.title}`}
                              value={task.status}
                              onChange={(e) =>
                                void updateTask.mutateAsync({
                                  taskId: task.id,
                                  input: { status: e.target.value as TaskStatus },
                                })
                              }
                              className="h-7 w-28 text-[11px]"
                            >
                              {BOARD_COLUMNS.map((option) => (
                                <option key={option.status} value={option.status}>
                                  {option.label}
                                </option>
                              ))}
                            </Select>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )
      ) : null}

      {/* Milestones Tab */}
      {tab === "milestones" ? (
        <Card>
          <CardHeader>
            <CardTitle>Milestones</CardTitle>
            <CardDescription>Track major delivery checkpoints for this project.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddMilestone} className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={milestoneTitle}
                onChange={(e) => setMilestoneTitle(e.target.value)}
                placeholder="Milestone title (e.g. Beta Release)"
                aria-label="Milestone title"
              />
              <Input
                type="date"
                value={milestoneDue}
                onChange={(e) => setMilestoneDue(e.target.value)}
                aria-label="Milestone due date"
                className="sm:w-44"
              />
              <Button type="submit" disabled={createMilestone.isPending || !milestoneTitle.trim()}>
                <Plus className="h-4 w-4" />
                Add Milestone
              </Button>
            </form>

            {milestoneError ? (
              <p role="alert" className="text-xs text-danger">
                {milestoneError}
              </p>
            ) : null}

            {milestones.length === 0 ? (
              <EmptyState
                icon={Flag}
                title="No milestones defined"
                description="Break this project into verifiable checkpoints above."
              />
            ) : (
              <ul className="divide-y divide-line">
                {milestones.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        void updateMilestone.mutateAsync({
                          projectId,
                          milestoneId: m.id,
                          input: { isCompleted: !m.isCompleted },
                        })
                      }
                      className="flex items-center gap-3 text-left"
                    >
                      <span
                        className={cn(
                          "flex h-5 w-5 items-center justify-center rounded-full border",
                          m.isCompleted
                            ? "border-success bg-success text-white"
                            : "border-line-strong",
                        )}
                      >
                        {m.isCompleted ? <Check className="h-3 w-3" /> : null}
                      </span>
                      <div>
                        <p
                          className={cn(
                            "text-sm font-medium",
                            m.isCompleted ? "text-ink-muted line-through" : "text-ink",
                          )}
                        >
                          {m.title}
                        </p>
                        {m.dueDate ? (
                          <p className="font-mono text-xs text-ink-muted tabular-nums">
                            Due {m.dueDate}
                          </p>
                        ) : null}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete milestone ${m.title}`}
                      onClick={() =>
                        void deleteMilestone.mutateAsync({ projectId, milestoneId: m.id })
                      }
                      className="rounded p-1.5 text-ink-muted hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Linked Notes Tab */}
      {tab === "notes" ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Linked Notes</CardTitle>
              <CardDescription>Knowledge base documents linked to this project</CardDescription>
            </div>
            <Button size="sm" variant="secondary" asChild>
              <Link href="/notes">Open Notes Workspace</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {notesQuery.isLoading ? (
              <CardListSkeleton rows={2} />
            ) : linkedNotes.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No linked notes"
                description="Link notes to this project from the Notes workspace to surface specs and meeting docs here."
              />
            ) : (
              <ul className="divide-y divide-line">
                {linkedNotes.map((note) => (
                  <li key={note.id} className="py-2.5">
                    <Link href="/notes" className="text-sm font-medium text-ink hover:text-brand">
                      {note.title}
                    </Link>
                    <p className="mt-0.5 line-clamp-1 text-xs text-ink-secondary">
                      {note.contentMarkdown || "Empty note"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      <TaskDetailDialog
        task={activeTask}
        subtasks={activeSubtasks}
        projects={[project]}
        onClose={() => setActiveTaskId(null)}
      />
    </div>
  );
}
