# AGENTS.md — Engineering Rules & Operating Guide for LifeOS

This file defines the mandatory engineering standards, architectural boundaries, and workflow practices for AI coding agents and engineers working inside the **LifeOS** repository.

**Before modifying any code:**

1. Inspect existing implementations and specifications first—never guess symbol names, file paths, or behavior.
2. Read the relevant specifications in [docs/product/](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/PRD.md), [docs/architecture/](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SYSTEM_ARCHITECTURE.md), and [docs/design/](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/DESIGN_SYSTEM.md).
3. For Next.js 16 work in `apps/web`, consult `apps/web/AGENTS.md` and `node_modules/next/dist/docs/` before writing framework APIs.
4. **Never rewrite functioning modules without a justified, explicit reason.** Prefer minimal, well-scoped edits that preserve existing contracts and comments.

---

## 1. Project Vision

**LifeOS** is an AI-powered Personal Operating System that unifies daily execution (**Tasks**, **Projects**, **Calendar**), long-term direction (**Goals**, **Habits**), personal memory (**Notes & Knowledge**), feedback (**Notifications**, **Productivity Analytics**), and safe agency (**Multi-Agent AI Assistant**) across Web and Mobile.

Core user promise:

- Understand natural-language instructions across domains.
- Retrieve personal data strictly with user authorization.
- Coordinate specialized AI agents safely through standardized MCP tools.
- Require explicit human approval before mutating or destructive AI actions execute.
- Explain completed actions clearly with verifiable links and audit logs.

---

## 2. Technology Stack

| Layer                          | Technology                                                                                     |
| :----------------------------- | :--------------------------------------------------------------------------------------------- |
| **Monorepo & Package Manager** | `pnpm` (`10.x`) + `Turborepo` (`2.x`)                                                          |
| **Web Application**            | `Next.js` (`16.x`, App Router, Turbopack) + `TypeScript` + `Tailwind CSS` (`4.x`)              |
| **Mobile Application**         | `Expo` (`SDK 58`) + `React Native` + `Expo Router` + `TypeScript`                              |
| **Backend API**                | `Node.js` + `Express` (`5.x`) + `TypeScript` (Modular Monolith)                                |
| **Database & ORM**             | `PostgreSQL` (`16+`) + `Prisma ORM` (`7.x`, `prisma.config.ts`)                                |
| **Authentication**             | `Clerk` (`@clerk/nextjs`, `@clerk/clerk-expo`, `@clerk/express`)                               |
| **AI & Tool Protocol**         | `Google Gemini API` (`@google/genai`) + `Model Context Protocol` (`@modelcontextprotocol/sdk`) |
| **Validation**                 | `Zod` (`4.x`) in `@lifeos/shared`                                                              |
| **Linting & Formatting**       | `ESLint` (`10.x` flat config) + `Prettier` (`3.x`) via `@lifeos/config`                        |

---

## 3. Repository Structure

```text
LifeOS-AI-Powered-Personal-Operating-System/
├── apps/
│   ├── web/              # @lifeos/web — Next.js web application
│   ├── mobile/           # @lifeos/mobile — Expo React Native mobile application
│   ├── api/              # @lifeos/api — Express modular monolith & Prisma schema
│   │   ├── prisma/       # schema.prisma & migrations
│   │   └── prisma.config.ts
│   └── mcp-server/       # @lifeos/mcp-server — MCP server & tool host
├── packages/
│   ├── shared/           # @lifeos/shared — Zod schemas, DTO types, shared constants/utils
│   ├── ai/               # @lifeos/ai — Gemini adapter & 7 logical agents
│   └── config/           # @lifeos/config — Shared TS, ESLint, and Prettier presets
├── docs/
│   ├── product/          # PRD, FEATURES, USER_STORIES, ACCEPTANCE_CRITERIA, ROADMAP
│   ├── architecture/     # SYSTEM, AI, DATABASE, DATABASE_SCHEMA, SECURITY, ADRs
│   └── design/           # DESIGN_SYSTEM, WEB_SCREENS, MOBILE_SCREENS, USER_FLOWS
├── package.json          # Root scripts & Turborepo entrypoints
├── pnpm-workspace.yaml   # apps/* and packages/*
├── turbo.json            # Turborepo v2 task graph
├── tsconfig.json         # Root TS base & workspace path aliases
└── .env.example          # Environment variable template (never commit real secrets)
```

---

## 4. Architecture Rules

