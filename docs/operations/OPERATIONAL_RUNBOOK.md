# LifeOS Production Operational Runbook

Day-2 operations guide covering health checks, structured privacy-safe logging, AI cost & latency monitoring, error reporting, backup verification, secret rotation, and incident response.

---

## 1. Health & Readiness Probes

Configure container orchestrators and uptime monitors against these endpoints:

| Endpoint                 | Purpose                         | Expected `200` Response                                  | Degraded Behavior                     | Auth Required                      |
| :----------------------- | :------------------------------ | :------------------------------------------------------- | :------------------------------------ | :--------------------------------- |
| `GET /health`            | Process liveness probe          | `{ data: { status: "ok", service: "LifeOS-api" } }`      | Process unreachable / `5xx`           | No (exempt from global rate limit) |
| `GET /api/v1/ready`      | Database connectivity readiness | `{ data: { status: "ok", checks: { database: "up" } } }` | Returns `503` with `database: "down"` | No                                 |
| `GET /health` (MCP HTTP) | Remote MCP process health       | `{ status: "ok", service: "lifeos-mcp-server" }`         | Process unreachable                   | No                                 |

- Route traffic only when `/api/v1/ready` returns `200`. Restart containers automatically if `/health` fails 3 consecutive checks (`30s` interval).

---

## 2. Privacy-Safe Logging & Monitoring

LifeOS uses **Pino structured JSON logging** ([logger.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/config/logger.ts)) plus **AI Execution Tracing** ([execution-tracer.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/packages/ai/src/observability/execution-tracer.ts)):

- **Correlation Keys:** Every request carries an `x-request-id` (validated strictly against `/^[a-zA-Z0-9._-]{1,64}$/` in [request-logger.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/middleware/request-logger.ts)) and AI runs emit `traceId`, `aiRunId`, and pseudonymous `actorHash` (`usr_<sha256_16>`).
- **Zero-PII Guarantees:** `LOGGER_REDACT_PATHS` strips `authorization`, `cookie`, `userId`, `clerkUserId`, `email`, `prompt`, `content`, `contentMarkdown`, `noteContent`, `geminiApiKey`, and `clerkSecretKey`.
- **Key Alert Thresholds to Configure in Log/Metrics Sink:**
  - HTTP `5xx` rate `> 1%` over 5 minutes
  - `/api/v1/ready` returning `503` (`database: "down"`)
  - AI `event: "ai.chat.failed"` / `"ai.orchestration.completed"` with `status: "ERROR"` or `errorCode: "AI_RATE_LIMITED"` spike
  - Sudden surge in `429` `RATE_LIMITED` responses (check reverse-proxy `TRUST_PROXY` setting immediately if all users throttle simultaneously)
  - Elevated `db.pool.error` logs or DB connection timeout (`P1001` / `5000ms`)

---

## 3. Error Reporting

All API exceptions pass through [error-handler.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/middleware/error-handler.ts):

- Returns `{ error: { code, message, requestId, details } }` with zero raw SQL errors or stack traces exposed to clients.
- `process.on("unhandledRejection")` and `process.on("uncaughtException")` log structured fatal events via Pino ([index.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/index.ts)). Connect container stdout/stderr JSON logs to Datadog, Better Stack, Grafana Loki, or Cloud Logging, optionally supplemented by Sentry error alerting (scrubbing PII fields consistently).

---

## 4. Backup & Disaster Recovery Strategy

| Asset                           | Backup Cadence                                             | Retention                            | RPO / RTO Target                 |
| :------------------------------ | :--------------------------------------------------------- | :----------------------------------- | :------------------------------- |
| **PostgreSQL 16 (`lifeos`)**    | Continuous WAL archiving (PITR) + automated daily snapshot | `14–30` days snapshots + PITR window | RPO `<= 5 min` / RTO `<= 30 min` |
| **Pre-Migration Snapshots**     | Manual `pg_dump` before every production DDL rollout       | Keep at least 7 releases             | Immediate rollback               |
| **Git Repository & Migrations** | Immutable source + Drizzle/Prisma SQL history              | Indefinite                           | Instant code rebuild             |

**Monthly Restore Drill:** Restore the latest snapshot into an isolated staging database and verify row counts, `prisma migrate status`, and `GET /api/v1/ready`.

---

## 5. Secrets Rotation Runbook

1. **Google Gemini API Key (`GEMINI_API_KEY`):** Create secondary key in Google AI Studio -> update API host secret manager -> rolling restart `@lifeos/api` -> revoke old key after 15 minutes.
2. **Clerk Secret / Webhook Secret:** Rotate `CLERK_WEBHOOK_SIGNING_SECRET` / `CLERK_SECRET_KEY` in Clerk Dashboard -> redeploy `@lifeos/api` immediately -> verify sign-in & webhook delivery logs.
3. **PostgreSQL Password:** Create new DB role/password or dual-credential user -> update `DATABASE_URL` in secret manager -> restart `@lifeos/api` -> revoke old DB role.
4. **Incident Compromise Response:** Immediately revoke compromised secret, invalidate active MCP Bearer tokens, inspect `AuditLog` and `AgentRun` tables + Pino `actorHash` logs for anomalous `requestId` traces.
