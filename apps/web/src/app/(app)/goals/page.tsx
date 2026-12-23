"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  CreateGoalCheckInSchema,
  CreateGoalSchema,
  GOAL_CATEGORIES,
  GOAL_CONFIDENCES,
  GOAL_METRIC_TYPES,
  GOAL_STATUSES,
  GOAL_TIMEFRAMES,
  type CreateGoalInput,
  type GoalCategory,
  type GoalConfidence,
  type GoalStatus,
} from "@lifeos/shared";
import { CheckCircle2, Loader2, Plus, Target, Trash2 } from "lucide-react";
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
import {
  useCreateGoal,
  useDeleteGoal,
  useGoal,
  useGoals,
  useLogGoalCheckIn,
  useUpdateGoal,
} from "@/hooks/use-goals";

const GoalFormSchema = z
  .object({
    title: z.string().trim().min(1, "Goal title is required").max(160),
    motivation: z.string().max(5000).optional(),
    category: z.enum(GOAL_CATEGORIES),
    timeframe: z.enum(GOAL_TIMEFRAMES),
    targetDate: z.string().optional(),
    metricType: z.enum(GOAL_METRIC_TYPES),
    startValueInput: z.string().optional(),
    targetValueInput: z.string().optional(),
    currentValueInput: z.string().optional(),
    unit: z.string().max(40).optional(),
    confidence: z.enum(GOAL_CONFIDENCES),
  })
  .superRefine((data, ctx) => {
    if (data.metricType === "NUMERIC") {
      const target = Number(data.targetValueInput);
      const start = data.startValueInput?.trim() ? Number(data.startValueInput) : 0;
      if (!data.targetValueInput?.trim() || Number.isNaN(target)) {
        ctx.addIssue({
          code: "custom",
          path: ["targetValueInput"],
          message: "Target value is required for numeric goals",
        });
      } else if (target === start) {
        ctx.addIssue({
          code: "custom",
          path: ["targetValueInput"],
          message: "Target value must differ from start value",
        });
      }
    }
  });

type GoalFormValues = z.infer<typeof GoalFormSchema>;

function confidenceVariant(confidence: GoalConfidence): "success" | "warning" | "danger" {
  switch (confidence) {
    case "ON_TRACK":
      return "success";
    case "AT_RISK":
      return "warning";
    case "OFF_TRACK":
      return "danger";
  }
}

