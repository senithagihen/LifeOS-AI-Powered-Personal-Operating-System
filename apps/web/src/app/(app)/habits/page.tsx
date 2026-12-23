"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  CreateHabitSchema,
  HABIT_FREQUENCY_TYPES,
  HABIT_WINDOWS,
  type CreateHabitInput,
  type HabitDto,
  type HabitWindow,
} from "@lifeos/shared";
import { Archive, Check, Flame, History, Loader2, Minus, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { useGoals } from "@/hooks/use-goals";
import {
  useCreateHabit,
  useDeleteHabit,
  useHabitLogs,
  useHabits,
  useLogHabitCheckIn,
  useUpdateHabit,
} from "@/hooks/use-habits";
import { useUserProfile } from "@/hooks/use-user-profile";
import { cn } from "@/lib/cn";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const HabitFormSchema = z
  .object({
    title: z.string().trim().min(1, "Habit title is required").max(160),
    description: z.string().max(5000).optional(),
    frequencyType: z.enum(HABIT_FREQUENCY_TYPES),
    targetDaysOfWeek: z.array(z.number().int().min(0).max(6)),
    targetCountPerPeriodInput: z.string(),
    unit: z.string().max(40).optional(),
    preferredWindow: z.enum(HABIT_WINDOWS),
    goalId: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.frequencyType === "SPECIFIC_DAYS" && data.targetDaysOfWeek.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["targetDaysOfWeek"],
        message: "Select at least one day of the week",
      });
    }
  });

type HabitFormValues = z.infer<typeof HabitFormSchema>;

function formatLocalDate(tz: string, offsetDays = 0): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dt);
  } catch {
    return dt.toISOString().slice(0, 10);
  }
}

