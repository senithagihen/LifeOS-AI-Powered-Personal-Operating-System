# LifeOS AI Observability & Execution Tracing

LifeOS instruments every AI turn, context retrieval step, multi-agent specialist handoff, tool call, conflict-resolution pass, and human approval gate with hierarchical, privacy-preserving traces.

---

## 1. Execution Tracing Architecture

Tracing is implemented across shared contracts and backend services:

- **Shared Trace Contracts ([observability.schema.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/shared/src/schemas/observability.schema.ts)):** Defines `AiTraceSpanDto`, `AiRunTraceSummaryDto`, `AiTraceSpanKind` (`AI_REQUEST`, `CONTEXT_RETRIEVAL`, `LLM_CALL`, `AGENT_HANDOFF`, `SPECIALIST_AGENT`, `TOOL_CALL`, `CONFLICT_RESOLUTION`, `APPROVAL_GATE`, `EVALUATION_CASE`), and `AiTraceSpanStatus` (`OK`, `ERROR`, `TIMED_OUT`, `BLOCKED`, `CANCELLED`, `AWAITING_APPROVAL`).
- **Tracer Engine ([execution-tracer.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/ai/src/observability/execution-tracer.ts)):** `AiExecutionTracer` correlates every child span under `traceId` (= HTTP `requestId`), `parentSpanId`, `runId`, and `actorHash`, automatically computing duration (`durationMs`) and USD model cost (`estimatedCostUsd`) on span completion.
- **Backend Integration ([ai.service.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/modules/ai/ai.service.ts), [multi-agent-orchestrator.service.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/modules/ai/agents/multi-agent-orchestrator.service.ts)):**
  - `POST /api/v1/ai/chat` records `ai.context.retrieve`, `ai.chat` / `ai.stream`, `ai.llm.generate` / `ai.tool_loop`, and per-tool `tool.<toolName>` spans.
  - `POST /api/v1/ai/orchestrate` records `ai.orchestrate`, `agent.handoff.<AGENT>`, `orchestrator.conflict_resolution`, `orchestrator.approval_gate`, and `orchestrator.synthesis` spans.
- **Authenticated Trace Inspection Endpoint ([ai.routes.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/modules/ai/ai.routes.ts)):** `GET /api/v1/ai/runs/:runId/trace` serves `AiRunTraceSummaryDto` scoped strictly to the authenticated owner via `AiRunTraceStore` ([trace-store.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/modules/ai/observability/trace-store.ts)) with deterministic reconstruction fallback from persisted `AgentExecution` and `ToolCall` records when queried after a restart.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant R as Express Middleware (requestId)
  participant S as AiService / MultiAgentOrchestrator
  participant TR as AiExecutionTracer
  participant L as Pino Logger (Redacted)
  participant ST as AiRunTraceStore

  C->>R: POST /api/v1/ai/orchestrate (Bearer JWT)
  R->>S: actor.userId + requestId
  S->>TR: startSpan(AI_REQUEST, "ai.orchestrate")
  S->>TR: recordSpan(CONTEXT_RETRIEVAL)
  loop Specialists (TASK, GOAL, CALENDAR, PLANNING)
    S->>TR: recordSpan(AGENT_HANDOFF)
  end
  S->>TR: recordSpan(CONFLICT_RESOLUTION)
  S->>TR: recordSpan(APPROVAL_GATE)
  S->>TR: start/endSpan(LLM_CALL, usage, costUsd)
  TR-->>L: emit privacy-sanitized JSON span (actorHash only)
  S->>ST: save(actor.userId, tracer.getSummary(runId))
  C->>S: GET /api/v1/ai/runs/:runId/trace
  S-->>C: 200 AiRunTraceSummaryDto (404 if not owner)
```

---

## 2. User Privacy Controls in Logs & Traces

User privacy in observability streams relies on defense-in-depth across three independent layers:

1. **Irreversible Pseudonymous Actor Correlation (`hashActorId` in [privacy-redactor.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/ai/src/observability/privacy-redactor.ts)):**
   - Every trace span and structured AI/HTTP request log (`request-logger.ts`, `ai.service.ts`, `multi-agent-orchestrator.service.ts`, `note-rag.service.ts`, `tool-executor.service.ts`) emits `actorHash` (`usr_<sha256_prefix_16>`) rather than raw `userId`, `clerkUserId`, or `email`.
   - Operators can correlate multi-span behavior per user and compute per-actor latency/cost aggregates without identifying individuals in log sinks.
2. **Attribute Allowlisting & Pattern Scrubbing (`sanitizeTraceAttributes` & `redactSensitiveTraceText`):**
   - Keys matching sensitive categories (`password`, `secret`, `token`, `apiKey`, `prompt`, `systemInstruction`, `userMessage`, `content`, `contentMarkdown`, `noteContent`, `email`, `rawParts`, `arguments`, `sanitizedInput`, `sanitizedOutput`) are forcibly replaced with `[REDACTED]`.
   - Scalar attribute strings pass through regex scrubbing for Clerk keys (`sk_*`/`pk_*`), Gemini API keys (`AIza*`), Bearer tokens, PostgreSQL connection strings, emails, and prompt-injection tags, and are bounded to 160 characters.
3. **Centralized Pino Redaction Paths ([logger.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/config/logger.ts)):**
   - Production and test loggers configure `LOGGER_REDACT_PATHS` to redact `req.headers.authorization`, `req.headers.cookie`, `userId`, `*.userId`, `*.clerkUserId`, `*.email`, `*.prompt`, `*.content`, `*.contentMarkdown`, `*.noteContent`, `*.userMessage`, `*.geminiApiKey`, and `*.clerkSecretKey` before serialization.

### Privacy Audit Verification

Running `runLifeOsAiEvaluation()` captured `90` real serialized Pino JSON log lines across all `19` evaluation scenarios and confirmed `0` exposures of user UUIDs, Clerk IDs, email addresses, private note content, or test secret keys (`privacyAuditViolations = []`). Notably, during development of this evaluation check, the log auditor detected and eliminated 3 real raw-`userId` log leak sites in HTTP request completion, RAG fallback logging, and approval execution logs.

---

## 3. Trace Data Retention & Operational Guidance

- `AiRunTraceStore` keeps a bounded in-memory ring buffer (`maxEntries = 500` by default) to prevent unbounded memory growth, while durable PostgreSQL `AgentRun`, `AgentExecution`, `ToolCall`, `ApprovalRequest`, and `AuditLog` tables retain persistent execution metadata.
- For multi-replica horizontal API deployments, forward Pino JSON stdout logs (`event: "ai.trace.span"` / `"ai.orchestration.completed"`) to a centralized OpenTelemetry/SIEM collector and optionally replace the in-memory `AiRunTraceStore` ring buffer with Redis keyed by `(userId, runId)`.
