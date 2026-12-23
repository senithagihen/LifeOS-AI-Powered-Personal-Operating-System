# LifeOS — Multi-Agent Orchestration Implementation

**Document Version:** 1.0.0  
**Related Specs:** [AI_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/AI_ARCHITECTURE.md) | [TOOL_CALLING_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/TOOL_CALLING_ARCHITECTURE.md)

---

## 1. Seven Logical Agents (`packages/ai/src/agents/`)

| Agent          | Role Scope                                        | Read Permissions                                        | Propose Write Permissions                         | Constraints                 |
| :------------- | :------------------------------------------------ | :------------------------------------------------------ | :------------------------------------------------ | :-------------------------- |
| `ORCHESTRATOR` | Intent routing, coordination, conflict resolution | `searchTasks`, `getUpcomingEvents`, `searchNotes`       | None directly                                     | Single synthesis LLM call   |
| `TASK`         | Unfinished tasks & project deadlines              | `searchTasks`, `getTaskDetails`, `getProjectDetails`    | `createTask`, `updateTask`, `createProject`       | Max 3 calls / 5s timeout    |
| `PLANNING`     | Horizon scheduling & capacity allocation          | `searchTasks`, `getProjectDetails`, `getUpcomingEvents` | `createTask`, `updateTask`, `createCalendarEvent` | Depends on Phase 1 gather   |
| `GOAL`         | Long-term goals & habit adherence                 | `searchTasks`, `getProjectDetails`                      | `createGoal`, `logHabit`                          | Max 2 calls / 5s timeout    |
| `CALENDAR`     | Events, overlap & working-hour free slots         | `getUpcomingEvents`, `getTaskDetails`                   | `createCalendarEvent`                             | Respects IANA working hours |
| `KNOWLEDGE`    | Semantic + keyword personal note retrieval        | `searchNotes`, `getProjectDetails`                      | None (`readOnly: true`)                           | Bounded excerpts            |
| `REVIEW`       | 7d productivity analytics & bottlenecks           | `searchTasks`, `getUpcomingEvents`, `searchNotes`       | None (`readOnly: true`)                           | Strictly read-only          |

---

## 2. Deterministic-First 10-Step Workflow

To eliminate redundant LLM round-trips and prevent runaway recursion loops:

1. **Intent & Complexity Classification ([execution-planner.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/ai/src/agents/execution-planner.ts)):** Classifies requests without an extra LLM router call, requesting clarification immediately on ambiguous destructive instructions and capping specialist dispatches at `maxSteps <= 4`.
2. **Phase 1 Parallel Data Gathering ([specialist-agents.runner.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/modules/ai/agents/specialist-agents.runner.ts)):** Runs selected specialists (`TASK`, `GOAL`, `CALENDAR`, `KNOWLEDGE`, `REVIEW`) concurrently via `Promise.allSettled`, enforcing per-agent Zod schemas, timeouts, `AbortSignal` cancellation, and `AgentExecution` persistence (`RUNNING -> COMPLETED | FAILED | TIMED_OUT`).
3. **Phase 2 Planning Synthesis & Conflict Resolution ([conflict-resolver.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/ai/src/agents/conflict-resolver.ts)):** `PLANNING` allocates unfinished tasks, project deadlines, and goals into verified open working-hour free slots, and `resolveActionPlanConflicts` deduplicates actions and shifts overlapping events.
4. **Human Approval Staging & Grounded Synthesis ([multi-agent-orchestrator.service.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/modules/ai/agents/multi-agent-orchestrator.service.ts)):** Stages all mutations into `PENDING` `ApprovalRequest` (15-min TTL) before invoking Gemini **once** to present the verified plan, schedule, partial failures, and approval instructions.

---

## 3. Execution Control, Cancellation & Inspection Endpoints

- `POST /api/v1/ai/chat` (`orchestrationMode: "auto" | "direct" | "multi_agent"`)
- `POST /api/v1/ai/orchestrate` (explicit multi-agent execution)
- `GET /api/v1/ai/runs/:runId` (persisted `AgentRun`, `AgentExecution[]`, `ToolCall[]`, and `ApprovalRequest`)
- `POST /api/v1/ai/runs/:runId/cancel` (aborts in-flight execution and transitions owned `AgentRun` to `CANCELLED`)
