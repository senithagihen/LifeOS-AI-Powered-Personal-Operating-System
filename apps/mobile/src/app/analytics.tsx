import { CALENDAR_EVENT_TYPES, type AnalyticsRange } from "@lifeos/shared";
import * as React from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppCard } from "@/components/ui/card";
import { ErrorState, LoadingState, ScreenContainer, SegmentedTabs } from "@/components/ui/screen";
import { Radii, Spacing } from "@/constants/theme";
import { useAnalyticsSummary } from "@/hooks/use-analytics";
import { useLifeOsTheme } from "@/providers/theme-provider";

export default function AnalyticsScreen() {
  const { tokens } = useLifeOsTheme();
  const [range, setRange] = React.useState<AnalyticsRange>("7d");
  const analyticsQuery = useAnalyticsSummary({ range });
  const summary = analyticsQuery.data;

  const totalMins = React.useMemo(() => {
    if (!summary) return 0;
    return CALENDAR_EVENT_TYPES.reduce((sum, t) => sum + summary.calendar.minutesByType[t], 0);
  }, [summary]);

  return (
    <ScreenContainer>
      <SegmentedTabs<AnalyticsRange>
        value={range}
        onChange={setRange}
        options={[
          { value: "7d", label: "7 Days" },
          { value: "30d", label: "30 Days" },
          { value: "90d", label: "90 Days" },
        ]}
      />

      {analyticsQuery.isLoading ? (
        <LoadingState label="Computing productivity summary..." />
      ) : analyticsQuery.isError || !summary ? (
        <ErrorState
          message={analyticsQuery.error?.message ?? "Analytics unavailable"}
          onRetry={() => void analyticsQuery.refetch()}
        />
      ) : (
        <>
          <AppText variant="caption" color="secondary" tabularNums>
            {summary.period.fromDate} – {summary.period.toDate} ({summary.period.timezone})
          </AppText>

          <View style={styles.kpiGrid}>
            <AppCard style={styles.kpiCard}>
              <AppText variant="caption" color="secondary">
                Tasks Done
              </AppText>
              <AppText variant="display" tabularNums>
                {summary.tasks.completionRate}%
              </AppText>
              <AppText variant="caption" color="muted" tabularNums>
                {summary.tasks.completed}/{summary.tasks.planned}
              </AppText>
            </AppCard>

            <AppCard style={styles.kpiCard}>
              <AppText variant="caption" color="secondary">
                Habit Adherence
              </AppText>
              <AppText variant="display" tabularNums>
                {summary.habits.adherenceRate}%
              </AppText>
              <AppText variant="caption" color="muted" tabularNums>
                {summary.habits.completedLogsInPeriod} logs
              </AppText>
            </AppCard>
          </View>

          <AppCard style={{ gap: Spacing.md }}>
            <AppText variant="h3">Time Allocation</AppText>
            {CALENDAR_EVENT_TYPES.map((t) => {
              const mins = summary.calendar.minutesByType[t];
              const pct = totalMins > 0 ? Math.round((mins / totalMins) * 100) : 0;
              return (
                <View key={t} style={{ gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <AppText variant="caption">{t}</AppText>
                    <AppText variant="mono" color="secondary" tabularNums>
                      {(mins / 60).toFixed(1)}h ({pct}%)
                    </AppText>
                  </View>
                  <View style={[styles.track, { backgroundColor: tokens.bg.elevated }]}>
                    <View
                      style={[
                        styles.fill,
                        { backgroundColor: tokens.categoryTints[t].border, width: `${pct}%` },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </AppCard>
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  kpiGrid: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  kpiCard: {
    flex: 1,
    gap: Spacing.xs,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  track: {
    height: 8,
    borderRadius: Radii.full,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: Radii.full,
  },
});
