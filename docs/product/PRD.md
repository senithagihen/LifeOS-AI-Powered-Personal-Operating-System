# LifeOS — Product Requirements Document (PRD)

**Document Version:** 1.0.0  
**Status:** Draft Specification (Pre-Implementation)  
**Target Platforms:** Web (`Next.js` + TypeScript), Mobile (`Expo React Native` + TypeScript)  
**Backend & Data Stack:** `Node.js`, `Express`, `TypeScript`, `PostgreSQL`, `Prisma ORM`  
**Auth, AI & Tooling:** `Clerk`, `Google Gemini API`, `Model Context Protocol (MCP)`, `pnpm` + `Turborepo`

---

## 0. Document Scope, Status & Explicit Assumptions

> [!IMPORTANT]
> **Implementation Status:** This repository currently contains **no application code, database schemas, or external integrations**. This PRD suite defines the target product and engineering requirements prior to architecture design and implementation. No feature described herein is implemented yet.

### Explicit Assumptions

1. **Single-Tenant Personal Workspace Model (MVP):** LifeOS is designed primarily for individual users managing their own private life data. Shared/team workspaces and family sharing are out of scope for MVP and deferred to future phases.
2. **Authentication Authority:** All user identity, session management, and JWT issuance are delegated to **Clerk**. LifeOS stores a local `User` profile mapped to `clerkUserId` for domain relations and preferences.
3. **AI Provider:** Natural language reasoning, structured tool calling, and embeddings (if enabled) use the **Google Gemini API** from the backend only; neither web nor mobile clients ever hold Gemini API keys directly.
4. **Standardized Tooling via MCP:** AI agent actions that read or mutate LifeOS domain data (tasks, projects, calendar blocks, goals, habits, notes) are exposed through standardized **Model Context Protocol (MCP)** tool interfaces with strict user-scoped authorization context.
5. **First-Party Integrations Only in MVP:** External third-party calendar, email, or messaging integrations (e.g., Google Calendar, Apple Calendar, Outlook, Slack, Notion) are **not** included in MVP. MVP provides an internal LifeOS calendar/time-blocking engine; external two-way sync is planned for Phase 2+.
6. **Monetization / Tiers (Design Assumption):** Role definitions distinguish between `Standard User` and future `Pro User` (e.g., higher AI token/agent quotas) and `System Admin` (operational support without reading private decrypted user content), though billing/Stripe integration is deferred beyond MVP.
7. **Deployment & Connectivity:** The backend API is hosted over HTTPS with PostgreSQL managed separately. Mobile clients primarily operate online with graceful read-caching and queued mutation handling for brief offline periods (full CRDT offline sync is out of scope for MVP).

---

## 1. Business Problem and Opportunity

### 1.1 Problem Statement

Modern knowledge workers, students, and independent builders juggle fragmented productivity ecosystems:

- **Tool Sprawl:** Tasks live in one app, project plans in another, calendars in a third, habits in a tracker, and personal knowledge in unorganized note apps.
- **High Cognitive Overhead:** Users spend significant daily effort manually translating unstructured thoughts ("I need to finish the Q3 report before Friday, study 1 hour daily, and prepare for Tuesday's review") into structured tasks, calendar blocks, and project milestones.
- **Passive Software:** Traditional productivity tools store data passively—they do not reason across domains (e.g., noticing that a new project deadline conflicts with existing calendar commitments and a streak goal).
- **Unsafe or Unverifiable AI Assistants:** Generic chat AI tools lack persistent personal context, cannot reliably execute multi-step mutations across personal systems, or act without transparent confirmation and auditability.

### 1.2 Market & Product Opportunity

LifeOS unifies **execution** (tasks, projects, time-blocking), **direction** (goals, habits), **memory** (notes and personal knowledge), **feedback** (notifications and productivity analytics), and **agency** (a multi-agent AI assistant powered by Gemini and MCP) into a single coherent **Personal Operating System**.

By grounding AI agents in structured personal data via standardized MCP tools and enforcing explicit user approval for state-changing operations, LifeOS delivers an assistant that can both **reason holistically** and **act safely** across web and mobile.

