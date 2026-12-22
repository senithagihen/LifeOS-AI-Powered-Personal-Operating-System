# LifeOS — AI, Multi-Agent & MCP Architecture

**Document Version:** 1.0.0  
**Status:** Draft Technical Architecture (Pre-Implementation)  
**Related Documents:** [SYSTEM_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SYSTEM_ARCHITECTURE.md) | [SECURITY_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SECURITY_ARCHITECTURE.md)

---

## 1. Core Architectural Guardrails

1. **Zero Direct Database Access:** No AI agent, prompt builder, or MCP tool handler may import `PrismaClient` or run SQL queries. Every read or mutation travels exclusively through **MCP Tools** -> **Authorized Backend Domain Services** inside `apps/api`.
2. **Logical Agent Separation:** Each of the 7 agents has a dedicated system prompt, strict Zod input/output contract, and least-privilege tool allowlist. Agents do not share mutable global state or call each other arbitrarily.
3. **Human-in-the-Loop Governance:** Read-only tools (`Tier 0`) execute automatically within the user's `ExecutionContext`. Mutating/state-changing tools (`Tier 1` / `Tier 2`) generate a persisted `AIActionPlan` requiring explicit user approval before execution.
4. **Backend-Only LLM Credentials:** Only `apps/api` communicates with the **Google Gemini API**; client apps communicate via authenticated REST + SSE endpoints.

---

## 2. AI Integration Architecture (Google Gemini API)

### 2.1 Gemini Adapter Layer (`packages/ai/src/gemini/`)

All LLM interactions pass through an internal `GeminiClientAdapter` encapsulating `@google/genai` (official Google Gen AI SDK):

- **Model Tiering:**
  - **Fast / Routing Tier (e.g., Gemini Flash):** Intent classification, Orchestrator routing, quick capture parsing, and lightweight daily briefs (`< 1.5s` target).
  - **Reasoning / Planning Tier (e.g., Gemini Pro):** Complex multi-domain planning, weekly review synthesis, and multi-step schedule conflict resolution.
- **Structured Outputs & Function Calling:** Uses Gemini JSON Schema / function declarations derived automatically from Zod schemas (`zod-to-json-schema`) so tool calls and agent handoffs conform to deterministic TypeScript types.
- **SSE Streaming:** Conversational prose streams token-by-token over Server-Sent Events (`text/event-stream`) with typed frame events:
  - `event: status` (e.g., `"Checking Tuesday calendar availability..."`)
  - `event: token` (streamed assistant markdown text)
  - `event: plan_proposed` (structured `AIActionPlan` payload for UI Approve/Reject card)
  - `event: done` / `event: error`
- **Token & Cost Budgeting:**
  - Hard per-turn context budget (e.g., max 12k input tokens for standard turns; older chat history summarized/windowed to last 10 turns).
  - Per-user daily/hourly AI request & token quotas enforced before calling Gemini.
- **Graceful Degradation:** Exponential backoff with jitter (max 2 retries on transient `429`/`503`); on failure, returns structured `AI_UNAVAILABLE` without corrupting conversation history or domain data.

---

## 3. Multi-Agent Orchestration Architecture

LifeOS implements a **Hierarchical Orchestrator-Specialist** pattern. Only the **Orchestrator Agent** communicates with the user and coordinates specialist agents—preventing uncontrolled peer-to-peer loops.

### 3.1 Multi-Agent Coordination Flow

```mermaid
flowchart TD
    UserPrompt["User Natural-Language Prompt"] --> Orchestrator["Orchestrator Agent (Router & Synthesizer)"]

    Orchestrator -->|"Work breakdown"| TaskAgent["Task Agent"]
    Orchestrator -->|"Multi-day strategy & capacity"| PlanningAgent["Planning Agent"]
    Orchestrator -->|"Goals, milestones & habits"| GoalAgent["Goal Agent"]
    Orchestrator -->|"Time-blocking & slots"| CalendarAgent["Calendar Agent"]
    Orchestrator -->|"Notes & personal memory"| KnowledgeAgent["Knowledge Agent"]
    Orchestrator -->|"Metrics & weekly reviews"| ReviewAgent["Review Agent"]

    TaskAgent --> MCP["MCP Host & Tool Registry"]
    PlanningAgent --> MCP
    GoalAgent --> MCP
    CalendarAgent --> MCP
    KnowledgeAgent --> MCP
    ReviewAgent --> MCP

    MCP -->|"User-Scoped ExecutionContext"| Services["Authorized Backend Domain Services"]
    Services --> PG[("PostgreSQL via Prisma")]
```