1. **Modular Monolith Backend (`apps/api`):** Organize backend domain code into isolated modules (`users`, `dashboard`, `tasks`, `projects`, `calendar`, `goals`, `habits`, `notes`, `notifications`, `analytics`, `ai`).
2. **Module Boundary Enforcement:** Cross-module communication must happen exclusively through exported **Service interfaces**—never import another module's internal helpers or run ad-hoc cross-module table writes.
3. **Zero Direct DB Access from AI or MCP:** Neither `packages/ai` nor `apps/mcp-server` may import `@prisma/client` or execute raw SQL. All data reads and mutations performed by agents/MCP tools **must** go through authorized backend domain services (`apps/api`).
4. **Shared Contract-First Design:** All API DTOs, enums, and tool input/output schemas must live in `@lifeos/shared` using Zod (`z.infer` for types). Never duplicate validation schemas across `web`, `mobile`, `api`, or `mcp-server`.
5. **Follow Separation of Concerns:** Transport (`routes`/`controllers`), business rules (`services`), persistence (`Prisma`), UI rendering (`components`), and AI orchestration (`packages/ai`) must remain cleanly separated.
6. **No Unnecessary Dependencies:** Do not add packages without clear architectural justification and version compatibility verification across the monorepo.

---

## 5. Naming Conventions

- **Workspace Packages:** `@lifeos/<name>` (`@lifeos/web`, `@lifeos/mobile`, `@lifeos/api`, `@lifeos/mcp-server`, `@lifeos/shared`, `@lifeos/ai`, `@lifeos/config`).
- **Files & Folders:**
  - Backend & shared TypeScript files: `kebab-case` with role suffixes where helpful (e.g., `tasks.routes.ts`, `tasks.controller.ts`, `tasks.service.ts`, `tasks.schema.ts`).
  - React components: `PascalCase` component exports; follow `kebab-case` filenames in `apps/mobile` (consistent with Expo template) and `kebab-case` or `PascalCase` consistently within each app.
- **Code Identifiers:**
  - Types, Interfaces, Classes, Enums, React Components: `PascalCase`.
  - Zod Schemas: `PascalCase` + `Schema` suffix (e.g., `CreateTaskSchema`, `PaginationQuerySchema`).
  - Variables, functions, hooks (`use*`), methods: `camelCase`.
  - Constants / Enum values: `UPPER_SNAKE_CASE` (e.g., `TASK_STATUS`, `PENDING_APPROVAL`).
- **Database (Prisma & PostgreSQL):**
  - Prisma models: `PascalCase` singular (`UserProfile`, `CalendarEvent`, `AgentRun`).
  - PostgreSQL tables & columns: `snake_case` plural tables mapped via `@@map("...")` and `snake_case` columns mapped via `@map("...")`.
- **API Routes & MCP Tools:**
  - REST endpoints: plural `kebab-case` nouns (`/api/tasks`, `/api/calendar-events`, `/api/approval-requests/:id/approve`).
  - MCP tools: `domain.verb_noun` (`tasks.create`, `calendar.find_free_slots`, `notes.search`).

---

## 6. TypeScript Standards

- **Strict Mode Everywhere:** `"strict": true` and `"noUncheckedIndexedAccess": true` (from `@lifeos/config`) are mandatory.
- **Never use `any` unnecessarily:** Use `unknown` for untrusted/external data and narrow with Zod or type guards. If an external library boundary forces an escape hatch, document why with an inline comment.
- **No silent type suppressions:** Never use `@ts-ignore` or `@ts-nocheck`. Avoid `as SomeType` assertions on unvalidated JSON—parse with Zod instead.
- **Explicit Public Contracts:** Exported functions, service methods, and API client helpers must have clear parameter and return types.
- **ESM & `NodeNext` Imports:** Backend and shared packages use `"type": "module"` and `NodeNext`; use `.js` extensions on relative TypeScript imports where required by `NodeNext`, and use `import type` for type-only imports.

---

## 7. React Coding Standards (`apps/web` & `apps/mobile`)

- **Reusable Components:** Build small, single-purpose, composable UI primitives aligned with [DESIGN_SYSTEM.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/design/DESIGN_SYSTEM.md) tokens—do not copy-paste complex JSX blocks across screens.
- **Keep Business Logic Out of Components:** Components handle presentation and local UI state only; place API calls, caching/optimistic updates (TanStack Query), and transformations in dedicated hooks/services.
- **Next.js (`apps/web`):**
  - Default to Server Components; add `"use client"` only when hooks, browser APIs, or interactive handlers are required.
  - Use `Tailwind CSS` semantic design tokens; support Light & Dark themes and keyboard accessibility (`aria-*`, `:focus-visible`, `⌘K`).
