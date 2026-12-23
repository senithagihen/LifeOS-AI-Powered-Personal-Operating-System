"use client";

import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  UpdateTaskSchema,
  type ProjectDto,
  type TaskDto,
  type TaskPriority,
  type TaskStatus,
} from "@lifeos/shared";
import { Check, Loader2, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCreateTask, useDeleteTask, useUpdateTask } from "@/hooks/use-tasks";
import { cn } from "@/lib/cn";

interface TaskDetailDialogProps {
  task: TaskDto | null;
  subtasks: TaskDto[];
  projects: ProjectDto[];
  onClose: () => void;
}

function TaskDetailBody({
  task,
  subtasks,
  projects,
  onClose,
}: {
  task: TaskDto;
  subtasks: TaskDto[];
  projects: ProjectDto[];
  onClose: () => void;
}) {
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const createTask = useCreateTask();

  const [title, setTitle] = React.useState(task.title);
  const [description, setDescription] = React.useState(task.description ?? "");
  const [status, setStatus] = React.useState<TaskStatus>(task.status);
  const [priority, setPriority] = React.useState<TaskPriority>(task.priority);
  const [dueDate, setDueDate] = React.useState(task.dueAt ? task.dueAt.slice(0, 10) : "");
  const [estimatedMinutes, setEstimatedMinutes] = React.useState(
    task.estimatedMinutes ? String(task.estimatedMinutes) : "",
  );
  const [projectId, setProjectId] = React.useState(task.projectId ?? "");
  const [tagsInput, setTagsInput] = React.useState(task.tags.join(", "));
  const [newSubtaskTitle, setNewSubtaskTitle] = React.useState("");
  const [validationError, setValidationError] = React.useState<string | null>(null);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();

    const tags = tagsInput
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const parsedMinutes = estimatedMinutes.trim() ? Number(estimatedMinutes) : null;

    const parsed = UpdateTaskSchema.safeParse({
      title,
      description: description.trim() ? description.trim() : null,
      status,
      priority,
      dueAt: dueDate ? `${dueDate}T17:00:00.000Z` : null,
      estimatedMinutes:
        parsedMinutes !== null && Number.isFinite(parsedMinutes) ? Math.round(parsedMinutes) : null,
      projectId: projectId || null,
      tags,
    });

    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? "Invalid task fields");
      return;
    }

    setValidationError(null);
    await updateTask.mutateAsync({ taskId: task.id, input: parsed.data });
    onClose();
  };

  const handleAddSubtask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newSubtaskTitle.trim()) return;
    await createTask.mutateAsync({
      title: newSubtaskTitle.trim(),
      parentTaskId: task.id,
      projectId: task.projectId ?? undefined,
      status: "TODO",
      priority: "MEDIUM",
      tags: [],
      sortOrder: subtasks.length,
    });
    setNewSubtaskTitle("");
  };

  const handleDelete = async () => {
    await deleteTask.mutateAsync(task.id);
    onClose();
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleSave} className="space-y-3.5">
        <div>
          <label
            htmlFor="detail-task-title"
            className="mb-1 block text-xs font-medium text-ink-secondary"
          >
            Title
          </label>
          <Input id="detail-task-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <div>
          <label
            htmlFor="detail-task-desc"
            className="mb-1 block text-xs font-medium text-ink-secondary"
          >
            Description
          </label>
          <Textarea
            id="detail-task-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="detail-task-status"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Status
            </label>
            <Select
              id="detail-task-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
            >
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace("_", " ")}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label
              htmlFor="detail-task-priority"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Priority
            </label>
            <Select
              id="detail-task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="detail-task-due"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Due date
            </label>
            <Input
              id="detail-task-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="detail-task-minutes"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Estimated minutes
            </label>
            <Input
              id="detail-task-minutes"
              type="number"
              min={1}
              max={1440}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="detail-task-project"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Project
            </label>
            <Select
              id="detail-task-project"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">Inbox (No project)</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label
              htmlFor="detail-task-tags"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Tags
            </label>
            <Input
              id="detail-task-tags"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="deep-work, docs"
            />
          </div>
        </div>

        {validationError ? (
          <p role="alert" className="text-xs text-danger">
            {validationError}
          </p>
        ) : null}

        {updateTask.error ? (
          <p role="alert" className="text-xs text-danger">
            {updateTask.error.message}
          </p>
        ) : null}

        <DialogFooter className="justify-between sm:justify-between">
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={deleteTask.isPending}
            onClick={() => void handleDelete()}
          >
            <Trash2 className="h-4 w-4" />
            Delete Task
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button type="submit" disabled={updateTask.isPending}>
              {updateTask.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save Changes
            </Button>
          </div>
        </DialogFooter>
      </form>

      {!task.parentTaskId ? (
        <div className="border-t border-line pt-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Subtasks
            </h3>
            <Badge variant="neutral" className="tabular-nums">
              {subtasks.filter((s) => s.status === "DONE").length}/{subtasks.length}
            </Badge>
          </div>

          <form onSubmit={handleAddSubtask} className="mb-3 flex gap-2">
            <Input
              value={newSubtaskTitle}
              onChange={(e) => setNewSubtaskTitle(e.target.value)}
              placeholder="Add a subtask..."
              aria-label="Add a subtask"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={createTask.isPending || !newSubtaskTitle.trim()}
            >
              <Plus className="h-4 w-4" />
              Add
            </Button>
          </form>

          {subtasks.length === 0 ? (
            <p className="text-xs text-ink-muted">No subtasks yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {subtasks.map((sub) => {
                const done = sub.status === "DONE";
                return (
                  <li
                    key={sub.id}
                    className="flex items-center justify-between rounded-[6px] border border-line bg-elevated/50 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        void updateTask.mutateAsync({
                          taskId: sub.id,
                          input: { status: done ? "TODO" : "DONE" },
                        })
                      }
                      className="flex items-center gap-2 text-left text-xs"
                    >
                      <span
                        className={cn(
                          "flex h-4 w-4 items-center justify-center rounded-full border",
                          done ? "border-success bg-success text-white" : "border-line-strong",
                        )}
                      >
                        {done ? <Check className="h-2.5 w-2.5" /> : null}
                      </span>
                      <span className={done ? "text-ink-muted line-through" : "text-ink"}>
                        {sub.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete subtask ${sub.title}`}
                      onClick={() => void deleteTask.mutateAsync(sub.id)}
                      className="rounded p-1 text-ink-muted hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function TaskDetailDialog({ task, subtasks, projects, onClose }: TaskDetailDialogProps) {
  return (
    <Dialog open={Boolean(task)} onOpenChange={(nextOpen) => (!nextOpen ? onClose() : undefined)}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Task Details</DialogTitle>
          <DialogDescription>
            Edit task attributes, link to a project, or manage subtasks.
          </DialogDescription>
        </DialogHeader>
        {task ? (
          <TaskDetailBody
            key={task.id}
            task={task}
            subtasks={subtasks}
            projects={projects}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
