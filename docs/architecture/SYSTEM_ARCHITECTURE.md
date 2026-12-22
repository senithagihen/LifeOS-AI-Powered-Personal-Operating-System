# LifeOS — System Architecture

**Document Version:** 1.0.0  
**Status:** Draft Technical Architecture (Pre-Implementation)  
**PRD Reference:** [PRD.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/PRD.md)

---

## 1. High-Level System Architecture

LifeOS is designed as a **cross-platform client-server platform** backed by a **Node.js + Express Modular Monolith**, **PostgreSQL (via Prisma ORM)**, **Clerk** for authentication, **Google Gemini API** for LLM reasoning, and **Model Context Protocol (MCP)** for standardized, user-authorized tool execution.

### Architectural Tenets

1. **Modular Monolith Backend:** All domain logic resides inside one deployable Express application organized into strictly isolated domain modules (`tasks`, `projects`, `calendar`, `goals`, `habits`, `notes`, `notifications`, `analytics`, `ai`), avoiding premature microservices overhead while preserving clean module boundaries.
2. **Strict Separation of AI & Persistence:** AI agents never import Prisma or execute raw SQL. Every read and write performed by an agent flows through **MCP tools**, which invoke **authorized backend domain services** carrying the verified user's context.
3. **Human-in-the-Loop Safety:** Read operations execute immediately within user scope; sensitive or state-changing agent operations require explicit user confirmation via a persisted `AIActionPlan`.
4. **Shared Contract-First TypeScript:** Zod schemas in `packages/shared` serve as the single source of truth for API request/response validation, frontend forms, mobile clients, and MCP tool schemas.

```mermaid
flowchart TD
    subgraph Clients["Client Applications"]
        Web["Next.js Web App (TypeScript)"]
        Mobile["Expo React Native App (TypeScript)"]
    end

    Clerk["Clerk Auth (JWT Issuer & Identity)"]

    subgraph Backend["Backend Modular Monolith (Node.js + Express)"]
        AuthMW["Clerk JWT Auth & Context Middleware"]
        RateLimit["Rate Limiter & Request Logger"]
        RestAPI["REST Controllers + SSE Stream Endpoint"]

        subgraph DomainServices["Domain Service Modules"]
            TaskSvc["Tasks & Projects Service"]
            CalSvc["Calendar Service"]
            GoalSvc["Goals & Habits Service"]
            NoteSvc["Notes Service"]
            NotifSvc["Notifications & Worker Service"]
            AnalytSvc["Analytics Service"]
        end

        subgraph AILayer["AI & Tool Layer"]
            Orchestrator["Multi-Agent Orchestrator (Gemini API)"]
            MCPHost["MCP Client / Host (ExecutionContext)"]
            MCPServer["MCP Tool Registry & Validators (Zod)"]
        end
    end

    PG[("PostgreSQL + Prisma ORM")]
    Gemini["Google Gemini API"]
    ExpoPush["Expo Push Service"]

    Web -->|"HTTPS + Clerk JWT"| AuthMW
    Mobile -->|"HTTPS + Clerk JWT"| AuthMW
    Web -.->|"Sign-In / Token Refresh"| Clerk
    Mobile -.->|"Sign-In / SecureStore"| Clerk

    AuthMW --> RateLimit --> RestAPI
    RestAPI --> DomainServices
    RestAPI -->|"Chat / SSE / Plan Approval"| Orchestrator

    Orchestrator <-->|"Prompts & Function Calls"| Gemini
    Orchestrator -->|"Tool Invocation"| MCPHost
    MCPHost -->|"User-Scoped Context"| MCPServer
    MCPServer -->|"Authorized Service Calls Only"| DomainServices

    DomainServices -->|"Prisma Client"| PG
    NotifSvc -->|"Push Payloads"| ExpoPush
```

---

## 2. Monorepo Architecture (`pnpm` + `Turborepo`)

LifeOS uses a `pnpm` workspace orchestrated by `Turborepo` to maximize code sharing (Zod contracts, types, AI orchestration, MCP definitions, and database client) while keeping app builds fast and cacheable.

