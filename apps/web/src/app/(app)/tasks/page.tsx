"use client";

import {
  TASK_PRIORITIES,
  TASK_VIEWS,
  type TaskDto,
  type TaskPriority,
  type TaskView,
} from "@lifeos/shared";
import { Check, CheckSquare, Clock, FolderKanban, Search, Trash2 } from "lucide-react";
import * as React from "react";
import { CreateTaskDialog } from "@/components/tasks/create-task-dialog";
import { TaskDetailDialog } from "@/components/tasks/task-detail-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { useProjects } from "@/hooks/use-projects";
import { useBulkUpdateTasks, useDeleteTask, useTasks, useUpdateTask } from "@/hooks/use-tasks";
import { cn } from "@/lib/cn";

const VIEW_LABELS: Record<TaskView, string> = {
  inbox: "Inbox",
  today: "Today",
  upcoming: "Upcoming",
  all: "All Tasks",
  completed: "Completed",
};

function priorityBadgeVariant(priority: TaskPriority): "danger" | "warning" | "info" | "neutral" {
  switch (priority) {
    case "URGENT":
      return "danger";
    case "HIGH":
      return "warning";
    case "MEDIUM":
      return "info";
    default:
      return "neutral";
  }
}

export default function TasksPage() {
  const [view, setView] = React.useState<TaskView>("all");
  const [search, setSearch] = React.useState("");
  const [priorityFilter, setPriorityFilter] = React.useState<TaskPriority | "">("");
  const [projectFilter, setProjectFilter] = React.useState("");
  const [sortBy, setSortBy] = React.useState<"createdAt" | "dueAt" | "priority">("createdAt");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [activeTaskId, setActiveTaskId] = React.useState<string | null>(null);

  const projectsQuery = useProjects({ limit: 100 });
  const tasksQuery = useTasks({
    view,
    search: search.trim() || undefined,
    priority: priorityFilter || undefined,
    projectId: projectFilter || undefined,
    sortBy,
    sortOrder: sortBy === "dueAt" ? "asc" : "desc",
    includeSubtasks: true,
    limit: 100,
  });

  const updateTask = useUpdateTask();
  const bulkUpdateTasks = useBulkUpdateTasks();
  const deleteTask = useDeleteTask();

  const projects = React.useMemo(() => projectsQuery.data?.data ?? [], [projectsQuery.data?.data]);
  const projectMap = React.useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const allTasks = React.useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data?.data]);
  const topLevelTasks = React.useMemo(
    () => allTasks.filter((task) => !task.parentTaskId),
    [allTasks],
  );

  const activeTask: TaskDto | null = React.useMemo(
    () => allTasks.find((item) => item.id === activeTaskId) ?? null,
    [allTasks, activeTaskId],
  );

  const activeSubtasks = React.useMemo(
    () => (activeTask ? allTasks.filter((item) => item.parentTaskId === activeTask.id) : []),
    [allTasks, activeTask],
  );

  const toggleSelect = (taskId: string) => {
    setSelectedIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId],
    );
  };

  const handleBulkComplete = async () => {
    if (selectedIds.length === 0) return;
    await bulkUpdateTasks.mutateAsync({ taskIds: selectedIds, status: "DONE" });
    setSelectedIds([]);
  };

  const handleBulkPriority = async (priority: TaskPriority) => {
    if (selectedIds.length === 0) return;
    await bulkUpdateTasks.mutateAsync({ taskIds: selectedIds, priority });
    setSelectedIds([]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tasks"
        description="Organize your daily backlog across Inbox, Today, Upcoming, and linked Projects."
        actions={<CreateTaskDialog projects={projects} />}
      />

      {/* Views + Filters */}
      <div className="flex flex-col gap-3">
        <div role="tablist" aria-label="Task views" className="flex flex-wrap gap-1.5">
          {TASK_VIEWS.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={view === item}
              onClick={() => {
                setView(item);
                setSelectedIds([]);
              }}
              className={cn(
                "rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors",
                view === item
                  ? "bg-brand text-white"
                  : "border border-line bg-surface text-ink-secondary hover:bg-elevated hover:text-ink",
              )}
            >
              {VIEW_LABELS[item]}
            </button>
          ))}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              aria-label="Search tasks"
              className="pl-8"
            />
          </div>

          <Select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | "")}
          >
            <option value="">All priorities</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by project"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Sort tasks by"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "createdAt" | "dueAt" | "priority")}
          >
            <option value="createdAt">Newest first</option>
            <option value="dueAt">Due date</option>
            <option value="priority">Priority</option>
          </Select>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedIds.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-brand/30 bg-brand-subtle px-4 py-2.5">
          <span className="text-xs font-medium text-ink">
            {selectedIds.length} task{selectedIds.length === 1 ? "" : "s"} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={bulkUpdateTasks.isPending}
              onClick={() => void handleBulkComplete()}
            >
              <Check className="h-3.5 w-3.5" />
              Mark Done
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={bulkUpdateTasks.isPending}
              onClick={() => void handleBulkPriority("HIGH")}
            >
              Set High Priority
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
              Clear
            </Button>
          </div>
        </div>
      ) : null}

      {/* Task List */}
      <Card>
        <CardContent className="p-0">
          {tasksQuery.isLoading ? (
            <div className="p-5">
              <CardListSkeleton rows={4} />
            </div>
          ) : tasksQuery.isError ? (
            <div className="p-5">
              <ErrorState
                message={tasksQuery.error.message}
                onRetry={() => void tasksQuery.refetch()}
              />
            </div>
          ) : topLevelTasks.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={CheckSquare}
                title={`No tasks in ${VIEW_LABELS[view]}`}
                description="Create a task or adjust your filters to see matching items."
              />
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {topLevelTasks.map((task) => {
                const isDone = task.status === "DONE";
                const isSelected = selectedIds.includes(task.id);
                const linkedProject = task.projectId ? projectMap.get(task.projectId) : null;

                return (
                  <li
                    key={task.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-elevated/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(task.id)}
                        aria-label={`Select ${task.title}`}
                        className="h-4 w-4 rounded border-line-strong accent-brand"
                      />

                      <button
                        type="button"
                        onClick={() =>
                          void updateTask.mutateAsync({
                            taskId: task.id,
                            input: { status: isDone ? "TODO" : "DONE" },
                          })
                        }
                        aria-label={`Toggle completion for ${task.title}`}
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          isDone
                            ? "border-success bg-success text-white"
                            : "border-line-strong hover:border-brand",
                        )}
                      >
                        {isDone ? <Check className="h-3 w-3" /> : null}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTaskId(task.id)}
                        className="min-w-0 text-left"
                      >
                        <p
                          className={cn(
                            "truncate text-sm font-medium",
                            isDone ? "text-ink-muted line-through" : "text-ink hover:text-brand",
                          )}
                        >
                          {task.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                          {linkedProject ? (
                            <span className="inline-flex items-center gap-1">
                              <FolderKanban className="h-3 w-3" />
                              {linkedProject.title}
                            </span>
                          ) : null}
                          {task.dueAt ? (
                            <span className="font-mono tabular-nums">
                              Due {task.dueAt.slice(0, 10)}
                            </span>
                          ) : null}
                          {task.estimatedMinutes ? (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Clock className="h-3 w-3" />
                              {task.estimatedMinutes}m
                            </span>
                          ) : null}
                          {task.subtaskStats && task.subtaskStats.total > 0 ? (
                            <span className="font-mono tabular-nums">
                              {task.subtaskStats.completed}/{task.subtaskStats.total} subtasks
                            </span>
                          ) : null}
                          {task.tags.map((tag) => (
                            <span key={tag} className="text-ink-secondary">
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </button>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={priorityBadgeVariant(task.priority)}>{task.priority}</Badge>
                      <button
                        type="button"
                        aria-label={`Delete ${task.title}`}
                        onClick={() => void deleteTask.mutateAsync(task.id)}
                        className="rounded p-1.5 text-ink-muted hover:bg-danger-subtle hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <TaskDetailDialog
        task={activeTask}
        subtasks={activeSubtasks}
        projects={projects}
        onClose={() => setActiveTaskId(null)}
      />
    </div>
  );
}
