# LifeOS Production Deployment Guide

This guide defines the recommended production deployment topology, platform choices, build pipeline, secrets management, CORS/rate-limit rules, and verified production build checks for **LifeOS**.

---

## 1. Recommended Production Architecture

```mermaid
flowchart TB
  subgraph Clients
    WEB_U["Web Browser"]
    MOB_U["iOS / Android App (Expo SDK 58)"]
    MCP_C["Approved AI Client (Claude / IDE / Remote MCP)"]
  end

  subgraph Edge & Identity
    VERCEL["Vercel Edge + Next.js 16.5.3 (@lifeos/web)"]
    CLERK["Clerk Auth (JWTs + Webhooks)"]
    EAS["Expo EAS Build & Push Service"]
  end

  subgraph Backend Tier
    API["Containerized Express 5 API (@lifeos/api)\nRailway / Render / Fly.io / Cloud Run\nNode 22 + Helmet + CORS + Pino"]
    MCP["Authenticated MCP HTTP Server (@lifeos/mcp-server)\nPrivate Subnet / Containerized Ingress"]
    REDIS["Redis (Shared Rate Limit & Trace Cache when replicas > 1)"]
  end

  subgraph Data & AI Services
    PG["Managed PostgreSQL 16+ with pgvector\nNeon / Supabase / AWS RDS (SSL + PITR Backups)"]
    GEMINI["Google Gemini API (Backend Only)\ngemini-2.5-flash / gemini-2.5-pro / embedding-001"]
  end

  WEB_U --> VERCEL
  WEB_U --> CLERK
  VERCEL --> API
  MOB_U --> CLERK
  MOB_U --> API
  MCP_C --> MCP
  MCP --> API
  API --> CLERK
  API --> PG
  API --> GEMINI
  API -. "Optional multi-replica store" .-> REDIS
  EAS -. "OTA / Store binaries & push tokens" .-> MOB_U
```

### Platform Selection & Compatibility Matrix

| Component        | Package              | Runtime / Framework                                              | Recommended Platform                                      | Compatibility Notes                                                                                                                                                                                                                                                                                      |
| :--------------- | :------------------- | :--------------------------------------------------------------- | :-------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Web Frontend** | `@lifeos/web`        | `Next.js 16.5.3` + Turbopack + `@clerk/nextjs` `^7.15`           | **Vercel**                                                | Native Next.js 16 App Router + SSR Middleware support; auto-transpiles `@lifeos/shared`.                                                                                                                                                                                                                 |
| **Backend API**  | `@lifeos/api`        | `Node >= 20.19` (`node:22-alpine`), Express `5.3`, Prisma `7.10` | **Render / Railway / Fly.io / Cloud Run** (Docker)        | Persistent Node runtime supports SSE streaming (`/api/v1/ai/chat`), graceful `SIGTERM` shutdown (`10s` drain), and `/health` / `/api/v1/ready` probes. Build via [apps/api/Dockerfile](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/Dockerfile). |
| **Database**     | PostgreSQL           | PostgreSQL `16+` + `pgvector` extension                          | **Neon / Supabase / AWS RDS**                             | Requires `sslmode=require`, Prisma driver adapter `@prisma/adapter-pg`, and automated PITR backups.                                                                                                                                                                                                      |
| **Mobile App**   | `@lifeos/mobile`     | `Expo SDK 58`, React Native `0.88.2`, Expo Router                | **Expo EAS Build & EAS Submit**                           | Uses [eas.json](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/mobile/eas.json) (`development`, `preview`, `production`), `app.lifeos.mobile`, and `expo-secure-store`.                                                                                |
| **MCP Server**   | `@lifeos/mcp-server` | `@modelcontextprotocol/sdk` `^1.32.3`                            | **STDIO** (local) or **Private HTTPS Container** (`http`) | Build remote image via [apps/mcp-server/Dockerfile](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/mcp-server/Dockerfile); keep behind TLS ingress with explicit `MCP_ALLOWED_ORIGINS` and per-user Bearer tokens.                                     |

---

## 2. Environment Variables & Secrets Management

Use [.env.production.example](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/.env.production.example) as the canonical placeholder reference. **Never commit real `.env` or `.env.production` files.**