### 2.1 Repository Directory Layout

```text
LifeOS-AI-Powered-Personal-Operating-System/
├── apps/
│   ├── web/                     # Next.js (App Router, TypeScript, Tailwind)
│   ├── mobile/                  # Expo React Native (Expo Router, TypeScript)
│   └── api/                     # Express Modular Monolith + Background Worker
├── packages/
│   ├── shared/                  # Zod schemas, API DTOs, error codes, timezone & date utils
│   ├── db/                      # Prisma schema, migrations, PrismaClient singleton, seeds
│   ├── ai/                      # Gemini SDK adapter, 7 logical agents, prompt templates, token budgeter
│   ├── mcp/                     # MCP server/registry, typed tool definitions, service adapter interfaces
│   └── config/                  # Shared tsconfig.base.json, ESLint & Prettier presets
├── docs/                        # Product & Architecture specifications
├── docker-compose.yml           # Local PostgreSQL (and optional Redis for Phase 2)
├── package.json                 # Root workspace scripts & packageManager
├── pnpm-workspace.yaml          # Workspace globs: apps/*, packages/*
└── turbo.json                   # Build, dev, lint, typecheck, test pipelines
```

### 2.2 Package Dependency Graph

```mermaid
flowchart LR
    web["apps/web (Next.js)"] --> shared["packages/shared"]
    mobile["apps/mobile (Expo)"] --> shared
    api["apps/api (Express Monolith)"] --> shared
    api --> db["packages/db (Prisma)"]
    api --> ai["packages/ai (Agents & Gemini)"]
    api --> mcp["packages/mcp (Tool Registry)"]
    ai --> shared
    ai --> mcp
    mcp --> shared
    web --> config["packages/config"]
    mobile --> config
    api --> config
```

> [!IMPORTANT]
> **Dependency Boundary Rule:** `packages/ai` and `packages/mcp` **must never depend on `packages/db`**. `packages/mcp` defines abstract `ServicePorts` (TypeScript interfaces) injected at runtime by `apps/api`, guaranteeing that agents and MCP tools can never bypass backend service authorization.

### 2.3 Turborepo Pipeline (`turbo.json`)

- `db:generate` -> runs before `typecheck`, `build`, `dev` in `packages/db` and `apps/api`.
- `build` -> depends on `^build` (`packages/shared` -> `packages/mcp` / `packages/ai` / `packages/db` -> `apps/*`).
- `lint` & `typecheck` -> parallelized across all workspaces with remote/local caching.
- `test` -> runs unit and integration suites per workspace.

---

## 3. Frontend Architecture (`Next.js` + TypeScript)

### 3.1 Core Stack & App Router Structure

- **Framework:** `Next.js` (App Router) with React Server Components (RSC) where appropriate and interactive Client Components for rich scheduling/Kanban/chat UX.
- **Authentication:** `@clerk/nextjs` middleware (`clerkMiddleware`) protecting `(app)` routes, passing Clerk session tokens to client API calls.
- **Data Fetching & State:**
  - **TanStack Query (React Query)** for server state caching, optimistic updates (task completion, habit toggles), and cache invalidation after AI plan approvals.
  - **Zustand** (lightweight client UI state only: sidebar collapse, Quick Capture modal state, active calendar view).
  - **React Hook Form + `@hookform/resolvers/zod`** consuming schemas directly from `@lifeos/shared`.

### 3.2 Route & Module Organization (`apps/web/src/`)

- `app/(auth)/` — Clerk sign-in / sign-up pages.
- `app/(app)/dashboard/` — Unified Today command center + Quick Capture + AI Daily Brief.
- `app/(app)/tasks/` — Inbox, Today, Upcoming, Filters, Task Detail Drawer.
- `app/(app)/projects/` — List/Grid & Project Workspace (Kanban Board, Milestones, Linked Notes).
- `app/(app)/calendar/` — Day & Week time-grid with drag-to-schedule and conflict indicators.
- `app/(app)/goals/` — Goal cards, numeric/project progress, check-in history.
- `app/(app)/habits/` — Daily/weekly habit matrix, streaks, backfill dialog.
- `app/(app)/notes/` — Markdown editor, tag/folder filters, full-text search, entity backlinks.
- `app/(app)/analytics/` — Productivity charts & Weekly Review generator.
- `app/(app)/assistant/` + global **AI Slide-Over Drawer** — Streaming SSE chat, `AIActionPlan` preview/approve cards, action audit links.
- `app/(app)/settings/` — Timezone, working hours, notification preferences, data export, account deletion.

