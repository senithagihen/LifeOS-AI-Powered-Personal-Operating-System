# LifeOS — Product Roadmap & Release Scope

**Document Version:** 1.0.0  
**Related Documents:** [PRD.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/PRD.md) | [FEATURES.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/FEATURES.md) | [USER_STORIES.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/USER_STORIES.md) | [ACCEPTANCE_CRITERIA.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/ACCEPTANCE_CRITERIA.md)

---

## 1. Strategic Scope Split: MVP vs. Future Enhancements

LifeOS follows a **vertical-slice monorepo delivery** strategy: first establish a rock-solid authenticated data foundation (`Next.js` + `Expo` + `Express` + `PostgreSQL/Prisma` + `Clerk`), then deliver all 10 Core Modules with a safe, auditable **Gemini + MCP Multi-Agent Assistant** in MVP, followed by external integrations, semantic memory (`pgvector`), and deeper automation in Phases 2 and 3.

### MVP Scope Summary (Phase 0 + Phase 1)

**Included in MVP:**

- **Monorepo & Foundation:** `pnpm` + `Turborepo`, shared `packages/db` (Prisma + PostgreSQL), `packages/shared` (Zod schemas & TypeScript contracts), `packages/ai`, `packages/mcp`.
- **Auth & Onboarding:** Clerk authentication on Web & Mobile, automatic user provisioning, timezone + working hours onboarding, and in-app account deletion / JSON export (required before public iOS/Android store release).
- **All 10 Core Modules (Core Workflows):**
  1. **Dashboard:** Today Agenda, Priority Tasks, Habit Check-In Strip, Active Goals snapshot, Quick Capture, AI Daily Brief.
  2. **Task Management:** Full CRUD, 1-level subtasks, Inbox, priorities, duration estimates, filters, bulk Web actions.
  3. **Project Management:** Full CRUD, milestones, automatic task-rollup progress, List & Kanban views, archival.
  4. **Calendar & Scheduling:** Internal LifeOS time-blocking, Day/Week (Web) & Day/Agenda (Mobile), task-to-block scheduling, overlap conflict detection, free-slot finder.
  5. **Goals:** Full CRUD, Numeric & Project-Rollup metrics, Goal-to-Project/Habit linkage, confidence check-ins.
  6. **Habits:** Daily / Specific-Days / Weekly-Count habits, 1-tap check-in, local-timezone streak math, 7-day backfill, 30/90-day grid.
  7. **Notes & Knowledge:** Markdown editor, tags, pinning, entity links (Task/Project/Goal), PostgreSQL full-text search, 30-day soft-delete trash.
  8. **Notifications:** In-app notification center, per-category preferences, quiet hours, scheduled reminder job, Expo Push registration & basic push delivery.
  9. **Productivity Analytics:** 7/30/90-day execution, focus time, habit adherence charts, and Weekly Review + AI narrative summary.
  10. **AI Assistant:** Multi-turn streaming chat, Orchestrator + 5 domain specialist agents, authorized personal data retrieval, MCP tool execution with **mandatory Approve/Reject plans** for mutations, plain-language action explanations, and `AIActionLog` audit history.

### Explicitly Out of Scope for MVP (Deferred to Phase 2+)

- Two-way external calendar sync (Google Calendar, Apple Calendar, Microsoft Outlook).
- Semantic vector search / RAG chunking via `pgvector` (MVP uses PostgreSQL full-text search + structured query filtering).
- Complex `RRULE` recurring tasks and recurrence exception editing.
- Voice-to-text capture & spoken AI summaries on Mobile.
- Full offline-first SQLite/CRDT local database replication on Mobile (MVP uses online-first + query caching + optimistic toggles).
- Shared/collaborative workspaces, multi-user projects, or family sharing.
- Billing, Stripe subscriptions, and `PRO_USER` tier enforcement.
- Third-party MCP connectors (Notion, Slack, Linear, GitHub, Gmail).

---

## 2. Phased Delivery Roadmap

### Phase 0: Platform Foundation & Governance

**Goal:** Establish monorepo build pipeline, database schema, authentication, and security baseline before feature UI work.

- Initialize `pnpm` + `Turborepo` workspace (`apps/web`, `apps/mobile`, `apps/api`, `packages/db`, `packages/shared`, `packages/ai`, `packages/mcp`).
- Set up Dockerized PostgreSQL for local Windows/macOS/Linux development and Prisma migrations.
- Integrate Clerk JWT verification middleware in Express + secure token storage on Web & Mobile (`expo-secure-store`).
- Implement baseline observability (structured logging, correlation IDs, `/health` endpoint) and CI checks (typecheck, lint, test, Prisma validate).

**Exit Criteria:** Authenticated user can sign in on both Web and Mobile, hit a protected Express `/api/me` endpoint, and persist/read their profile in PostgreSQL.

---

### Phase 1A: Core Operating System Modules (Data & UX)

**Goal:** Deliver reliable, AI-independent CRUD workflows across core life management domains.

- **Data & API:** Implement Prisma models and Express endpoints for User Preferences, Tasks (with 1-level subtasks), Projects & Milestones, CalendarBlocks, Goals & Check-Ins, Habits & HabitLogs, and Notes & NoteLinks.
- **Web (`Next.js`) & Mobile (`Expo`):** Build Dashboard, Quick Capture, Task views, Project views (List + Kanban on Web), Calendar Day/Week views, Goals, Habits 1-tap check-in, and Markdown Notes with full-text search.
- **Timezone & Integrity:** Enforce IANA timezone evaluation on all date-sensitive queries and streaks.