- **API Secrets (`@lifeos/api`):**
  - Store `DATABASE_URL`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET`, and `GEMINI_API_KEY` exclusively in your platform's encrypted secret manager.
  - Startup validation in [env.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/config/env.ts) fails fast in `NODE_ENV=production` if `DATABASE_URL` or `CLERK_SECRET_KEY` is missing, or if `CORS_ORIGINS` includes wildcard `*`.
  - When `NODE_ENV=production`, Swagger UI (`/api/v1/docs`) and `/api/v1/openapi.json` are automatically disabled (`404`).
- **Web Public Variables (`@lifeos/web`):**
  - Only `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` may be configured in Vercel; **never** define `GEMINI_API_KEY` or `CLERK_SECRET_KEY` in the web project.
- **Mobile Variables (`@lifeos/mobile`):**
  - Configure `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` via EAS Environment Variables (`eas env:create`). Session tokens remain strictly inside OS keychain/keystore via `expo-secure-store`.

---

## 3. CORS, Reverse Proxy & Rate Limiting

- **Reverse Proxy (`TRUST_PROXY`):** Express sets `app.set("trust proxy", env.trustProxy)` (default `1` hop). Match `TRUST_PROXY` to the exact number of reverse proxies in front of the API (e.g., `1` for Render/Railway/ALB, `2` if Cloudflare CDN sits in front of a load balancer) so `express-rate-limit` reads true client IPs accurately.
- **CORS (`CORS_ORIGINS`):** Comma-separated exact HTTPS origins (for example `https://app.lifeos.example.com`). Requests with no `Origin` header (mobile native clients and health probes) are permitted, while disallowed browser `Origin` headers receive `403 Forbidden`.
- **Rate Limits:**
  - General API routes: `RATE_LIMIT_WINDOW_MS=60000`, `RATE_LIMIT_MAX_REQUESTS=120` (`/health` exempted).
  - AI endpoints (`/ai/chat`, `/ai/orchestrate`, `/ai/approvals/:id/decision`, `/ai/runs/:id/cancel`, `/ai/context/preview`, `/ai/notes/reindex`): per-user limit `AI_RATE_LIMIT_MAX_REQUESTS=20/min`.
  - Sensitive user endpoints (`GET /users/me/export`, `DELETE /users/me`): capped at `min(AI_RATE_LIMIT_MAX_REQUESTS, 10)/min`.
  - **Scaling Caveat:** Replace the default in-memory `express-rate-limit` store with a shared Redis store (`rate-limit-redis`) before running more than 1 API replica.

---

## 4. Production Build & Container Commands

### Monorepo Verification & Builds

```powershell
# Full pre-deploy gate (runs format check, typecheck, lint, builds, Prisma validate, and tests)
pnpm verify:prod

# Individual production builds
pnpm build:api
pnpm build:web
pnpm build:mcp
```

### Container Builds (Run from Repository Root)

```powershell
# Backend API image
docker build -f apps/api/Dockerfile -t lifeos-api:latest .

# Optional Remote MCP HTTP image
docker build -f apps/mcp-server/Dockerfile -t lifeos-mcp:latest .
```

### Mobile Production Builds (Expo EAS)

```powershell
Set-Location apps/mobile

# Build Android App Bundle (.aab) and iOS Archive (.ipa) using eas.json "production" profile
npx eas-cli build --platform all --profile production

# Submit verified store builds
npx eas-cli submit --platform all --profile production
```

---

## 5. Pre-Deploy Deployment Sequence

1. Provision managed PostgreSQL 16+ (enable `pgvector`, SSL required, automated PITR backups).
2. Run Prisma migrations against production DB: `pnpm db:migrate:deploy` (see [DATABASE_MIGRATIONS.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/operations/DATABASE_MIGRATIONS.md)).
3. Deploy `@lifeos/api` container (`PORT=4000`, `NODE_ENV=production`) and verify `/health` (`200`) and `/api/v1/ready` (`200` with `database: "up"`).
4. Deploy `@lifeos/web` to Vercel pointing `NEXT_PUBLIC_API_URL` to the production API HTTPS domain.
5. Configure Clerk production JWT issuers, authorized redirect URLs, and webhook endpoint signing secret.
6. Optionally deploy `@lifeos/mcp-server` in `http` mode inside a private network/VPN ingress targeting the API base URL.
7. Run `eas build --profile production` for iOS and Android binaries after verifying staging API integration.

---

## 6. Observed Production Build Verification

Verified locally across the monorepo using `pnpm verify:prod`:

- `pnpm format:check`: **Passed** (`All matched files use Prettier code style!`)
- `pnpm typecheck`: **Passed** (`8 successful, 8 total` workspace tasks)
- `pnpm lint`: **Passed with 0 errors** (`1` unused-type warning in `security-audit-e2e.test.ts`; `3` React Hook Form `watch()` warnings in `@lifeos/web`)
- `pnpm build`: **Passed** (`5 successful, 5 total` — `@lifeos/shared`, `@lifeos/ai`, `@lifeos/mcp-server`, `@lifeos/api`, and `Next.js 16.5.3 (Turbopack)` web bundle compiled all static/dynamic routes)
- `pnpm db:validate`: **Passed** (`prisma\schema.prisma` valid)
- `pnpm test`: **Passed** (`42/42` `@lifeos/ai`, `50 passed | 1 skipped` `@lifeos/api`, `26/26` `@lifeos/web`, `4/4` `@lifeos/mcp-server`, `9/9` `@lifeos/mobile`; live-DB test in `database-constraints.test.ts` skipped when PostgreSQL is offline)
