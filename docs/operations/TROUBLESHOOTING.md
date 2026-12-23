# LifeOS Production Troubleshooting Guide

Quick diagnostic runbook for common configuration, network, database, authentication, AI, mobile, and MCP issues.

---

## 1. API & Networking

### Symptoms: All users suddenly receive HTTP `429 RATE_LIMITED`

- **Root Cause:** `TRUST_PROXY` hop count does not match the production reverse proxy chain, causing `express-rate-limit` to see `127.0.0.1` for every user.
- **Resolution:** Set `TRUST_PROXY` cleanly (`1` behind a single ALB/Render/Railway proxy; `2` behind Cloudflare + ALB). Restart `@lifeos/api`.

### Symptoms: Browser requests fail CORS preflight (`403 Origin ... is not allowed by CORS`)

- **Root Cause:** Web URL (or Vercel preview domain) is missing from `CORS_ORIGINS`, or `CORS_ORIGINS` contains `*` (which fails production startup validation when `credentials: true`).
- **Resolution:** Add exact `https://...` origins comma-separated in `CORS_ORIGINS` and verify `NEXT_PUBLIC_API_URL` uses HTTPS matching the API domain.

---

## 2. Database & Prisma

### Symptoms: API fails startup or `/api/v1/ready` returns `503` (`database: "down"`)

- **Root Cause:** Wrong `DATABASE_URL`, missing `?sslmode=require`, firewall/VPC block, or exhausted `max_connections`.
- **Resolution:**
  1. Test connection externally: `pnpm --filter @lifeos/api db:migrate:status`.
  2. Check `DB_POOL_MAX` * API replicas against managed PostgreSQL limits.
  3. Inspect `db.pool.error` entries in API stderr logs.

### Symptoms: `prisma migrate deploy` fails with `P3009` (failed migration found)

- **Resolution:** Check `_prisma_migrations` table, revert partial manual DDL if needed, mark rolled-back cleanly (`prisma migrate resolve --rolled-back "<name>"`), fix SQL script, and re-run `pnpm db:migrate:deploy`. **Never** run `prisma migrate reset` in production.

---

## 3. Authentication (Clerk)

### Symptoms: Valid logged-in users receive `401 UNAUTHORIZED`

- **Root Cause:** Mismatched Clerk instance (`sk_live_` on API vs `pk_test_` on Web/Mobile), clock skew on container host, or expired Clerk session.
- **Resolution:** Verify API `CLERK_SECRET_KEY`, Web `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, and Mobile `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` belong to the exact same Clerk production application.

---

## 4. Google Gemini AI & Multi-Agent Orchestrator

### Symptoms: `/api/v1/ai/chat` returns `503 AI_UNAVAILABLE` or `429 RATE_LIMITED`

- **Root Cause:** Missing/revoked `GEMINI_API_KEY`, upstream Gemini quota exhaustion, or network timeout (`GEMINI_TIMEOUT_MS=25000`).
- **Resolution:**
  1. Confirm core non-AI CRUD routes (`/api/v1/tasks`, `/projects`, `/calendar-events`, etc.) stay healthy (graceful degradation check).
  2. Check `ai.chat.failed` Pino log lines (`errorCode`, `aiRunId`, `traceId`) to distinguish `AI_NOT_CONFIGURED`, `AI_RATE_LIMITED`, and `AI_TIMEOUT`.
  3. Verify `GEMINI_API_KEY` quota in Google AI Studio and increase `GEMINI_TIMEOUT_MS` cautiously if reasoning prompts take longer.

### Symptoms: AI proposes actions cleanly, but approval execution returns `PARTIALLY_FAILED` or `409 Conflict`

- **Resolution:** Inspect `ApprovalRequest` via `GET /api/v1/ai/approvals/:approvalId` and trace via `GET /api/v1/ai/runs/:runId/trace`. `409` indicates duplicate concurrent approval click or idempotency replay protection; `PARTIALLY_FAILED` preserves per-action error messages without partial silent corruption.

---

## 5. Web (`@lifeos/web`) & Mobile (`@lifeos/mobile`)

### Symptoms: `next build` fails on missing `NEXT_PUBLIC_*` environment variables

- **Resolution:** Ensure `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` are defined in Vercel for the target build environment (`Production` and `Preview`).

### Symptoms: Expo production build fails signing or crashes on startup

- **Resolution:** Run `npx eas-cli build:inspect` / check EAS credentials (`eas credentials`), ensure `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` exist in EAS secrets for `--profile production`, and verify `apps/mobile/app.json` bundle IDs match App Store Connect / Play Console (`app.lifeos.mobile`).

---

## 6. MCP Server (`@lifeos/mcp-server`)

### Symptoms: Remote MCP client gets `401 Unauthorized` or `403 Forbidden (Origin)`

- **Resolution:** Ensure client sends `Authorization: Bearer <user-jwt>` matching the API's Clerk tenant, and request's `Origin` header is listed in `MCP_ALLOWED_ORIGINS`. Verify `GET /health` responds `200` on `MCP_HTTP_PORT`.