### 3.3 SSE Streaming & Optimistic Synchronization

- The AI Assistant panel connects to `POST /api/ai/conversations/:id/messages/stream` via `fetch` `ReadableStream` (allowing `Authorization: Bearer <token>` headers, unlike native `EventSource`).
- When an `AIActionPlan` is approved (`POST /api/ai/plans/:planId/approve`), TanStack Query invalidates affected domain query keys (`['tasks']`, `['calendar']`, `['projects']`, `['dashboard']`) so the UI reflects changes immediately.

---

## 4. Mobile Architecture (`Expo React Native` + TypeScript)

### 4.1 Core Stack & Navigation

- **Framework:** `Expo` (managed workflow with Expo Dev Client support) + `Expo Router` (file-based navigation: Auth Stack, Onboarding, Bottom Tabs for `Today`, `Tasks`, `Calendar`, `Habits`, `Assistant`, plus Stack screens for `Projects`, `Goals`, `Notes`, `Analytics`, `Notifications`, `Settings`).
- **Authentication:** `@clerk/clerk-expo` configured with `expo-secure-store` token cache (never unencrypted `AsyncStorage`).
- **Data Fetching & Persistence:**
  - **TanStack Query** with `AsyncStorage` query persister for fast cold-start stale-while-revalidate rendering.
  - Optimistic UI mutations for 1-tap habit check-ins and task completions so mobile interactions feel instantaneous (`< 50 ms` perceived feedback).
- **Push Notifications:** `expo-notifications` registers the device's `ExpoPushToken` with `POST /api/notifications/devices`, handles foreground banners, and routes deep-link taps (`lifeos://tasks/:id`, `lifeos://calendar`) via Expo Router.

### 4.2 Windows + `pnpm` Monorepo Metro Configuration

- Configure `apps/mobile/metro.config.js` to watch the monorepo root (`watchFolders`) and resolve `packages/shared` cleanly.
- Enforce compatible React/React Native hoisting rules in `.npmrc` (e.g., `node-linker=hoisted` or strict `public-hoist-pattern` for Metro compatibility if required during Phase 0 validation).

---

## 5. Backend Modular Monolith Architecture (`Node.js` + `Express`)

### 5.1 Internal Module Structure (`apps/api/src/`)

```text
apps/api/src/
├── app.ts                       # Express app assembly (middleware, routes, error handler)
├── server.ts                    # HTTP server bootstrap & graceful shutdown
├── worker.ts                    # Scheduled background jobs (notifications, cleanup)
├── config/                      # Env validation (Zod), CORS, rate limits, logger
├── middleware/                  # clerkAuth, requireUser, requestId, validateBody, errorHandler
├── container.ts                 # Dependency wiring: Domain Services -> MCP ServicePorts -> AI
└── modules/
    ├── users/                   # User provisioning, onboarding, preferences, export/delete
    ├── dashboard/               # Aggregated Today read model
    ├── tasks/                   # Task & subtask CRUD, inbox, bulk mutations
    ├── projects/                # Projects, milestones, progress rollup
    ├── calendar/                # Time blocks, overlap detection, free-slot discovery
    ├── goals/                   # Goals, numeric/rollup metrics, check-ins
    ├── habits/                  # Habits, localDate logs, streak engine
    ├── notes/                   # Markdown notes, entity links, FTS search, soft-delete trash
    ├── notifications/           # In-app tray, preferences, reminder scheduler, Expo Push client
    ├── analytics/               # 7/30/90-day aggregations & weekly review snapshot
    └── ai/                      # Conversations, plan persistence, SSE streaming, MCP bridge
```