export default function GoalsPage() {
  const [statusFilter, setStatusFilter] = React.useState<GoalStatus | "">("ACTIVE");
  const [categoryFilter, setCategoryFilter] = React.useState<GoalCategory | "">("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedGoalId, setSelectedGoalId] = React.useState<string | null>(null);

  const [checkInConfidence, setCheckInConfidence] = React.useState<GoalConfidence>("ON_TRACK");
  const [checkInValue, setCheckInValue] = React.useState("");
  const [checkInNote, setCheckInNote] = React.useState("");
  const [checkInError, setCheckInError] = React.useState<string | null>(null);

  const goalsQuery = useGoals({
    status: statusFilter || undefined,
    category: categoryFilter || undefined,
    limit: 100,
  });
  const selectedGoalQuery = useGoal(selectedGoalId ?? "");

  const createGoal = useCreateGoal();
  const updateGoal = useUpdateGoal();
  const deleteGoal = useDeleteGoal();
  const logCheckIn = useLogGoalCheckIn();

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<GoalFormValues>({
    resolver: zodResolver(GoalFormSchema),
    defaultValues: {
      title: "",
      motivation: "",
      category: "PERSONAL",
      timeframe: "QUARTERLY",
      targetDate: "",
      metricType: "PROJECT_ROLLUP",
      startValueInput: "0",
      targetValueInput: "",
      currentValueInput: "0",
      unit: "",
      confidence: "ON_TRACK",
    },
  });

  const metricType = watch("metricType");

  const onCreateSubmit = async (values: GoalFormValues) => {
    const payload: CreateGoalInput = CreateGoalSchema.parse({
      title: values.title,
      motivation: values.motivation?.trim() || undefined,
      category: values.category,
      timeframe: values.timeframe,
      targetDate: values.targetDate || undefined,
      metricType: values.metricType,
      startValue:
        values.metricType === "NUMERIC" && values.startValueInput?.trim()
          ? Number(values.startValueInput)
          : undefined,
      targetValue:
        values.metricType === "NUMERIC" && values.targetValueInput?.trim()
          ? Number(values.targetValueInput)
          : undefined,
      currentValue:
        values.metricType === "NUMERIC" && values.currentValueInput?.trim()
          ? Number(values.currentValueInput)
          : undefined,
      unit: values.unit?.trim() || undefined,
      confidence: values.confidence,
    });

    await createGoal.mutateAsync(payload);
    reset();
    setCreateOpen(false);
  };

  const selectedGoal = selectedGoalQuery.data ?? null;

  React.useEffect(() => {
    if (selectedGoal) {
      setCheckInConfidence(selectedGoal.confidence);
      setCheckInValue(selectedGoal.currentValue !== null ? String(selectedGoal.currentValue) : "");
      setCheckInNote("");
      setCheckInError(null);
    }
  }, [selectedGoal]);

  const handleCheckIn = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedGoal) return;

    const parsed = CreateGoalCheckInSchema.safeParse({
      confidence: checkInConfidence,
      recordedValue:
        selectedGoal.metricType === "NUMERIC" && checkInValue.trim()
          ? Number(checkInValue)
          : undefined,
      note: checkInNote,
    });

    if (!parsed.success) {
      setCheckInError(parsed.error.issues[0]?.message ?? "Check-in note is required");
      return;
    }

    setCheckInError(null);
    await logCheckIn.mutateAsync({ goalId: selectedGoal.id, input: parsed.data });
    setCheckInNote("");
    void selectedGoalQuery.refetch();
  };

  const goals = goalsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Goals"
        description="Define measurable quarterly and annual outcomes and review confidence check-ins."
        actions={
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4" />
                New Goal
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create goal</DialogTitle>
                <DialogDescription>
                  Track progress via linked projects, numeric metrics, or binary completion.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSubmit(onCreateSubmit)} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="goal-title"
                    className="mb-1 block text-xs font-medium text-ink-secondary"
                  >
                    Goal title
                  </label>
                  <Input
                    id="goal-title"
                    placeholder="Run a Half Marathon under 1h 45m"
                    aria-invalid={Boolean(errors.title)}
                    {...register("title")}
                  />
                  {errors.title ? (
                    <p className="mt-1 text-xs text-danger">{errors.title.message}</p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="goal-motivation"
                    className="mb-1 block text-xs font-medium text-ink-secondary"
                  >
                    Motivation (why this matters)
                  </label>
                  <Textarea
                    id="goal-motivation"
                    rows={2}
                    placeholder="Build aerobic endurance and consistency..."
                    {...register("motivation")}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="goal-category"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Category
                    </label>
                    <Select id="goal-category" {...register("category")}>
                      {GOAL_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label
                      htmlFor="goal-timeframe"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Timeframe
                    </label>
                    <Select id="goal-timeframe" {...register("timeframe")}>
                      {GOAL_TIMEFRAMES.map((tf) => (
                        <option key={tf} value={tf}>
                          {tf}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label
                      htmlFor="goal-target-date"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Target date
                    </label>
                    <Input id="goal-target-date" type="date" {...register("targetDate")} />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="goal-metric-type"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Metric type
                    </label>
                    <Select id="goal-metric-type" {...register("metricType")}>
                      {GOAL_METRIC_TYPES.map((mt) => (
                        <option key={mt} value={mt}>
                          {mt.replace("_", " ")}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label
                      htmlFor="goal-confidence"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Initial confidence
                    </label>
                    <Select id="goal-confidence" {...register("confidence")}>
                      {GOAL_CONFIDENCES.map((c) => (
                        <option key={c} value={c}>
                          {c.replace("_", " ")}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                {metricType === "NUMERIC" ? (
                  <div className="grid gap-3 rounded-[8px] border border-line bg-elevated/40 p-3 sm:grid-cols-4">
                    <div>
                      <label
                        htmlFor="goal-start-val"
                        className="mb-1 block text-xs text-ink-secondary"
                      >
                        Start
                      </label>
                      <Input
                        id="goal-start-val"
                        type="number"
                        step="any"
                        {...register("startValueInput")}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="goal-current-val"
                        className="mb-1 block text-xs text-ink-secondary"
                      >
                        Current
                      </label>
                      <Input
                        id="goal-current-val"
                        type="number"
                        step="any"
                        {...register("currentValueInput")}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="goal-target-val"
                        className="mb-1 block text-xs text-ink-secondary"
                      >
                        Target
                      </label>
                      <Input
                        id="goal-target-val"
                        type="number"
                        step="any"
                        aria-invalid={Boolean(errors.targetValueInput)}
                        {...register("targetValueInput")}
                      />
                    </div>
                    <div>
                      <label htmlFor="goal-unit" className="mb-1 block text-xs text-ink-secondary">
                        Unit
                      </label>
                      <Input id="goal-unit" placeholder="km" {...register("unit")} />
                    </div>
                    {errors.targetValueInput ? (
                      <p className="col-span-4 text-xs text-danger">
                        {errors.targetValueInput.message}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {createGoal.error ? (
                  <p role="alert" className="text-xs text-danger">
                    {createGoal.error.message}
                  </p>
                ) : null}

                <DialogFooter>
                  <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createGoal.isPending}>
                    {createGoal.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Create Goal
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <Select
          aria-label="Filter goals by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as GoalStatus | "")}
          className="w-44"
        >
          <option value="">All statuses</option>
          {GOAL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filter goals by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as GoalCategory | "")}
          className="w-44"
        >
          <option value="">All categories</option>
          {GOAL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>

      {/* Grid */}
      {goalsQuery.isLoading ? (
        <CardListSkeleton rows={3} />
      ) : goalsQuery.isError ? (
        <ErrorState message={goalsQuery.error.message} onRetry={() => void goalsQuery.refetch()} />
      ) : goals.length === 0 ? (
        <EmptyState
          icon={Target}
          title="No goals found"
          description="Set a quarterly or annual goal to anchor your weekly projects and habits."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {goals.map((goal) => (
            <Card key={goal.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <Badge variant="neutral">{goal.category}</Badge>
                  <Badge variant={confidenceVariant(goal.confidence)}>
                    {goal.confidence.replace("_", " ")}
                  </Badge>
                </div>
                <CardTitle className="pt-1">{goal.title}</CardTitle>
                {goal.motivation ? (
                  <CardDescription className="line-clamp-2">{goal.motivation}</CardDescription>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-secondary">
                      {goal.metricType === "NUMERIC" && goal.targetValue !== null
                        ? `${goal.currentValue ?? 0} / ${goal.targetValue} ${goal.unit ?? ""}`
                        : goal.metricType.replace("_", " ")}
                    </span>
                    <span className="font-mono font-semibold text-ink tabular-nums">
                      {goal.progressPercentage}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                    <div
                      className="h-full rounded-full bg-brand transition-all"
                      style={{ width: `${goal.progressPercentage}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-ink-muted tabular-nums">
                  <span>
                    {goal.linkedProjectCount} projects • {goal.linkedHabitCount} habits
                  </span>
                  {goal.targetDate ? <span className="font-mono">{goal.targetDate}</span> : null}
                </div>

                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => setSelectedGoalId(goal.id)}
                >
                  Check-In & History
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Goal Detail & Check-In Modal */}
      <Dialog
        open={Boolean(selectedGoalId)}
        onOpenChange={(nextOpen) => (!nextOpen ? setSelectedGoalId(null) : undefined)}
      >
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedGoal?.title ?? "Goal Check-In"}</DialogTitle>
            <DialogDescription>
              Log a progress update, review check-in history, or mark this goal achieved.
            </DialogDescription>
          </DialogHeader>

          {selectedGoalQuery.isLoading ? (
            <CardListSkeleton rows={2} />
          ) : selectedGoal ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-line bg-elevated/50 p-3">
                <div className="flex items-center gap-2">
                  <Badge variant={confidenceVariant(selectedGoal.confidence)}>
                    {selectedGoal.confidence.replace("_", " ")}
                  </Badge>
                  <Badge variant="neutral">{selectedGoal.status}</Badge>
                </div>
                <div className="flex gap-2">
                  {selectedGoal.status !== "ACHIEVED" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void updateGoal.mutateAsync({
                          goalId: selectedGoal.id,
                          input: { status: "ACHIEVED" },
                        })
                      }
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      Mark Achieved
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={async () => {
                      await deleteGoal.mutateAsync(selectedGoal.id);
                      setSelectedGoalId(null);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <form onSubmit={handleCheckIn} className="space-y-3 border-b border-line pb-5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  New Check-In
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="ci-confidence"
                      className="mb-1 block text-xs text-ink-secondary"
                    >
                      Confidence
                    </label>
                    <Select
                      id="ci-confidence"
                      value={checkInConfidence}
                      onChange={(e) => setCheckInConfidence(e.target.value as GoalConfidence)}
                    >
                      {GOAL_CONFIDENCES.map((c) => (
                        <option key={c} value={c}>
                          {c.replace("_", " ")}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {selectedGoal.metricType === "NUMERIC" ? (
                    <div>
                      <label htmlFor="ci-value" className="mb-1 block text-xs text-ink-secondary">
                        Current value ({selectedGoal.unit ?? "units"})
                      </label>
                      <Input
                        id="ci-value"
                        type="number"
                        step="any"
                        value={checkInValue}
                        onChange={(e) => setCheckInValue(e.target.value)}
                      />
                    </div>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="ci-note" className="mb-1 block text-xs text-ink-secondary">
                    Reflection note
                  </label>
                  <Textarea
                    id="ci-note"
                    rows={2}
                    value={checkInNote}
                    onChange={(e) => setCheckInNote(e.target.value)}
                    placeholder="What moved forward or blocked progress?"
                  />
                </div>

                {checkInError ? (
                  <p role="alert" className="text-xs text-danger">
                    {checkInError}
                  </p>
                ) : null}

                <Button type="submit" size="sm" disabled={logCheckIn.isPending}>
                  {logCheckIn.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Save Check-In
                </Button>
              </form>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  Check-In History
                </h3>
                {(selectedGoal.checkIns ?? []).length === 0 ? (
                  <p className="text-xs text-ink-muted">No check-ins logged yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {(selectedGoal.checkIns ?? []).map((ci) => (
                      <li
                        key={ci.id}
                        className="rounded-[8px] border border-line bg-elevated/40 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant={confidenceVariant(ci.confidence)}>
                            {ci.confidence.replace("_", " ")}
                          </Badge>
                          <span className="font-mono text-ink-muted tabular-nums">
                            {ci.localDate}
                            {ci.recordedValue !== null ? ` • ${ci.recordedValue}` : ""}
                          </span>
                        </div>
                        <p className="mt-1.5 text-ink">{ci.note}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