**Exit Criteria:** All `AC-AUTH-*`, `AC-DASH-01/02`, `AC-TASK-01..03`, `AC-PROJ-*`, `AC-CAL-01/02`, `AC-GOAL-*`, `AC-HABIT-*`, `AC-NOTE-*`, and `AC-SEC-01` pass automated integration/E2E tests.

---

### Phase 1B: Notifications, Analytics & Multi-Agent MCP Assistant (MVP Complete)

**Goal:** Add feedback loops and the Gemini + MCP Multi-Agent Assistant on top of verified domain services.

- **Notifications & Analytics:** Implement In-App Notification tray, scheduled reminder worker with quiet hours, Expo Push delivery, and 7/30/90-day Productivity Analytics + Weekly Review.
- **MCP Tool Layer (`packages/mcp`):** Expose typed, user-scoped MCP tools for all domain read/write operations (`tasks.*`, `projects.*`, `calendar.*`, `goals.*`, `habits.*`, `notes.*`, `analytics.*`).
- **Multi-Agent AI (`packages/ai`):** Implement Orchestrator + Task/Project, Planner/Scheduler, Goal/Habit Coach, Knowledge, and Analytics specialist agents via Google Gemini API with SSE streaming.
- **Safety & Audit:** Implement `AIActionPlan` approval workflow (15-min expiry, idempotency keys), `AIActionLog` audit history, prompt-injection fencing, and per-user rate/token quotas.
- **Compliance Gate:** Implement user data JSON export and cascading account deletion.

**Exit Criteria:** All MVP `AC-*` pass, including `AC-AI-01..05` and `AC-SEC-02..04`. Core CRUD remains unaffected if Gemini API is simulated offline (`AC-DASH-03`).

---

### Phase 2: Enhanced Intelligence, Sync & Mobile Power Features

**Goal:** Deepen AI memory, automate recurring chores, and connect external calendars.

- **Semantic Memory (`pgvector`):** Add chunked embeddings via Gemini embedding models for Notes, Past Reviews, and Project specs to power semantic search and deeper Knowledge Agent RAG.
- **External Calendar Sync:** Two-way Google Calendar OAuth integration (conflict-aware sync into `CalendarBlock`), plus `.ics` feed export.
- **Recurring Tasks:** Full `RRULE` support (daily, weekly, monthly, custom intervals) with completion history.
- **Mobile Voice Capture & Offline Queue:** Expo microphone recording + speech-to-text routed to Quick Capture / AI Assistant; persistent offline mutation queue for flaky mobile networks.
- **Granular Approval Controls:** Allow users to toggle individual items inside an `AIActionPlan` (accept 4 of 5 tasks, edit time slot inline before approving) and configure optional auto-approve for Tier-1 single captures.

---

### Phase 3: Autonomous Workflows, Ecosystem & Monetization

**Goal:** Expand LifeOS into an extensible ecosystem with proactive automation and sustainable SaaS tiers.

- **External MCP Connectors:** Opt-in user-authorized integrations (e.g., GitHub issues, Linear, Notion import, Gmail/email triage).
- **Proactive Automations / Rules Engine:** User-configured triggers (e.g., _"Every Sunday at 19:00 generate Weekly Review draft"_, _"When a task is overdue 3 days, prompt rescheduling"_).
- **Subscriptions & Entitlements:** Stripe integration activating `PRO_USER` quotas and advanced AI usage tiers.
- **Selective Sharing (Opt-In):** Read-only shared project links or accountability partner habit sharing.

---

## 3. Key Risks & Mitigations

| Risk                                         | Impact                              | Likelihood | Mitigation                                                                                                                                               |
| :------------------------------------------- | :---------------------------------- | :--------: | :------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AI Hallucinations or Unwanted Mutations**  | High (erodes user trust)            |   Medium   | Mandatory `AIActionPlan` preview & explicit user approval for writes; strict Zod validation on all MCP tool inputs; transactional execution + audit log. |
| **Multi-Agent Latency & Gemini Token Costs** | Medium/High                         |   Medium   | Orchestrator-Specialist bounded hop cap (max 6 rounds), parallel read-tool calls, context pruning, and per-user rate/token quotas.                       |
| **Timezone & DST Bugs in Streaks/Schedules** | High (broken streaks/missed blocks) |    High    | Store all instants in UTC; store `localDate` (`YYYY-MM-DD`) on `HabitLog`; evaluate "today" and week boundaries exclusively with user's IANA timezone.   |
| **Expo + pnpm Monorepo Friction on Windows** | Medium (dev slowdown)               |   Medium   | Configure Metro monorepo resolver and `.npmrc` settings early; verify Android/iOS builds early in Phase 0.                                               |
| **Prompt Injection via User Notes**          | High (unauthorized tool calls)      | Low/Medium | Treat retrieved notes strictly as delimited untrusted data; require human-approved `AIActionPlan` tokens before any MCP write/delete tool executes.      |

---

## 4. Product Success Metrics (Post-MVP Targets)

- **Activation:** `>= 65%` of new signups complete onboarding and create at least 3 tasks or 1 habit within 24 hours.
- **Daily Engagement:** Median active user logs at least 1 task/habit update or AI interaction `>= 4 days/week`.
- **AI Plan Acceptance Rate:** `>= 75%` of AI-proposed `AIActionPlan` proposals are approved (indicating high accuracy and relevance).
- **Reliability & Speed:** `< 250 ms` p95 CRUD API latency, `< 2.5 s` p95 AI first-token latency, `0` cross-tenant authorization incidents.
