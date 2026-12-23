"use client";

import {
  ANALYTICS_RANGES,
  CALENDAR_EVENT_TYPES,
  type AnalyticsRange,
  type CalendarEventType,
} from "@lifeos/shared";
import { BarChart3, CalendarDays, CheckSquare, Flame, Target } from "lucide-react";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { ErrorState, PageHeader } from "@/components/ui/states";
import { useAnalyticsSummary } from "@/hooks/use-analytics";
import { cn } from "@/lib/cn";

const RANGE_LABELS: Record<AnalyticsRange, string> = {
  "7d": "Last 7 Days",
  "30d": "Last 30 Days",
  "90d": "Last 90 Days",
};

const TYPE_COLORS: Record<CalendarEventType, string> = {
  FOCUS: "bg-brand",
  MEETING: "bg-info",
  PERSONAL: "bg-success",
  HABIT: "bg-warning",
  BREAK: "bg-ink-muted",
};

function formatHours(minutes: number): string {
  const hrs = (minutes / 60).toFixed(1);
  return `${hrs}h`;
}

export default function AnalyticsPage() {
  const [range, setRange] = React.useState<AnalyticsRange>("7d");
  const analyticsQuery = useAnalyticsSummary({ range });
  const summary = analyticsQuery.data;

  const totalCalendarMinutes = React.useMemo(() => {
    if (!summary) return 0;
    return CALENDAR_EVENT_TYPES.reduce(
      (acc, type) => acc + summary.calendar.minutesByType[type],
      0,
    );
  }, [summary]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Productivity Analytics"
        description={
          summary
            ? `Aggregated metrics from ${summary.period.fromDate} to ${summary.period.toDate} (${summary.period.timezone})`
            : "Cross-domain insights across tasks, time allocation, habits, and goals."
        }
        actions={
          <div role="tablist" aria-label="Analytics range" className="flex gap-1.5">
            {ANALYTICS_RANGES.map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={range === r}
                onClick={() => setRange(r)}
                className={cn(
                  "rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors",
                  range === r
                    ? "bg-brand text-white"
                    : "border border-line bg-surface text-ink-secondary hover:bg-elevated",
                )}
              >
                {RANGE_LABELS[r]}
              </button>
            ))}
          </div>
        }
      />

      {analyticsQuery.isLoading ? (
        <CardListSkeleton rows={4} />
      ) : analyticsQuery.isError || !summary ? (
        <ErrorState
          message={analyticsQuery.error?.message ?? "Failed to load analytics summary"}
          onRetry={() => void analyticsQuery.refetch()}
        />
      ) : (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Task Completion</CardDescription>
                <CheckSquare className="h-4 w-4 text-brand" />
              </CardHeader>
              <CardContent>
                <p className="font-mono text-2xl font-semibold text-ink tabular-nums">
                  {summary.tasks.completionRate}%
                </p>
                <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                  {summary.tasks.completed} / {summary.tasks.planned} completed •{" "}
                  {summary.tasks.overdue} overdue
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Focus & Scheduled</CardDescription>
                <CalendarDays className="h-4 w-4 text-info" />
              </CardHeader>
              <CardContent>
                <p className="font-mono text-2xl font-semibold text-ink tabular-nums">
                  {formatHours(summary.calendar.completedMinutes)}
                </p>
                <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                  of {formatHours(summary.calendar.scheduledMinutes)} scheduled
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Habit Adherence</CardDescription>
                <Flame className="h-4 w-4 text-warning" />
              </CardHeader>
              <CardContent>
                <p className="font-mono text-2xl font-semibold text-ink tabular-nums">
                  {summary.habits.adherenceRate}%
                </p>
                <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                  {summary.habits.completedLogsInPeriod} check-ins across{" "}
                  {summary.habits.activeCount} active habits
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Goals & Projects</CardDescription>
                <Target className="h-4 w-4 text-success" />
              </CardHeader>
              <CardContent>
                <p className="font-mono text-2xl font-semibold text-ink tabular-nums">
                  {summary.goals.activeCount} active goals
                </p>
                <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                  {summary.goals.achievedCount} achieved • {summary.projects.activeCount} active
                  projects
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Breakdowns */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Time Allocation by Block Type</CardTitle>
                  <CardDescription>Scheduled vs completed category distribution</CardDescription>
                </div>
                <BarChart3 className="h-4 w-4 text-ink-muted" />
              </CardHeader>
              <CardContent className="space-y-4">
                {CALENDAR_EVENT_TYPES.map((type) => {
                  const mins = summary.calendar.minutesByType[type];
                  const pct =
                    totalCalendarMinutes > 0 ? Math.round((mins / totalCalendarMinutes) * 100) : 0;
                  return (
                    <div key={type} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{type}</span>
                        <span className="font-mono text-ink-secondary tabular-nums">
                          {formatHours(mins)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-elevated">
                        <div
                          className={cn("h-full rounded-full transition-all", TYPE_COLORS[type])}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Goal Confidence Health</CardTitle>
                <CardDescription>Distribution across active objectives</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between rounded-[8px] border border-line bg-elevated/40 px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="success">On Track</Badge>
                    <span className="text-xs text-ink-secondary">Steady progress</span>
                  </div>
                  <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                    {summary.goals.byConfidence.ON_TRACK}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-[8px] border border-line bg-elevated/40 px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="warning">At Risk</Badge>
                    <span className="text-xs text-ink-secondary">Needs adjustment</span>
                  </div>
                  <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                    {summary.goals.byConfidence.AT_RISK}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-[8px] border border-line bg-elevated/40 px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="danger">Off Track</Badge>
                    <span className="text-xs text-ink-secondary">Blocked or overdue</span>
                  </div>
                  <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                    {summary.goals.byConfidence.OFF_TRACK}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