- **Expo (`apps/mobile`):**
  - Respect safe-area insets, minimum `44x44pt` touch targets, `expo-secure-store` for auth tokens, and `Platform` differences cleanly.
  - Ensure layouts degrade gracefully with OS dynamic font scaling and `AccessibilityInfo` reduced motion.
- **All States Required:** Every data-driven screen must implement Empty, Loading (skeletons), and Error (retryable) states.

---

## 8. Backend Coding Standards (`apps/api`)

- **Thin Controllers, Fat Services:**
  - `*.routes.ts` wires middleware (`requireAuth`, `validateRequest`) and paths.
  - `*.controller.ts` extracts `req.authContext`, validated `body`/`query`/`params`, calls the service, and formats HTTP responses. **Zero business logic or Prisma queries in controllers or routes.**
  - `*.service.ts` owns business rules, ownership checks, Prisma transactions, and domain error throwing.
- **Structured Logging Only:** Use the configured `pino` logger with `requestId` / `aiRunId` context. Never use `console.log` in production backend modules.
- **Timezone Safety:** Evaluate date-only logic (`Today`, habit streaks, working hours) using the user's IANA timezone, storing instant timestamps in UTC.

---

## 9. API Development Standards

- **Consistent URL & HTTP Semantics:** Use standard REST verbs (`GET`, `POST`, `PATCH`, `DELETE`) and accurate status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `429`, `500`, `503`).
- **Standard Error Envelope:** All errors must flow through centralized Express error middleware returning:
  ```json
  { "error": { "code": "...", "message": "...", "requestId": "...", "details": [] } }
  ```
- **Pagination & Bounds:** All collection endpoints (`tasks`, `notes`, `notifications`, `audit-logs`) must support bounded pagination (default `50`, max `100`).
- **Idempotency:** Critical execution endpoints (especially `ApprovalRequest` execution and notification scheduling) must enforce idempotency keys.
- **Security Headers & CORS:** Keep `helmet` and strict allowlisted `CORS_ORIGINS` enabled.

---

## 10. Database and Prisma Rules

- **Schema Location:** `apps/api/prisma/schema.prisma` configured via `apps/api/prisma.config.ts` (Prisma 7+).
- **PostgreSQL Types:** Use `@db.Uuid`, `@db.Timestamptz(6)`, `@db.Date`, `@db.Char(10)` (`localDate`), and `@db.JsonB` per [DATABASE_SCHEMA.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/DATABASE_SCHEMA.md).
- **Transactions:** Wrap multi-entity state changes (user provisioning, project + owner `ProjectMember` creation, AI approval execution + `AuditLog`, project deletion) in `prisma.$transaction(...)`.
- **Soft Deletion:** Filter soft-deleted entities (`where: { deletedAt: null }`) consistently on `UserProfile`, `Task`, `Project`, `Goal`, `Habit`, `CalendarEvent`, `Note`, and `Conversation`.
- **Migration Discipline:** Never edit already-applied migrations or run destructive database resets (`prisma migrate reset` / `DROP`) without explicit user authorization. Always run `pnpm db:validate` and `pnpm db:generate` after schema edits.

---

## 11. Validation Requirements

- **Validate Every External Input:**
  - HTTP request `body`, `query`, and `params` via Zod middleware using schemas from `@lifeos/shared`.
  - Startup environment variables via a Zod `envSchema` (fail fast on missing secrets/URLs).
  - AI/Gemini structured outputs and MCP tool call arguments via Zod before invoking any domain service.
- **Reject Early:** Return `400 Bad Request` (`VALIDATION_ERROR`) with field-level issues; never rely on TypeScript types alone at runtime.

---

## 12. Authentication and Authorization Rules

- **Never Bypass Authentication:** Never disable `requireAuth`, hardcode demo users, or add unauthenticated backdoors in `/api/*` for convenience.
- **Clerk as Identity Authority:** Verify Clerk JWTs on every protected API request; store mobile session tokens exclusively in `expo-secure-store`.
- **Derive `userId` Server-Side:** Extract internal `userId` strictly from the verified Clerk session (`req.authContext.userId`). **Never** trust `userId` from request bodies, headers, or query parameters.
- **Enforce Ownership Everywhere:** Every service read, update, link, and delete query must scope `where: { userId }` (or verified `ProjectMember` role for shared projects) to prevent IDOR vulnerabilities.

