import type { SpecialistConflict, SpecialistProposedAction } from "@lifeos/shared";
import type {
  CalendarSlotWindow,
  ConflictResolutionResult,
  ExistingCalendarSpan,
} from "./agent.types.js";

function intervalsOverlap(
  startAMs: number,
  endAMs: number,
  startBMs: number,
  endBMs: number,
): boolean {
  return startAMs < endBMs && endAMs > startBMs;
}

function normalizeTitle(val: unknown): string {
  return typeof val === "string" ? val.trim().toLowerCase().replace(/\s+/g, " ") : "";
}

function findNextFreeSlot(
  desiredDurationMs: number,
  freeSlots: readonly CalendarSlotWindow[],
  occupiedSpans: ReadonlyArray<{ startMs: number; endMs: number }>,
  minStartMs: number,
): { startAt: string; endAt: string } | null {
  for (const slot of freeSlots) {
    let cursor = Math.max(new Date(slot.startAt).getTime(), minStartMs);
    const slotEnd = new Date(slot.endAt).getTime();

    while (cursor + desiredDurationMs <= slotEnd) {
      const candidateEnd = cursor + desiredDurationMs;
      const blocking = occupiedSpans.find((span) =>
        intervalsOverlap(cursor, candidateEnd, span.startMs, span.endMs),
      );
      if (!blocking) {
        return {
          startAt: new Date(cursor).toISOString(),
          endAt: new Date(candidateEnd).toISOString(),
        };
      }
      // Advance past the blocking span
      cursor = Math.max(cursor + 5 * 60 * 1000, blocking.endMs);
    }
  }
  return null;
}

export function resolveActionPlanConflicts(params: {
  proposals: readonly SpecialistProposedAction[];
  existingEvents: readonly ExistingCalendarSpan[];
  availableFreeSlots: readonly CalendarSlotWindow[];
}): ConflictResolutionResult {
  const resolvedActions: SpecialistProposedAction[] = [];
  const conflicts: SpecialistConflict[] = [];
  const warnings: string[] = [];

  const seenMutationKeys = new Set<string>();
  const occupiedSpans: Array<{ startMs: number; endMs: number; label: string }> =
    params.existingEvents.map((e) => ({
      startMs: new Date(e.startAt).getTime(),
      endMs: new Date(e.endAt).getTime(),
      label: e.title,
    }));

  for (const proposal of params.proposals) {
    // 1. Deduplicate identical write proposals across agents
    let dedupeKey = `${proposal.toolName}:${JSON.stringify(proposal.arguments)}`;
    if (proposal.toolName === "createTask" || proposal.toolName === "createGoal") {
      dedupeKey = `${proposal.toolName}:${normalizeTitle(proposal.arguments.title)}`;
    } else if (proposal.toolName === "updateTask") {
      dedupeKey = `updateTask:${String(proposal.arguments.taskId ?? "")}`;
    } else if (proposal.toolName === "logHabit") {
      dedupeKey = `logHabit:${String(proposal.arguments.habitId ?? "")}:${String(
        proposal.arguments.localDate ?? "today",
      )}`;
    }

    if (seenMutationKeys.has(dedupeKey)) {
      conflicts.push({
        kind: "DUPLICATE_ACTION",
        description: `Deduplicated overlapping ${proposal.toolName} proposal ("${String(
          proposal.arguments.title ?? proposal.arguments.taskId ?? proposal.arguments.habitId ?? "",
        )}").`,
        resolvedBy: "kept_first_proposal",
        affectedTool: proposal.toolName,
      });
      continue;
    }

    // 2. Calendar conflict detection & automatic shift to next verified free slot
    if (proposal.toolName === "createCalendarEvent") {
      const startAtStr = String(proposal.arguments.startAt ?? "");
      const endAtStr = String(proposal.arguments.endAt ?? "");
      const startMs = new Date(startAtStr).getTime();
      const endMs = new Date(endAtStr).getTime();

      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        warnings.push(
          `Skipped invalid calendar block proposal "${String(proposal.arguments.title ?? "Block")}" with malformed time bounds.`,
        );
        continue;
      }

      const conflicting = occupiedSpans.find((span) =>
        intervalsOverlap(startMs, endMs, span.startMs, span.endMs),
      );

      if (conflicting) {
        const durationMs = endMs - startMs;
        const shifted = findNextFreeSlot(
          durationMs,
          params.availableFreeSlots,
          occupiedSpans,
          Date.now(),
        );
        if (!shifted) {
          conflicts.push({
            kind: "CALENDAR_OVERLAP",
            description: `Proposed event "${String(
              proposal.arguments.title ?? "Block",
            )}" overlaps with "${conflicting.label}" and no open free slot remained.`,
            resolvedBy: "dropped_to_prevent_double_booking",
            affectedTool: "createCalendarEvent",
          });
          warnings.push(
            `Could not find an open conflict-free slot for "${String(
              proposal.arguments.title ?? "Block",
            )}".`,
          );
          continue;
        }

        conflicts.push({
          kind: "CALENDAR_OVERLAP",
          description: `Shifted "${String(
            proposal.arguments.title ?? "Block",
          )}" (${startAtStr}) off overlap with "${conflicting.label}" to ${shifted.startAt}.`,
          resolvedBy: "auto_shifted_to_free_slot",
          affectedTool: "createCalendarEvent",
        });

        const shiftedAction: SpecialistProposedAction = {
          ...proposal,
          arguments: {
            ...proposal.arguments,
            startAt: shifted.startAt,
            endAt: shifted.endAt,
          },
        };
        occupiedSpans.push({
          startMs: new Date(shifted.startAt).getTime(),
          endMs: new Date(shifted.endAt).getTime(),
          label: String(proposal.arguments.title ?? "Block"),
        });
        seenMutationKeys.add(`createCalendarEvent:${shifted.startAt}:${shifted.endAt}`);
        resolvedActions.push(shiftedAction);
        continue;
      }

      occupiedSpans.push({
        startMs,
        endMs,
        label: String(proposal.arguments.title ?? "Block"),
      });
    }

    seenMutationKeys.add(dedupeKey);
    resolvedActions.push(proposal);
  }

  return {
    resolvedActions,
    conflicts,
    warnings,
  };
}
