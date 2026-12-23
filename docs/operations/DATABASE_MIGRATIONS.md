# LifeOS Database Migrations & Connection Guide

LifeOS uses **PostgreSQL 16+** with **Prisma 7** configured via [prisma.config.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/prisma.config.ts) and the `@prisma/adapter-pg` connection pool in [prisma.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/config/prisma.ts).

---

## 1. Connection Pool Configuration

Runtime pool tuning environment variables (validated on startup):

| Variable                   | Default                  | Purpose                                                                     |
| :------------------------- | :----------------------- | :-------------------------------------------------------------------------- |
| `DATABASE_URL`             | Required in `production` | PostgreSQL connection string (`?sslmode=require` recommended in production) |
| `DB_POOL_MAX`              | `10`                     | Maximum concurrent connections per API instance (`1–100`)                   |
| `DB_IDLE_TIMEOUT_MS`       | `30000`                  | Close idle pool clients after `30s`                                         |
| `DB_CONNECTION_TIMEOUT_MS` | `5000`                   | Fail fast after `5s` if DB cannot accept connections                        |

- **Managed Poolers (Neon / Supabase PgBouncer):** Ensure `(API replicas * DB_POOL_MAX)` stays safely below PostgreSQL `max_connections` (reserve at least 20% headroom for migrations, backups, and admin sessions).
- **Graceful Drain:** On `SIGINT` / `SIGTERM`, [index.ts](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/apps/api/src/index.ts) closes HTTP keep-alives and calls `disconnectPrisma()` (draining `prisma.$disconnect()` and `pool.end()` within a `10s` deadline).

---

## 2. Production Migration Rules (Mandatory)

- **NEVER** run `prisma migrate reset`, `prisma migrate dev`, or `prisma db push --force-reset` against staging or production databases.
- **NEVER** edit already-applied SQL migration files under `apps/api/prisma/migrations/`.
- **ALWAYS** apply migrations strictly via `prisma migrate deploy` (`pnpm db:migrate:deploy`) during a pre-deploy CI/CD release step (never concurrently from multiple booting replicas).

---

## 3. Safe Production Migration Procedure

```powershell
# 1. Verify schema syntax & generate Prisma Client in CI/CD
pnpm db:validate
pnpm db:generate

# 2. Take an on-demand pre-migration logical backup (plus verify managed PITR snapshot)
pg_dump --format=custom --no-owner --no-privileges --dbname="$env:DATABASE_URL" --file="lifeos-pre-migrate-$(Get-Date -Format 'yyyyMMdd-HHmmss').dump"

# 3. Check current migration state before applying
pnpm --filter @lifeos/api db:migrate:status

# 4. Apply pending migrations idempotently
pnpm db:migrate:deploy

# 5. Re-verify migration status and API readiness
pnpm --filter @lifeos/api db:migrate:status
Invoke-RestMethod -Uri "https://api.lifeos.example.com/api/v1/ready"
```

---

## 4. Expand / Contract Strategy for Zero-Downtime Rollouts

Because rolling deploys briefly run old and new `@lifeos/api` containers simultaneously:

1. **Adding columns/tables:** Always add nullable columns or columns with safe defaults first (`expand`), deploy new application code, backfill if needed, and enforce `NOT NULL` in a later release.
2. **Removing columns/renaming fields:** Deploy code that stops reading/writing the old column first; drop the column only in a subsequent release (`contract`).
3. **Large Indexes:** Use `CREATE INDEX CONCURRENTLY` inside a manual migration marked non-transactional if table sizes grow large enough to cause write lock contention.

---

## 5. Rollback Procedure for Failed Migrations

1. Halt automated API deployment before shifting traffic.
2. Inspect failed migration row in `_prisma_migrations`:
   ```powershell
   pnpm --filter @lifeos/api exec prisma migrate resolve --rolled-back "<MIGRATION_FOLDER_NAME>"
   ```
3. Restore schema/data from the pre-migration `pg_dump` snapshot or cloud PITR checkpoint if partial DDL altered data destructively.
4. Fix the forward SQL migration locally, test against a clean disposable DB (`apps/api/src/__tests__/database-constraints.test.ts`), and re-run deployment.