### 5.2 Module Boundary Rules

Each module follows a strict internal 3-layer pattern:

1. **`*.routes.ts` / `*.controller.ts`:** HTTP transport, request validation (`packages/shared` Zod schemas), extracting `req.userId`, formatting response envelopes.
2. **`*.service.ts`:** Business rules, authorization assertions (`where: { userId }`), Prisma transactions, and emitting internal domain events. **This is the sole public API of a module.**
3. **`*.repository.ts` (optional for complex queries):** Encapsulates Prisma queries and FTS SQL.

**Cross-Module Communication Rules:**

- Module A **may** call Module B's exported `Service` interface (e.g., `ProjectsService` reading `TasksService` or `CalendarService` validating a linked `taskId`).
- Module A **must never** directly query another module's core tables with ad-hoc mutations or import internal helpers.
- Cross-cutting side effects (e.g., `Task` completed -> update `Analytics` or clear pending reminder) use a lightweight typed in-process `DomainEventBus` or transactional helper.

### 5.3 Background Worker (`worker.ts`)

- Runs scheduled ticks (e.g., every 60 seconds in MVP via `node-cron` or DB-backed job polling with advisory locks):
  - Evaluates upcoming `CalendarBlock` and `Task` reminders against `NotificationPreference` and quiet hours.
  - Sends due notifications to in-app store and Expo Push API.
  - Purges soft-deleted Notes older than 30 days and expires stale `PENDING_APPROVAL` `AIActionPlan` rows.
- Can run in-process for single-instance dev or as a separate worker container (`node dist/worker.js`) in production to avoid duplicate execution.

---

## 6. Error Handling Architecture

### 6.1 Centralized Error Hierarchy

All backend errors extend a base `AppError` class with deterministic HTTP status codes and machine-readable error codes:

| Error Class            | HTTP Status | Error Code         | Typical Cause                                          |
| :--------------------- | :---------: | :----------------- | :----------------------------------------------------- |
| `ValidationError`      |    `400`    | `VALIDATION_ERROR` | Zod schema failure (returns field-level `issues[]`)    |
| `UnauthorizedError`    |    `401`    | `UNAUTHORIZED`     | Missing/invalid/expired Clerk JWT                      |
| `ForbiddenError`       |    `403`    | `FORBIDDEN`        | Insufficient role or invalid approval token            |
| `NotFoundError`        |    `404`    | `NOT_FOUND`        | Missing resource or cross-tenant IDOR access           |
| `ConflictError`        |    `409`    | `CONFLICT`         | Idempotency collision or expired `AIActionPlan`        |
| `RateLimitError`       |    `429`    | `RATE_LIMITED`     | API or Gemini daily quota exceeded                     |
| `ExternalServiceError` | `502`/`503` | `AI_UNAVAILABLE`   | Gemini API timeout/outage (includes `retryable: true`) |
| `InternalError`        |    `500`    | `INTERNAL_ERROR`   | Unexpected bug (stack hidden in production)            |

