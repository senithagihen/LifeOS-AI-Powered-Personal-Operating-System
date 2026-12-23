"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  CreateProjectSchema,
  PROJECT_STATUSES,
  type CreateProjectInput,
  type ProjectStatus,
} from "@lifeos/shared";
import { Archive, Calendar, FolderKanban, Loader2, Plus, Search, Target } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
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
import { useGoals } from "@/hooks/use-goals";
import { useCreateProject, useProjects } from "@/hooks/use-projects";

const ProjectFormSchema = z
  .object({
    title: z.string().trim().min(1, "Project title is required").max(160),
    description: z.string().max(10_000).optional(),
    status: z.enum(PROJECT_STATUSES),
    goalId: z.string().optional(),
    targetStartDate: z.string().optional(),
    targetEndDate: z.string().optional(),
    colorHex: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.targetStartDate && data.targetEndDate && data.targetEndDate < data.targetStartDate) {
      ctx.addIssue({
        code: "custom",
        path: ["targetEndDate"],
        message: "Target end date must be on or after start date",
      });
    }
  });

type ProjectFormValues = z.infer<typeof ProjectFormSchema>;

function statusBadgeVariant(
  status: ProjectStatus,
): "brand" | "success" | "warning" | "neutral" | "info" {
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

export default function ProjectsPage() {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<ProjectStatus | "">("");
  const [includeArchived, setIncludeArchived] = React.useState(false);

  const projectsQuery = useProjects({
    search: search.trim() || undefined,
    status: statusFilter || undefined,
    includeArchived,
    limit: 100,
  });
  const goalsQuery = useGoals({ limit: 100 });
  const createProject = useCreateProject();

  const goals = React.useMemo(() => goalsQuery.data?.data ?? [], [goalsQuery.data?.data]);
  const goalMap = React.useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const projects = projectsQuery.data?.data ?? [];

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(ProjectFormSchema),
    defaultValues: {
      title: "",
      description: "",
      status: "ACTIVE",
      goalId: "",
      targetStartDate: "",
      targetEndDate: "",
      colorHex: "#4F46E5",
    },
  });

  const onSubmit = async (values: ProjectFormValues) => {
    const payload: CreateProjectInput = CreateProjectSchema.parse({
      title: values.title,
      description: values.description?.trim() || undefined,
      status: values.status,
      goalId: values.goalId || undefined,
      targetStartDate: values.targetStartDate || undefined,
      targetEndDate: values.targetEndDate || undefined,
      colorHex: values.colorHex || undefined,
    });
    await createProject.mutateAsync(payload);
    reset();
    setOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Coordinate multi-step initiatives, milestones, and deliverables linked to your goals."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4" />
                New Project
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create project</DialogTitle>
                <DialogDescription>
                  Define scope, target dates, and optional strategic goal alignment.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="project-title"
                    className="mb-1 block text-xs font-medium text-ink-secondary"
                  >
                    Project title
                  </label>
                  <Input
                    id="project-title"
                    placeholder="Launch LifeOS Mobile Companion"
                    aria-invalid={Boolean(errors.title)}
                    {...register("title")}
                  />
                  {errors.title ? (
                    <p className="mt-1 text-xs text-danger">{errors.title.message}</p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="project-desc"
                    className="mb-1 block text-xs font-medium text-ink-secondary"
                  >
                    Description
                  </label>
                  <Textarea
                    id="project-desc"
                    rows={3}
                    placeholder="Scope, key outcomes, and constraints..."
                    {...register("description")}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="project-status"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Status
                    </label>
                    <Select id="project-status" {...register("status")}>
                      {PROJECT_STATUSES.filter((s) => s !== "ARCHIVED").map((status) => (
                        <option key={status} value={status}>
                          {status.replace("_", " ")}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <label
                      htmlFor="project-goal"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Aligned goal
                    </label>
                    <Select id="project-goal" {...register("goalId")}>
                      <option value="">No linked goal</option>
                      {goals.map((goal) => (
                        <option key={goal.id} value={goal.id}>
                          {goal.title}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="project-start"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Start date
                    </label>
                    <Input id="project-start" type="date" {...register("targetStartDate")} />
                  </div>
                  <div>
                    <label
                      htmlFor="project-end"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Target end
                    </label>
                    <Input
                      id="project-end"
                      type="date"
                      aria-invalid={Boolean(errors.targetEndDate)}
                      {...register("targetEndDate")}
                    />
                    {errors.targetEndDate ? (
                      <p className="mt-1 text-xs text-danger">{errors.targetEndDate.message}</p>
                    ) : null}
                  </div>
                  <div>
                    <label
                      htmlFor="project-color"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Accent color
                    </label>
                    <Input id="project-color" type="color" {...register("colorHex")} />
                  </div>
                </div>

                {createProject.error ? (
                  <p role="alert" className="text-xs text-danger">
                    {createProject.error.message}
                  </p>
                ) : null}

                <DialogFooter>
                  <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createProject.isPending}>
                    {createProject.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Create Project
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            aria-label="Search projects"
            className="pl-8"
          />
        </div>

        <Select
          aria-label="Filter projects by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | "")}
          className="w-44"
        >
          <option value="">All active statuses</option>
          {PROJECT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status.replace("_", " ")}
            </option>
          ))}
        </Select>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-[8px] border border-line bg-surface px-3 py-2 text-xs text-ink-secondary">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="accent-brand"
          />
          <Archive className="h-3.5 w-3.5" />
          Show archived
        </label>
      </div>

      {/* Content */}
      {projectsQuery.isLoading ? (
        <CardListSkeleton rows={3} />
      ) : projectsQuery.isError ? (
        <ErrorState
          message={projectsQuery.error.message}
          onRetry={() => void projectsQuery.refetch()}
        />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects found"
          description="Create a project to group related tasks, track milestones, and measure progress."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => {
            const linkedGoal = project.goalId ? goalMap.get(project.goalId) : null;
            return (
              <Link key={project.id} href={`/projects/${project.id}`} className="group block">
                <Card className="h-full transition-colors group-hover:border-brand/50">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: project.colorHex ?? "#4F46E5" }}
                        />
                        <CardTitle className="truncate group-hover:text-brand">
                          {project.title}
                        </CardTitle>
                      </div>
                      <Badge variant={statusBadgeVariant(project.status)}>
                        {project.status.replace("_", " ")}
                      </Badge>
                    </div>
                    {project.description ? (
                      <CardDescription className="line-clamp-2">
                        {project.description}
                      </CardDescription>
                    ) : null}
                  </CardHeader>

                  <CardContent className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-ink-secondary">Completion</span>
                        <span className="font-mono font-medium text-ink tabular-nums">
                          {project.progress.percentage}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{ width: `${project.progress.percentage}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted tabular-nums">
                      <span>
                        {project.progress.completedTasks}/{project.progress.totalTasks} tasks
                      </span>
                      <span>
                        {project.progress.completedMilestones}/{project.progress.totalMilestones}{" "}
                        milestones
                      </span>
                    </div>

                    {linkedGoal || project.targetEndDate ? (
                      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5 text-xs text-ink-secondary">
                        {linkedGoal ? (
                          <span className="inline-flex items-center gap-1 truncate">
                            <Target className="h-3 w-3 text-brand" />
                            {linkedGoal.title}
                          </span>
                        ) : null}
                        {project.targetEndDate ? (
                          <span className="ml-auto inline-flex items-center gap-1 font-mono text-[11px] text-ink-muted tabular-nums">
                            <Calendar className="h-3 w-3" />
                            {project.targetEndDate}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
