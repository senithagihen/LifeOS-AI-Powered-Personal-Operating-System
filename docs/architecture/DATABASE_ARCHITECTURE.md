# LifeOS — Database Architecture

**Document Version:** 1.0.0  
**Status:** Draft Technical Architecture (Pre-Implementation)  
**Engine & ORM:** `PostgreSQL 16+` + `Prisma ORM` (`packages/db`)

---

## 1. Core Database Design Principles

1. **Single Source of Truth in `packages/db`:** Only `apps/api` domain services import `PrismaClient` from `@lifeos/db`. AI agents and MCP tools never touch Prisma directly.
2. **Strict Tenant Ownership (`userId`):** Every user-owned table carries a non-null `userId` foreign key referencing `User.id` with indexed scoping and `ON DELETE CASCADE` to support clean account erasure.
3. **Timezone-Safe Temporal Modeling:**
   - All exact timestamps (`createdAt`, `updatedAt`, `startAt`, `endAt`, `dueAt`, `completedAt`) are stored in **UTC** (`TIMESTAMPTZ`).
   - Calendar-day-anchored records (`HabitLog.localDate`, `GoalCheckIn.localDate`) store an explicit ISO date string (`CHAR(10)` `YYYY-MM-DD`) evaluated in the user's IANA timezone so streaks never shift across midnight or travel.