---

## 2. Target Users and User Personas

### 2.1 Primary Personas

| Persona                                         | Profile                                                                                     | Core Pain Points                                                                  | Primary Needs in LifeOS                                                                              | Device Usage        |
| :---------------------------------------------- | :------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- | :------------------ |
| **1. Alex — The Overloaded Builder**            | Software engineer / tech lead (25–40) managing deep work, side projects, and fitness.       | Context switching across 5+ apps; overflowing backlog; unrealistic daily plans.   | Unified task + time-block schedule; natural-language daily planning; fast keyboard-friendly web UI.  | 75% Web, 25% Mobile |
| **2. Maya — The Graduate Researcher / Student** | Master's/PhD student (22–30) balancing coursework, thesis milestones, and study habits.     | Long-term goals disconnect from daily tasks; scattered research notes.            | Goal-to-project breakdown; searchable notes linked to tasks/projects; study habit streaks.           | 60% Web, 40% Mobile |
| **3. Jordan — The Solo Founder / Freelancer**   | Independent consultant (28–45) managing multiple client deliverables and personal routines. | Client deadlines collide with personal life; manual weekly reviews take too long. | Project health visibility; automated weekly analytics & reflection; quick mobile voice/text capture. | 50% Web, 50% Mobile |
| **4. Sam — The Intentional Habit Builder**      | Early-career professional (22–35) focused on consistency, health, and work-life balance.    | Loses motivation without clear progress feedback; reminder fatigue.               | Frictionless habit check-ins on mobile; smart non-spammy notifications; correlation insights.        | 25% Web, 75% Mobile |

### 2.2 Anti-Personas (Out of Scope for MVP)

- **Enterprise Agile Teams (50+ seats):** Requiring Jira-style multi-user sprint governance, enterprise SSO/SAML, or team capacity resource leveling.
- **Automated Background Web Scrapers / Financial Trading Bots:** LifeOS is a personal operating system, not an unattended external execution platform.

---

## 3. Core Value Proposition

1. **One Connected Personal Graph:** Tasks link to Projects, Projects roll up to Goals, Time Blocks schedule Tasks on the Calendar, Habits reinforce Goals, and Notes anchor knowledge to any entity.
2. **Natural-Language Command Center:** Turn a single conversational prompt into structured, cross-domain actions (e.g., _"Break my thesis chapter into tasks this week and block 90-minute mornings for writing"_).
3. **Human-in-the-Loop Agency:** Specialized AI agents propose plans, retrieve authorized personal context, execute approved MCP tool calls, and explain every completed action with links to affected records.
4. **Seamless Web + Mobile Continuity:** Plan deeply on desktop (`Next.js`) and capture, check in, and review on the go (`Expo React Native`), backed by one real-time API and PostgreSQL source of truth.

---

## 4. High-Level System Context & Technical Constraints

LifeOS must adhere to the following foundational architecture choices:

- **Monorepo:** `pnpm` workspaces managed by `Turborepo` (`apps/web`, `apps/mobile`, `apps/api`, plus shared `packages/*`).
- **Web App:** `Next.js` (App Router) + TypeScript, using Clerk for authentication.
- **Mobile App:** `Expo React Native` + TypeScript (iOS & Android), using Clerk Expo SDK.
- **Backend API:** `Node.js` + `Express` + TypeScript exposing REST endpoints (and streaming/SSE for AI responses).
- **Database:** `PostgreSQL` accessed exclusively via `Prisma ORM` with strict schema migrations.
- **AI & Tool Layer:** `Google Gemini API` orchestrated on the backend, interacting with domain tools via the **Model Context Protocol (MCP)**.

---

## 5. Functional Requirements

Detailed module behaviors are specified in [FEATURES.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/FEATURES.md). Core functional requirements are indexed below:

### 5.1 Identity, Onboarding & Workspace (`FR-AUTH`)

- **FR-AUTH-01:** Users must sign up, sign in, and manage sessions via Clerk across Web and Mobile.
- **FR-AUTH-02:** On first authenticated API request (or Clerk webhook), the backend must provision a corresponding `User` record with default timezone, locale, and notification preferences.
- **FR-AUTH-03:** New users must complete a lightweight onboarding flow capturing display name, timezone, working hours, and initial focus areas (used to personalize Dashboard and AI context).

