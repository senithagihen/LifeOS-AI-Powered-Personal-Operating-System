import { Ionicons } from "@expo/vector-icons";
import {
  CALENDAR_EVENT_TYPES,
  CreateCalendarEventSchema,
  type CalendarEventType,
} from "@lifeos/shared";
import * as React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppBadge } from "@/components/ui/badge";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, ScreenContainer } from "@/components/ui/screen";
import { MinTouchTarget, Radii, Spacing } from "@/constants/theme";
import {
  useCalendarEvents,
  useCreateCalendarEvent,
  useDeleteCalendarEvent,
  useFreeSlots,
  useUpdateCalendarEvent,
} from "@/hooks/use-calendar";
import { useUserProfile } from "@/hooks/use-user-profile";
import { useLifeOsTheme } from "@/providers/theme-provider";
import {
  buildWeekDates,
  formatLocalDateInTimezone,
  formatTimeRange,
  getDayBoundsIso,
} from "@/services/date-utils";
import { triggerSuccessHaptic } from "@/services/haptics";

export default function CalendarTabScreen() {
  const { tokens, reducedMotion } = useLifeOsTheme();
  const profileQuery = useUserProfile();
  const tz = profileQuery.data?.timezone ?? "UTC";
  const todayStr = React.useMemo(() => formatLocalDateInTimezone(tz, 0), [tz]);

  const [selectedDate, setSelectedDate] = React.useState(todayStr);
  const weekDates = React.useMemo(() => buildWeekDates(selectedDate), [selectedDate]);
  const bounds = React.useMemo(() => getDayBoundsIso(selectedDate), [selectedDate]);

  const eventsQuery = useCalendarEvents({
    startAt: bounds.startAt,
    endAt: bounds.endAt,
    limit: 50,
    sortOrder: "asc",
  });

  const freeSlotsQuery = useFreeSlots({
    startAt: bounds.startAt,
    endAt: bounds.endAt,
    minDurationMinutes: 30,
    respectWorkingHours: true,
  });

  const createEvent = useCreateCalendarEvent();
  const updateEvent = useUpdateCalendarEvent();
  const deleteEvent = useDeleteCalendarEvent();

  const [modalOpen, setModalOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [startHm, setStartHm] = React.useState("09:00");
  const [endHm, setEndHm] = React.useState("10:00");
  const [eventType, setEventType] = React.useState<CalendarEventType>("FOCUS");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);

  const openBookModal = (presetStartIso?: string, presetEndIso?: string) => {
    setFormError(null);
    setTitle("");
    if (presetStartIso && presetEndIso) {
      const s = new Date(presetStartIso);
      const e = new Date(presetEndIso);
      setStartHm(
        `${String(s.getHours()).padStart(2, "0")}:${String(s.getMinutes()).padStart(2, "0")}`,
      );
      setEndHm(
        `${String(e.getHours()).padStart(2, "0")}:${String(e.getMinutes()).padStart(2, "0")}`,
      );
    } else {
      setStartHm("09:00");
      setEndHm("10:00");
    }
    setModalOpen(true);
  };

  const handleCreate = async () => {
    setFormError(null);
    const [y, m, d] = selectedDate.split("-").map(Number);
    const [sh, sm] = startHm.split(":").map(Number);
    const [eh, em] = endHm.split(":").map(Number);
    const startDt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, sh ?? 9, sm ?? 0);
    const endDt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, eh ?? 10, em ?? 0);

    const parsed = CreateCalendarEventSchema.safeParse({
      title,
      startAt: startDt.toISOString(),
      endAt: endDt.toISOString(),
      eventType,
      status: "SCHEDULED",
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Check event title and timestamps.");
      return;
    }

    await createEvent.mutateAsync(parsed.data);
    await triggerSuccessHaptic(reducedMotion);
    setModalOpen(false);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([eventsQuery.refetch(), freeSlotsQuery.refetch()]);
    setRefreshing(false);
  };

  const events = eventsQuery.data?.data ?? [];
  const freeSlots = freeSlotsQuery.data ?? [];

  return (
    <ScreenContainer refreshing={refreshing} onRefresh={() => void handleRefresh()}>
      {/* Week Strip */}
      <View style={styles.weekRow}>
        {weekDates.map((dateStr) => {
          const active = dateStr === selectedDate;
          const isToday = dateStr === todayStr;
          const dayNum = dateStr.slice(8, 10);
          const weekdayLabel = new Date(`${dateStr}T12:00:00`).toLocaleDateString([], {
            weekday: "narrow",
          });
          return (
            <Pressable
              key={dateStr}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setSelectedDate(dateStr)}
              style={[
                styles.dayChip,
                {
                  backgroundColor: active ? tokens.accent.primary : tokens.bg.surface,
                  borderColor: isToday && !active ? tokens.accent.primary : tokens.border.subtle,
                },
              ]}
            >
              <AppText variant="caption" color={active ? "inverse" : "muted"}>
                {weekdayLabel}
              </AppText>
              <AppText variant="bodyMedium" color={active ? "inverse" : "primary"} tabularNums>
                {dayNum}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.headerRow}>
        <AppText variant="h2" tabularNums>
          {selectedDate}
        </AppText>
        <AppButton
          label="New Block"
          size="sm"
          onPress={() => openBookModal()}
          icon={<Ionicons name="add" size={16} color={tokens.text.inverse} />}
        />
      </View>

      {/* Scheduled Blocks */}
      {eventsQuery.isLoading ? (
        <LoadingState label="Loading day schedule..." />
      ) : eventsQuery.isError ? (
        <ErrorState
          message={eventsQuery.error.message}
          onRetry={() => void eventsQuery.refetch()}
        />
      ) : events.length === 0 ? (
        <EmptyState
          icon="calendar-clear-outline"
          title="No blocks scheduled"
          description="Tap New Block or book one of your available free slots below."
        />
      ) : (
        <View style={styles.listGap}>
          {events.map((ev) => {
            const hasConflict = Boolean(ev.conflicts && ev.conflicts.length > 0);
            const tint = tokens.categoryTints[ev.eventType];
            const completed = ev.status === "COMPLETED";
            return (
              <AppCard
                key={ev.id}
                style={{
                  borderLeftWidth: 4,
                  borderLeftColor: tint.border,
                  backgroundColor: tokens.bg.surface,
                  gap: Spacing.xs,
                }}
              >
                <View style={styles.headerRow}>
                  <AppText variant="h3" style={styles.flexTitle}>
                    {ev.title}
                  </AppText>
                  <View style={styles.badgesRow}>
                    {hasConflict ? <AppBadge label="Conflict" variant="warning" /> : null}
                    <AppBadge label={ev.eventType} variant="brand" />
                  </View>
                </View>

                <AppText variant="mono" color="secondary" tabularNums>
                  {formatTimeRange(ev.startAt, ev.endAt)}
                </AppText>

                <View style={styles.blockActions}>
                  <AppButton
                    label={completed ? "Completed" : "Mark Completed"}
                    variant="secondary"
                    size="sm"
                    onPress={() =>
                      void updateEvent.mutateAsync({
                        eventId: ev.id,
                        input: { status: completed ? "SCHEDULED" : "COMPLETED" },
                      })
                    }
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${ev.title}`}
                    onPress={() => void deleteEvent.mutateAsync(ev.id)}
                    style={styles.deleteIcon}
                  >
                    <Ionicons name="trash-outline" size={18} color={tokens.status.danger} />
                  </Pressable>
                </View>
              </AppCard>
            );
          })}
        </View>
      )}

      {/* Available Free Slots */}
      <View style={styles.listGap}>
        <AppText variant="h3">Open Free Slots (30m+)</AppText>
        {freeSlotsQuery.isLoading ? (
          <LoadingState label="Checking free slots..." />
        ) : freeSlotsQuery.isError ? (
          <ErrorState
            message={freeSlotsQuery.error.message}
            onRetry={() => void freeSlotsQuery.refetch()}
          />
        ) : freeSlots.length === 0 ? (
          <AppText variant="caption" color="muted">
            No open slots remaining within working hours.
          </AppText>
        ) : (
          freeSlots.slice(0, 5).map((slot, idx) => (
            <AppCard key={`${slot.startAt}-${idx}`} variant="elevated" style={styles.slotCard}>
              <View>
                <AppText variant="mono" tabularNums>
                  {formatTimeRange(slot.startAt, slot.endAt)}
                </AppText>
                <AppText variant="caption" color="secondary" tabularNums>
                  {slot.durationMinutes} min open
                </AppText>
              </View>
              <AppButton
                label="Book"
                size="sm"
                variant="secondary"
                onPress={() => openBookModal(slot.startAt, slot.endAt)}
              />
            </AppCard>
          ))
        )}
      </View>

      {/* Create Block Modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={[styles.overlay, { backgroundColor: tokens.bg.overlay }]}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable style={styles.flexTitle} onPress={() => setModalOpen(false)} />
          <View
            style={[
              styles.sheet,
              { backgroundColor: tokens.bg.surface, borderColor: tokens.border.subtle },
            ]}
          >
            <AppText variant="h2">Schedule Time Block</AppText>
            <AppInput
              label="Event title"
              placeholder="Deep Work: Sprint Planning"
              value={title}
              onChangeText={setTitle}
            />
            <View style={styles.rowGap}>
              <View style={styles.flexTitle}>
                <AppInput label="Start (HH:MM)" value={startHm} onChangeText={setStartHm} />
              </View>
              <View style={styles.flexTitle}>
                <AppInput label="End (HH:MM)" value={endHm} onChangeText={setEndHm} />
              </View>
            </View>
            <View style={styles.typeRow}>
              {CALENDAR_EVENT_TYPES.map((t) => {
                const active = t === eventType;
                return (
                  <Pressable
                    key={t}
                    onPress={() => setEventType(t)}
                    style={[
                      styles.typePill,
                      {
                        backgroundColor: active ? tokens.accent.primarySubtle : tokens.bg.elevated,
                        borderColor: active ? tokens.accent.primary : tokens.border.subtle,
                      },
                    ]}
                  >
                    <AppText variant="caption" color={active ? "brand" : "secondary"}>
                      {t}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            {formError || createEvent.error ? (
              <AppText variant="caption" color="danger">
                {formError ?? createEvent.error?.message}
              </AppText>
            ) : null}
            <View style={styles.rowGap}>
              <AppButton
                label="Cancel"
                variant="secondary"
                onPress={() => setModalOpen(false)}
                style={styles.flexTitle}
              />
              <AppButton
                label="Save Block"
                variant="primary"
                loading={createEvent.isPending}
                onPress={() => void handleCreate()}
                style={styles.flexTitle}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  weekRow: {
    flexDirection: "row",
    gap: 6,
  },
  dayChip: {
    flex: 1,
    minHeight: 56,
    borderRadius: Radii.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.sm,
  },
  listGap: {
    gap: Spacing.sm,
  },
  flexTitle: {
    flex: 1,
  },
  badgesRow: {
    flexDirection: "row",
    gap: Spacing.xs,
  },
  blockActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: Spacing.xs,
  },
  deleteIcon: {
    minWidth: MinTouchTarget,
    minHeight: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  slotCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: Radii.lg,
    borderTopRightRadius: Radii.lg,
    borderTopWidth: 1,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  rowGap: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  typeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.xs,
  },
  typePill: {
    minHeight: 34,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.full,
    borderWidth: 1,
    justifyContent: "center",
  },
});