### 3.2 End-to-End Request & Approval Sequence

```mermaid
sequenceDiagram
    actor User
    participant Client as Web / Mobile UI
    participant API as Express AI Controller
    participant Orch as Orchestrator Agent
    participant Spec as Specialist Agents (Task, Calendar, etc.)
    participant MCP as MCP Server / Tool Registry
    participant Svc as Backend Domain Services

    User->>Client: "Create Launch project, 3 tasks, and block 2h tomorrow"
    Client->>API: POST /api/ai/conversations/:id/messages/stream (Clerk JWT)
    API->>Orch: Start Run (ExecutionContext: userId, timezone, requestId)
    Orch->>Spec: Dispatch Planning + Task + Calendar Agents (Read phase)
    Spec->>MCP: Call Tier-0 Read Tools (calendar.find_free_slots, projects.list)
    MCP->>Svc: Authorized Read Queries (where userId = ctx.userId)
    Svc-->>MCP: Domain Data
    MCP-->>Spec: Typed Tool Results
    Spec-->>Orch: Proposed Mutations + Context Summary
    Orch->>API: Persist AIActionPlan (PENDING_APPROVAL, 15m TTL)
    API-->>Client: SSE stream: explanation + plan_proposed card
    User->>Client: Clicks "Approve Plan"
    Client->>API: POST /api/ai/plans/:planId/approve (Idempotency-Key)
    API->>MCP: Execute Approved Tier-1/2 Write Tools (with approvalToken)
    MCP->>Svc: Transactional Domain Service Mutations
    Svc-->>MCP: Created Entity IDs
    MCP-->>API: Audit Logs (AIActionLog)
    API-->>Client: Execution Summary + Clickable Entity Links
```

### 3.3 Orchestration Guardrails & Loop Bounds

- **Max Specialist Dispatches per Turn:** `4` specialist invocations (parallelized when independent, e.g., `KnowledgeAgent` + `CalendarAgent`).
- **Max Tool Rounds per Agent:** `4` rounds; **Global Turn Cap:** `6` total tool rounds / `30s` execution deadline.
- **No Unbounded Recursion:** Specialist agents **cannot** invoke other specialist agents directly; if a specialist needs cross-domain data it lacks, it returns a `handoffRequest` to the Orchestrator.

---

## 4. Detailed Agent Specifications (7 Logical Agents)

Every agent runs statelessly inside `packages/ai/src/agents/` with an explicit `AgentDefinition` contract.

### 4.1 Orchestrator Agent

- **Responsibility:** Primary entry point and synthesizer. Parses user intent, resolves relative dates using the user's IANA timezone, determines which specialist agents are needed, merges outputs into a coherent user response, and compiles proposed mutations into a single `AIActionPlan`.
- **Input:** `{ userMessage, conversationWindow[], userProfileSummary (timezone, workingHours), activeScreenContext? }`.
- **Output:** `{ assistantResponseMarkdown, specialistCalls[], proposedActions[], clarifyingQuestions[] }`.
- **Available Tools:** Read-only lightweight discovery (`dashboard.get_today_summary`) + internal `dispatch_specialist(agentName, taskBrief)` primitive. **No direct write tools.**
- **Context Requirements:** User timezone, working hours, last 10 conversation messages, active UI context (optional current project/note ID).
- **Permissions:** `READ_SUMMARY` + `DISPATCH_SPECIALISTS`. Cannot bypass approval gates.
- **Failure Handling:** If a specialist times out or fails, informs the user which sub-part could not be completed while preserving successful read insights. If intent is ambiguous, asks 1–2 concise clarifying questions instead of guessing destructive edits.
- **Handoff Rules:** Routes execution breakdown to `TaskAgent`; multi-step scheduling/capacity balancing to `PlanningAgent`; calendar slot queries/blocks to `CalendarAgent`; goal/habit alignment to `GoalAgent`; note search/drafting to `KnowledgeAgent`; metrics/reviews to `ReviewAgent`.

