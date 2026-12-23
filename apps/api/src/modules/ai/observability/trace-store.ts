import type { AiTraceSink } from "@lifeos/ai";
import type { AiRunTraceSummaryDto, AiTraceSpanDto } from "@lifeos/shared";
import type { Logger } from "pino";

/**
 * Emits privacy-sanitized execution spans to Pino structured logging.
 * Root, blocked, and failed spans log at info/warn level; granular child spans log at debug level.
 */
export function createPinoTraceSink(logger: Logger): AiTraceSink {
  return {
    emitSpan(span: AiTraceSpanDto): void {
      const payload = {
        event: "ai.trace.span",
        traceId: span.traceId,
        spanId: span.spanId,
        parentSpanId: span.parentSpanId,
        runId: span.runId,
        actorHash: span.actorHash,
        kind: span.kind,
        name: span.name,
        status: span.status,
        durationMs: span.durationMs,
        model: span.model,
        usage: span.usage,
        estimatedCostUsd: span.estimatedCostUsd,
        attributes: span.attributes,
      };
      if (span.status === "ERROR" || span.status === "TIMED_OUT" || span.status === "BLOCKED") {
        logger.warn(payload, "AI trace span flagged");
        return;
      }
      if (span.parentSpanId === null) {
        logger.info(payload, "AI trace root span completed");
        return;
      }
      logger.debug(payload, "AI trace span completed");
    },
  };
}

interface StoredTraceEntry {
  ownerUserId: string;
  summary: AiRunTraceSummaryDto;
}

/**
 * Bounded in-memory ring buffer storing recent AI run trace summaries with strict user ownership checks.
 */
export class AiRunTraceStore {
  private readonly maxEntries: number;
  private readonly entries = new Map<string, StoredTraceEntry>();

  constructor(maxEntries = 500) {
    this.maxEntries = Math.max(20, maxEntries);
  }

  save(ownerUserId: string, summary: AiRunTraceSummaryDto): void {
    if (this.entries.has(summary.runId)) {
      this.entries.delete(summary.runId);
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(summary.runId, { ownerUserId, summary });
  }

  getForUser(ownerUserId: string, runId: string): AiRunTraceSummaryDto | null {
    const entry = this.entries.get(runId);
    if (!entry || entry.ownerUserId !== ownerUserId) {
      return null;
    }
    return entry.summary;
  }
}
