# LifeOS — AI-Powered Personal Operating System

LifeOS is an industry-grade personal operating system unifying daily execution (**Tasks**, **Projects**, **Calendar**), long-term direction (**Goals**, **Habits**), personal knowledge (**Notes + RAG**), feedback (**Notifications**, **Productivity Analytics**), and safe multi-agent AI orchestration across **Web**, **Mobile**, **Backend API**, and **Model Context Protocol (MCP)**.

---

## 1. Key Capabilities

- **Multi-Domain Productivity:** Tasks (subtasks, filters, bulk updates), Projects (milestones, health indicators), Calendar (conflict detection & working-hours free-slot finder), Goals (boolean/numeric/project-rollup check-ins), Habits (timezone-safe streak engine), Markdown Notes, Notifications, and Productivity Analytics.
- **Multi-Agent AI Assistant (`@lifeos/ai`):** Coordinates 7 logical specialists (`ORCHESTRATOR`, `TASK`, `PLANNING`, `GOAL`, `CALENDAR`, `KNOWLEDGE`, `REVIEW`) over Google Gemini (`@google/genai`) with deterministic conflict resolution, RAG over personal notes, and privacy-safe execution tracing.
- **Human-in-the-Loop Safety:** Read operations (`TIER_0_READ`) execute cleanly within authenticated scope; mutating and destructive actions (`TIER_1_WRITE`, `TIER_2_DESTRUCTIVE`) stage explicit `ApprovalRequest` proposals with idempotency keys and human confirmation before execution.
- **MCP Integration (`@lifeos/mcp-server`):** Dedicated STDIO & authenticated Streamable HTTP server exposing read tools, capability resources, and planning prompts backed strictly by authorized API services.

---

## 2. Technology Stack

| Layer                    | Technology                                                                                            |
| :----------------------- | :---------------------------------------------------------------------------------------------------- |
| **Monorepo & Build**     | `pnpm` (`10.x`) + `Turborepo` (`2.x`) + TypeScript (`5.9+`, strict mode)                              |
| **Web Application**      | `Next.js` (`16.5.3`, App Router, Turbopack) + `Tailwind CSS` (`4.x`) + `TanStack Query` + `shadcn/ui` |
| **Mobile Application**   | `Expo` (`SDK 58`) + `React Native` (`0.88.2`) + `Expo Router` + `expo-secure-store`                   |
| **Backend API**          | `Node.js` (`>= 20.19`) + `Express` (`5.x`) modular monolith + `Pino` structured logging + OpenAPI 3.1 |
| **Database & ORM**       | `PostgreSQL` (`16+`, `pgvector` recommended) + `Prisma ORM` (`7.x`, `@prisma/adapter-pg`)             |
| **Authentication**       | `Clerk` (`@clerk/nextjs`, `@clerk/clerk-expo`, `@clerk/express`)                                      |
| **AI & Tool Protocol**   | `Google Gemini API` (`@google/genai`) + `@modelcontextprotocol/sdk`                                   |
| **Validation & Quality** | `Zod` (`4.x`) + `ESLint` (`10.x` flat config) + `Prettier` (`3.x`) + `Vitest` + `Supertest`           |

---

## 3. Repository Architecture

```text
LifeOS-AI-Powered-Personal-Operating-System/
├── apps/
│   ├── web/              # @lifeos/web — Next.js App Router web application (Vercel)
│   ├── mobile/           # @lifeos/mobile — Expo React Native mobile app (Expo EAS)
│   ├── api/              # @lifeos/api — Express modular monolith, Prisma schema & Docker image
│   └── mcp-server/       # @lifeos/mcp-server — Standalone STDIO/HTTP MCP server & Docker image
├── packages/
│   ├── shared/           # @lifeos/shared — Contract-first Zod schemas, DTOs, observability schemas
│   ├── ai/               # @lifeos/ai — Gemini adapter, 7 agents, RAG chunker, tracer & eval scorers
│   └── config/           # @lifeos/config — Shared TypeScript, ESLint, and Prettier presets
└── docs/
    ├── product/          # PRD, Features, User Stories, Acceptance Criteria, Roadmap
    ├── architecture/     # System, AI, Database Schema, Security & Audit Report
    ├── ai/               # AI Evaluation Framework, Observability & Measured Results
    ├── design/           # Design Tokens, Web/Mobile Screen Specs & User Flows
    └── operations/       # Production Deployment Guide, Migrations, Runbook & Troubleshooting
```

**Core Architectural Boundaries:**

- `apps/api` follows a strict modular monolith (`routes -> controllers -> services -> repositories -> Prisma`).
- `packages/ai`, `apps/mcp-server`, `apps/web`, and `apps/mobile` **never** import `@prisma/client` or execute raw SQL; all data mutations pass through authenticated backend services with user ownership scoping.

---

## 4. Local Setup Instructions (Windows 11 / PowerShell)

### Prerequisites

- **Node.js** `>= 20.19.0` (Node 22 LTS recommended)
- **pnpm** `>= 10.0.0` (`corepack enable`)
- **Docker Desktop** (for local PostgreSQL 16)

