# LifeOS — Architecture & Technology Decisions (ADRs)

**Document Version:** 1.0.0  
**Status:** Draft Technical Architecture (Pre-Implementation)  
**Related Documents:** [SYSTEM_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SYSTEM_ARCHITECTURE.md) | [AI_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/AI_ARCHITECTURE.md) | [DATABASE_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/DATABASE_ARCHITECTURE.md) | [SECURITY_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SECURITY_ARCHITECTURE.md)

---

## ADR-001: Express Modular Monolith vs. Microservices

- **Status:** Accepted
- **Context:** LifeOS has 10 interconnected personal productivity modules plus a multi-agent AI orchestrator. Multi-domain workflows (e.g., scheduling a task onto the calendar and updating project/goal progress) require transactional consistency.
- **Decision:** Build the backend (`apps/api`) as a **modular monolith** in Node.js + Express + TypeScript with strict module folders (`modules/tasks`, `modules/calendar`, etc.) communicating only via exported service interfaces.
- **Alternatives Considered:** Separate microservices per domain; Next.js Route Handlers as the sole backend.
- **Consequences:** Eliminates distributed transaction complexity, network serialization overhead, and multi-service deployment friction for MVP, while keeping Mobile (`Expo`) and Web (`Next.js`) decoupled from a single authoritative API. Individual modules (or the background worker) can be extracted later if scaling demands diverge.

---

## ADR-002: `pnpm` + `Turborepo` Monorepo

- **Status:** Accepted
- **Context:** LifeOS spans Web, Mobile, Backend, AI Agents, MCP Tools, and Database layers all written in TypeScript.
- **Decision:** Use `pnpm` workspaces with `Turborepo` task orchestration and shared `packages/shared`, `packages/db`, `packages/ai`, `packages/mcp`, and `packages/config`.
- **Alternatives Considered:** Separate repositories per app; npm/yarn workspaces without Turborepo; Nx.
- **Consequences:** Single source of truth for Zod contracts and domain types; fast cached builds/typechecks across packages. Requires careful Metro/hoisting configuration on Windows 11 for `apps/mobile` (`Expo`).

---

## ADR-003: Contract-First Validation with Zod in `packages/shared`

- **Status:** Accepted
- **Context:** Request payloads, form inputs, and Gemini MCP tool arguments all validate the same domain concepts.
- **Decision:** Define all DTOs, enums, and input schemas once in `packages/shared` using **Zod**, deriving TypeScript types (`z.infer`) and Gemini JSON schemas from them.
- **Alternatives Considered:** Duplicated TypeScript interfaces + runtime `class-validator`; OpenAPI codegen.
- **Consequences:** Zero drift between Next.js forms, Expo forms, Express route validation, and MCP tool schemas.

---

## ADR-004: PostgreSQL + Prisma ORM (with `pgvector` Phase 2 Path)

- **Status:** Accepted
- **Context:** LifeOS requires strong relational integrity across Tasks, Projects, Goals, Habits, Calendar Blocks, and AI Audit Logs, plus full-text search for Notes.
- **Decision:** Use **PostgreSQL 16+** via **Prisma ORM** (`packages/db`), leveraging native Postgres `TSVECTOR` + `GIN` indexes for MVP note search and reserving `pgvector` for Phase 2 semantic RAG.
- **Alternatives Considered:** MongoDB (weak relational/transactional joins); separate vector DB like Pinecone in MVP.
- **Consequences:** Single database to operate, back up, and secure in MVP; ACID transactions (`$transaction`) protect multi-step AI plan execution.

---

## ADR-005: Clerk for Cross-Platform Authentication

- **Status:** Accepted
- **Context:** Both `Next.js` (Web) and `Expo React Native` (Mobile) need secure auth, OAuth providers, and short-lived JWT verification on `Express`.
- **Decision:** Standardize authentication on **Clerk** (`@clerk/nextjs`, `@clerk/clerk-expo` + `expo-secure-store`, `@clerk/express`), mapping `clerkUserId` to an internal PostgreSQL `User` table.
- **Alternatives Considered:** Custom JWT/bcrypt auth; Auth.js/NextAuth (awkward for Expo mobile native flows).
- **Consequences:** Accelerates secure auth delivery across Web and Mobile; introduces a runtime dependency on Clerk JWKS/API for session issuance and account deletion sync.

---

## ADR-006: Backend-Only Google Gemini API with Model Tiering

- **Status:** Accepted
- **Context:** AI features span fast routing/daily briefs and complex multi-agent planning, requiring low latency, cost control, and strict secret protection.
- **Decision:** Route all **Google Gemini API** calls exclusively through `packages/ai` running inside `apps/api`, using model tiering (Flash for routing/simple extraction, Pro for multi-step planning/reviews) and SSE streaming.
- **Alternatives Considered:** Direct client-side LLM calls (unsafe key exposure, no MCP server access); single heavyweight model for every prompt.
- **Consequences:** Protects `GEMINI_API_KEY`, enables per-user rate/token quotas, and decouples client UIs from provider SDK changes.

---

## ADR-007: Model Context Protocol (MCP) + Service-Layer Isolation

- **Status:** Accepted
- **Context:** Seven logical AI agents need structured access to read and mutate personal life data safely without duplicating business logic or bypassing authorization.
- **Decision:** Expose domain capabilities through typed **MCP tools** (`packages/mcp`) backed by injected `apps/api` domain service interfaces. Start with an **in-process MCP transport** inside the monolith; agents never import Prisma.
- **Alternatives Considered:** Giving agents raw Prisma/SQL access (severe security/integrity risk); bespoke ad-hoc function wrappers without MCP.
- **Consequences:** Guarantees every AI read/write enforces the exact same validation, ownership (`userId`), and transaction rules as REST endpoints, while creating a clean standard interface for external MCP connectors in Phase 3.

---

## ADR-008: Human-in-the-Loop `AIActionPlan` Approval Gate

- **Status:** Accepted
- **Context:** Autonomous AI writes or deletions (e.g., rescheduling calendar blocks or deleting tasks) carry high user-trust risk if executed silently or triggered via prompt injection.
- **Decision:** Enforce Tier 0 (auto read), Tier 1 (batched `AIActionPlan` preview -> 1-click Approve), and Tier 2 (explicit confirmation with item list for destructive/overwrite actions), backed by 15-minute plan TTLs, idempotency keys, and `AIActionLog` auditing.
- **Alternatives Considered:** Fully autonomous silent tool execution.
- **Consequences:** Adds one confirmation click for mutating AI plans in MVP, dramatically improving trust, safety against prompt injection, and debuggability.

---

## ADR-009: Timezone-Safe Temporal Modeling (UTC Instants + `localDate`)

- **Status:** Accepted
- **Context:** Habit streaks, "Today" task due views, and calendar boundaries break easily across timezones and Daylight Saving Time if evaluated in server UTC.
- **Decision:** Store exact timestamps (`startAt`, `endAt`, `dueAt`) as UTC `TIMESTAMPTZ`, store user IANA timezone on `User`, and store habit check-in dates as explicit `YYYY-MM-DD` `localDate` strings.
- **Alternatives Considered:** Storing UTC timestamps only for habit logs and inferring days dynamically (breaks historical streaks when users travel across timezones).
- **Consequences:** Accurate, immutable historical habit streaks and deterministic "Today" queries regardless of server region or user travel.
