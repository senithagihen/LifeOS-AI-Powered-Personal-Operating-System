"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  CreateTaskSchema,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type CreateTaskInput,
  type ProjectDto,
} from "@lifeos/shared";
import { Loader2, Plus } from "lucide-react";
import * as React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { useCreateTask } from "@/hooks/use-tasks";

const TaskDialogFormSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(200),
  description: z.string().max(20_000).optional(),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  dueDateInput: z.string().optional(),
  estimatedMinutesInput: z.string().optional(),
  projectId: z.string().optional(),
  tagsInput: z.string().optional(),
});

type TaskDialogFormValues = z.infer<typeof TaskDialogFormSchema>;

interface CreateTaskDialogProps {
  projects: ProjectDto[];
  defaultProjectId?: string;
  triggerLabel?: string;
}

export function CreateTaskDialog({
  projects,
  defaultProjectId,
  triggerLabel = "New Task",
}: CreateTaskDialogProps) {
  const [open, setOpen] = React.useState(false);
  const createTask = useCreateTask();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TaskDialogFormValues>({
    resolver: zodResolver(TaskDialogFormSchema),
    defaultValues: {
      title: "",
      description: "",
      status: "TODO",
      priority: "MEDIUM",
      dueDateInput: "",
      estimatedMinutesInput: "",
      projectId: defaultProjectId ?? "",
      tagsInput: "",
    },
  });

  const onSubmit = async (values: TaskDialogFormValues) => {
    const tags = (values.tagsInput ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const parsedMinutes = values.estimatedMinutesInput?.trim()
      ? Number(values.estimatedMinutesInput)
      : undefined;

    const payload: CreateTaskInput = CreateTaskSchema.parse({
      title: values.title,
      description: values.description?.trim() ? values.description.trim() : undefined,
      status: values.status,
      priority: values.priority,
      dueAt: values.dueDateInput ? `${values.dueDateInput}T17:00:00.000Z` : undefined,
      estimatedMinutes:
        parsedMinutes && Number.isFinite(parsedMinutes) && parsedMinutes > 0
          ? Math.round(parsedMinutes)
          : undefined,
      projectId: values.projectId || undefined,
      tags,
      sortOrder: 0,
    });

    await createTask.mutateAsync(payload);
    reset({
      title: "",
      description: "",
      status: "TODO",
      priority: "MEDIUM",
      dueDateInput: "",
      estimatedMinutesInput: "",
      projectId: defaultProjectId ?? "",
      tagsInput: "",
    });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="h-4 w-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create task</DialogTitle>
          <DialogDescription>
            Capture an actionable item with priority, schedule, and optional project link.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <div>
            <label
              htmlFor="create-task-title"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Title
            </label>
            <Input
              id="create-task-title"
              placeholder="Prepare Q1 architecture roadmap"
              aria-invalid={Boolean(errors.title)}
              {...register("title")}
            />
            {errors.title ? (
              <p className="mt-1 text-xs text-danger">{errors.title.message}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="create-task-description"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Notes
            </label>
            <Textarea
              id="create-task-description"
              placeholder="Key deliverables, links, or definition of done..."
              rows={3}
              {...register("description")}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="create-task-priority"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Priority
              </label>
              <Select id="create-task-priority" {...register("priority")}>
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label
                htmlFor="create-task-status"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Status
              </label>
              <Select id="create-task-status" {...register("status")}>
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace("_", " ")}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="create-task-due"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Due date
              </label>
              <Input id="create-task-due" type="date" {...register("dueDateInput")} />
            </div>

            <div>
              <label
                htmlFor="create-task-minutes"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Estimate (minutes)
              </label>
              <Input
                id="create-task-minutes"
                type="number"
                min={1}
                max={1440}
                placeholder="45"
                {...register("estimatedMinutesInput")}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="create-task-project"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Project
              </label>
              <Select id="create-task-project" {...register("projectId")}>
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
                htmlFor="create-task-tags"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Tags (comma separated)
              </label>
              <Input
                id="create-task-tags"
                placeholder="deep-work, engineering"
                {...register("tagsInput")}
              />
            </div>
          </div>

          {createTask.error ? (
            <p role="alert" className="text-xs text-danger">
              {createTask.error.message}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createTask.isPending}>
              {createTask.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Create Task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
