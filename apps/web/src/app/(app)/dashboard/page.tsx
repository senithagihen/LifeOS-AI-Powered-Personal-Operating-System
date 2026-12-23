"use client";

import { CalendarDays, Check, CheckSquare, Flame, Plus, Target } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { useCalendarEvents } from "@/hooks/use-calendar";
import { useGoals } from "@/hooks/use-goals";
import { useHabits, useLogHabitCheckIn } from "@/hooks/use-habits";
import { useCreateTask, useTasks, useUpdateTask } from "@/hooks/use-tasks";
import { useUserProfile } from "@/hooks/use-user-profile";
import { cn } from "@/lib/cn";

export default function DashboardPage() {
  const [quickTaskTitle, setQuickTaskTitle] = React.useState("");
  const profileQuery = useUserProfile();
  const tasksQuery = useTasks({ view: "today", limit: 20 });
  const habitsQuery = useHabits({ limit: 12 });
  const goalsQuery = useGoals({ status: "ACTIVE", limit: 6 });

  const todayBounds = React.useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    return { startAt: start.toISOString(), endAt: end.toISOString() };
  }, []);

  const calendarQuery = useCalendarEvents({
    startAt: todayBounds.startAt,
    endAt: todayBounds.endAt,
    limit: 20,
  });

  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const logHabit = useLogHabitCheckIn();

  const localToday = React.useMemo(() => {
    const tz = profileQuery.data?.timezone ?? "UTC";
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, [profileQuery.data?.timezone]);

  const handleQuickAddTask = async (event: React.FormEvent) => {
    event.preventDefault();
    const title = quickTaskTitle.trim();
    if (!title) return;
    await createTask.mutateAsync({
      title,
      status: "TODO",
      priority: "MEDIUM",
      dueAt: new Date().toISOString(),
      tags: [],
      sortOrder: 0,
    });
    setQuickTaskTitle("");
  };

  const todayTasks = tasksQuery.data?.data ?? [];
  const habits = habitsQuery.data?.data ?? [];
  const todayEvents = calendarQuery.data?.data ?? [];
  const goals = goalsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Today${profileQuery.data?.displayName ? `, ${profileQuery.data.displayName}` : ""}`}
        description={`Local date: ${localToday} (${profileQuery.data?.timezone ?? "UTC"})`}
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" asChild>
              <Link href="/tasks">All Tasks</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/calendar">Open Calendar</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left/Main Column */}
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Priority & Due Today</CardTitle>
                <CardDescription>Tasks due today or overdue across your projects</CardDescription>
              </div>
              <Badge variant="neutral" className="tabular-nums">
                {todayTasks.length} open
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={handleQuickAddTask} className="flex gap-2">
                <Input
                  value={quickTaskTitle}
                  onChange={(e) => setQuickTaskTitle(e.target.value)}
                  placeholder="Add a task for today..."
                  aria-label="Add a task for today"
                />
                <Button
                  type="submit"
                  size="md"
                  disabled={createTask.isPending || !quickTaskTitle.trim()}
                >
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
              </form>

              {tasksQuery.isLoading ? (
                <CardListSkeleton rows={3} />
              ) : tasksQuery.isError ? (
                <ErrorState
                  message={tasksQuery.error.message}
                  onRetry={() => void tasksQuery.refetch()}
                />
              ) : todayTasks.length === 0 ? (
                <EmptyState
                  icon={CheckSquare}
                  title="Nothing due today"
                  description="Your today list is clear. Add a task above or triage your Inbox."
                />
              ) : (
                <ul className="divide-y divide-line">
                  {todayTasks.map((task) => {
                    const isDone = task.status === "DONE";
                    return (
                      <li key={task.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              void updateTask.mutateAsync({
                                taskId: task.id,
                                input: { status: isDone ? "TODO" : "DONE" },
                              })
                            }
                            aria-label={`Mark ${task.title} as ${isDone ? "todo" : "done"}`}
                            className={cn(
                              "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                              isDone
                                ? "border-success bg-success text-white"
                                : "border-line-strong hover:border-brand",
                            )}
                          >
                            {isDone ? <Check className="h-3 w-3" /> : null}
                          </button>
                          <span
                            className={cn(
                              "truncate text-sm font-medium",
                              isDone ? "text-ink-muted line-through" : "text-ink",
                            )}
                          >
                            {task.title}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {task.estimatedMinutes ? (
                            <span className="font-mono text-xs text-ink-muted tabular-nums">
                              {task.estimatedMinutes}m
                            </span>
                          ) : null}
                          <Badge
                            variant={
                              task.priority === "URGENT" || task.priority === "HIGH"
                                ? "danger"
                                : "neutral"
                            }
                          >
                            {task.priority}
                          </Badge>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Habit Check-Ins</CardTitle>
                <CardDescription>Tap to log today&apos;s routine progress</CardDescription>
              </div>
              <Link href="/habits" className="text-xs font-medium text-brand hover:underline">
                Manage
              </Link>
            </CardHeader>
            <CardContent>
              {habitsQuery.isLoading ? (
                <CardListSkeleton rows={2} />
              ) : habitsQuery.isError ? (
                <ErrorState
                  message={habitsQuery.error.message}
                  onRetry={() => void habitsQuery.refetch()}
                />
              ) : habits.length === 0 ? (
                <EmptyState
                  icon={Flame}
                  title="No active habits yet"
                  description="Create daily or weekly habits to track consistency."
                  action={
                    <Button size="sm" variant="secondary" asChild>
                      <Link href="/habits">Create Habit</Link>
                    </Button>
                  }
                />
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {habits.map((habit) => {
                    const completed = habit.stats.completedToday;
                    return (
                      <button
                        key={habit.id}
                        type="button"
                        onClick={() =>
                          void logHabit.mutateAsync({
                            habitId: habit.id,
                            localDate: localToday,
                            input: {
                              completedCount: completed ? 0 : habit.targetCountPerPeriod,
                              isCompleted: !completed,
                            },
                          })
                        }
                        className={cn(
                          "flex items-center justify-between rounded-[8px] border p-3 text-left transition-colors",
                          completed
                            ? "border-success/40 bg-success-subtle"
                            : "border-line bg-surface hover:bg-elevated",
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{habit.title}</p>
                          <p className="text-xs text-ink-secondary tabular-nums">
                            {habit.stats.currentStreak}d streak • {habit.stats.completionRate30d}%
                            30d
                          </p>
                        </div>
                        <span
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                            completed
                              ? "border-success bg-success text-white"
                              : "border-line-strong bg-surface",
                          )}
                        >
                          {completed ? <Check className="h-3.5 w-3.5" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column */}
        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Today&apos;s Schedule</CardTitle>
                <CardDescription>Committed time blocks</CardDescription>
              </div>
              <Link href="/calendar" className="text-xs font-medium text-brand hover:underline">
                Calendar
              </Link>
            </CardHeader>
            <CardContent>
              {calendarQuery.isLoading ? (
                <CardListSkeleton rows={3} />
              ) : calendarQuery.isError ? (
                <ErrorState
                  message={calendarQuery.error.message}
                  onRetry={() => void calendarQuery.refetch()}
                />
              ) : todayEvents.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="No blocks scheduled today"
                  description="Reserve time for deep focus on your Calendar."
                />
              ) : (
                <ul className="space-y-2">
                  {todayEvents.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-center justify-between rounded-[8px] border border-line bg-elevated/60 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{ev.title}</p>
                        <p className="font-mono text-xs text-ink-secondary tabular-nums">
                          {new Date(ev.startAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          –{" "}
                          {new Date(ev.endAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                      <Badge
                        variant={ev.conflicts && ev.conflicts.length > 0 ? "warning" : "brand"}
                      >
                        {ev.eventType}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Active Goals</CardTitle>
                <CardDescription>Progress & confidence status</CardDescription>
              </div>
              <Link href="/goals" className="text-xs font-medium text-brand hover:underline">
                All Goals
              </Link>
            </CardHeader>
            <CardContent>
              {goalsQuery.isLoading ? (
                <CardListSkeleton rows={2} />
              ) : goalsQuery.isError ? (
                <ErrorState
                  message={goalsQuery.error.message}
                  onRetry={() => void goalsQuery.refetch()}
                />
              ) : goals.length === 0 ? (
                <EmptyState
                  icon={Target}
                  title="No active goals"
                  description="Define quarterly or annual outcomes to align your projects."
                />
              ) : (
                <ul className="space-y-3">
                  {goals.map((goal) => (
                    <li key={goal.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-ink">{goal.title}</span>
                        <span className="font-mono text-xs text-ink-secondary tabular-nums">
                          {goal.progressPercentage}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{ width: `${goal.progressPercentage}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
