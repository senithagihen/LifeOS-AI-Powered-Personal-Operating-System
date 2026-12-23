"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CreateNoteSchema, CreateTaskSchema } from "@lifeos/shared";
import { CheckSquare, FileText, Loader2 } from "lucide-react";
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
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCreateNote } from "@/hooks/use-notes";
import { useCreateTask } from "@/hooks/use-tasks";
import { cn } from "@/lib/cn";

const QuickCaptureFormSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  details: z.string().max(10_000).optional(),
});

type QuickCaptureValues = z.infer<typeof QuickCaptureFormSchema>;

export function QuickCaptureDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
}) {
  const [mode, setMode] = React.useState<"task" | "note">("task");
  const createTask = useCreateTask();
  const createNote = useCreateNote();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<QuickCaptureValues>({
    resolver: zodResolver(QuickCaptureFormSchema),
    defaultValues: { title: "", details: "" },
  });

  const isPending = createTask.isPending || createNote.isPending;
  const mutationError = createTask.error ?? createNote.error;

  const onSubmit = async (values: QuickCaptureValues) => {
    if (mode === "task") {
      const payload = CreateTaskSchema.parse({
        title: values.title,
        description: values.details || undefined,
      });
      await createTask.mutateAsync(payload);
    } else {
      const payload = CreateNoteSchema.parse({
        title: values.title,
        contentMarkdown: values.details ?? "",
      });
      await createNote.mutateAsync(payload);
    }
    reset();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Quick Capture</DialogTitle>
          <DialogDescription>
            Capture a task to your Inbox or save a quick Markdown note. Shortcut: Ctrl/Cmd + K.
          </DialogDescription>
        </DialogHeader>

        <div className="mb-4 flex gap-2" role="tablist" aria-label="Capture type">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "task"}
            onClick={() => setMode("task")}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-[6px] border px-3 py-2 text-xs font-medium transition-colors",
              mode === "task"
                ? "border-brand bg-brand-subtle text-brand"
                : "border-line bg-surface text-ink-secondary hover:bg-elevated",
            )}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            New Task
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "note"}
            onClick={() => setMode("note")}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-[6px] border px-3 py-2 text-xs font-medium transition-colors",
              mode === "note"
                ? "border-brand bg-brand-subtle text-brand"
                : "border-line bg-surface text-ink-secondary hover:bg-elevated",
            )}
          >
            <FileText className="h-3.5 w-3.5" />
            New Note
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div>
            <label htmlFor="qc-title" className="mb-1 block text-xs font-medium text-ink-secondary">
              {mode === "task" ? "Task title" : "Note title"}
            </label>
            <Input
              id="qc-title"
              placeholder={mode === "task" ? "Draft Q1 roadmap..." : "Meeting takeaways..."}
              aria-invalid={Boolean(errors.title)}
              {...register("title")}
            />
            {errors.title ? (
              <p className="mt-1 text-xs text-danger">{errors.title.message}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="qc-details"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              {mode === "task" ? "Description (optional)" : "Markdown body"}
            </label>
            <Textarea
              id="qc-details"
              rows={3}
              placeholder={
                mode === "task" ? "Context or acceptance notes..." : "Write in Markdown..."
              }
              {...register("details")}
            />
          </div>

          {mutationError ? (
            <p role="alert" className="text-xs text-danger">
              {mutationError.message}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {mode === "task" ? "Save Task" : "Save Note"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