### 6.2 Standard JSON Error Envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid calendar block time range",
    "requestId": "req_01J9XYZ...",
    "details": [{ "path": ["endAt"], "message": "endAt must be after startAt" }]
  }
}
```

- **Prisma Error Translation:** `P2002` (unique constraint) -> `409 Conflict`; `P2025` (record not found) -> `404 Not Found`.
- **Client Handling:** Web and Mobile wrap API calls in a typed `ApiClient` that surfaces field errors on forms, triggers Clerk token refresh on `401`, and renders React Error Boundaries for unexpected UI crashes.

---

## 7. Logging and Monitoring Architecture

- **Structured Logging:** `pino` JSON logger in `apps/api` writing to `stdout` (compatible with Docker/cloud log collectors).
- **Correlation & Tracing:**
  - Every HTTP request gets a unique `requestId` (`x-request-id` header propagated through Express, domain services, MCP `ExecutionContext`, and `AIActionLog`).
  - Every AI turn emits an `aiRunId` tracking agent hops, Gemini model name, token counts (`promptTokens`, `completionTokens`), latency, and tool call outcomes.
- **PII & Secret Redaction:** Pino redaction paths strip `req.headers.authorization`, `cookies`, `GEMINI_API_KEY`, `DATABASE_URL`, and omit raw `Note.contentMarkdown` or full user prompts from production info logs.
- **Health & Readiness Endpoints:**
  - `GET /health` -> lightweight liveness check (`200 OK`).
  - `GET /ready` -> verifies PostgreSQL connectivity (`SELECT 1`) before receiving load-balancer traffic.
- **Metrics & Alerting Readiness:** Track HTTP p95 latency, 5xx error rate, Gemini error/429 rate, daily AI token burn, and background reminder job lag.

---

## 8. Testing Strategy

| Layer                             | Scope                                                                                          | Tooling                                                   | Key Assertions                                                                              |
| :-------------------------------- | :--------------------------------------------------------------------------------------------- | :-------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| **Unit Tests**                    | Shared Zod schemas, streak math (`habits`), overlap/free-slot math (`calendar`), error mappers | `Vitest`                                                  | Timezone edge cases (DST, midnight), streak continuity, validation boundaries               |
| **Service & DB Integration**      | Express modules + Prisma against a real test PostgreSQL container                              | `Vitest` + `Supertest` + Docker PG                        | Tenant isolation (`IDOR`), transactional rollbacks, FTS search, constraints                 |
| **MCP & AI Governance Tests**     | Tool schemas, `ExecutionContext` enforcement, `AIActionPlan` approval & idempotency            | `Vitest` + Mocked Gemini Adapter                          | Agents cannot mutate without approved plan; prompt injection fails safely; hop cap enforced |
| **AI Evaluation Suite (Offline)** | Prompt/routing quality across canonical user requests                                          | Golden prompt fixtures + Mock/Staging Gemini              | Correct agent routing, valid tool argument extraction, timezone resolution                  |
| **Web E2E Tests**                 | Critical flows (Auth, Dashboard, Task/Project Kanban, AI Plan Approve)                         | `Playwright`                                              | End-to-end UI + API + DB persistence                                                        |
| **Mobile Smoke & Component**      | Screens, optimistic check-ins, navigation                                                      | `Jest` / React Native Testing Library + Maestro (Phase 2) | Habit 1-tap update, token storage abstraction                                               |

---

## 9. Deployment Architecture

LifeOS separates stateless compute from managed stateful persistence so the Express API and Next.js Web app scale cleanly without sticky sessions.

```mermaid
flowchart LR
    Users["Web & Mobile Users"] --> EdgeCDN["CDN / HTTPS Load Balancer"]
    EdgeCDN --> WebHost["Next.js Web (Vercel or Container)"]
    EdgeCDN --> APIHost["Express API Containers (Stateless)"]
    MobileApp["Expo Mobile (App Store / Play Store via EAS)"] -->|"HTTPS REST + SSE"| EdgeCDN

    APIHost --> PGProd[("Managed PostgreSQL (Primary + Backups)")]
    APIHost --> GeminiCloud["Google Gemini API"]
    APIHost --> ClerkCloud["Clerk Auth"]
    WorkerHost["Background Worker Container"] --> PGProd
    WorkerHost --> ExpoCloud["Expo Push Notification Service"]
```

- **Web (`apps/web`):** Deployed to Vercel (or Node container) with Clerk & API public env vars.
- **Mobile (`apps/mobile`):** Built and distributed via **Expo Application Services (EAS Build)** for iOS App Store & Google Play Store, with **EAS Update** for rapid JS/TS OTA patches.
- **Backend (`apps/api`) & Worker:** Containerized Docker image deployed to Railway / Render / Fly.io / AWS ECS; Prisma migrations run as a pre-deploy release step (`prisma migrate deploy`).
- **PostgreSQL:** Managed PostgreSQL 16+ with automated daily snapshots, point-in-time recovery, and TLS connections enforced.
- **CI/CD (GitHub Actions):** Triggered on PRs using `turbo` affected tasks (`pnpm turbo lint typecheck test build`) with strict environment secret isolation.
