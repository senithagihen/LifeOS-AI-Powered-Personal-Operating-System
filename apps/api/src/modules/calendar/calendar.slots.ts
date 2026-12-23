import type { CalendarConflict, FreeSlotDto } from "@lifeos/shared";

export interface TimeInterval {
  id?: string;
  title?: string;
  startAt: Date;
  endAt: Date;
}

export function findOverlappingConflicts(
  candidateStart: Date,
  candidateEnd: Date,
  existingBlocks: TimeInterval[],
  excludeEventId?: string,
): CalendarConflict[] {
  const startMs = candidateStart.getTime();
  const endMs = candidateEnd.getTime();

  return existingBlocks
    .filter((b) => {
      if (excludeEventId && b.id === excludeEventId) {
        return false;
      }
      const bStart = b.startAt.getTime();
      const bEnd = b.endAt.getTime();
      return startMs < bEnd && endMs > bStart;
    })
    .map((b) => ({
      id: b.id ?? "",
      title: b.title ?? "Scheduled Event",
      startAt: b.startAt.toISOString(),
      endAt: b.endAt.toISOString(),
    }));
}

export function computeFreeSlots(params: {
  rangeStart: Date;
  rangeEnd: Date;
  busyBlocks: Array<{ startAt: Date; endAt: Date }>;
  minDurationMinutes: number;
}): FreeSlotDto[] {
  const rangeStartMs = params.rangeStart.getTime();
  const rangeEndMs = params.rangeEnd.getTime();
  const minMs = params.minDurationMinutes * 60 * 1000;

  if (rangeEndMs <= rangeStartMs) {
    return [];
  }

  const clamped = params.busyBlocks
    .map((b) => ({
      start: Math.max(rangeStartMs, b.startAt.getTime()),
      end: Math.min(rangeEndMs, b.endAt.getTime()),
    }))
    .filter((b) => b.end > b.start)
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const interval of clamped) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end);
    } else {
      merged.push({ ...interval });
    }
  }

  const slots: FreeSlotDto[] = [];
  let cursor = rangeStartMs;

  for (const busy of merged) {
    if (busy.start - cursor >= minMs) {
      slots.push({
        startAt: new Date(cursor).toISOString(),
        endAt: new Date(busy.start).toISOString(),
        durationMinutes: Math.floor((busy.start - cursor) / 60_000),
      });
    }
    cursor = Math.max(cursor, busy.end);
  }

  if (rangeEndMs - cursor >= minMs) {
    slots.push({
      startAt: new Date(cursor).toISOString(),
      endAt: new Date(rangeEndMs).toISOString(),
      durationMinutes: Math.floor((rangeEndMs - cursor) / 60_000),
    });
  }

  return slots;
}