### Setup Steps

```powershell
# 1. Install workspace dependencies
pnpm install

# 2. Copy development environment template and add your Clerk + Gemini keys
Copy-Item .env.example .env

# 3. Start PostgreSQL 16 locally
docker compose up -d

# 4. Generate Prisma Client, apply migrations, and optionally seed sample data
pnpm db:generate
pnpm db:migrate
pnpm db:seed

# 5. Start all development apps (or run selectively below)
pnpm dev
```

---

## 5. Environment Variables

Development defaults are documented in [.env.example](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/.env.example) and production settings in [.env.production.example](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/.env.production.example).

| Variable                                                                    | Scope    | Description                                                                                       |
| :-------------------------------------------------------------------------- | :------- | :------------------------------------------------------------------------------------------------ |
| `NODE_ENV`, `PORT`, `LOG_LEVEL`, `TRUST_PROXY`                              | API      | Server mode (`development`/`production`), HTTP port (`4000`), Pino level, reverse proxy hop count |
| `CORS_ORIGINS`                                                              | API      | Comma-separated allowlisted HTTPS browser origins (wildcard `*` rejected in production)           |
| `DATABASE_URL`, `DB_POOL_MAX`, `DB_IDLE_TIMEOUT_MS`                         | API      | PostgreSQL 16 connection string & `pg.Pool` bounds                                                |
| `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET` | API      | Clerk JWT verification & Svix webhook signing verification                                        |
| `GEMINI_API_KEY`, `GEMINI_MODEL_FAST`, `GEMINI_MODEL_REASONING`             | API Only | Google Gemini credentials & tier mapping (`gemini-2.5-flash` / `gemini-2.5-pro`)                  |
| `RATE_LIMIT_*`, `AI_RATE_LIMIT_*`                                           | API      | Global (`120/min`) and per-user AI/sensitive route (`20/min`) throttles                           |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`                  | Web      | Public client API base URL & Clerk publishable key                                                |
| `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`                  | Mobile   | Public mobile API endpoint & Clerk Expo publishable key                                           |
| `MCP_TRANSPORT`, `MCP_HTTP_HOST`, `MCP_HTTP_PORT`, `MCP_ALLOWED_ORIGINS`    | MCP      | `stdio` or authenticated `http` transport configuration                                           |

---

## 6. Development Commands

```powershell
pnpm dev                 # Start all workspace dev processes via Turborepo
pnpm dev:api             # Start Express API (http://localhost:4000, Swagger at /api/v1/docs in dev)
pnpm dev:web             # Start Next.js web app (http://localhost:3000)
pnpm dev:mobile          # Start Expo React Native dev server
pnpm dev:mcp             # Start MCP server (stdio/http per MCP_TRANSPORT)

pnpm format              # Format repository with Prettier
pnpm format:check        # Verify formatting without modifying files
pnpm typecheck           # Strict TypeScript check across all 7 workspace packages
pnpm lint                # ESLint flat config verification across all workspaces
pnpm db:validate         # Validate apps/api/prisma/schema.prisma
pnpm db:generate         # Regenerate Prisma Client
```

---

## 7. Testing & AI Evaluation Instructions

```powershell
# Run all workspace test suites (Vitest + Supertest + React Testing Library)
pnpm test

# Run full production pre-flight verification (format:check, typecheck, lint, build, db:validate, test)
pnpm verify:prod

# Run the standalone 19-case AI evaluation & log-privacy audit benchmark
pnpm --filter @lifeos/api exec tsx src/modules/ai/evaluation/run-eval.ts
```

- Database constraint integration tests require a reachable PostgreSQL instance (`apps/api/src/__tests__/database-constraints.test.ts` skips its live-DB case automatically if PostgreSQL is offline).
- Full audit & benchmark findings are documented in [SECURITY_AND_TESTING_AUDIT.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SECURITY_AND_TESTING_AUDIT.md) and [EVALUATION_RESULTS.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/ai/EVALUATION_RESULTS.md).

---

## 8. Production Deployment

- **Recommended Platforms:**
  - **Web:** Vercel (`@lifeos/web`)
  - **Backend API:** Docker container ([apps/api/Dockerfile](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/Dockerfile)) on Render, Railway, Fly.io, or Cloud Run
  - **Database:** Managed PostgreSQL 16+ (`Neon` / `Supabase` / `RDS`) with SSL & PITR backups
  - **Mobile:** Expo EAS Build & Submit ([eas.json](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/mobile/eas.json))
  - **MCP Server:** STDIO for local IDEs or containerized HTTPS ([apps/mcp-server/Dockerfile](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/mcp-server/Dockerfile)) behind private ingress

See the full operational documentation before deploying:

- [Deployment Guide](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/operations/DEPLOYMENT_GUIDE.md)
- [Database Migrations](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/operations/DATABASE_MIGRATIONS.md)
- [Operational Runbook](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/operations/OPERATIONAL_RUNBOOK.md)
- [Troubleshooting Guide](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/operations/TROUBLESHOOTING.md)
- [Production Env Template](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/.env.production.example)
