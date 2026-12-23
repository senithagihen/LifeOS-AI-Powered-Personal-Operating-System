import { randomUUID } from "node:crypto";
import type {
  AiRunTraceSummaryDto,
  AiTokenUsage,
  AiTraceSpanDto,
  AiTraceSpanKind,
  AiTraceSpanStatus,
} from "@lifeos/shared";
import { aggregateTokenUsage, estimateModelCostUsd } from "./cost-estimator.js";
import { hashActorId, sanitizeTraceAttributes } from "./privacy-redactor.js";

export interface AiTraceSink {
  emitSpan(span: AiTraceSpanDto): void;
}

export interface StartSpanOptions {
  kind: AiTraceSpanKind;
  name: string;
  parentSpanId?: string | null;
  model?: string | null;
  attributes?: Record<string, unknown>;
}

export interface FinishSpanOptions {
  status?: AiTraceSpanStatus;
  model?: string | null;
  usage?: AiTokenUsage | null;
  attributes?: Record<string, unknown>;
}

export interface ActiveSpanHandle {
  readonly spanId: string;
  readonly parentSpanId: string | null;
  readonly kind: AiTraceSpanKind;
  readonly name: string;
  readonly startedAtIso: string;
  readonly startedAtPerf: number;
  readonly initialModel: string | null;
  readonly initialAttributes: Record<string, unknown>;
}

/**
 * Structured, privacy-preserving execution tracer for LifeOS AI requests,
 * context retrieval, agent handoffs, tool calls, and evaluation benchmarks.
 */
export class AiExecutionTracer {
  public readonly traceId: string;
  public readonly runId: string | null;
  public readonly actorHash: string;
  private readonly spans: AiTraceSpanDto[] = [];
  private readonly sinks: AiTraceSink[];

  constructor(options: {
    userId: string;
    traceId?: string;
    runId?: string | null;
    sinks?: AiTraceSink[];
  }) {
    this.traceId = options.traceId ?? randomUUID();
    this.runId = options.runId ?? null;
    this.actorHash = hashActorId(options.userId);
    this.sinks = options.sinks ?? [];
  }

  startSpan(options: StartSpanOptions): ActiveSpanHandle {
    return {
      spanId: randomUUID(),
      parentSpanId: options.parentSpanId ?? null,
      kind: options.kind,
      name: options.name,
      startedAtIso: new Date().toISOString(),
      startedAtPerf: performance.now(),
      initialModel: options.model ?? null,
      initialAttributes: options.attributes ?? {},
    };
  }

  endSpan(handle: ActiveSpanHandle, finish: FinishSpanOptions = {}): AiTraceSpanDto {
    const durationMs = Number(Math.max(0, performance.now() - handle.startedAtPerf).toFixed(3));
    const model = finish.model ?? handle.initialModel ?? null;
    const usage = finish.usage ?? null;
    const estimatedCostUsd = estimateModelCostUsd(model, usage);

    const span: AiTraceSpanDto = {
      traceId: this.traceId,
      spanId: handle.spanId,
      parentSpanId: handle.parentSpanId,
      runId: this.runId,
      actorHash: this.actorHash,
      kind: handle.kind,
      name: handle.name,
      status: finish.status ?? "OK",
      startedAt: handle.startedAtIso,
      endedAt: new Date().toISOString(),
      durationMs,
      model,
      usage,
      estimatedCostUsd,
      attributes: sanitizeTraceAttributes({
        ...handle.initialAttributes,
        ...finish.attributes,
      }),
    };

    this.spans.push(span);
    for (const sink of this.sinks) {
      sink.emitSpan(span);
    }
    return span;
  }

  recordSpan(
    options: StartSpanOptions & FinishSpanOptions & { durationMs?: number },
  ): AiTraceSpanDto {
    const handle = this.startSpan(options);
    const span = this.endSpan(handle, options);
    if (options.durationMs !== undefined) {
      const adjusted: AiTraceSpanDto = {
        ...span,
        durationMs: Number(Math.max(0, options.durationMs).toFixed(3)),
      };
      this.spans[this.spans.length - 1] = adjusted;
      return adjusted;
    }
    return span;
  }

  async withSpan<T>(
    options: StartSpanOptions,
    work: (spanId: string) => Promise<{
      result: T;
      finish?: FinishSpanOptions;
    }>,
  ): Promise<T> {
    const handle = this.startSpan(options);
    try {
      const { result, finish } = await work(handle.spanId);
      this.endSpan(handle, { status: "OK", ...finish });
      return result;
    } catch (error) {
      this.endSpan(handle, {
        status: "ERROR",
        attributes: {
          errorName: error instanceof Error ? error.name : "UnknownError",
        },
      });
      throw error;
    }
  }

  getSpans(): AiTraceSpanDto[] {
    return [...this.spans];
  }

  getSummary(runIdOverride?: string): AiRunTraceSummaryDto {
    const usages = this.spans.map((s) => s.usage).filter((u): u is AiTokenUsage => u !== null);
    const totalUsage = aggregateTokenUsage(usages);
    const totalEstimatedCostUsd = Number(
      this.spans.reduce((acc, s) => acc + s.estimatedCostUsd, 0).toFixed(8),
    );
    const rootSpan = this.spans.find((s) => s.parentSpanId === null);
    const totalDurationMs = rootSpan
      ? rootSpan.durationMs
      : Number(this.spans.reduce((acc, s) => acc + s.durationMs, 0).toFixed(3));

    return {
      traceId: this.traceId,
      runId: runIdOverride ?? this.runId ?? this.traceId,
      actorHash: this.actorHash,
      spanCount: this.spans.length,
      handoffCount: this.spans.filter((s) => s.kind === "AGENT_HANDOFF").length,
      toolCallCount: this.spans.filter((s) => s.kind === "TOOL_CALL").length,
      blockedCount: this.spans.filter((s) => s.status === "BLOCKED").length,
      errorCount: this.spans.filter((s) => s.status === "ERROR" || s.status === "TIMED_OUT").length,
      totalDurationMs,
      totalUsage,
      totalEstimatedCostUsd,
      spans: this.getSpans(),
    };
  }
}