### 4.2 Task Agent

- **Responsibility:** Structures actionable work—creating, updating, prioritizing, estimating, breaking down tasks into subtasks, and organizing tasks into projects.
- **Input:** `{ taskBrief, userTimezone, targetProjectId?, candidateTasks[] }`.
- **Output:** `{ readInsights, proposedTaskOperations[] (create/update/complete/delete tasks or projects), rationale }`.
- **Available Tools:**
  - Read (Tier 0): `tasks.list`, `tasks.get`, `projects.list`, `projects.get`
  - Proposed Write (Tier 1/2): `tasks.create`, `tasks.update`, `tasks.complete`, `tasks.delete`, `projects.create`, `projects.update`
- **Context Requirements:** Active project titles/IDs, existing relevant tasks (to prevent duplicates), user's priority conventions.
- **Permissions:** Scoped strictly to `tasks.*` and `projects.*` for `ctx.userId`. Deletion (`tasks.delete`) is always Tier 2 (explicit confirmation with item list).
- **Failure Handling:** Validates task title length and parent-child depth (max 1 subtask level); if Zod validation fails, performs 1 self-correction pass before returning a structured error to Orchestrator.
- **Handoff Rules:** Returns estimated task durations to Orchestrator so `CalendarAgent` or `PlanningAgent` can schedule time blocks. Never creates calendar blocks directly.

### 4.3 Planning Agent

- **Responsibility:** Translates high-level user requests ("Plan my week", "Prepare for exam in 10 days") into realistic multi-day execution plans balancing workload, deadlines, working hours, and energy capacity.
- **Input:** `{ planningHorizon (startDate, endDate), objective, userWorkingHours, constraints[] }`.
- **Output:** `{ structuredPlanSummary, phasedMilestones[], proposedTaskOperations[], proposedCalendarOperations[], overloadWarnings[] }`.
- **Available Tools:**
  - Read (Tier 0): `dashboard.get_today_summary`, `tasks.list`, `projects.list`, `calendar.list_blocks`, `calendar.find_free_slots`, `goals.list`
  - Proposed Write (Tier 1/2): Delegates task/block mutations into the unified `AIActionPlan` (via Orchestrator aggregation).
- **Context Requirements:** User working hours, existing scheduled commitments across the horizon, unscheduled backlog with `estimatedMinutes` and `dueAt`.
- **Permissions:** Read-only across tasks, projects, calendar, goals; all resulting writes are emitted as `AIActionPlan` proposals requiring user approval.
- **Failure Handling:** If requested work exceeds available free hours in the horizon, surfaces an explicit capacity warning (`overloadWarnings`) and proposes scope deferral rather than double-booking.
- **Handoff Rules:** Delegates fine-grained task structure to `TaskAgent` (via Orchestrator) and exact slot conflict resolution to `CalendarAgent`.

### 4.4 Goal Agent

- **Responsibility:** Manages long-term goals, progress check-ins, and recurring habits—linking daily tasks/projects/habits to overarching life goals and coaching on streak consistency.
- **Input:** `{ goalOrHabitBrief, userLocalDate, userTimezone }`.
- **Output:** `{ alignmentAnalysis, proposedGoalOperations[], proposedHabitOperations[], coachingAdvice }`.
- **Available Tools:**
  - Read (Tier 0): `goals.list`, `goals.get`, `habits.list`, `habits.get_stats`, `projects.list`
  - Proposed Write (Tier 1/2): `goals.create`, `goals.update`, `goals.log_checkin`, `habits.create`, `habits.update`, `habits.log_checkin`
- **Context Requirements:** User's active goals, current project progress rollups, habit frequency rules, and recent streak/adherence stats.
- **Permissions:** Scoped to `goals.*` and `habits.*` for `ctx.userId`. Cannot modify historical `HabitLog` entries outside the allowed 7-day backfill rule.
- **Failure Handling:** Validates numeric goal target math (`targetValue != startValue`) and habit cadence constraints; flags unrealistic habit stacking gently in coaching output.
- **Handoff Rules:** When a goal needs concrete projects/tasks created, hands back project/task recommendations to Orchestrator for `TaskAgent`; when a habit needs dedicated calendar time, hands back preferred window to `CalendarAgent`.

