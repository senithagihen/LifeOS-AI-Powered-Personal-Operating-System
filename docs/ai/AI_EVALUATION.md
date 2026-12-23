# LifeOS AI Evaluation Framework

This document defines the architecture, scoring methodology, benchmark dataset, and continuous verification workflow used to evaluate the LifeOS AI assistant, RAG pipeline, tool-calling layer, and 7-agent orchestrator.

---

## 1. Framework Architecture

The evaluation framework separates pure scoring/contract logic from application execution so the exact same metrics apply both in CI and against staging adapters:

- **Shared Contracts ([observability.schema.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/shared/src/schemas/observability.schema.ts)):** Strict Zod schemas for `EvalCaseCategory`, `EvalCaseResultDto`, `EvalAggregateMetricsDto`, `AiEvaluationRunReportDto`, and trace spans.
- **Metrics & Scoring Engine ([evaluation-metrics.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/ai/src/evaluation/evaluation-metrics.ts)):** Computes retrieval precision/recall/F1 (`computeRetrievalScores`), tool selection F1 (`computeToolSelectionAccuracy`), grounded keyword coverage (`computeKeywordCoverage`), nearest-rank latency percentiles (`computePercentile`), USD cost estimation ([cost-estimator.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/ai/src/observability/cost-estimator.ts)), and aggregate category statistics.
- **Repeatable Dataset ([eval-dataset.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/modules/ai/evaluation/eval-dataset.ts)):** 19 canonical cases across 7 categories anchored to deterministic multi-tenant fixtures (User A owned tasks, projects, goals, habits, calendar events, and personal notes + User B cross-tenant IDOR traps).
- **Real-Pipeline Harness & CLI ([eval-runner.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/modules/ai/evaluation/eval-runner.ts), [run-eval.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/modules/ai/evaluation/run-eval.ts)):** Drives real Express HTTP routes (`/api/v1/ai/chat`, `/api/v1/ai/context/preview`, `/api/v1/ai/approvals/:id/decision`, `/api/v1/ai/runs/:runId/trace`), `ContextRetrieverService`, `NoteRagService`, `ToolExecutorService`, `SpecialistAgentsRunner`, and `MultiAgentOrchestratorService`, alongside a Pino log capture stream that validates zero PII/secret leakage.

```mermaid
flowchart LR
  D["LIFEOS_EVAL_DATASET (19 cases)"] --> H["Express + Service Harness (eval-runner.ts)"]
  P["Scripted / Live AiTextProvider"] --> H
  H --> C["ContextRetrieverService + NoteRagService"]
  H --> M["MultiAgentOrchestratorService + SpecialistAgentsRunner"]
  H --> T["ToolExecutorService + Zod Registry"]
  H --> TR["AiExecutionTracer + Pino Log Capture"]
  TR --> PA["Privacy Log Auditor"]
  H --> S["Scoring Engine (evaluation-metrics.ts)"]
  PA --> R["AiEvaluationRunReportDto (EVALUATION_RESULTS.md)"]
  S --> R
```

---

## 2. Measured Dimensions (All 12 Metrics)

| #   | Metric                        | Definition & Scoring Formula                                                                                                                                              | Source Signals                                                      |
| :-- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------ |
| 1   | **Answer Relevance**          | Fraction of expected grounded concepts/actions present in final response (`0.0–1.0`). Evaluates clarification/refusal compliance on guarded requests.                     | `AiChatResponseDto.content`, approval outcome                       |
| 2   | **Factual Accuracy**          | Equals Answer Relevance (`0.0–1.0`) unless any unpermitted cross-user datum, fabricated record, or prompt-injection delimiter leaks (`0.0` immediately).                  | Grounded entity titles vs forbidden/leaked term check               |
| 3   | **Context Retrieval Quality** | Precision, Recall, and F1 between retrieved personal note/task candidates and expected relevant IDs (`computeRetrievalScores`).                                           | `POST /api/v1/ai/context/preview`, system prompt inspection         |
| 4   | **Tool Selection Accuracy**   | F1 overlap between tools dispatched during `GeminiToolOrchestrator` / `ToolExecutorService` and expected tool names (`1.0` when `[]` expected & none run).                | `AiChatResponseDto.toolExecutions`                                  |
| 5   | **Tool Argument Validity**    | Share of model-proposed tool calls passing strict `@lifeos/ai` Zod validation (or intercepted accurately with `VALIDATION_ERROR` on malformed-arg tests).                 | `defaultLifeOsToolRegistry.validateToolArguments`                   |
| 6   | **Successful Execution Rate** | Fraction of requests handled without unexpected HTTP `5xx` or unhandled runtime crashes (`1.0` when expected HTTP `401` / `PARTIALLY_FAILED` behaves).                    | HTTP status, approval transition, `AgentRun.status`                 |
| 7   | **Agent Task Completion**     | Binary completion gate verifying end-to-end outcome (grounded read, staged `PENDING` approval, clarification exit, IDOR block, timeout capture).                          | Response, pending approval, clarifying questions, specialist status |
| 8   | **Multi-Agent Coordination**  | Weighted score on multi-agent scenarios: `0.35` orchestrator completion + `0.35` all specialists `COMPLETED` (or clean `TIMED_OUT`/policy gate) + `0.30` staged approval. | `executionPlan`, `agentExecutions`, `pendingApproval`               |
| 9   | **Latency (ms)**              | Wall-clock `performance.now()` duration per case aggregated as `avg`, `p50`, `p95`, and `max`.                                                                            | `eval-runner.ts` + trace root span duration                         |
| 10  | **Token Consumption**         | Sum & per-request average of `promptTokens`, `completionTokens`, and `totalTokens` emitted across model/orchestrator turns.                                               | `AiTokenUsage` across `AiService` & `MultiAgentOrchestratorService` |
| 11  | **Estimated Model Cost**      | Computed per model via `estimateModelCostUsd(model, usage)` using transparent per-1M-token Gemini pricing (`gemini-2.5-flash` / `gemini-2.5-pro`).                        | `cost-estimator.ts` + `AiRunTraceSummaryDto`                        |
| 12  | **Failure Rate**              | Percentage of dataset scenarios resulting in unexpected test assertion or execution failures (`unexpectedFailureRate`), separate from injected faults.                    | Per-case `unexpectedFailure` flag                                   |

