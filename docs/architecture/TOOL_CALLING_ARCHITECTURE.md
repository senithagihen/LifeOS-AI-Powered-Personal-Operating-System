# LifeOS — Secure Tool-Calling & Approval Architecture

**Document Version:** 1.0.0  
**Related Specs:** [AI_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/AI_ARCHITECTURE.md) | [SECURITY_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SECURITY_ARCHITECTURE.md) | [CONTEXT_RAG_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/CONTEXT_RAG_ARCHITECTURE.md)

---

## 1. Overview & Controlled Execution Flow

LifeOS enables Google Gemini (`@google/genai`) to request real application operations through a **centralized, strictly typed Tool Registry** and an **Approval-Gated Backend Executor** inside `apps/api`. Neither Gemini nor `packages/ai` ever receives database credentials, `@prisma/client`, or SQL access.

```mermaid
flowchart LR
    User["Authenticated User (Clerk JWT)"] --> Api["POST /api/v1/ai/chat"]
    Api --> Orch["GeminiToolOrchestrator (packages/ai)"]
    Orch -->|"Tool Declarations (Zod -> JSON Schema)"| Gemini["Google Gemini API"]
    Gemini -->|"FunctionCall (name, rawArgs)"| Orch
    Orch --> Dispatch["ToolExecutorService (apps/api)"]
    Dispatch -->|"1. Tool Registered + Allowed Domain?"| Guard["Auth & Policy Gate"]
    Guard -->|"2. Strict Zod Validation (.strict)"| SchemaGate["Schema Gate"]
    SchemaGate -->|"TIER_0_READ"| ReadSvc["Domain Services (userId injected)"]
    SchemaGate -->|"TIER_1_WRITE / TIER_2_SENSITIVE"| ApprovalStage["Stage PENDING ApprovalRequest (15m TTL)"]
    ReadSvc -->|"FunctionResponse (output/error)"| Gemini
    ApprovalStage -->|"FunctionResponse (PENDING_APPROVAL)"| Gemini
    Gemini -->|"Grounded Final Answer + Approval Card"| Api
    User -->|"POST /api/v1/ai/approvals/:id/decision"| Exec["Approved Domain Execution + AuditLog"]
```

---

## 2. Centralized Tool Registry (`@lifeos/shared` + `@lifeos/ai`)

All 11 initial tools share strict `.strict()` Zod schemas in [tools.schema.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/shared/src/schemas/tools.schema.ts) and metadata definitions in [tool-registry.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/ai/src/tools/tool-registry.ts):

| Tool Name             | Domain     | Approval Tier      | Idempotent | Timeout | Underlying Domain Service         |
| :-------------------- | :--------- | :----------------- | :--------: | :-----: | :-------------------------------- |
| `searchTasks`         | `TASKS`    | `TIER_0_READ`      |     No     | 5000ms  | `TasksService.listTasks`          |
| `getTaskDetails`      | `TASKS`    | `TIER_0_READ`      |     No     | 5000ms  | `TasksService.getTaskById`        |
| `getProjectDetails`   | `PROJECTS` | `TIER_0_READ`      |     No     | 5000ms  | `ProjectsService.getProjectById`  |
| `getUpcomingEvents`   | `CALENDAR` | `TIER_0_READ`      |     No     | 5000ms  | `CalendarService.listEvents`      |
| `searchNotes`         | `NOTES`    | `TIER_0_READ`      |     No     | 6000ms  | `NoteRagService` + `NotesService` |
| `createTask`          | `TASKS`    | `TIER_1_WRITE`     |    Yes     | 8000ms  | `TasksService.createTask`         |
| `createProject`       | `PROJECTS` | `TIER_1_WRITE`     |    Yes     | 8000ms  | `ProjectsService.createProject`   |
| `createCalendarEvent` | `CALENDAR` | `TIER_1_WRITE`     |    Yes     | 8000ms  | `CalendarService.createEvent`     |
| `createGoal`          | `GOALS`    | `TIER_1_WRITE`     |    Yes     | 8000ms  | `GoalsService.createGoal`         |
| `logHabit`            | `HABITS`   | `TIER_1_WRITE`     |    Yes     | 8000ms  | `HabitsService.logHabitCheckIn`   |
| `updateTask`          | `TASKS`    | `TIER_2_SENSITIVE` |     No     | 8000ms  | `TasksService.updateTask`         |

---

## 3. Security, Ownership & Execution Guarantees

1. **Identity Authority:** Every tool execution receives an `AuthenticatedUserContext` built exclusively from the verified Clerk JWT (`req.authContext`). All tool Zod schemas use `.strict()`, rejecting any model-injected `userId`, `ownerId`, or extra parameter.
2. **Domain Least-Privilege & Tool Selection:** `LifeOsToolRegistry.selectToolsForQuery` filters candidate Gemini `FunctionDeclaration` schemas by user prompt affinity, `allowedToolDomains`, and `readOnlyOnly` flags before Gemini is invoked, and `ToolExecutorService` re-enforces domain authorization at execution time.
3. **Explicit Approval Policy:** `TIER_1_WRITE` and `TIER_2_SENSITIVE` tools are **never executed automatically** during a Gemini turn. They are validated and staged into `ToolCall` (`PROPOSED`) + `ApprovalRequest` (`PENDING`, 15-minute TTL) and executed **only** when the owning user calls `POST /api/v1/ai/approvals/:approvalId/decision` with `{ decision: "APPROVE" }`. Direct write calls without a verified approval ID fail closed with `APPROVAL_REQUIRED` and create an `AuditLog` entry.
4. **Atomic Claims & Idempotency:**
   - `claimPendingApproval` transitions `PENDING -> APPROVED` via a scoped conditional update (`where: { id, userId, status: "PENDING" }`), blocking concurrent double-approval race conditions.
   - `ToolCall` enforces a PostgreSQL unique constraint `@@unique([userId, mcpToolName, idempotencyKey])` (`migration 20261223020000_tool_call_idempotency`), returning prior results on idempotent retries without duplicating records.
5. **Timeouts & Audit History:**
   - Every service call runs inside `runWithTimeout(...)`, turning slow operations into structured `TIMEOUT` (`retryable: true`) tool results.
   - Every proposed, executed, rejected, and failed tool call is persisted in `tool_calls` and `audit_logs`, inspectable by the owning user via `GET /api/v1/ai/tool-calls` and `GET /api/v1/ai/approvals`.