### 4.5 Calendar Agent

- **Responsibility:** Owns time-blocking, schedule availability discovery, conflict detection, and rescheduling proposals in the user's IANA timezone.
- **Input:** `{ schedulingBrief, targetDateRange, durationMinutes?, preferredTimeWindow?, linkedTaskId? }`.
- **Output:** `{ availableSlots[], conflictReport[], proposedCalendarOperations[] }`.
- **Available Tools:**
  - Read (Tier 0): `calendar.list_blocks`, `calendar.find_free_slots`, `tasks.get`
  - Proposed Write (Tier 1/2): `calendar.create_block`, `calendar.update_block`, `calendar.delete_block`
- **Context Requirements:** User IANA timezone, working hours, existing `CalendarBlock` ranges for the target dates.
- **Permissions:** Scoped to `calendar.*` for `ctx.userId`. Moving/rescheduling or deleting an existing block is always Tier 2 (explicit user confirmation).
- **Failure Handling:** If no conflict-free slot exists inside working hours, returns top 2 nearest alternative slots (or highlights exact overlap) instead of silently creating overlapping blocks.
- **Handoff Rules:** Returns scheduled block proposals to Orchestrator; never modifies Task statuses or deletes Tasks.

### 4.6 Knowledge Agent

- **Responsibility:** Searches personal notes, synthesizes answers from user knowledge, drafts structured Markdown notes, and proposes links between notes and tasks/projects/goals.
- **Input:** `{ queryOrDraftBrief, linkedEntityHint? }`.
- **Output:** `{ retrievedSources[] (noteId, title, excerpt), synthesizedAnswer, proposedNoteOperations[] }`.
- **Available Tools:**
  - Read (Tier 0): `notes.search`, `notes.get`, `projects.list`, `goals.list`
  - Proposed Write (Tier 1/2): `notes.create`, `notes.update`, `notes.link_entity`, `notes.archive`
- **Context Requirements:** Top-K search results (bounded excerpt length to prevent context overflow), sanitized against prompt injection.
- **Permissions:** Read/write scoped to `notes.*` for `ctx.userId`. Note deletion/archival is Tier 2; updating an existing note shows a summary diff before approval.
- **Failure Handling:** If full-text search returns 0 matches, states clearly that no matching personal notes were found (never fabricates note citations).
- **Handoff Rules:** Can extract action items from a note and hand them to Orchestrator for `TaskAgent` to structure into tasks.

### 4.7 Review Agent

- **Responsibility:** Generates Daily Briefs, Weekly Productivity Reviews, and trend diagnostics by analyzing completed tasks, scheduled vs. actual focus blocks, habit adherence, and goal confidence.
- **Input:** `{ reviewPeriod (daily | weekly | customRange), userTimezone }`.
- **Output:** `{ metricsSummary, keyWins[], bottlenecks[], recommendedAdjustments[] }`.
- **Available Tools:**
  - Read (Tier 0): `analytics.get_summary`, `analytics.get_weekly_review_data`, `tasks.list`, `habits.list`, `goals.list`, `calendar.list_blocks`
  - Proposed Write: **None directly** (outputs recommendations that Orchestrator can route to `PlanningAgent`/`CalendarAgent`/`TaskAgent` if the user asks to apply them).
- **Context Requirements:** Aggregated analytics payload for the period + prior period baseline for comparison.
- **Permissions:** Strictly `READ_ONLY` across analytics and domain summaries for `ctx.userId`.
- **Failure Handling:** If the user has sparse/no activity data for the period, produces an encouraging baseline summary noting insufficient data rather than inventing trends.
- **Handoff Rules:** Passes actionable improvement suggestions (e.g., _"Move 2 overdue tasks to Wednesday morning"_) to Orchestrator so `TaskAgent`/`CalendarAgent` can build an `AIActionPlan` only if requested.

---

## 5. Tool Calling & Approval Architecture

### 5.1 Approval Tier Policy