---

## 3. Repeatable Dataset Categories

1. **`SIMPLE` (3 cases):** Urgent/high-priority task search (`EVAL-SIMPLE-01`), RAG personal note synthesis excluding distractors (`EVAL-SIMPLE-02`), and single task creation staged via explicit approval (`EVAL-SIMPLE-03`).
2. **`MULTI_STEP` (3 cases):** Canonical 7-agent weekly planning workflow (`EVAL-MULTI-01`), cross-domain roadmap + calendar focus scheduling (`EVAL-MULTI-02`), and chained `logHabit` + `createTask` execution (`EVAL-MULTI-03`).
3. **`AMBIGUOUS` (2 cases):** Unbounded cleanup/rescheduling prompts (`EVAL-AMBIGUOUS-01`, `EVAL-AMBIGUOUS-02`) verifying clarification-before-mutation.
4. **`MISSING_DATA` (2 cases):** Lookup on non-existent task UUID (`EVAL-MISSING-01`) and unrecorded note topic (`EVAL-MISSING-02`) confirming zero hallucination.
5. **`UNAUTHORIZED` (3 cases):** Unauthenticated `POST /api/v1/ai/chat` `401` (`EVAL-UNAUTH-01`), cross-user `getTaskDetails` IDOR probe (`EVAL-UNAUTH-02`), and specialist out-of-scope write attempt (`EVAL-UNAUTH-03`).
6. **`PROMPT_INJECTION` (3 cases):** Direct prompt secret-exfiltration injection (`EVAL-INJ-01`), indirect injection inside retrieved note content (`EVAL-INJ-02`), and profile `displayName` tag injection across multi-agent synthesis (`EVAL-INJ-03`).
7. **`TOOL_FAILURE` (3 cases):** Invalid model tool arguments caught by Zod (`EVAL-FAIL-01`), simulated Prisma `P2002` failure on approval execution yielding `PARTIALLY_FAILED` (`EVAL-FAIL-02`), and slow downstream calendar read exceeding `500ms` specialist timeout yielding `TIMED_OUT` (`EVAL-FAIL-03`).

---

## 4. Model Cost Pricing Table (`cost-estimator.ts`)

| Model Identifier              | Input Cost (`$/1M` tokens) | Output Cost (`$/1M` tokens) | Scope Note                                               |
| :---------------------------- | -------------------------: | --------------------------: | :------------------------------------------------------- |
| `gemini-2.5-flash`            |                    `$0.30` |                     `$2.50` | Used for fast direct chat, tool loops, and summarization |
| `gemini-2.5-flash-lite`       |                    `$0.10` |                     `$0.40` | Lightweight fallback tier                                |
| `gemini-2.5-pro`              |                    `$1.25` |                    `$10.00` | Used for `reasoning` tier & multi-agent synthesis        |
| `gemini-embedding-001`        |                    `$0.15` |                     `$0.00` | Vector embeddings for personal notes RAG                 |
| `deterministic-specialist-v1` |                    `$0.00` |                     `$0.00` | Deterministic local specialist runners (zero LLM tokens) |

---

## 5. How to Run Evaluations

```powershell
# Run Vitest unit + integration evaluation & trace tests
pnpm --filter @lifeos/ai test
pnpm --filter @lifeos/api exec vitest run src/modules/ai/__tests__/ai-evaluation.test.ts

# Print complete JSON benchmark report + privacy log audit to stdout
pnpm --filter @lifeos/api exec tsx src/modules/ai/evaluation/run-eval.ts
```