### 5.2 Dashboard (`FR-DASH`)

- **FR-DASH-01:** Display a unified "Today" command center aggregating due/overdue tasks, today's scheduled calendar blocks, active habit check-ins, pinned goals, and recent notes.
- **FR-DASH-02:** Provide a quick-capture bar (text input on Web/Mobile) supporting direct task/note creation or routing to the AI Assistant.
- **FR-DASH-03:** Display an AI Daily Brief summary card highlighting priorities, schedule conflicts, and streak risks.

### 5.3 Task Management (`FR-TASK`)

- **FR-TASK-01:** Full CRUD for tasks with title, markdown description, status (`TODO`, `IN_PROGRESS`, `DONE`, `CANCELLED`), priority (`LOW`, `MEDIUM`, `HIGH`, `URGENT`), due date/time, estimated duration (minutes), tags, and optional parent `projectId`.
- **FR-TASK-02:** Support subtasks / checklist items (1-level nesting in MVP) and recurring task rules (Phase 2 for complex RRULEs; basic daily/weekly recurrence in MVP or Phase 2 per roadmap).
- **FR-TASK-03:** Support filtering, sorting, inbox triage (unassigned tasks), and bulk status/priority updates.

### 5.4 Project Management (`FR-PROJ`)

- **FR-PROJ-01:** Full CRUD for projects with title, description, status (`PLANNING`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED`), target start/end dates, color/icon, and optional linked `goalId`.
- **FR-PROJ-02:** Support project milestones and automatic progress calculation based on completed vs. total linked tasks.
- **FR-PROJ-03:** Provide list and Kanban/status-board views on Web, and streamlined list/progress views on Mobile.

### 5.5 Calendar and Scheduling (`FR-CAL`)

- **FR-CAL-01:** Full CRUD for time blocks / calendar events (`title`, `startAt`, `endAt`, `timezone`, `isAllDay`, optional `linkedTaskId`, `linkedProjectId`, `blockType`: `FOCUS`, `MEETING`, `PERSONAL`, `HABIT`).
- **FR-CAL-02:** Support Day and Week calendar views on Web, and Day/Agenda view on Mobile, rendered in the user's configured timezone.
- **FR-CAL-03:** Drag-and-drop or time-slot selection to schedule a task onto a calendar block ("time-blocking") and detect overlapping conflicts.

### 5.6 Goals (`FR-GOAL`)

- **FR-GOAL-01:** Full CRUD for personal goals with title, motivation/why, category (Career, Health, Learning, Finance, Personal), timeframe (`QUARTERLY`, `ANNUAL`, `CUSTOM`), target date, and measurable target value + unit (or milestone/project-driven progress).
- **FR-GOAL-02:** Compute goal progress dynamically from linked projects/tasks or manual key-result metric updates.
- **FR-GOAL-03:** Support periodic goal check-ins (confidence status: `ON_TRACK`, `AT_RISK`, `OFF_TRACK`).

### 5.7 Habits (`FR-HABIT`)

- **FR-HABIT-01:** Full CRUD for habits with title, frequency (`DAILY`, `WEEKLY_TARGET`, `SPECIFIC_DAYS`), target count per period, preferred time of day, and optional linked `goalId`.
- **FR-HABIT-02:** Single-tap habit completion/increment logging per date (respecting user's local calendar day, not raw UTC midnight).
- **FR-HABIT-03:** Calculate current streak, longest streak, and completion rate automatically from immutable `HabitLog` entries.

### 5.8 Notes and Knowledge Management (`FR-NOTE`)

- **FR-NOTE-01:** Full CRUD for rich/Markdown notes with title, body, tags, folder/collection, pinned state, and bidirectional or explicit links to Tasks, Projects, and Goals.
- **FR-NOTE-02:** Full-text search across note titles, body, and tags; Phase 2 adds semantic/vector retrieval for AI RAG.
- **FR-NOTE-03:** Version/timestamp tracking (`updatedAt`) and soft-delete/archive recovery.

### 5.9 Notifications (`FR-NOTIF`)

- **FR-NOTIF-01:** In-app notification center (Web & Mobile) for task reminders, upcoming time blocks, habit nudges, AI action completions, and weekly review prompts.
- **FR-NOTIF-02:** Mobile push notification registration (Expo Push Tokens) and configurable per-category preferences + quiet hours.
- **FR-NOTIF-03:** Mark notifications as read, dismiss, or snooze.

### 5.10 Productivity Analytics (`FR-ANALYT`)

- **FR-ANALYT-01:** Compute and display daily/weekly metrics: tasks completed vs. planned, focused minutes scheduled/completed, habit adherence percentage, and project/goal momentum.
- **FR-ANALYT-02:** Provide a Weekly Review summary combining quantitative trends with optional AI-generated narrative insights.

### 5.11 AI Assistant (`FR-AI`)

- **FR-AI-01:** Conversational chat interface (Web side-panel/page & Mobile tab) supporting multi-turn conversation history persisted in PostgreSQL.
- **FR-AI-02:** Interpret natural-language intents spanning multiple modules, retrieve authorized user data, coordinate specialized agents, and propose or execute MCP tool calls.
- **FR-AI-03:** Enforce explicit user confirmation before executing mutating or destructive actions (configurable approval policy, mandatory for destructive/bulk operations).
- **FR-AI-04:** Return clear explanations of every tool call executed, including created/updated entity references and status.

---

## 6. Non-Functional Requirements

| Category              | ID            | Requirement                                                                                                                                                                                     |
| :-------------------- | :------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Reliability**       | `NFR-REL-01`  | Core API endpoints must enforce transactional integrity (`Prisma.$transaction`) for multi-table mutations (e.g., completing a project milestone or applying an AI action batch).                |
| **Availability**      | `NFR-AVL-01`  | Core CRUD modules (Tasks, Notes, Calendar, Habits) must remain fully operational even if the Google Gemini API is degraded or unreachable (graceful AI fallback).                               |
| **Timezone Accuracy** | `NFR-TZ-01`   | All timestamps stored in UTC in PostgreSQL; date-only concepts (task due dates, habit check-in days) must evaluate against the user's IANA timezone (`America/New_York`, `Asia/Colombo`, etc.). |
| **Accessibility**     | `NFR-A11Y-01` | Web UI must target WCAG 2.1 AA contrast, keyboard navigation, and ARIA semantics; Mobile must support dynamic font scaling and screen-reader labels.                                            |
| **Observability**     | `NFR-OBS-01`  | Structured JSON request logging with correlation IDs, AI run trace IDs, latency metrics, and error tracking without logging sensitive user note/prompt bodies in plain production logs.         |
| **Maintainability**   | `NFR-MNT-01`  | End-to-end TypeScript strict mode, shared Zod validation schemas in `packages/shared`, and automated schema/migration checks in CI.                                                             |
| **Portability**       | `NFR-PRT-01`  | Local development must run cleanly on Windows 11, macOS, and Linux via `pnpm` + Dockerized PostgreSQL.                                                                                          |

---

## 7. User Roles and Permissions

LifeOS enforces **Authentication via Clerk** plus **Resource-Ownership Authorization** at the Express middleware and Prisma query layers.

### 7.1 Role Definitions

1. **`USER` (Standard Authenticated User — MVP):** Full owner of their own personal workspace data (tasks, projects, calendar blocks, goals, habits, notes, notifications, AI conversations). Cannot access any other user's records.
2. **`PRO_USER` (Future Tier — Post-MVP):** Same data ownership as `USER`, with higher AI agent run quotas, semantic memory/RAG indexing, and external calendar sync entitlements.
3. **`ADMIN` (System Operator — Operational Only):** Manages system health, feature flags, and aggregate telemetry. **Explicitly prohibited** from reading private user notes, tasks, or AI chat transcripts via application endpoints unless an explicit user-consented support debug session is enabled (post-MVP).
4. **`AI_AGENT_CONTEXT` (Delegated Service Principal):** Not an independent user; executes strictly within an authenticated user's request scope (`actingUserId`), inheriting that user's exact permissions and blocked from cross-tenant queries or unapproved destructive actions.

### 7.2 Permission Matrix

| Capability / Resource                                | `USER` (Own Data) | `USER` (Other's Data) |   `AI_AGENT_CONTEXT` (Scoped to `USER`)   |         `ADMIN`          |
| :--------------------------------------------------- | :---------------: | :-------------------: | :---------------------------------------: | :----------------------: |
| CRUD Tasks, Projects, Calendar, Goals, Habits, Notes |       Allow       |  Deny (`403`/`404`)   | Read: Allow; Write: Policy/Approval Gated |           Deny           |
| View Analytics & Notifications                       |       Allow       |         Deny          |                Read: Allow                |  Aggregate Metrics Only  |
| Trigger AI Assistant & View Own Audit Logs           |       Allow       |         Deny          |                    N/A                    | Metadata/Error Logs Only |
| Manage Feature Flags / Global Rate Limits            |       Deny        |         Deny          |                   Deny                    |          Allow           |
| Delete Account & Export All Data                     |       Allow       |         Deny          |          Deny (User-Only Action)          |  Support-Triggered Only  |

---

## 8. User Journeys and Workflows

### Journey 1: First-Time Onboarding & Workspace Setup

1. User signs up on Web (`Next.js`) or Mobile (`Expo`) via Clerk.
2. Backend provisions user record (`timezone` auto-detected and editable).
3. Onboarding wizard asks for: primary focus areas (e.g., Work, Health, Learning), daily work hours (e.g., `09:00–17:30`), and 1–3 starter goals or habits.
4. User lands on a populated **Dashboard** with clear next steps.

### Journey 2: Natural-Language Planning via Multi-Agent AI

1. User opens AI Assistant and types: _"I have a product launch next Friday. Break it into 5 tasks under a new 'Launch v1' project, and schedule two 90-minute focus blocks tomorrow morning."_
2. **Orchestrator Agent** classifies the multi-domain intent and invokes authorized read tools to check tomorrow's existing calendar blocks and active projects.
3. **Project/Task Agent** drafts the project + 5 tasks; **Scheduler Agent** finds open 90-minute morning slots without conflicts.
4. Assistant presents a **Structured Action Plan** with a preview of the 1 project, 5 tasks, and 2 calendar blocks, asking for confirmation.
5. User clicks **Approve Plan**.
6. Backend executes the approved **MCP tools** transactionally, logs the execution in `AIActionLog`, and replies with a plain-language explanation plus clickable links to the created Project, Tasks, and Calendar Blocks.

### Journey 3: Mobile On-the-Go Capture & Habit Check-In

1. User opens Mobile app during commute.
2. Taps today's `Morning Run` habit card -> streak updates from 6 to 7 days immediately (optimistic UI + API persistence).
3. Uses Quick Capture to add _"Call dentist tomorrow 2pm"_ -> routed to Task/Calendar creation or AI confirmation.
4. Receives a push notification 15 minutes before their next scheduled focus block.

### Journey 4: Weekly Review & Course Correction

1. Every Sunday evening (or on demand), user opens **Productivity Analytics**.
2. Views completion rate, focused hours, habit adherence heatmap, and goal confidence trends.
3. Clicks **"Generate AI Weekly Review"** -> Analytics Agent + Habit/Goal Coach synthesize bottlenecks (e.g., _"3 afternoon focus blocks were missed; consider moving deep work before noon"_) and propose next week's adjustments for approval.

---

## 9. AI Assistant Capabilities

The LifeOS AI Assistant is **not** a stateless chatbot. It must support five core capabilities:

1. **Natural-Language Understanding (NLU):**
   - Parse relative dates/times (`"next Tuesday"`, `"this weekend"`, `"in 2 hours"`) anchored to the user's IANA timezone and current timestamp.
   - Extract structured parameters (priority, duration, project association, recurrence) from ambiguous or multi-sentence prompts.
   - Ask targeted clarifying questions when critical parameters are missing or ambiguous (e.g., conflicting time slots).

2. **Authorized Personal Data Retrieval:**
   - Retrieve relevant tasks, projects, calendar blocks, goals, habits, and notes **only** for the authenticated `userId`.
   - Enforce context-window budgeting (summarizing/filtering by date range, status, or keyword relevance rather than dumping the entire database into Gemini prompts).

3. **Specialized Agent Coordination:**
   - Decompose complex requests across domain specialists (see Section 10) while maintaining a single unified voice to the user.

4. **Approved Tool Execution via MCP:**
   - Every read or write operation invoked by an agent must map to a typed MCP tool schema (validated with Zod).
   - **Approval Tiers:**
     - **Tier 0 (Read-Only):** Executed automatically within user scope (e.g., `list_tasks`, `get_calendar_availability`, `search_notes`).
     - **Tier 1 (Additive / Low-Risk Write):** Configurable per user (default: batch preview + 1-click **Approve** in MVP, with optional auto-approve setting for single quick-captures).
     - **Tier 2 (Mutating / Destructive / Bulk):** Always requires explicit user confirmation before execution (e.g., rescheduling existing blocks, deleting tasks/projects/notes, bulk status changes).

5. **Action Explanation & Auditability:**
   - Every assistant turn that runs tools must return:
     - Human-readable summary of what was checked and what was changed.
     - Structured references (entity type, ID, title) rendered as interactive cards/links in Web and Mobile.
     - Persisted `AIActionLog` entries recording timestamp, agent name, tool name, sanitized inputs, outcome, and failure reason (if any).

---

## 10. Multi-Agent AI Requirements

### 10.1 Agent Topology

LifeOS uses an **Orchestrator-Specialist** architecture (avoiding uncontrolled peer-to-peer agent loops):

| Agent                                   | Responsibility                                                                                                                                                             | Primary MCP Tools Used                              |
| :-------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------- |
| **Orchestrator (Router & Synthesizer)** | Parses user intent, checks permissions/context, decomposes work into a DAG/sequence of specialist steps, enforces budgets, and synthesizes final response + approval plan. | Read-only context lookup; delegates to specialists. |
| **Task & Project Agent**                | Breaks goals/requests into actionable tasks, estimates durations, assigns priorities, organizes projects & milestones.                                                     | `tasks.*`, `projects.*`                             |
| **Planner & Scheduler Agent**           | Checks calendar availability, detects overlaps, proposes optimal time blocks honoring user working hours and focus preferences.                                            | `calendar.*`, `tasks.list`                          |
| **Goal & Habit Coach Agent**            | Connects daily actions to long-term goals, analyzes streak risks, suggests realistic habit adjustments.                                                                    | `goals.*`, `habits.*`                               |
| **Knowledge & Memory Agent**            | Searches personal notes, summarizes linked context, drafts structured notes, links notes to tasks/projects.                                                                | `notes.*`                                           |
| **Analytics & Review Agent**            | Aggregates productivity metrics, detects patterns (e.g., over-scheduling), produces weekly review insights.                                                                | `analytics.*`, `tasks.list`, `habits.list`          |

### 10.2 Coordination, Governance & Guardrails

- **Bounded Execution:** Maximum of `N` agent/tool hops per user turn (e.g., max 6 tool rounds / 30s timeout) to prevent runaway token spend or infinite loops.
- **Idempotency on Approval:** Approved action plans carry a `planId` / idempotency token so double-clicking "Approve" never creates duplicate tasks or calendar events.
- **Partial Failure Handling:** If step 3 of 4 in an approved batch fails, the system either rolls back (when inside a DB transaction) or reports exact succeeded vs. failed items transparently.
- **Deterministic Validation:** All Gemini tool arguments are validated against strict Zod schemas before reaching Prisma; invalid tool calls trigger a bounded self-correction retry (max 2 retries) or fail safely.
- **Zero Unverified Claims:** The assistant must only claim an action succeeded if the MCP tool returned a success payload.

---

## 11. Security and Privacy Requirements

1. **Authentication & Session Security:**
   - Every `/api/*` route (except `/health`) must verify the Clerk JWT signature, issuer, and expiration via Clerk's official backend middleware.
   - Mobile tokens must be stored in secure OS storage (`expo-secure-store`), never unencrypted `AsyncStorage`.
2. **Strict Tenant Isolation (`IDOR` Prevention):**
   - `userId` must be derived strictly from the verified Clerk session, **never** from request body/query parameters.
   - Every Prisma query (`findFirst`, `update`, `delete`, etc.) and every MCP tool handler must scope `where: { userId }`.
3. **MCP Tool Security:**
   - MCP servers/tools must receive an immutable execution context containing `{ userId, requestId, approvedActionIds }`.
   - Write/delete MCP tools must reject execution if the required approval token is missing or expired.
4. **AI Privacy & Prompt Injection Defense:**
   - User notes and untrusted text retrieved into AI context must be clearly delimited as _data_, not system instructions, preventing indirect prompt injection from triggering unauthorized tool calls.
   - Gemini API calls must not use free-tier training retention modes (configure commercial/non-training API terms where applicable).
   - Secrets, Clerk tokens, and raw credentials must never be included in prompts or persisted in AI logs.
5. **Transport & Storage Security:**
   - TLS 1.2+ in transit; PostgreSQL encrypted at rest in managed production environments.
   - Rate limiting on auth-sensitive and AI endpoints (`express-rate-limit` / Redis or DB-backed limiter) to prevent abuse and cost spikes.
6. **Data Portability & Right to Erasure:**
   - Users must be able to export all personal data (JSON/Markdown) and permanently delete their account and cascading records (future MVP+1 or late MVP depending on compliance target; deletion required by Apple App Store guidelines for mobile apps with account creation).

> [!WARNING]
> **App Store Compliance Note:** Because LifeOS includes account creation in the Expo Mobile app, Apple App Store Review Guidelines (5.1.1(v)) require an **in-app account deletion flow** before public iOS App Store submission.

---

## 12. Performance and Scalability Requirements

| Metric                                        | Target (MVP Baseline)          | Notes                                                                                                                                                           |
| :-------------------------------------------- | :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Standard CRUD API Latency (p95)**           | `< 250 ms`                     | Tasks, Habits, Notes, Calendar reads/writes (excluding cold DB start).                                                                                          |
| **Dashboard Aggregation Load (p95)**          | `< 400 ms`                     | Parallelized/indexed queries for today's view.                                                                                                                  |
| **AI First-Token Streaming Latency (p95)**    | `< 2.5 s`                      | SSE streaming response from Express wrapping Gemini API.                                                                                                        |
| **AI Multi-Agent Full Plan Generation (p95)** | `< 10 s`                       | Bounded by max tool-call depth and concurrent read-tool execution.                                                                                              |
| **Database Indexing & Pagination**            | Required on all list endpoints | Cursor or limit/offset pagination (default page size 50, max 100) + composite indexes on `(userId, status, dueAt)`, `(userId, startAt)`, `(userId, updatedAt)`. |
| **AI Cost & Rate Protection**                 | Per-user daily/hourly quotas   | Token & request rate limits per user to cap Gemini API exposure; prompt context truncation/summarization.                                                       |
| **Mobile App Responsiveness**                 | 60 FPS UI / `< 2 s` cold start | Optimistic updates for habit check-ins and task completion; TanStack Query / local cache hydration.                                                             |
| **Scalability Path**                          | Stateless Express API          | Express API instances remain stateless (JWT + PostgreSQL) so horizontal scaling behind a load balancer requires no sticky sessions.                             |

---

## 13. Acceptance Criteria & Scope Governance

- **Detailed Feature Specifications:** See [FEATURES.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/FEATURES.md)
- **Agile Epics & User Stories:** See [USER_STORIES.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/USER_STORIES.md)
- **Testable Acceptance Criteria (Given/When/Then):** See [ACCEPTANCE_CRITERIA.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/ACCEPTANCE_CRITERIA.md)
- **MVP vs. Future Enhancements & Delivery Phases:** See [ROADMAP.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/ROADMAP.md)
