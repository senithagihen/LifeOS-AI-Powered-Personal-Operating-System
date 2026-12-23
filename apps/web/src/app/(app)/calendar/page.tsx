"use client";

import {
  CALENDAR_EVENT_STATUSES,
  CALENDAR_EVENT_TYPES,
  CreateCalendarEventSchema,
  UpdateCalendarEventSchema,
  type CalendarEventDto,
  type CalendarEventStatus,
  type CalendarEventType,
} from "@lifeos/shared";
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import * as React from "react";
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
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { Textarea } from "@/components/ui/textarea";
import {
  useCalendarEvents,
  useCreateCalendarEvent,
  useDeleteCalendarEvent,
  useFreeSlots,
  useUpdateCalendarEvent,
} from "@/hooks/use-calendar";
import { useTasks } from "@/hooks/use-tasks";
import { cn } from "@/lib/cn";

type CalendarViewMode = "day" | "week";

function toLocalDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${mins}`;
}

function computeRangeBounds(anchorDate: string, viewMode: CalendarViewMode) {
  const [y, m, d] = anchorDate.split("-").map(Number);
  const start = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, 0, 0, 0, 0);
  if (viewMode === "week") {
    const dayOfWeek = start.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    start.setDate(start.getDate() + diffToMonday);
  }
  const end = new Date(start);
  end.setDate(start.getDate() + (viewMode === "week" ? 6 : 0));
  end.setHours(23, 59, 59, 999);
  return { startAt: start.toISOString(), endAt: end.toISOString() };
}

function shiftAnchorDate(anchorDate: string, deltaDays: number): string {
  const [y, m, d] = anchorDate.split("-").map(Number);
  const dt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalDateInput(dt);
}

export default function CalendarPage() {
  const [viewMode, setViewMode] = React.useState<CalendarViewMode>("week");
  const [anchorDate, setAnchorDate] = React.useState<string>(() => toLocalDateInput(new Date()));
  const [minSlotMinutes, setMinSlotMinutes] = React.useState<number>(30);
  const [respectWorkingHours, setRespectWorkingHours] = React.useState<boolean>(true);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingEvent, setEditingEvent] = React.useState<CalendarEventDto | null>(null);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [startLocal, setStartLocal] = React.useState("");
  const [endLocal, setEndLocal] = React.useState("");
  const [eventType, setEventType] = React.useState<CalendarEventType>("FOCUS");
  const [status, setStatus] = React.useState<CalendarEventStatus>("SCHEDULED");
  const [taskId, setTaskId] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);

  const bounds = React.useMemo(
    () => computeRangeBounds(anchorDate, viewMode),
    [anchorDate, viewMode],
  );

  const eventsQuery = useCalendarEvents({
    startAt: bounds.startAt,
    endAt: bounds.endAt,
    limit: 100,
    sortOrder: "asc",
  });

  const freeSlotsQuery = useFreeSlots({
    startAt: bounds.startAt,
    endAt: bounds.endAt,
    minDurationMinutes: minSlotMinutes,
    respectWorkingHours,
  });

  const tasksQuery = useTasks({ view: "all", limit: 100 });
  const createEvent = useCreateCalendarEvent();
  const updateEvent = useUpdateCalendarEvent();
  const deleteEvent = useDeleteCalendarEvent();

  const events = eventsQuery.data?.data ?? [];
  const freeSlots = freeSlotsQuery.data ?? [];
  const tasks = React.useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data?.data]);
  const taskMap = React.useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const openCreateModal = (presetStartIso?: string, presetEndIso?: string) => {
    setEditingEvent(null);
    setTitle("");
    setDescription("");
    setStartLocal(presetStartIso ? toLocalDateTimeInput(presetStartIso) : `${anchorDate}T09:00`);
    setEndLocal(presetEndIso ? toLocalDateTimeInput(presetEndIso) : `${anchorDate}T10:00`);
    setEventType("FOCUS");
    setStatus("SCHEDULED");
    setTaskId("");
    setLocation("");
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditModal = (ev: CalendarEventDto) => {
    setEditingEvent(ev);
    setTitle(ev.title);
    setDescription(ev.description ?? "");
    setStartLocal(toLocalDateTimeInput(ev.startAt));
    setEndLocal(toLocalDateTimeInput(ev.endAt));
    setEventType(ev.eventType);
    setStatus(ev.status);
    setTaskId(ev.taskId ?? "");
    setLocation(ev.location ?? "");
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const startDate = new Date(startLocal);
    const endDate = new Date(endLocal);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setFormError("Provide valid start and end timestamps");
      return;
    }

    if (editingEvent) {
      const parsed = UpdateCalendarEventSchema.safeParse({
        title,
        description: description.trim() ? description.trim() : null,
        startAt: startDate.toISOString(),
        endAt: endDate.toISOString(),
        eventType,
        status,
        location: location.trim() ? location.trim() : null,
        taskId: taskId || null,
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? "Invalid event fields");
        return;
      }
      await updateEvent.mutateAsync({ eventId: editingEvent.id, input: parsed.data });
    } else {
      const parsed = CreateCalendarEventSchema.safeParse({
        title,
        description: description.trim() ? description.trim() : undefined,
        startAt: startDate.toISOString(),
        endAt: endDate.toISOString(),
        eventType,
        status,
        location: location.trim() ? location.trim() : undefined,
        taskId: taskId || undefined,
      });
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? "Invalid event fields");
        return;
      }
      await createEvent.mutateAsync(parsed.data);
    }

    setDialogOpen(false);
  };

  const handleDelete = async () => {
    if (!editingEvent) return;
    await deleteEvent.mutateAsync(editingEvent.id);
    setDialogOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar"
        description="Plan focus blocks, detect scheduling conflicts, and book open slots."
        actions={
          <Button size="sm" onClick={() => openCreateModal()}>
            <Plus className="h-4 w-4" />
            New Event
          </Button>
        }
      />

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            aria-label="Previous period"
            onClick={() => setAnchorDate((d) => shiftAnchorDate(d, viewMode === "week" ? -7 : -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setAnchorDate(toLocalDateInput(new Date()))}
          >
            Today
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-label="Next period"
            onClick={() => setAnchorDate((d) => shiftAnchorDate(d, viewMode === "week" ? 7 : 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Input
            type="date"
            aria-label="Calendar anchor date"
            value={anchorDate}
            onChange={(e) => setAnchorDate(e.target.value)}
            className="w-40"
          />
        </div>

        <div role="tablist" aria-label="Calendar view mode" className="flex gap-1.5">
          {(["day", "week"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={viewMode === mode}
              onClick={() => setViewMode(mode)}
              className={cn(
                "rounded-[8px] px-3 py-1.5 text-xs font-medium capitalize transition-colors",
                viewMode === mode
                  ? "bg-brand text-white"
                  : "border border-line bg-surface text-ink-secondary hover:bg-elevated",
              )}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Scheduled Events */}
        <div className="lg:col-span-8">
          <Card>
            <CardHeader>
              <CardTitle>Scheduled Blocks</CardTitle>
              <CardDescription>
                {viewMode === "day" ? `Blocks on ${anchorDate}` : `Week containing ${anchorDate}`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {eventsQuery.isLoading ? (
                <CardListSkeleton rows={4} />
              ) : eventsQuery.isError ? (
                <ErrorState
                  message={eventsQuery.error.message}
                  onRetry={() => void eventsQuery.refetch()}
                />
              ) : events.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="No events scheduled"
                  description="Reserve time on your calendar or book one of your available free slots."
                />
              ) : (
                <ul className="space-y-2.5">
                  {events.map((ev) => {
                    const hasConflict = Boolean(ev.conflicts && ev.conflicts.length > 0);
                    const linkedTask = ev.taskId ? taskMap.get(ev.taskId) : null;
                    return (
                      <li key={ev.id}>
                        <button
                          type="button"
                          onClick={() => openEditModal(ev)}
                          className={cn(
                            "flex w-full items-start justify-between gap-3 rounded-[10px] border p-3.5 text-left transition-colors hover:bg-elevated/60",
                            hasConflict
                              ? "border-warning bg-warning-subtle/40"
                              : "border-line bg-surface",
                          )}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-ink">{ev.title}</span>
                              {hasConflict ? (
                                <Badge variant="warning">
                                  <AlertTriangle className="h-3 w-3" />
                                  Conflict ({ev.conflicts?.length})
                                </Badge>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Clock className="h-3 w-3" />
                                {new Date(ev.startAt).toLocaleString([], {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}{" "}
                                –{" "}
                                {new Date(ev.endAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                              {ev.location ? (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3 w-3" />
                                  {ev.location}
                                </span>
                              ) : null}
                              {linkedTask ? (
                                <span className="text-brand">Task: {linkedTask.title}</span>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Badge variant="brand">{ev.eventType}</Badge>
                            <Badge variant="neutral">{ev.status}</Badge>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Free-Slot Finder */}
        <div className="lg:col-span-4">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-brand" />
                <CardTitle>Free Slots</CardTitle>
              </div>
              <CardDescription>Available time windows computed from your schedule</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3.5">
              <div className="space-y-2">
                <label
                  htmlFor="min-slot-duration"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Minimum slot duration
                </label>
                <Select
                  id="min-slot-duration"
                  value={minSlotMinutes}
                  onChange={(e) => setMinSlotMinutes(Number(e.target.value))}
                >
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={60}>60 minutes</option>
                  <option value={90}>90 minutes</option>
                  <option value={120}>2 hours</option>
                </Select>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={respectWorkingHours}
                  onChange={(e) => setRespectWorkingHours(e.target.checked)}
                  className="accent-brand"
                />
                Respect profile working hours
              </label>

              {freeSlotsQuery.isLoading ? (
                <CardListSkeleton rows={3} />
              ) : freeSlotsQuery.isError ? (
                <ErrorState
                  message={freeSlotsQuery.error.message}
                  onRetry={() => void freeSlotsQuery.refetch()}
                />
              ) : freeSlots.length === 0 ? (
                <p className="py-4 text-center text-xs text-ink-muted">
                  No open windows matching {minSlotMinutes}+ mins in this period.
                </p>
              ) : (
                <ul className="space-y-2">
                  {freeSlots.slice(0, 8).map((slot, index) => (
                    <li
                      key={`${slot.startAt}-${index}`}
                      className="flex items-center justify-between gap-2 rounded-[8px] border border-line bg-elevated/50 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs text-ink tabular-nums">
                          {new Date(slot.startAt).toLocaleString([], {
                            weekday: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                        <p className="text-[11px] text-ink-muted tabular-nums">
                          {slot.durationMinutes} min available
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openCreateModal(slot.startAt, slot.endAt)}
                      >
                        Book Slot
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingEvent ? "Edit calendar event" : "Schedule new event"}</DialogTitle>
            <DialogDescription>
              Create a committed time block or link an existing task.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="ev-title"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Title
              </label>
              <Input
                id="ev-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Deep Focus: System Design"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ev-start"
                  className="mb-1 block text-xs font-medium text-ink-secondary"
                >
                  Start
                </label>
                <Input
                  id="ev-start"
                  type="datetime-local"
                  value={startLocal}
                  onChange={(e) => setStartLocal(e.target.value)}
                />
              </div>
              <div>
                <label
                  htmlFor="ev-end"
                  className="mb-1 block text-xs font-medium text-ink-secondary"
                >
                  End
                </label>
                <Input
                  id="ev-end"
                  type="datetime-local"
                  value={endLocal}
                  onChange={(e) => setEndLocal(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ev-type"
                  className="mb-1 block text-xs font-medium text-ink-secondary"
                >
                  Event type
                </label>
                <Select
                  id="ev-type"
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as CalendarEventType)}
                >
                  {CALENDAR_EVENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label
                  htmlFor="ev-status"
                  className="mb-1 block text-xs font-medium text-ink-secondary"
                >
                  Status
                </label>
                <Select
                  id="ev-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as CalendarEventStatus)}
                >
                  {CALENDAR_EVENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ev-task"
                  className="mb-1 block text-xs font-medium text-ink-secondary"
                >
                  Linked task (optional)
                </label>
                <Select id="ev-task" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
                  <option value="">None</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label
                  htmlFor="ev-location"
                  className="mb-1 block text-xs font-medium text-ink-secondary"
                >
                  Location
                </label>
                <Input
                  id="ev-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Home Office / Zoom"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="ev-desc"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Notes
              </label>
              <Textarea
                id="ev-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {formError ? (
              <p role="alert" className="text-xs text-danger">
                {formError}
              </p>
            ) : null}

            <DialogFooter className={editingEvent ? "justify-between sm:justify-between" : ""}>
              {editingEvent ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleteEvent.isPending}
                  onClick={() => void handleDelete()}
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Event
                </Button>
              ) : null}
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createEvent.isPending || updateEvent.isPending}>
                  {createEvent.isPending || updateEvent.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  {editingEvent ? "Save Event" : "Create Event"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