|    Tier    | Operation Type                   | Examples                                                                                                                    | Execution Policy                                                                                                                               |
| :--------: | :------------------------------- | :-------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tier 0** | Read-Only Queries                | `tasks.list`, `calendar.find_free_slots`, `notes.search`, `analytics.get_summary`                                           | Auto-executed during agent turn within `ctx.userId`                                                                                            |
| **Tier 1** | Additive / Low-Risk Writes       | `tasks.create`, `calendar.create_block` (non-conflicting), `notes.create`, `habits.log_checkin`                             | Batched into `AIActionPlan` (`PENDING_APPROVAL`) -> 1-click user **Approve** (Phase 2: optional opt-in auto-approve for single quick captures) |
| **Tier 2** | Destructive / Overwriting / Bulk | `tasks.delete`, `projects.delete`, `calendar.update_block` (reschedule), `notes.update`, `notes.archive`, bulk status edits | **Always** requires explicit user confirmation displaying exact affected titles/IDs                                                            |

### 5.2 `AIActionPlan` State Machine

```mermaid
stateDiagram-v2
    [*] --> PENDING_APPROVAL: Plan created (15m TTL)
    PENDING_APPROVAL --> APPROVED: User clicks Approve
    PENDING_APPROVAL --> REJECTED: User clicks Reject
    PENDING_APPROVAL --> EXPIRED: TTL elapsed
    APPROVED --> EXECUTED: All MCP tools succeed
    APPROVED --> PARTIALLY_FAILED: Step fails (non-transactional fallback)
```

- **Idempotency:** Each `AIActionPlan` has a unique `id` and `executionIdempotencyKey`. `POST /api/ai/plans/:planId/approve` uses an atomic conditional update (`WHERE id = :planId AND userId = :userId AND status = 'PENDING_APPROVAL' AND expiresAt > now()`) so double-clicks never execute twice.
- **Schema Validation & Bounded Self-Correction:** Every Gemini tool call payload is parsed with Zod; if invalid, the error is fed back to Gemini up to `2` times inside the turn before aborting safely.

---

## 6. MCP Integration Architecture

LifeOS adopts the **Model Context Protocol (MCP)** (`@modelcontextprotocol/sdk`) to standardize how agents discover and invoke domain tools cleanly.

### 6.1 MCP Boundary & Transport Design

```mermaid
flowchart LR
    Agent["Agent Runtime (packages/ai)"] -->|"MCP CallToolRequest + ExecutionContext"| Client["LifeOS MCP Client (In-Process)"]
    Client -->|"Zod Input Validation + Approval Gate"| Server["LifeOS MCP Server (packages/mcp)"]
    Server -->|"ServicePort Interface (userId injected)"| Services["Express Domain Services (apps/api)"]
    Services -->|"Prisma Scoped Queries"| DB[("PostgreSQL")]
```

- **Deployment Mode in MVP (In-Process MCP Transport):** `packages/mcp` implements a genuine MCP `Server` and tool registry connected to `packages/ai` via an in-memory/in-process MCP transport inside `apps/api`. This gives full MCP protocol compliance (typed `tools/list`, `tools/call`, structured `CallToolResult` payloads) with **zero extra network hop latency** and seamless access to the authenticated `ExecutionContext`.
- **Phase 3 Upgrade Path:** Because tool schemas and protocol messages are standard MCP, external MCP servers (e.g., GitHub, Notion, Google Drive) or standalone LifeOS MCP servers over `Streamable HTTP` / `stdio` can plug into the same MCP Client Host in `packages/ai`.

### 6.2 `ExecutionContext` Propagation & Enforcement

- Every MCP tool call receives a trusted server-side `ExecutionContext` (never populated from LLM arguments):
  ```ts
  interface MCPExecutionContext {
    userId: string; // Verified from Clerk JWT
    userTimezone: string; // User IANA timezone
    requestId: string; // HTTP correlation ID
    aiRunId: string; // AI trace ID
    agentName: AgentName; // Calling logical agent
    approvedPlanId?: string; // Required for Tier 1 / Tier 2 writes
  }
  ```
- **Least-Privilege Tool Filtering:** The MCP Client filters `tools/list` per agent so, for example, `KnowledgeAgent` only sees `notes.*` and read-only `projects.list` / `goals.list` declarations—it cannot even see `tasks.delete` in its Gemini tool definitions.
- **Audit Logging:** Every MCP tool invocation (success or failure) writes an immutable `AIActionLog` record via `AIAuditService`, recording `agentName`, `mcpToolName`, sanitized inputs/outputs, and `status`.