4. **Transactional Consistency:** Multi-entity mutations (e.g., executing an approved `AIActionPlan`, deleting a Project with task disposition, updating a HabitLog + recalculating streak) run inside `prisma.$transaction`.
5. **Soft Delete vs. Hard Delete:**
   - `Note` supports `deletedAt` (30-day Trash recovery before worker purge).
   - Account deletion executes a hard cascading delete across all user tables.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Task : owns
    User ||--o{ Project : owns
    User ||--o{ CalendarBlock : owns
    User ||--o{ Goal : owns
    User ||--o{ Habit : owns
    User ||--o{ Note : owns
    User ||--o{ Notification : receives
    User ||--o{ NotificationPreference : configures
    User ||--o{ PushDevice : registers
    User ||--o{ AIConversation : starts
    User ||--o{ AIActionPlan : approves
    User ||--o{ AIActionLog : audits

    Goal ||--o{ Project : aligns
    Goal ||--o{ Habit : reinforces
    Goal ||--o{ GoalCheckIn : tracks

    Project ||--o{ ProjectMilestone : contains
    Project ||--o{ Task : groups
    Project ||--o{ CalendarBlock : schedules

    Task ||--o{ Task : subtasks
    Task ||--o{ CalendarBlock : timeblocks

    Habit ||--o{ HabitLog : records
    Habit ||--o{ CalendarBlock : schedules

    Note ||--o{ NoteLink : links
    NoteLink }o--o| Task : references
    NoteLink }o--o| Project : references
    NoteLink }o--o| Goal : references

    AIConversation ||--o{ AIMessage : contains
    AIConversation ||--o{ AIActionPlan : proposes
    AIActionPlan ||--o{ AIActionLog : produces
```

---

## 3. Domain Data Model Specifications

### 3.1 Identity & Preferences

- **`User`**:
  - `id` (`UUID` PK), `clerkUserId` (`VARCHAR` UNIQUE, indexed), `email` (`VARCHAR` UNIQUE), `displayName`, `timezone` (`VARCHAR`, default `"UTC"`, validated IANA string), `weekStartsOn` (`SMALLINT`, `0` = Sun / `1` = Mon), `workHoursStart` (`CHAR(5)` e.g. `"09:00"`), `workHoursEnd` (`CHAR(5)` e.g. `"17:30"`), `focusAreas` (`TEXT[]`), `role` (`USER | PRO_USER | ADMIN`, default `USER`), `onboardingCompleted` (`BOOLEAN`), `createdAt`, `updatedAt`.

### 3.2 Tasks & Projects

- **`Project`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `goalId` (`UUID?` FK `ON DELETE SET NULL`), `title`, `description`, `status` (`PLANNING | ACTIVE | ON_HOLD | COMPLETED | ARCHIVED`), `targetStartDate` (`DATE?`), `targetEndDate` (`DATE?`), `colorHex`, `icon`, `archivedAt` (`TIMESTAMPTZ?`), `createdAt`, `updatedAt`.
- **`ProjectMilestone`**:
  - `id` (`UUID` PK), `projectId` (`UUID` FK `ON DELETE CASCADE`), `userId` (`UUID` FK), `title`, `dueDate` (`DATE?`), `isCompleted` (`BOOLEAN`), `sortOrder` (`INT`).
- **`Task`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `projectId` (`UUID?` FK `ON DELETE SET NULL`), `parentTaskId` (`UUID?` FK self-ref `ON DELETE CASCADE`), `title` (`VARCHAR(200)`), `description` (`TEXT?`), `status` (`TODO | IN_PROGRESS | DONE | CANCELLED`), `priority` (`LOW | MEDIUM | HIGH | URGENT`), `dueAt` (`TIMESTAMPTZ?`), `scheduledDate` (`DATE?`), `estimatedMinutes` (`INT?`), `completedAt` (`TIMESTAMPTZ?`), `tags` (`TEXT[]`), `sortOrder` (`INT`), `createdAt`, `updatedAt`.
  - _Rule:_ Enforced in service layer that if `parentTaskId != null`, the referenced parent task must itself have `parentTaskId == null` (1-level nesting in MVP).

### 3.3 Calendar & Scheduling

- **`CalendarBlock`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `title`, `description`, `startAt` (`TIMESTAMPTZ`), `endAt` (`TIMESTAMPTZ`), `isAllDay` (`BOOLEAN`), `blockType` (`FOCUS | MEETING | PERSONAL | HABIT | BREAK`), `status` (`SCHEDULED | COMPLETED | MISSED | CANCELLED`), `linkedTaskId` (`UUID?` FK `ON DELETE SET NULL`), `linkedProjectId` (`UUID?` FK `ON DELETE SET NULL`), `linkedHabitId` (`UUID?` FK `ON DELETE SET NULL`), `createdAt`, `updatedAt`.
  - _Check Constraint (SQL migration):_ `CHECK ("endAt" > "startAt")`.

### 3.4 Goals & Habits

- **`Goal`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `title`, `motivation`, `category` (`CAREER | HEALTH | LEARNING | FINANCE | PERSONAL`), `timeframe` (`QUARTERLY | ANNUAL | CUSTOM`), `targetDate` (`DATE?`), `metricType` (`BOOLEAN | NUMERIC | PROJECT_ROLLUP`), `startValue` (`DECIMAL?`), `targetValue` (`DECIMAL?`), `currentValue` (`DECIMAL?`), `unit` (`VARCHAR?`), `confidence` (`ON_TRACK | AT_RISK | OFF_TRACK`), `status` (`ACTIVE | ACHIEVED | ABANDONED`), `createdAt`, `updatedAt`.
- **`GoalCheckIn`**:
  - `id` (`UUID` PK), `goalId` (`UUID` FK `ON DELETE CASCADE`), `userId` (`UUID` FK), `confidence`, `note` (`TEXT`), `localDate` (`CHAR(10)`), `createdAt`.
- **`Habit`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `goalId` (`UUID?` FK `ON DELETE SET NULL`), `title`, `description`, `frequencyType` (`DAILY | SPECIFIC_DAYS | WEEKLY_COUNT`), `targetDaysOfWeek` (`INT[]`), `targetCountPerPeriod` (`INT`, default `1`), `unit` (`VARCHAR?`), `preferredWindow` (`MORNING | AFTERNOON | EVENING | ANYTIME`), `isArchived` (`BOOLEAN`), `createdAt`, `updatedAt`.
- **`HabitLog`**:
  - `id` (`UUID` PK), `habitId` (`UUID` FK `ON DELETE CASCADE`), `userId` (`UUID` FK), `localDate` (`CHAR(10)`), `completedCount` (`INT`), `isCompleted` (`BOOLEAN`), `note` (`TEXT?`), `loggedAt` (`TIMESTAMPTZ`).
  - _Unique Constraint:_ `UNIQUE ("habitId", "localDate")` for idempotent daily check-ins.

### 3.5 Notes & Knowledge Management

- **`Note`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `title`, `contentMarkdown` (`TEXT`), `folder` (`VARCHAR?`), `tags` (`TEXT[]`), `isPinned` (`BOOLEAN`), `isArchived` (`BOOLEAN`), `deletedAt` (`TIMESTAMPTZ?`), `searchVector` (`TSVECTOR` generated/maintained via SQL migration trigger), `createdAt`, `updatedAt`.
- **`NoteLink`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `noteId` (`UUID` FK `ON DELETE CASCADE`), `targetType` (`TASK | PROJECT | GOAL`), `taskId` (`UUID?` FK `ON DELETE CASCADE`), `projectId` (`UUID?` FK `ON DELETE CASCADE`), `goalId` (`UUID?` FK `ON DELETE CASCADE`), `createdAt`.
  - _Unique Constraints:_ Prevent duplicate links per `(noteId, taskId)`, `(noteId, projectId)`, `(noteId, goalId)`.

### 3.6 Notifications

- **`Notification`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `type` (`TASK_DUE | BLOCK_STARTING | HABIT_REMINDER | AI_ACTION_COMPLETED | WEEKLY_REVIEW_READY`), `title`, `body`, `targetEntityType`, `targetEntityId`, `idempotencyKey` (`VARCHAR` UNIQUE), `isRead` (`BOOLEAN`), `readAt` (`TIMESTAMPTZ?`), `scheduledFor` (`TIMESTAMPTZ`), `deliveredAt` (`TIMESTAMPTZ?`), `createdAt`.
- **`NotificationPreference`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `type`, `inAppEnabled` (`BOOLEAN`), `pushEnabled` (`BOOLEAN`), `leadTimeMinutes` (`INT`), `quietHoursStart` (`CHAR(5)?`), `quietHoursEnd` (`CHAR(5)?`).
  - _Unique Constraint:_ `UNIQUE ("userId", "type")`.
- **`PushDevice`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `expoPushToken` (`VARCHAR` UNIQUE), `platform` (`IOS | ANDROID`), `lastSeenAt` (`TIMESTAMPTZ`).

### 3.7 AI Conversations, Plans & Audit Logs

- **`AIConversation`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `title`, `createdAt`, `updatedAt`.
- **`AIMessage`**:
  - `id` (`UUID` PK), `conversationId` (`UUID` FK `ON DELETE CASCADE`), `userId` (`UUID` FK), `role` (`USER | ASSISTANT | SYSTEM`), `content` (`TEXT`), `agentTracesJson` (`JSONB?`), `tokenUsageJson` (`JSONB?`), `createdAt`.
- **`AIActionPlan`**:
  - `id` (`UUID` PK), `conversationId` (`UUID` FK `ON DELETE CASCADE`), `messageId` (`UUID` FK), `userId` (`UUID` FK), `status` (`PENDING_APPROVAL | APPROVED | REJECTED | EXECUTED | PARTIALLY_FAILED | EXPIRED`), `proposedActionsJson` (`JSONB`), `executionIdempotencyKey` (`UUID` UNIQUE), `expiresAt` (`TIMESTAMPTZ`), `executedAt` (`TIMESTAMPTZ?`), `createdAt`.
- **`AIActionLog`**:
  - `id` (`UUID` PK), `userId` (`UUID` FK), `planId` (`UUID?` FK `ON DELETE SET NULL`), `aiRunId` (`VARCHAR`), `requestId` (`VARCHAR`), `agentName` (`VARCHAR`), `mcpToolName` (`VARCHAR`), `inputSummaryJson` (`JSONB`), `outputSummaryJson` (`JSONB`), `status` (`SUCCESS | FAILED`), `errorMessage` (`TEXT?`), `durationMs` (`INT`), `createdAt`.

---

## 4. Indexing, Search & Scaling Strategy

### 4.1 Critical Composite Indexes

- `Task`: `(userId, status, dueAt)`, `(userId, projectId, status)`, `(userId, parentTaskId)`
- `CalendarBlock`: `(userId, startAt, endAt)` — powers overlap queries (`startAt < :reqEnd AND endAt > :reqStart`) and Day/Week views in `< 10 ms`.
- `HabitLog`: `(userId, localDate)`, `(habitId, localDate)` (unique)
- `Note`: `(userId, deletedAt, isPinned, updatedAt DESC)` + **GIN index** on `searchVector` (`to_tsvector('english', coalesce(title,'') || ' ' || coalesce(contentMarkdown,''))`) and GIN index on `tags`.
- `Notification`: `(userId, isRead, scheduledFor DESC)`
- `AIActionLog`: `(userId, createdAt DESC)`

### 4.2 Phase 2 Semantic Search Readiness (`pgvector`)

- MVP uses PostgreSQL native `TSVECTOR` full-text search (zero extra infrastructure).
- In Phase 2, enable `CREATE EXTENSION vector` and add a `NoteChunkEmbedding (id, noteId, userId, chunkIndex, content, embedding vector(768))` table with an **HNSW** index, keeping `Note` writes decoupled via async chunking jobs.

### 4.3 Connection Pooling & Migration Governance

- **Connection Pooling:** `PrismaClient` singleton in `packages/db`; use PgBouncer / Prisma Accelerate or provider connection pooling in production when scaling stateless Express containers.
- **Migrations:** Strict `prisma migrate dev` in local development (checked into Git) and `prisma migrate deploy` in CI/CD before rolling out new `apps/api` containers. Raw SQL migrations handle Postgres-specific `GIN` indexes, `TSVECTOR` triggers, and `CHECK` constraints cleanly alongside Prisma.