---

## 13. AI and Agent Development Rules

- **7 Logical Agents (`packages/ai`):** Keep `ORCHESTRATOR`, `TASK`, `PLANNING`, `GOAL`, `CALENDAR`, `KNOWLEDGE`, and `REVIEW` logically separated with least-privilege tool allowlists and clear handoff rules via the Orchestrator.
- **Backend-Only Gemini Calls:** Only `apps/api` / `packages/ai` may call the Google Gemini API; never expose `GEMINI_API_KEY` or instantiate Gemini clients in `apps/web` or `apps/mobile`.
- **Never Trust AI-Generated Tool Arguments:** Validate all Gemini tool calls with strict Zod schemas, strip/ignore any model-supplied `userId`, and inject server-side `MCPExecutionContext` (`userId`, `userTimezone`, `requestId`, `approvedPlanId`).
- **Human Approval Gate:**
  - `Tier 0` (Read): Auto-executed within `ctx.userId`.
  - `Tier 1` (Additive Write) & `Tier 2` (Destructive / Reschedule / Bulk): Must create an `ApprovalRequest` (`PENDING`, 15-min TTL, idempotency key) and execute **only** after explicit user approval.
- **Prompt Injection Defense & Bounds:** Wrap retrieved user notes/descriptions in untrusted data delimiters, enforce max agent hops/timeouts, and persist `AgentRun`, `AgentExecution`, `ToolCall`, and `AuditLog` records for every execution.
- **Graceful Degradation:** Core CRUD modules must continue working if Gemini is unavailable.

---

## 14. Security Requirements

- **Never Expose Secrets:** Never commit `.env`, API keys, Clerk secret keys, or database URLs. Keep `.env.example` placeholder-only.
- **Log Redaction:** Never log JWTs, cookies, `GEMINI_API_KEY`, `DATABASE_URL`, or raw user note contents in production logs.
- **Protect Sensitive Storage:** Encrypt `IntegrationConnection` OAuth tokens at the application layer; verify Svix signatures on Clerk webhooks; sanitize Markdown rendering against XSS (`javascript:` URLs, raw HTML).
- **Rate Limiting:** Apply rate limiting on auth-sensitive, data-export, and AI endpoints.

---

## 15. Testing Requirements

- **Write Tests for Critical Business Logic:**
  - Zod schema validation boundaries (`packages/shared`).
  - Habit streak calculation, `localDate` timezone/DST boundaries, and calendar overlap/free-slot math.
  - Multi-tenant isolation (`IDOR` negative tests ensuring User A cannot read/mutate/link User B's records).
  - `ApprovalRequest` state transitions, expiry, idempotency, and rejection of unapproved mutating MCP tool calls.
- **Test Strategy:** Use mocked Gemini adapters for deterministic agent/unit tests and a dedicated test PostgreSQL database for Prisma service integration tests.
- **Never Relax Assertions:** Fix bugs in code rather than weakening or skipping failing tests.

---

## 16. Error Handling Standards

- **Centralized Error Taxonomy:** Throw typed `AppError` subclasses (`ValidationError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `RateLimitError`, `ExternalServiceError`) from services; handle translation in one Express error middleware.
- **Prisma Error Mapping:** Translate `P2002` -> `409 Conflict` and `P2025` -> `404 Not Found` cleanly without leaking raw SQL or stack traces to clients.
- **External AI Failures:** Catch Gemini timeouts/429s cleanly, mark `AgentRun` as `FAILED` with error code, and return `503 AI_UNAVAILABLE` (`retryable: true`) without leaving partial uncommitted mutations.

---

## 17. Git and Version Control Practices

- **Windows 11 PowerShell Compatibility:** Write workspace scripts using Node/cross-platform commands (e.g., `node -e "require('fs').rmSync(...)"`) rather than POSIX-only `rm -rf` or `&&` assumptions in docs/scripts.
- **Conventional Commits:** Use clear prefixes (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`).
- **Mandatory Pre-Completion Checklist:** Before considering any engineering task complete, you **must** run and verify:
  1. `pnpm typecheck`
  2. `pnpm lint`
  3. `pnpm format:check`
  4. `pnpm build` (and `pnpm db:validate` / `pnpm db:generate` if Prisma changed)
  5. Relevant test suites (once implemented)
  6. `git status` and `git diff` to verify only intended files changed and zero secrets or debug leftovers exist.