export default function HabitsPage() {
  const [windowFilter, setWindowFilter] = React.useState<HabitWindow | "">("");
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [historyHabit, setHistoryHabit] = React.useState<HabitDto | null>(null);

  const profileQuery = useUserProfile();
  const tz = profileQuery.data?.timezone ?? "UTC";
  const localToday = React.useMemo(() => formatLocalDate(tz, 0), [tz]);
  const last7Days = React.useMemo(
    () => Array.from({ length: 7 }, (_, i) => formatLocalDate(tz, -i)),
    [tz],
  );

  const habitsQuery = useHabits({
    preferredWindow: windowFilter || undefined,
    includeArchived,
    limit: 100,
  });
  const goalsQuery = useGoals({ status: "ACTIVE", limit: 100 });
  const habitLogsQuery = useHabitLogs(historyHabit?.id ?? "", {
    fromDate: last7Days[6],
    toDate: last7Days[0],
  });

  const createHabit = useCreateHabit();
  const updateHabit = useUpdateHabit();
  const deleteHabit = useDeleteHabit();
  const logHabit = useLogHabitCheckIn();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<HabitFormValues>({
    resolver: zodResolver(HabitFormSchema),
    defaultValues: {
      title: "",
      description: "",
      frequencyType: "DAILY",
      targetDaysOfWeek: [1, 3, 5],
      targetCountPerPeriodInput: "1",
      unit: "",
      preferredWindow: "MORNING",
      goalId: "",
    },
  });

  const freqType = watch("frequencyType");
  const selectedDays = watch("targetDaysOfWeek") ?? [];

  const toggleDay = (dayIndex: number) => {
    const next = selectedDays.includes(dayIndex)
      ? selectedDays.filter((d) => d !== dayIndex)
      : [...selectedDays, dayIndex].sort((a, b) => a - b);
    setValue("targetDaysOfWeek", next, { shouldValidate: true });
  };

  const onCreateSubmit = async (values: HabitFormValues) => {
    const targetCount = Math.max(1, Math.min(100, Number(values.targetCountPerPeriodInput) || 1));
    const payload: CreateHabitInput = CreateHabitSchema.parse({
      title: values.title,
      description: values.description?.trim() || undefined,
      frequencyType: values.frequencyType,
      targetDaysOfWeek: values.frequencyType === "SPECIFIC_DAYS" ? values.targetDaysOfWeek : [],
      targetCountPerPeriod: targetCount,
      unit: values.unit?.trim() || undefined,
      preferredWindow: values.preferredWindow,
      goalId: values.goalId || undefined,
    });
    await createHabit.mutateAsync(payload);
    reset();
    setCreateOpen(false);
  };

  const habits = habitsQuery.data?.data ?? [];
  const completedCount = habits.filter((h) => h.stats.completedToday).length;
  const goals = goalsQuery.data?.data ?? [];
  const logMap = React.useMemo(
    () => new Map((habitLogsQuery.data ?? []).map((l) => [l.localDate, l])),
    [habitLogsQuery.data],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Habits"
        description={`Today (${localToday}): ${completedCount} of ${habits.length} routines completed`}
        actions={
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4" />
                New Habit
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create habit</DialogTitle>
                <DialogDescription>
                  Build sustainable daily, specific-day, or counted routines.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSubmit(onCreateSubmit)} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="habit-title"
                    className="mb-1 block text-xs font-medium text-ink-secondary"
                  >
                    Habit title
                  </label>
                  <Input
                    id="habit-title"
                    placeholder="Drink 2L Water / Deep Work 90m"
                    aria-invalid={Boolean(errors.title)}
                    {...register("title")}
                  />
                  {errors.title ? (
                    <p className="mt-1 text-xs text-danger">{errors.title.message}</p>
                  ) : null}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="habit-freq"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Frequency
                    </label>
                    <Select id="habit-freq" {...register("frequencyType")}>
                      {HABIT_FREQUENCY_TYPES.map((ft) => (
                        <option key={ft} value={ft}>
                          {ft.replace("_", " ")}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label
                      htmlFor="habit-window"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Preferred window
                    </label>
                    <Select id="habit-window" {...register("preferredWindow")}>
                      {HABIT_WINDOWS.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                {freqType === "SPECIFIC_DAYS" ? (
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-ink-secondary">Target days</p>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAYS.map((day, idx) => {
                        const active = selectedDays.includes(idx);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => toggleDay(idx)}
                            className={cn(
                              "rounded-[6px] border px-2.5 py-1 text-xs font-medium",
                              active
                                ? "border-brand bg-brand-subtle text-brand"
                                : "border-line bg-surface text-ink-secondary",
                            )}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                    {errors.targetDaysOfWeek ? (
                      <p className="mt-1 text-xs text-danger">{errors.targetDaysOfWeek.message}</p>
                    ) : null}
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="habit-target"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Target count
                    </label>
                    <Input
                      id="habit-target"
                      type="number"
                      min={1}
                      max={100}
                      {...register("targetCountPerPeriodInput")}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="habit-unit"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Unit (optional)
                    </label>
                    <Input id="habit-unit" placeholder="glasses" {...register("unit")} />
                  </div>
                  <div>
                    <label
                      htmlFor="habit-goal"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Linked goal
                    </label>
                    <Select id="habit-goal" {...register("goalId")}>
                      <option value="">None</option>
                      {goals.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                {createHabit.error ? (
                  <p role="alert" className="text-xs text-danger">
                    {createHabit.error.message}
                  </p>
                ) : null}

                <DialogFooter>
                  <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createHabit.isPending}>
                    {createHabit.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Create Habit
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Select
          aria-label="Filter habits by window"
          value={windowFilter}
          onChange={(e) => setWindowFilter(e.target.value as HabitWindow | "")}
          className="w-44"
        >
          <option value="">All windows</option>
          {HABIT_WINDOWS.map((w) => (
            <option key={w} value={w}>
              {w}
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

      {/* Habit List */}
      <Card>
        <CardContent className="p-0">
          {habitsQuery.isLoading ? (
            <div className="p-5">
              <CardListSkeleton rows={3} />
            </div>
          ) : habitsQuery.isError ? (
            <div className="p-5">
              <ErrorState
                message={habitsQuery.error.message}
                onRetry={() => void habitsQuery.refetch()}
              />
            </div>
          ) : habits.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Flame}
                title="No habits tracked yet"
                description="Add a daily or weekly habit to track streaks and consistency."
              />
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {habits.map((habit) => {
                const done = habit.stats.completedToday;
                const isCounted = habit.targetCountPerPeriod > 1;
                return (
                  <li
                    key={habit.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {!isCounted ? (
                        <button
                          type="button"
                          aria-label={`Toggle ${habit.title} for today`}
                          onClick={() =>
                            void logHabit.mutateAsync({
                              habitId: habit.id,
                              localDate: localToday,
                              input: {
                                completedCount: done ? 0 : 1,
                                isCompleted: !done,
                              },
                            })
                          }
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors",
                            done
                              ? "border-success bg-success text-white"
                              : "border-line-strong hover:border-brand",
                          )}
                        >
                          {done ? <Check className="h-3.5 w-3.5" /> : null}
                        </button>
                      ) : (
                        <div className="flex items-center gap-1 rounded-[8px] border border-line bg-elevated px-1.5 py-1">
                          <button
                            type="button"
                            aria-label={`Decrease count for ${habit.title}`}
                            onClick={() => {
                              const next = Math.max(0, habit.stats.todayCount - 1);
                              void logHabit.mutateAsync({
                                habitId: habit.id,
                                localDate: localToday,
                                input: {
                                  completedCount: next,
                                  isCompleted: next >= habit.targetCountPerPeriod,
                                },
                              });
                            }}
                            className="rounded p-0.5 text-ink-secondary hover:bg-surface"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[3rem] text-center font-mono text-xs text-ink tabular-nums">
                            {habit.stats.todayCount}/{habit.targetCountPerPeriod}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase count for ${habit.title}`}
                            onClick={() => {
                              const next = habit.stats.todayCount + 1;
                              void logHabit.mutateAsync({
                                habitId: habit.id,
                                localDate: localToday,
                                input: {
                                  completedCount: next,
                                  isCompleted: next >= habit.targetCountPerPeriod,
                                },
                              });
                            }}
                            className="rounded p-0.5 text-ink-secondary hover:bg-surface"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{habit.title}</p>
                        <p className="text-xs text-ink-secondary tabular-nums">
                          {habit.preferredWindow} • {habit.stats.currentStreak}d streak (best{" "}
                          {habit.stats.longestStreak}d) • {habit.stats.completionRate30d}% 30d
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={done ? "success" : "neutral"}>
                        {done ? "Completed" : "Pending"}
                      </Badge>
                      <Button size="sm" variant="ghost" onClick={() => setHistoryHabit(habit)}>
                        <History className="h-3.5 w-3.5" />
                        7d Logs
                      </Button>
                      <button
                        type="button"
                        aria-label={`Archive ${habit.title}`}
                        onClick={() =>
                          void updateHabit.mutateAsync({
                            habitId: habit.id,
                            input: { isArchived: !habit.isArchived },
                          })
                        }
                        className="rounded p-1.5 text-ink-muted hover:text-ink"
                      >
                        <Archive className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${habit.title}`}
                        onClick={() => void deleteHabit.mutateAsync(habit.id)}
                        className="rounded p-1.5 text-ink-muted hover:text-danger"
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

      {/* 7-Day Log / Backfill Dialog */}
      <Dialog
        open={Boolean(historyHabit)}
        onOpenChange={(nextOpen) => (!nextOpen ? setHistoryHabit(null) : undefined)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{historyHabit?.title ?? "Habit Logs"}</DialogTitle>
            <DialogDescription>
              Review or backfill your last 7 days of consistency logs.
            </DialogDescription>
          </DialogHeader>

          {historyHabit ? (
            habitLogsQuery.isLoading ? (
              <CardListSkeleton rows={3} />
            ) : (
              <ul className="divide-y divide-line">
                {last7Days.map((dateStr) => {
                  const existing = logMap.get(dateStr);
                  const isDone = Boolean(existing?.isCompleted);
                  return (
                    <li key={dateStr} className="flex items-center justify-between py-2.5">
                      <span className="font-mono text-xs text-ink tabular-nums">{dateStr}</span>
                      <Button
                        size="sm"
                        variant={isDone ? "primary" : "secondary"}
                        onClick={() =>
                          void logHabit.mutateAsync({
                            habitId: historyHabit.id,
                            localDate: dateStr,
                            input: {
                              completedCount: isDone ? 0 : historyHabit.targetCountPerPeriod,
                              isCompleted: !isDone,
                            },
                          })
                        }
                      >
                        {isDone ? "Done" : "Mark Done"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
