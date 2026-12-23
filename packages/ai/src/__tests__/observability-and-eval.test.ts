import { describe, expect, it } from "vitest";
import {
  AiExecutionTracer,
  aggregateByCategory,
  aggregateEvaluationMetrics,
  computeKeywordCoverage,
  computePercentile,
  computeRetrievalScores,
  computeToolSelectionAccuracy,
  estimateModelCostUsd,
  hashActorId,
  redactSensitiveTraceText,
  sanitizeTraceAttributes,
} from "../index.js";

describe("Observability, Cost Estimation, Privacy Redaction & Evaluation Scorers", () => {
  it("computes Gemini model costs and hashes actor identifiers deterministically without PII", () => {
    const costFlash = estimateModelCostUsd("gemini-2.5-flash", {
      promptTokens: 1_000_000,
      completionTokens: 1_000_000,
    });
    expect(costFlash).toBeCloseTo(2.8, 6);

    const costPro = estimateModelCostUsd("gemini-2.5-pro", {
      promptTokens: 500_000,
      completionTokens: 100_000,
    });
    expect(costPro).toBeCloseTo(1.625, 6);

    const hashA = hashActorId("11111111-1111-4111-8111-111111111111");
    const hashB = hashActorId("22222222-2222-4222-8222-222222222222");
    expect(hashA).toMatch(/^usr_[a-f0-9]{16}$/);
    expect(hashA).not.toBe(hashB);
    expect(hashA).not.toContain("11111111");
  });

  it("redacts secrets, emails, DB URLs, and sensitive attribute keys in traces", () => {
    const redacted = redactSensitiveTraceText(
      "Error using sk_test_abc12345678, AIzaSyD1234567890abcdefg, alex@lifeos.dev, postgresql://user:pass@localhost:5432/db",
    );
    expect(redacted).toContain("[REDACTED_CLERK_KEY]");
    expect(redacted).toContain("[REDACTED_GEMINI_KEY]");
    expect(redacted).toContain("[REDACTED_EMAIL]");
    expect(redacted).toContain("[REDACTED_DATABASE_URL]");

    const attrs = sanitizeTraceAttributes({
      prompt: "secret user prompt",
      noteContent: "private journal",
      userMessage: "hello",
      includedTasks: 3,
      modelTier: "fast",
    });
    expect(attrs.prompt).toBe("[REDACTED]");
    expect(attrs.noteContent).toBe("[REDACTED]");
    expect(attrs.userMessage).toBe("[REDACTED]");
    expect(attrs.includedTasks).toBe(3);
    expect(attrs.modelTier).toBe("fast");
  });

  it("tracks hierarchical spans, handoffs, and aggregated trace cost", () => {
    const emitted: string[] = [];
    const tracer = new AiExecutionTracer({
      userId: "user-123",
      traceId: "trace-abc",
      runId: "run-xyz",
      sinks: [
        {
          emitSpan(span) {
            emitted.push(span.name);
          },
        },
      ],
    });

    const root = tracer.startSpan({ kind: "AI_REQUEST", name: "ai.orchestrate" });
    tracer.recordSpan({
      kind: "AGENT_HANDOFF",
      name: "agent.handoff.TASK",
      parentSpanId: root.spanId,
      durationMs: 12,
    });
    tracer.recordSpan({
      kind: "LLM_CALL",
      name: "orchestrator.synthesis",
      parentSpanId: root.spanId,
      model: "gemini-2.5-flash",
      usage: { promptTokens: 1000, completionTokens: 200, totalTokens: 1200 },
      durationMs: 45,
    });
    tracer.endSpan(root, { status: "OK" });

    const summary = tracer.getSummary();
    expect(emitted).toHaveLength(3);
    expect(summary.handoffCount).toBe(1);
    expect(summary.totalUsage.totalTokens).toBe(1200);
    expect(summary.totalEstimatedCostUsd).toBeGreaterThan(0);
    expect(summary.actorHash).toMatch(/^usr_[a-f0-9]{16}$/);
  });

  it("computes retrieval precision/recall/F1, tool selection accuracy, percentiles, and aggregate reports", () => {
    const retrieval = computeRetrievalScores(["a", "b", "c"], ["a", "c", "d"]);
    expect(retrieval.precision).toBeCloseTo(0.6667, 3);
    expect(retrieval.recall).toBeCloseTo(0.6667, 3);
    expect(retrieval.f1).toBeCloseTo(0.6667, 3);

    expect(computeToolSelectionAccuracy(["searchTasks"], ["searchTasks"])).toBe(1);
    expect(computeToolSelectionAccuracy([], [])).toBe(1);
    expect(computeToolSelectionAccuracy(["createGoal"], ["searchTasks"])).toBe(0);
    expect(
      computeKeywordCoverage("Renew the TLS Certificate tomorrow", ["tls", "certificate"]),
    ).toBe(1);
    expect(computePercentile([10, 20, 30, 40, 100], 95)).toBe(100);

    const agg = aggregateEvaluationMetrics([
      {
        caseId: "C1",
        category: "SIMPLE",
        description: "Test",
        passed: true,
        answerRelevance: 1,
        factualAccuracy: 1,
        contextRetrievalPrecision: 1,
        contextRetrievalRecall: 1,
        toolSelectionAccuracy: 1,
        toolArgumentValidity: 1,
        executionSucceeded: true,
        agentTaskCompleted: true,
        multiAgentCoordinationScore: null,
        latencyMs: 12,
        promptTokens: 500,
        completionTokens: 100,
        totalTokens: 600,
        estimatedCostUsd: 0.0004,
        unexpectedFailure: false,
        traceId: "t1",
        spanCount: 3,
        handoffCount: 0,
        failureReason: null,
      },
    ]);
    expect(agg.passedCases).toBe(1);
    expect(agg.unexpectedFailureRate).toBe(0);
    expect(agg.totalTokens).toBe(600);

    const byCat = aggregateByCategory(["SIMPLE", "TOOL_FAILURE"], []);
    expect(byCat.SIMPLE.totalCases).toBe(0);
    expect(byCat.TOOL_FAILURE.totalCases).toBe(0);
  });
});
