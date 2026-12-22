# LifeOS — PostgreSQL Database Schema & Prisma Specification

**Document Version:** 1.0.0  
**Status:** Draft Database Specification (Pre-Migration — No migrations implemented yet)  
**Target Engine:** `PostgreSQL 16+`  
**ORM:** `Prisma ORM` (`packages/db/prisma/schema.prisma`)  
**Related Documents:** [PRD.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/product/PRD.md) | [DATABASE_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/DATABASE_ARCHITECTURE.md) | [AI_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/AI_ARCHITECTURE.md) | [SECURITY_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SECURITY_ARCHITECTURE.md)

---

## 1. Scope & Architectural Alignment

This document defines the complete relational PostgreSQL schema and proposed Prisma schema for LifeOS. It incorporates all 19 core domain, AI execution, integration, and audit entities (`UserProfile`, `Task`, `Project`, `ProjectMember`, `Goal`, `Habit`, `HabitLog`, `CalendarEvent`, `Note`, `NoteTag`, `Conversation`, `Message`, `AgentRun`, `AgentExecution`, `ToolCall`, `ApprovalRequest`, `Notification`, `IntegrationConnection`, `AuditLog`) along with normalized supporting tables (`ProjectMilestone`, `GoalCheckIn`, `NoteTagAssignment`, `NoteLink`, `NotificationPreference`, `PushDevice`).

> [!NOTE]
> **Naming Alignment with Earlier Architecture Docs:**
>
> - `UserProfile` represents the authenticated LifeOS user record mapped to `clerkUserId`.
> - `CalendarEvent` models both internal LifeOS time blocks (`FOCUS`, `HABIT`, `BREAK`) and scheduled events (`MEETING`, `PERSONAL`), as well as future synced external events via `IntegrationConnection`.
> - `AgentRun`, `AgentExecution`, `ToolCall`, and `ApprovalRequest` formalize the multi-agent orchestration lifecycle and human-in-the-loop approval pipeline described in [AI_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/AI_ARCHITECTURE.md).

---

## 2. Database Design Policies

### 2.1 Multi-User Data Isolation

- Every user-owned table carries a non-null `userId` (`UUID`) foreign key referencing `UserProfile.id` (with `ProjectMember` also supporting future shared project access).
- Every query in `apps/api` domain services must filter by the Clerk-derived `userId` (or verified `ProjectMember` membership).
- Composite indexes lead with `user_id` so tenant-scoped queries never scan across other users' rows.

### 2.2 PostgreSQL Data Types

- **Primary Keys:** `UUID` (`@db.Uuid` with `gen_random_uuid()` / Prisma `uuid()`), preventing sequential ID enumeration (`IDOR` hardening).
- **Timestamps:** `TIMESTAMPTZ(6)` (`@db.Timestamptz(6)`) stored in UTC across all instant fields (`createdAt`, `updatedAt`, `deletedAt`, `startAt`, `endAt`, `dueAt`).
- **Date-Only & Local Calendar Fields:** `DATE` (`@db.Date`) for milestone/goal target dates and `CHAR(10)` (`@db.Char(10)`, `YYYY-MM-DD`) for `HabitLog.localDate` / `GoalCheckIn.localDate` anchored to the user's IANA timezone.
- **Structured Payloads:** `JSONB` (`@db.JsonB`) for extensible metadata, tool inputs/outputs, and audit snapshots.
- **Full-Text Search:** PostgreSQL `TSVECTOR` + `GIN` index on `Note` (managed via SQL migration trigger).

### 2.3 Soft Deletion Policy

| Strategy                            | Entities                                                                                                      | Rationale & Constraint Handling                                                                                                                                                                                                                                    |
| :---------------------------------- | :------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Soft Delete (`deletedAt`)**       | `UserProfile`, `Task`, `Project`, `Goal`, `Habit`, `CalendarEvent`, `Note`                                    | Protects against accidental loss, enables 30-day Trash recovery for Notes, and preserves historical links during undo windows. Unique business keys (e.g., `NoteTag.name` per user) use **partial unique indexes** (`WHERE deleted_at IS NULL`) in SQL migrations. |
| **Immutable / Hard Records**        | `HabitLog`, `GoalCheckIn`, `Message`, `AgentRun`, `AgentExecution`, `ToolCall`, `ApprovalRequest`, `AuditLog` | Time-series logs, AI transcripts, and audit trails are append-only or state-machine driven rather than soft-deleted.                                                                                                                                               |
| **Hard Erasure (GDPR / App Store)** | All user tables (`ON DELETE CASCADE`)                                                                         | Explicit user account deletion permanently purges `UserProfile` and cascades across all personal records.                                                                                                                                                          |

### 2.4 Transactional Boundaries (`prisma.$transaction`)

The backend must wrap the following state transitions in ACID transactions:

1. **User Provisioning:** Creating `UserProfile` + default `NotificationPreference` rows.
2. **Project Creation:** Creating `Project` + owner `ProjectMember` row (`role = OWNER`).
3. **Habit Check-In:** Upserting `HabitLog` (`(habitId, localDate)`) + verifying streak/goal alignment.
4. **Approval Execution:** Atomically transitioning `ApprovalRequest` (`PENDING -> APPROVED -> EXECUTED`) + executing approved domain mutations + recording `ToolCall` outcomes and `AuditLog` entries.
5. **Project Deletion / Archival:** Updating `Project` status/deletion + moving or deleting child `Task` records as requested by the user.

### 2.5 Sensitive Information Protection

- `IntegrationConnection` never stores plaintext OAuth access/refresh tokens; tokens are encrypted at the application layer (AES-256-GCM envelope encryption -> `accessTokenEncrypted`, `refreshTokenEncrypted`) with `encryptionKeyVersion`.
- `ToolCall` and `AuditLog` payloads redact secrets, JWTs, and sensitive credential fields before persistence.

---

## 3. Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    UserProfile ||--o{ Task : owns
    UserProfile ||--o{ Project : owns
    UserProfile ||--o{ ProjectMember : participates
    UserProfile ||--o{ Goal : owns
    UserProfile ||--o{ Habit : owns
    UserProfile ||--o{ HabitLog : logs
    UserProfile ||--o{ CalendarEvent : schedules
    UserProfile ||--o{ Note : authors
    UserProfile ||--o{ NoteTag : defines
    UserProfile ||--o{ Conversation : initiates
    UserProfile ||--o{ AgentRun : triggers
    UserProfile ||--o{ ApprovalRequest : decides
    UserProfile ||--o{ Notification : receives
    UserProfile ||--o{ IntegrationConnection : connects
    UserProfile ||--o{ AuditLog : generates

    Goal ||--o{ GoalCheckIn : tracks
    Goal ||--o{ Project : aligns
    Goal ||--o{ Habit : reinforces

    Project ||--o{ ProjectMember : has_members
    Project ||--o{ ProjectMilestone : has_milestones
    Project ||--o{ Task : contains
    Project ||--o{ CalendarEvent : schedules

    Task ||--o{ Task : subtasks
    Task ||--o{ CalendarEvent : timeblocks

    Habit ||--o{ HabitLog : records
    Habit ||--o{ CalendarEvent : schedules

    Note ||--o{ NoteTagAssignment : tagged_with
    NoteTag ||--o{ NoteTagAssignment : applied_to
    Note ||--o{ NoteLink : links_to
    NoteLink }o--o| Task : references
    NoteLink }o--o| Project : references
    NoteLink }o--o| Goal : references

    IntegrationConnection ||--o{ CalendarEvent : syncs

    Conversation ||--o{ Message : contains
    Conversation ||--o{ AgentRun : executes
    Message ||--o| AgentRun : triggers

    AgentRun ||--o{ AgentExecution : delegates
    AgentRun ||--o{ ApprovalRequest : proposes
    AgentExecution ||--o{ ToolCall : invokes
    ApprovalRequest ||--o{ ToolCall : authorizes
    AgentRun ||--o{ AuditLog : records
```

---

## 4. Detailed Entity Specifications

### 4.1 `UserProfile`

- **PK:** `id` (`UUID`)
- **Fields:**
  - `id`: `UUID` (NOT NULL)
  - `clerkUserId`: `VARCHAR(128)` (NOT NULL, UNIQUE)
  - `email`: `VARCHAR(320)` (NOT NULL, UNIQUE)
  - `displayName`: `VARCHAR(120)` (NOT NULL)
  - `avatarUrl`: `TEXT` (NULLABLE)
  - `timezone`: `VARCHAR(64)` (NOT NULL, default `'UTC'`)
  - `weekStartsOn`: `SMALLINT` (NOT NULL, default `1` — Monday)
  - `workHoursStart`: `CHAR(5)` (NOT NULL, default `'09:00'`)
  - `workHoursEnd`: `CHAR(5)` (NOT NULL, default `'17:30'`)
  - `focusAreas`: `TEXT[]` (NOT NULL, default `{}`)
  - `role`: `UserRole` enum (`USER`, `PRO_USER`, `ADMIN`, default `USER`)
  - `onboardingCompleted`: `BOOLEAN` (NOT NULL, default `false`)
  - `deletedAt`: `TIMESTAMPTZ` (NULLABLE)
  - `createdAt`, `updatedAt`: `TIMESTAMPTZ` (NOT NULL)
- **Indexes & Constraints:** Unique on `clerkUserId`, `email`; index on `(deletedAt)`.

### 4.2 `Project`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`, owner), `goalId -> Goal.id` (`SET NULL`)
- **Fields:** `title` (`VARCHAR(160)`), `description` (`TEXT`, nullable), `status` (`ProjectStatus`: `PLANNING | ACTIVE | ON_HOLD | COMPLETED | ARCHIVED`), `targetStartDate` (`DATE`, nullable), `targetEndDate` (`DATE`, nullable), `colorHex` (`CHAR(7)`, nullable), `icon` (`VARCHAR(40)`, nullable), `archivedAt` (`TIMESTAMPTZ`, nullable), `deletedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(userId, status, deletedAt)`, `(userId, goalId)`.

### 4.3 `ProjectMember`

- **PK:** `id` (`UUID`)
- **FKs:** `projectId -> Project.id` (`CASCADE`), `userId -> UserProfile.id` (`CASCADE`), `invitedByUserId -> UserProfile.id` (`SET NULL`)
- **Fields:** `role` (`ProjectMemberRole`: `OWNER | EDITOR | VIEWER`), `joinedAt` (`TIMESTAMPTZ`), `createdAt`, `updatedAt`.
- **Unique & Indexes:** Unique `(projectId, userId)`; index `(userId, role)`.
- **Extensibility Note:** In MVP, every project gets an `OWNER` row on creation; Phase 3 collaborative sharing activates `EDITOR`/`VIEWER` invitations with zero schema changes.

### 4.4 `ProjectMilestone` _(Supporting Entity)_

- **PK:** `id` (`UUID`)
- **FKs:** `projectId -> Project.id` (`CASCADE`), `userId -> UserProfile.id` (`CASCADE`)
- **Fields:** `title` (`VARCHAR(160)`), `dueDate` (`DATE`, nullable), `isCompleted` (`BOOLEAN`, default `false`), `completedAt` (`TIMESTAMPTZ`, nullable), `sortOrder` (`INTEGER`, default `0`), `createdAt`, `updatedAt`.
- **Indexes:** `(projectId, sortOrder)`, `(userId, dueDate)`.

### 4.5 `Task`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`), `projectId -> Project.id` (`SET NULL`), `parentTaskId -> Task.id` (`CASCADE`)
- **Fields:** `title` (`VARCHAR(200)`), `description` (`TEXT`, nullable), `status` (`TaskStatus`: `TODO | IN_PROGRESS | DONE | CANCELLED`), `priority` (`TaskPriority`: `LOW | MEDIUM | HIGH | URGENT`), `dueAt` (`TIMESTAMPTZ`, nullable), `scheduledDate` (`DATE`, nullable), `estimatedMinutes` (`INTEGER`, nullable), `completedAt` (`TIMESTAMPTZ`, nullable), `tags` (`TEXT[]`, default `{}`), `sortOrder` (`INTEGER`, default `0`), `recurrenceRule` (`VARCHAR(255)`, nullable — Phase 2), `deletedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(userId, deletedAt, status, dueAt)`, `(userId, projectId, status)`, `(parentTaskId)`.

### 4.6 `Goal`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`)
- **Fields:** `title` (`VARCHAR(160)`), `motivation` (`TEXT`, nullable), `category` (`GoalCategory`: `CAREER | HEALTH | LEARNING | FINANCE | PERSONAL`), `timeframe` (`GoalTimeframe`: `QUARTERLY | ANNUAL | CUSTOM`), `targetDate` (`DATE`, nullable), `metricType` (`GoalMetricType`: `BOOLEAN | NUMERIC | PROJECT_ROLLUP`), `startValue` (`DECIMAL(12,2)`, nullable), `targetValue` (`DECIMAL(12,2)`, nullable), `currentValue` (`DECIMAL(12,2)`, nullable), `unit` (`VARCHAR(40)`, nullable), `confidence` (`GoalConfidence`: `ON_TRACK | AT_RISK | OFF_TRACK`), `status` (`GoalStatus`: `ACTIVE | ACHIEVED | ABANDONED`), `deletedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(userId, deletedAt, status, targetDate)`.

### 4.7 `GoalCheckIn` _(Supporting Entity)_

- **PK:** `id` (`UUID`)
- **FKs:** `goalId -> Goal.id` (`CASCADE`), `userId -> UserProfile.id` (`CASCADE`)
- **Fields:** `confidence` (`GoalConfidence`), `recordedValue` (`DECIMAL(12,2)`, nullable), `note` (`TEXT`), `localDate` (`CHAR(10)`), `createdAt`, `updatedAt`.
- **Indexes:** `(goalId, createdAt DESC)`, `(userId, localDate)`.

### 4.8 `Habit`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`), `goalId -> Goal.id` (`SET NULL`)
- **Fields:** `title` (`VARCHAR(160)`), `description` (`TEXT`, nullable), `frequencyType` (`HabitFrequencyType`: `DAILY | SPECIFIC_DAYS | WEEKLY_COUNT`), `targetDaysOfWeek` (`INTEGER[]`, default `{}`), `targetCountPerPeriod` (`INTEGER`, default `1`), `unit` (`VARCHAR(40)`, nullable), `preferredWindow` (`HabitWindow`: `MORNING | AFTERNOON | EVENING | ANYTIME`), `isArchived` (`BOOLEAN`, default `false`), `deletedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(userId, deletedAt, isArchived)`, `(userId, goalId)`.

### 4.9 `HabitLog`

- **PK:** `id` (`UUID`)
- **FKs:** `habitId -> Habit.id` (`CASCADE`), `userId -> UserProfile.id` (`CASCADE`)
- **Fields:** `localDate` (`CHAR(10)` `YYYY-MM-DD`), `completedCount` (`INTEGER`, default `1`), `isCompleted` (`BOOLEAN`, default `true`), `note` (`TEXT`, nullable), `loggedAt` (`TIMESTAMPTZ`, default `now()`), `createdAt`, `updatedAt`.
- **Unique & Indexes:** Unique `(habitId, localDate)`; index `(userId, localDate)`.

### 4.10 `CalendarEvent`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`), `taskId -> Task.id` (`SET NULL`), `projectId -> Project.id` (`SET NULL`), `habitId -> Habit.id` (`SET NULL`), `integrationConnectionId -> IntegrationConnection.id` (`SET NULL`)
- **Fields:** `title` (`VARCHAR(200)`), `description` (`TEXT`, nullable), `startAt` (`TIMESTAMPTZ`), `endAt` (`TIMESTAMPTZ`), `isAllDay` (`BOOLEAN`, default `false`), `eventType` (`CalendarEventType`: `FOCUS | MEETING | PERSONAL | HABIT | BREAK`), `status` (`CalendarEventStatus`: `SCHEDULED | COMPLETED | MISSED | CANCELLED`), `location` (`VARCHAR(255)`, nullable), `externalEventId` (`VARCHAR(255)`, nullable), `externalCalendarId` (`VARCHAR(255)`, nullable), `deletedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Unique & Indexes:** Partial unique `(integrationConnectionId, externalEventId)` where `externalEventId IS NOT NULL`; index `(userId, deletedAt, startAt, endAt)`; SQL check `"endAt" > "startAt"`.

### 4.11 `Note`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`)
- **Fields:** `title` (`VARCHAR(255)`), `contentMarkdown` (`TEXT`, default `''`), `folder` (`VARCHAR(120)`, nullable), `isPinned` (`BOOLEAN`, default `false`), `isArchived` (`BOOLEAN`, default `false`), `deletedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`. (SQL migration adds `search_vector TSVECTOR` + GIN index).
- **Indexes:** `(userId, deletedAt, isPinned, updatedAt DESC)`, `(userId, folder)`.

### 4.12 `NoteTag` & `NoteTagAssignment`

- **`NoteTag`:**
  - **PK:** `id` (`UUID`), **FK:** `userId -> UserProfile.id` (`CASCADE`)
  - **Fields:** `name` (`VARCHAR(64)`), `slug` (`VARCHAR(64)`), `colorHex` (`CHAR(7)`, nullable), `createdAt`, `updatedAt`.
  - **Unique:** `(userId, slug)`.
- **`NoteTagAssignment` (Join Table):**
  - **PK:** `id` (`UUID`), **FKs:** `noteId -> Note.id` (`CASCADE`), `tagId -> NoteTag.id` (`CASCADE`), `userId -> UserProfile.id` (`CASCADE`).
  - **Unique:** `(noteId, tagId)`; **Index:** `(userId, tagId)`.

### 4.13 `NoteLink` _(Supporting Entity)_

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`), `noteId -> Note.id` (`CASCADE`), `taskId -> Task.id` (`CASCADE`), `projectId -> Project.id` (`CASCADE`), `goalId -> Goal.id` (`CASCADE`)
- **Fields:** `targetType` (`NoteLinkTargetType`: `TASK | PROJECT | GOAL`), `createdAt`, `updatedAt`.
- **Unique & Indexes:** Unique `(noteId, taskId)`, `(noteId, projectId)`, `(noteId, goalId)`; index `(userId, targetType)`.

### 4.14 `Conversation`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`)
- **Fields:** `title` (`VARCHAR(200)`), `isArchived` (`BOOLEAN`, default `false`), `lastMessageAt` (`TIMESTAMPTZ`, nullable), `deletedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(userId, deletedAt, lastMessageAt DESC)`.

### 4.15 `Message`

- **PK:** `id` (`UUID`)
- **FKs:** `conversationId -> Conversation.id` (`CASCADE`), `userId -> UserProfile.id` (`CASCADE`)
- **Fields:** `role` (`MessageRole`: `USER | ASSISTANT | SYSTEM`), `content` (`TEXT`), `metadataJson` (`JSONB`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(conversationId, createdAt ASC)`, `(userId, createdAt DESC)`.

### 4.16 `AgentRun`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`), `conversationId -> Conversation.id` (`CASCADE`), `triggerMessageId -> Message.id` (`SET NULL`), `responseMessageId -> Message.id` (`SET NULL`)
- **Fields:** `requestId` (`VARCHAR(64)`), `status` (`AgentRunStatus`: `RUNNING | AWAITING_APPROVAL | COMPLETED | FAILED | CANCELLED`), `intentSummary` (`TEXT`, nullable), `modelName` (`VARCHAR(80)`), `totalPromptTokens` (`INTEGER`, default `0`), `totalCompletionTokens` (`INTEGER`, default `0`), `durationMs` (`INTEGER`, nullable), `errorCode` (`VARCHAR(64)`, nullable), `errorMessage` (`TEXT`, nullable), `startedAt` (`TIMESTAMPTZ`), `completedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(userId, createdAt DESC)`, `(conversationId, createdAt DESC)`, `(status)`.

### 4.17 `AgentExecution`

- **PK:** `id` (`UUID`)
- **FKs:** `agentRunId -> AgentRun.id` (`CASCADE`), `userId -> UserProfile.id` (`CASCADE`)
- **Fields:** `agentName` (`AgentName`: `ORCHESTRATOR | TASK | PLANNING | GOAL | CALENDAR | KNOWLEDGE | REVIEW`), `stepOrder` (`INTEGER`), `taskBrief` (`TEXT`), `outputSummaryJson` (`JSONB`, nullable), `status` (`AgentExecutionStatus`: `RUNNING | COMPLETED | FAILED | TIMED_OUT`), `modelName` (`VARCHAR(80)`), `promptTokens` (`INTEGER`, default `0`), `completionTokens` (`INTEGER`, default `0`), `durationMs` (`INTEGER`, nullable), `errorMessage` (`TEXT`, nullable), `startedAt` (`TIMESTAMPTZ`), `completedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(agentRunId, stepOrder)`, `(userId, agentName, createdAt DESC)`.

### 4.18 `ToolCall`

- **PK:** `id` (`UUID`)
- **FKs:** `agentExecutionId -> AgentExecution.id` (`CASCADE`), `agentRunId -> AgentRun.id` (`CASCADE`), `userId -> UserProfile.id` (`CASCADE`), `approvalRequestId -> ApprovalRequest.id` (`SET NULL`)
- **Fields:** `mcpToolName` (`VARCHAR(120)`), `approvalTier` (`ApprovalTier`: `TIER_0_READ | TIER_1_WRITE | TIER_2_SENSITIVE`), `status` (`ToolCallStatus`: `PROPOSED | EXECUTED | REJECTED | FAILED | SKIPPED`), `sanitizedInputJson` (`JSONB`), `sanitizedOutputJson` (`JSONB`, nullable), `affectedEntityType` (`VARCHAR(40)`, nullable), `affectedEntityId` (`UUID`, nullable), `errorMessage` (`TEXT`, nullable), `durationMs` (`INTEGER`, nullable), `executedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(agentRunId, createdAt)`, `(approvalRequestId)`, `(userId, mcpToolName, createdAt DESC)`.

### 4.19 `ApprovalRequest`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`), `conversationId -> Conversation.id` (`CASCADE`), `agentRunId -> AgentRun.id` (`CASCADE`), `messageId -> Message.id` (`SET NULL`)
- **Fields:** `status` (`ApprovalStatus`: `PENDING | APPROVED | REJECTED | EXPIRED | EXECUTED | PARTIALLY_FAILED`), `summary` (`TEXT`), `proposedActionsJson` (`JSONB`), `executionIdempotencyKey` (`UUID`, UNIQUE), `expiresAt` (`TIMESTAMPTZ`), `decidedAt` (`TIMESTAMPTZ`, nullable), `executedAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(userId, status, expiresAt)`, `(agentRunId)`.

### 4.20 `Notification`, `NotificationPreference` & `PushDevice`

- **`Notification`:**
  - **PK:** `id` (`UUID`), **FK:** `userId -> UserProfile.id` (`CASCADE`)
  - **Fields:** `type` (`NotificationType`: `TASK_DUE | EVENT_STARTING | HABIT_REMINDER | AI_ACTION_COMPLETED | WEEKLY_REVIEW_READY`), `title` (`VARCHAR(160)`), `body` (`TEXT`), `targetEntityType` (`VARCHAR(40)`, nullable), `targetEntityId` (`UUID`, nullable), `idempotencyKey` (`VARCHAR(160)`, UNIQUE), `isRead` (`BOOLEAN`, default `false`), `readAt` (`TIMESTAMPTZ`, nullable), `scheduledFor` (`TIMESTAMPTZ`), `deliveredAt` (`TIMESTAMPTZ`, nullable), `createdAt`, `updatedAt`.
  - **Indexes:** `(userId, isRead, scheduledFor DESC)`.
- **`NotificationPreference`:**
  - **PK:** `id` (`UUID`), **FK:** `userId -> UserProfile.id` (`CASCADE`)
  - **Fields:** `type` (`NotificationType`), `inAppEnabled` (`BOOLEAN`, default `true`), `pushEnabled` (`BOOLEAN`, default `true`), `leadTimeMinutes` (`INTEGER`, default `15`), `quietHoursStart` (`CHAR(5)`, nullable), `quietHoursEnd` (`CHAR(5)`, nullable), `createdAt`, `updatedAt`.
  - **Unique:** `(userId, type)`.
- **`PushDevice`:**
  - **PK:** `id` (`UUID`), **FK:** `userId -> UserProfile.id` (`CASCADE`)
  - **Fields:** `expoPushToken` (`VARCHAR(255)`, UNIQUE), `platform` (`DevicePlatform`: `IOS | ANDROID`), `isActive` (`BOOLEAN`, default `true`), `lastSeenAt` (`TIMESTAMPTZ`), `createdAt`, `updatedAt`.
  - **Indexes:** `(userId, isActive)`.

### 4.21 `IntegrationConnection`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`)
- **Fields:** `provider` (`IntegrationProvider`: `GOOGLE_CALENDAR | APPLE_CALENDAR | NOTION | GITHUB | SLACK`), `externalAccountId` (`VARCHAR(255)`), `externalEmail` (`VARCHAR(320)`, nullable), `status` (`IntegrationStatus`: `CONNECTED | EXPIRED | REVOKED | ERROR`), `scopes` (`TEXT[]`, default `{}`), `accessTokenEncrypted` (`TEXT`, nullable), `refreshTokenEncrypted` (`TEXT`, nullable), `encryptionKeyVersion` (`INTEGER`, default `1`), `tokenExpiresAt` (`TIMESTAMPTZ`, nullable), `lastSyncedAt` (`TIMESTAMPTZ`, nullable), `metadataJson` (`JSONB`, nullable), `createdAt`, `updatedAt`.
- **Unique & Indexes:** Unique `(userId, provider, externalAccountId)`; index `(userId, status)`.
- **Security Note:** Encrypted token fields must never be selected in default user-facing queries.

### 4.22 `AuditLog`

- **PK:** `id` (`UUID`)
- **FKs:** `userId -> UserProfile.id` (`CASCADE`), `agentRunId -> AgentRun.id` (`SET NULL`)
- **Fields:** `actorType` (`AuditActorType`: `USER | AI_AGENT | SYSTEM`), `actorId` (`VARCHAR(128)`), `action` (`VARCHAR(120)` — e.g. `TASK_DELETED`, `AI_PLAN_APPROVED`, `ACCOUNT_EXPORTED`), `resourceType` (`VARCHAR(60)`), `resourceId` (`UUID`, nullable), `requestId` (`VARCHAR(64)`, nullable), `ipAddressHash` (`VARCHAR(64)`, nullable), `userAgent` (`VARCHAR(255)`, nullable), `detailsJson` (`JSONB`, nullable), `createdAt`, `updatedAt`.
- **Indexes:** `(userId, createdAt DESC)`, `(resourceType, resourceId)`, `(agentRunId)`.

---

## 5. Proposed Prisma Schema (`packages/db/prisma/schema.prisma`)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ============================================================================
// ENUMS
// ============================================================================

enum UserRole {
  USER
  PRO_USER
  ADMIN
}

enum ProjectStatus {
  PLANNING
  ACTIVE
  ON_HOLD
  COMPLETED
  ARCHIVED
}

enum ProjectMemberRole {
  OWNER
  EDITOR
  VIEWER
}

enum TaskStatus {
  TODO
  IN_PROGRESS
  DONE
  CANCELLED
}

enum TaskPriority {
  LOW
  MEDIUM
  HIGH
  URGENT
}

enum GoalCategory {
  CAREER
  HEALTH
  LEARNING
  FINANCE
  PERSONAL
}

enum GoalTimeframe {
  QUARTERLY
  ANNUAL
  CUSTOM
}

enum GoalMetricType {
  BOOLEAN
  NUMERIC
  PROJECT_ROLLUP
}

enum GoalConfidence {
  ON_TRACK
  AT_RISK
  OFF_TRACK
}

enum GoalStatus {
  ACTIVE
  ACHIEVED
  ABANDONED
}

enum HabitFrequencyType {
  DAILY
  SPECIFIC_DAYS
  WEEKLY_COUNT
}

enum HabitWindow {
  MORNING
  AFTERNOON
  EVENING
  ANYTIME
}

enum CalendarEventType {
  FOCUS
  MEETING
  PERSONAL
  HABIT
  BREAK
}

enum CalendarEventStatus {
  SCHEDULED
  COMPLETED
  MISSED
  CANCELLED
}

enum NoteLinkTargetType {
  TASK
  PROJECT
  GOAL
}

enum MessageRole {
  USER
  ASSISTANT
  SYSTEM
}

enum AgentRunStatus {
  RUNNING
  AWAITING_APPROVAL
  COMPLETED
  FAILED
  CANCELLED
}

enum AgentName {
  ORCHESTRATOR
  TASK
  PLANNING
  GOAL
  CALENDAR
  KNOWLEDGE
  REVIEW
}

enum AgentExecutionStatus {
  RUNNING
  COMPLETED
  FAILED
  TIMED_OUT
}

enum ApprovalTier {
  TIER_0_READ
  TIER_1_WRITE
  TIER_2_SENSITIVE
}

enum ToolCallStatus {
  PROPOSED
  EXECUTED
  REJECTED
  FAILED
  SKIPPED
}

enum ApprovalStatus {
  PENDING
  APPROVED
  REJECTED
  EXPIRED
  EXECUTED
  PARTIALLY_FAILED
}

enum NotificationType {
  TASK_DUE
  EVENT_STARTING
  HABIT_REMINDER
  AI_ACTION_COMPLETED
  WEEKLY_REVIEW_READY
}

enum DevicePlatform {
  IOS
  ANDROID
}

enum IntegrationProvider {
  GOOGLE_CALENDAR
  APPLE_CALENDAR
  NOTION
  GITHUB
  SLACK
}

enum IntegrationStatus {
  CONNECTED
  EXPIRED
  REVOKED
  ERROR
}

enum AuditActorType {
  USER
  AI_AGENT
  SYSTEM
}

// ============================================================================
// IDENTITY & USER PREFERENCES
// ============================================================================

model UserProfile {
  id                  String    @id @default(uuid()) @db.Uuid
  clerkUserId         String    @unique @map("clerk_user_id") @db.VarChar(128)
  email               String    @unique @db.VarChar(320)
  displayName         String    @map("display_name") @db.VarChar(120)
  avatarUrl           String?   @map("avatar_url") @db.Text
  timezone            String    @default("UTC") @db.VarChar(64)
  weekStartsOn        Int       @default(1) @map("week_starts_on") @db.SmallInt
  workHoursStart      String    @default("09:00") @map("work_hours_start") @db.Char(5)
  workHoursEnd        String    @default("17:30") @map("work_hours_end") @db.Char(5)
  focusAreas          String[]  @default([]) @map("focus_areas")
  role                UserRole  @default(USER)
  onboardingCompleted Boolean   @default(false) @map("onboarding_completed")
  deletedAt           DateTime? @map("deleted_at") @db.Timestamptz(6)
  createdAt           DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt           DateTime  @updatedAt @map("updated_at") @db.Timestamptz(6)

  tasks                   Task[]
  ownedProjects           Project[]               @relation("ProjectOwner")
  projectMemberships      ProjectMember[]         @relation("MemberUser")
  sentProjectInvites      ProjectMember[]         @relation("MemberInviter")
  projectMilestones       ProjectMilestone[]
  goals                   Goal[]
  goalCheckIns            GoalCheckIn[]
  habits                  Habit[]
  habitLogs               HabitLog[]
  calendarEvents          CalendarEvent[]
  notes                   Note[]
  noteTags                NoteTag[]
  noteTagAssignments      NoteTagAssignment[]
  noteLinks               NoteLink[]
  conversations           Conversation[]
  messages                Message[]
  agentRuns               AgentRun[]
  agentExecutions         AgentExecution[]
  toolCalls               ToolCall[]
  approvalRequests        ApprovalRequest[]
  notifications           Notification[]
  notificationPreferences NotificationPreference[]
  pushDevices             PushDevice[]
  integrationConnections  IntegrationConnection[]
  auditLogs               AuditLog[]

  @@index([deletedAt])
  @@map("user_profiles")
}

// ============================================================================
// GOALS, PROJECTS & TASKS
// ============================================================================

model Goal {
  id           String         @id @default(uuid()) @db.Uuid
  userId       String         @map("user_id") @db.Uuid
  title        String         @db.VarChar(160)
  motivation   String?        @db.Text
  category     GoalCategory   @default(PERSONAL)
  timeframe    GoalTimeframe  @default(QUARTERLY)
  targetDate   DateTime?      @map("target_date") @db.Date
  metricType   GoalMetricType @default(PROJECT_ROLLUP) @map("metric_type")
  startValue   Decimal?       @map("start_value") @db.Decimal(12, 2)
  targetValue  Decimal?       @map("target_value") @db.Decimal(12, 2)
  currentValue Decimal?       @map("current_value") @db.Decimal(12, 2)
  unit         String?        @db.VarChar(40)
  confidence   GoalConfidence @default(ON_TRACK)
  status       GoalStatus     @default(ACTIVE)
  deletedAt    DateTime?      @map("deleted_at") @db.Timestamptz(6)
  createdAt    DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt    DateTime       @updatedAt @map("updated_at") @db.Timestamptz(6)

  user      UserProfile   @relation(fields: [userId], references: [id], onDelete: Cascade)
  projects  Project[]
  habits    Habit[]
  checkIns  GoalCheckIn[]
  noteLinks NoteLink[]

  @@index([userId, deletedAt, status, targetDate])
  @@map("goals")
}

model GoalCheckIn {
  id            String         @id @default(uuid()) @db.Uuid
  goalId        String         @map("goal_id") @db.Uuid
  userId        String         @map("user_id") @db.Uuid
  confidence    GoalConfidence
  recordedValue Decimal?       @map("recorded_value") @db.Decimal(12, 2)
  note          String         @db.Text
  localDate     String         @map("local_date") @db.Char(10)
  createdAt     DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt     DateTime       @updatedAt @map("updated_at") @db.Timestamptz(6)

  goal Goal        @relation(fields: [goalId], references: [id], onDelete: Cascade)
  user UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([goalId, createdAt(sort: Desc)])
  @@index([userId, localDate])
  @@map("goal_check_ins")
}

model Project {
  id              String        @id @default(uuid()) @db.Uuid
  userId          String        @map("user_id") @db.Uuid
  goalId          String?       @map("goal_id") @db.Uuid
  title           String        @db.VarChar(160)
  description     String?       @db.Text
  status          ProjectStatus @default(PLANNING)
  targetStartDate DateTime?     @map("target_start_date") @db.Date
  targetEndDate   DateTime?     @map("target_end_date") @db.Date
  colorHex        String?       @map("color_hex") @db.Char(7)
  icon            String?       @db.VarChar(40)
  archivedAt      DateTime?     @map("archived_at") @db.Timestamptz(6)
  deletedAt       DateTime?     @map("deleted_at") @db.Timestamptz(6)
  createdAt       DateTime      @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt       DateTime      @updatedAt @map("updated_at") @db.Timestamptz(6)

  owner          UserProfile        @relation("ProjectOwner", fields: [userId], references: [id], onDelete: Cascade)
  goal           Goal?              @relation(fields: [goalId], references: [id], onDelete: SetNull)
  members        ProjectMember[]
  milestones     ProjectMilestone[]
  tasks          Task[]
  calendarEvents CalendarEvent[]
  noteLinks      NoteLink[]

  @@index([userId, deletedAt, status])
  @@index([userId, goalId])
  @@map("projects")
}

model ProjectMember {
  id              String            @id @default(uuid()) @db.Uuid
  projectId       String            @map("project_id") @db.Uuid
  userId          String            @map("user_id") @db.Uuid
  invitedByUserId String?           @map("invited_by_user_id") @db.Uuid
  role            ProjectMemberRole @default(OWNER)
  joinedAt        DateTime          @default(now()) @map("joined_at") @db.Timestamptz(6)
  createdAt       DateTime          @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt       DateTime          @updatedAt @map("updated_at") @db.Timestamptz(6)

  project   Project      @relation(fields: [projectId], references: [id], onDelete: Cascade)
  user      UserProfile  @relation("MemberUser", fields: [userId], references: [id], onDelete: Cascade)
  invitedBy UserProfile? @relation("MemberInviter", fields: [invitedByUserId], references: [id], onDelete: SetNull)

  @@unique([projectId, userId])
  @@index([userId, role])
  @@map("project_members")
}

model ProjectMilestone {
  id          String    @id @default(uuid()) @db.Uuid
  projectId   String    @map("project_id") @db.Uuid
  userId      String    @map("user_id") @db.Uuid
  title       String    @db.VarChar(160)
  dueDate     DateTime? @map("due_date") @db.Date
  isCompleted Boolean   @default(false) @map("is_completed")
  completedAt DateTime? @map("completed_at") @db.Timestamptz(6)
  sortOrder   Int       @default(0) @map("sort_order")
  createdAt   DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt   DateTime  @updatedAt @map("updated_at") @db.Timestamptz(6)

  project Project     @relation(fields: [projectId], references: [id], onDelete: Cascade)
  user    UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([projectId, sortOrder])
  @@index([userId, dueDate])
  @@map("project_milestones")
}

model Task {
  id               String       @id @default(uuid()) @db.Uuid
  userId           String       @map("user_id") @db.Uuid
  projectId        String?      @map("project_id") @db.Uuid
  parentTaskId     String?      @map("parent_task_id") @db.Uuid
  title            String       @db.VarChar(200)
  description      String?      @db.Text
  status           TaskStatus   @default(TODO)
  priority         TaskPriority @default(MEDIUM)
  dueAt            DateTime?    @map("due_at") @db.Timestamptz(6)
  scheduledDate    DateTime?    @map("scheduled_date") @db.Date
  estimatedMinutes Int?         @map("estimated_minutes")
  completedAt      DateTime?    @map("completed_at") @db.Timestamptz(6)
  tags             String[]     @default([])
  sortOrder        Int          @default(0) @map("sort_order")
  recurrenceRule   String?      @map("recurrence_rule") @db.VarChar(255)
  deletedAt        DateTime?    @map("deleted_at") @db.Timestamptz(6)
  createdAt        DateTime     @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt        DateTime     @updatedAt @map("updated_at") @db.Timestamptz(6)

  user           UserProfile     @relation(fields: [userId], references: [id], onDelete: Cascade)
  project        Project?        @relation(fields: [projectId], references: [id], onDelete: SetNull)
  parentTask     Task?           @relation("TaskSubtasks", fields: [parentTaskId], references: [id], onDelete: Cascade)
  subtasks       Task[]          @relation("TaskSubtasks")
  calendarEvents CalendarEvent[]
  noteLinks      NoteLink[]

  @@index([userId, deletedAt, status, dueAt])
  @@index([userId, projectId, status])
  @@index([parentTaskId])
  @@map("tasks")
}

// ============================================================================
// HABITS & CALENDAR
// ============================================================================

model Habit {
  id                   String             @id @default(uuid()) @db.Uuid
  userId               String             @map("user_id") @db.Uuid
  goalId               String?            @map("goal_id") @db.Uuid
  title                String             @db.VarChar(160)
  description          String?            @db.Text
  frequencyType        HabitFrequencyType @default(DAILY) @map("frequency_type")
  targetDaysOfWeek     Int[]              @default([]) @map("target_days_of_week")
  targetCountPerPeriod Int                @default(1) @map("target_count_per_period")
  unit                 String?            @db.VarChar(40)
  preferredWindow      HabitWindow        @default(ANYTIME) @map("preferred_window")
  isArchived           Boolean            @default(false) @map("is_archived")
  deletedAt            DateTime?          @map("deleted_at") @db.Timestamptz(6)
  createdAt            DateTime           @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt            DateTime           @updatedAt @map("updated_at") @db.Timestamptz(6)

  user           UserProfile     @relation(fields: [userId], references: [id], onDelete: Cascade)
  goal           Goal?           @relation(fields: [goalId], references: [id], onDelete: SetNull)
  logs           HabitLog[]
  calendarEvents CalendarEvent[]

  @@index([userId, deletedAt, isArchived])
  @@index([userId, goalId])
  @@map("habits")
}

model HabitLog {
  id             String   @id @default(uuid()) @db.Uuid
  habitId        String   @map("habit_id") @db.Uuid
  userId         String   @map("user_id") @db.Uuid
  localDate      String   @map("local_date") @db.Char(10)
  completedCount Int      @default(1) @map("completed_count")
  isCompleted    Boolean  @default(true) @map("is_completed")
  note           String?  @db.Text
  loggedAt       DateTime @default(now()) @map("logged_at") @db.Timestamptz(6)
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt      DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)

  habit Habit       @relation(fields: [habitId], references: [id], onDelete: Cascade)
  user  UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([habitId, localDate])
  @@index([userId, localDate])
  @@map("habit_logs")
}

model CalendarEvent {
  id                      String              @id @default(uuid()) @db.Uuid
  userId                  String              @map("user_id") @db.Uuid
  taskId                  String?             @map("task_id") @db.Uuid
  projectId               String?             @map("project_id") @db.Uuid
  habitId                 String?             @map("habit_id") @db.Uuid
  integrationConnectionId String?             @map("integration_connection_id") @db.Uuid
  title                   String              @db.VarChar(200)
  description             String?             @db.Text
  startAt                 DateTime            @map("start_at") @db.Timestamptz(6)
  endAt                   DateTime            @map("end_at") @db.Timestamptz(6)
  isAllDay                Boolean             @default(false) @map("is_all_day")
  eventType               CalendarEventType   @default(FOCUS) @map("event_type")
  status                  CalendarEventStatus @default(SCHEDULED)
  location                String?             @db.VarChar(255)
  externalEventId         String?             @map("external_event_id") @db.VarChar(255)
  externalCalendarId      String?             @map("external_calendar_id") @db.VarChar(255)
  deletedAt               DateTime?           @map("deleted_at") @db.Timestamptz(6)
  createdAt               DateTime            @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt               DateTime            @updatedAt @map("updated_at") @db.Timestamptz(6)

  user                  UserProfile            @relation(fields: [userId], references: [id], onDelete: Cascade)
  task                  Task?                  @relation(fields: [taskId], references: [id], onDelete: SetNull)
  project               Project?               @relation(fields: [projectId], references: [id], onDelete: SetNull)
  habit                 Habit?                 @relation(fields: [habitId], references: [id], onDelete: SetNull)
  integrationConnection IntegrationConnection? @relation(fields: [integrationConnectionId], references: [id], onDelete: SetNull)

  @@index([userId, deletedAt, startAt, endAt])
  @@index([taskId])
  @@index([integrationConnectionId, externalEventId])
  @@map("calendar_events")
}

// ============================================================================
// NOTES & KNOWLEDGE MANAGEMENT
// ============================================================================

model Note {
  id              String    @id @default(uuid()) @db.Uuid
  userId          String    @map("user_id") @db.Uuid
  title           String    @db.VarChar(255)
  contentMarkdown String    @default("") @map("content_markdown") @db.Text
  folder          String?   @db.VarChar(120)
  isPinned        Boolean   @default(false) @map("is_pinned")
  isArchived      Boolean   @default(false) @map("is_archived")
  deletedAt       DateTime? @map("deleted_at") @db.Timestamptz(6)
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt       DateTime  @updatedAt @map("updated_at") @db.Timestamptz(6)

  user           UserProfile         @relation(fields: [userId], references: [id], onDelete: Cascade)
  tagAssignments NoteTagAssignment[]
  links          NoteLink[]

  @@index([userId, deletedAt, isPinned, updatedAt(sort: Desc)])
  @@index([userId, folder])
  @@map("notes")
}

model NoteTag {
  id        String   @id @default(uuid()) @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  name      String   @db.VarChar(64)
  slug      String   @db.VarChar(64)
  colorHex  String?  @map("color_hex") @db.Char(7)
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)

  user        UserProfile         @relation(fields: [userId], references: [id], onDelete: Cascade)
  assignments NoteTagAssignment[]

  @@unique([userId, slug])
  @@index([userId, name])
  @@map("note_tags")
}

model NoteTagAssignment {
  id        String   @id @default(uuid()) @db.Uuid
  noteId    String   @map("note_id") @db.Uuid
  tagId     String   @map("tag_id") @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)

  note Note        @relation(fields: [noteId], references: [id], onDelete: Cascade)
  tag  NoteTag     @relation(fields: [tagId], references: [id], onDelete: Cascade)
  user UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([noteId, tagId])
  @@index([userId, tagId])
  @@map("note_tag_assignments")
}

model NoteLink {
  id         String             @id @default(uuid()) @db.Uuid
  userId     String             @map("user_id") @db.Uuid
  noteId     String             @map("note_id") @db.Uuid
  targetType NoteLinkTargetType @map("target_type")
  taskId     String?            @map("task_id") @db.Uuid
  projectId  String?            @map("project_id") @db.Uuid
  goalId     String?            @map("goal_id") @db.Uuid
  createdAt  DateTime           @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt  DateTime           @updatedAt @map("updated_at") @db.Timestamptz(6)

  user    UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)
  note    Note        @relation(fields: [noteId], references: [id], onDelete: Cascade)
  task    Task?       @relation(fields: [taskId], references: [id], onDelete: Cascade)
  project Project?    @relation(fields: [projectId], references: [id], onDelete: Cascade)
  goal    Goal?       @relation(fields: [goalId], references: [id], onDelete: Cascade)

  @@unique([noteId, taskId])
  @@unique([noteId, projectId])
  @@unique([noteId, goalId])
  @@index([userId, targetType])
  @@map("note_links")
}

// ============================================================================
// AI ASSISTANT, MULTI-AGENT ORCHESTRATION & APPROVALS
// ============================================================================

model Conversation {
  id            String    @id @default(uuid()) @db.Uuid
  userId        String    @map("user_id") @db.Uuid
  title         String    @default("New Conversation") @db.VarChar(200)
  isArchived    Boolean   @default(false) @map("is_archived")
  lastMessageAt DateTime? @map("last_message_at") @db.Timestamptz(6)
  deletedAt     DateTime? @map("deleted_at") @db.Timestamptz(6)
  createdAt     DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt     DateTime  @updatedAt @map("updated_at") @db.Timestamptz(6)

  user             UserProfile       @relation(fields: [userId], references: [id], onDelete: Cascade)
  messages         Message[]
  agentRuns        AgentRun[]
  approvalRequests ApprovalRequest[]

  @@index([userId, deletedAt, lastMessageAt(sort: Desc)])
  @@map("conversations")
}

model Message {
  id             String      @id @default(uuid()) @db.Uuid
  conversationId String      @map("conversation_id") @db.Uuid
  userId         String      @map("user_id") @db.Uuid
  role           MessageRole
  content        String      @db.Text
  metadataJson   Json?       @map("metadata_json") @db.JsonB
  createdAt      DateTime    @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt      DateTime    @updatedAt @map("updated_at") @db.Timestamptz(6)

  conversation     Conversation      @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  user             UserProfile       @relation(fields: [userId], references: [id], onDelete: Cascade)
  triggeredRuns    AgentRun[]        @relation("TriggerMessage")
  responseRuns     AgentRun[]        @relation("ResponseMessage")
  approvalRequests ApprovalRequest[]

  @@index([conversationId, createdAt(sort: Asc)])
  @@index([userId, createdAt(sort: Desc)])
  @@map("messages")
}

model AgentRun {
  id                    String         @id @default(uuid()) @db.Uuid
  userId                String         @map("user_id") @db.Uuid
  conversationId        String         @map("conversation_id") @db.Uuid
  triggerMessageId      String?        @map("trigger_message_id") @db.Uuid
  responseMessageId     String?        @map("response_message_id") @db.Uuid
  requestId             String         @map("request_id") @db.VarChar(64)
  status                AgentRunStatus @default(RUNNING)
  intentSummary         String?        @map("intent_summary") @db.Text
  modelName             String         @map("model_name") @db.VarChar(80)
  totalPromptTokens     Int            @default(0) @map("total_prompt_tokens")
  totalCompletionTokens Int            @default(0) @map("total_completion_tokens")
  durationMs            Int?           @map("duration_ms")
  errorCode             String?        @map("error_code") @db.VarChar(64)
  errorMessage          String?        @map("error_message") @db.Text
  startedAt             DateTime       @default(now()) @map("started_at") @db.Timestamptz(6)
  completedAt           DateTime?      @map("completed_at") @db.Timestamptz(6)
  createdAt             DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt             DateTime       @updatedAt @map("updated_at") @db.Timestamptz(6)

  user             UserProfile       @relation(fields: [userId], references: [id], onDelete: Cascade)
  conversation     Conversation      @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  triggerMessage   Message?          @relation("TriggerMessage", fields: [triggerMessageId], references: [id], onDelete: SetNull)
  responseMessage  Message?          @relation("ResponseMessage", fields: [responseMessageId], references: [id], onDelete: SetNull)
  executions       AgentExecution[]
  toolCalls        ToolCall[]
  approvalRequests ApprovalRequest[]
  auditLogs        AuditLog[]

  @@index([userId, createdAt(sort: Desc)])
  @@index([conversationId, createdAt(sort: Desc)])
  @@index([status])
  @@map("agent_runs")
}

model AgentExecution {
  id                String               @id @default(uuid()) @db.Uuid
  agentRunId        String               @map("agent_run_id") @db.Uuid
  userId            String               @map("user_id") @db.Uuid
  agentName         AgentName            @map("agent_name")
  stepOrder         Int                  @map("step_order")
  taskBrief         String               @map("task_brief") @db.Text
  outputSummaryJson Json?                @map("output_summary_json") @db.JsonB
  status            AgentExecutionStatus @default(RUNNING)
  modelName         String               @map("model_name") @db.VarChar(80)
  promptTokens      Int                  @default(0) @map("prompt_tokens")
  completionTokens  Int                  @default(0) @map("completion_tokens")
  durationMs        Int?                 @map("duration_ms")
  errorMessage      String?              @map("error_message") @db.Text
  startedAt         DateTime             @default(now()) @map("started_at") @db.Timestamptz(6)
  completedAt       DateTime?            @map("completed_at") @db.Timestamptz(6)
  createdAt         DateTime             @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt         DateTime             @updatedAt @map("updated_at") @db.Timestamptz(6)

  agentRun  AgentRun    @relation(fields: [agentRunId], references: [id], onDelete: Cascade)
  user      UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)
  toolCalls ToolCall[]

  @@index([agentRunId, stepOrder])
  @@index([userId, agentName, createdAt(sort: Desc)])
  @@map("agent_executions")
}

model ApprovalRequest {
  id                      String         @id @default(uuid()) @db.Uuid
  userId                  String         @map("user_id") @db.Uuid
  conversationId          String         @map("conversation_id") @db.Uuid
  agentRunId              String         @map("agent_run_id") @db.Uuid
  messageId               String?        @map("message_id") @db.Uuid
  status                  ApprovalStatus @default(PENDING)
  summary                 String         @db.Text
  proposedActionsJson     Json           @map("proposed_actions_json") @db.JsonB
  executionIdempotencyKey String         @unique @default(uuid()) @map("execution_idempotency_key") @db.Uuid
  expiresAt               DateTime       @map("expires_at") @db.Timestamptz(6)
  decidedAt               DateTime?      @map("decided_at") @db.Timestamptz(6)
  executedAt              DateTime?      @map("executed_at") @db.Timestamptz(6)
  createdAt               DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt               DateTime       @updatedAt @map("updated_at") @db.Timestamptz(6)

  user         UserProfile  @relation(fields: [userId], references: [id], onDelete: Cascade)
  conversation Conversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  agentRun     AgentRun     @relation(fields: [agentRunId], references: [id], onDelete: Cascade)
  message      Message?     @relation(fields: [messageId], references: [id], onDelete: SetNull)
  toolCalls    ToolCall[]

  @@index([userId, status, expiresAt])
  @@index([agentRunId])
  @@map("approval_requests")
}

model ToolCall {
  id                  String         @id @default(uuid()) @db.Uuid
  agentExecutionId    String         @map("agent_execution_id") @db.Uuid
  agentRunId          String         @map("agent_run_id") @db.Uuid
  userId              String         @map("user_id") @db.Uuid
  approvalRequestId   String?        @map("approval_request_id") @db.Uuid
  mcpToolName         String         @map("mcp_tool_name") @db.VarChar(120)
  approvalTier        ApprovalTier   @map("approval_tier")
  status              ToolCallStatus @default(PROPOSED)
  sanitizedInputJson  Json           @map("sanitized_input_json") @db.JsonB
  sanitizedOutputJson Json?          @map("sanitized_output_json") @db.JsonB
  affectedEntityType  String?        @map("affected_entity_type") @db.VarChar(40)
  affectedEntityId    String?        @map("affected_entity_id") @db.Uuid
  errorMessage        String?        @map("error_message") @db.Text
  durationMs          Int?           @map("duration_ms")
  executedAt          DateTime?      @map("executed_at") @db.Timestamptz(6)
  createdAt           DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt           DateTime       @updatedAt @map("updated_at") @db.Timestamptz(6)

  agentExecution  AgentExecution   @relation(fields: [agentExecutionId], references: [id], onDelete: Cascade)
  agentRun        AgentRun         @relation(fields: [agentRunId], references: [id], onDelete: Cascade)
  user            UserProfile      @relation(fields: [userId], references: [id], onDelete: Cascade)
  approvalRequest ApprovalRequest? @relation(fields: [approvalRequestId], references: [id], onDelete: SetNull)

  @@index([agentRunId, createdAt])
  @@index([approvalRequestId])
  @@index([userId, mcpToolName, createdAt(sort: Desc)])
  @@map("tool_calls")
}

// ============================================================================
// NOTIFICATIONS, INTEGRATIONS & AUDIT LOGS
// ============================================================================

model Notification {
  id               String           @id @default(uuid()) @db.Uuid
  userId           String           @map("user_id") @db.Uuid
  type             NotificationType
  title            String           @db.VarChar(160)
  body             String           @db.Text
  targetEntityType String?          @map("target_entity_type") @db.VarChar(40)
  targetEntityId   String?          @map("target_entity_id") @db.Uuid
  idempotencyKey   String           @unique @map("idempotency_key") @db.VarChar(160)
  isRead           Boolean          @default(false) @map("is_read")
  readAt           DateTime?        @map("read_at") @db.Timestamptz(6)
  scheduledFor     DateTime         @map("scheduled_for") @db.Timestamptz(6)
  deliveredAt      DateTime?        @map("delivered_at") @db.Timestamptz(6)
  createdAt        DateTime         @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt        DateTime         @updatedAt @map("updated_at") @db.Timestamptz(6)

  user UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, isRead, scheduledFor(sort: Desc)])
  @@map("notifications")
}

model NotificationPreference {
  id              String           @id @default(uuid()) @db.Uuid
  userId          String           @map("user_id") @db.Uuid
  type            NotificationType
  inAppEnabled    Boolean          @default(true) @map("in_app_enabled")
  pushEnabled     Boolean          @default(true) @map("push_enabled")
  leadTimeMinutes Int              @default(15) @map("lead_time_minutes")
  quietHoursStart String?          @map("quiet_hours_start") @db.Char(5)
  quietHoursEnd   String?          @map("quiet_hours_end") @db.Char(5)
  createdAt       DateTime         @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt       DateTime         @updatedAt @map("updated_at") @db.Timestamptz(6)

  user UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, type])
  @@map("notification_preferences")
}

model PushDevice {
  id            String         @id @default(uuid()) @db.Uuid
  userId        String         @map("user_id") @db.Uuid
  expoPushToken String         @unique @map("expo_push_token") @db.VarChar(255)
  platform      DevicePlatform
  isActive      Boolean        @default(true) @map("is_active")
  lastSeenAt    DateTime       @default(now()) @map("last_seen_at") @db.Timestamptz(6)
  createdAt     DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt     DateTime       @updatedAt @map("updated_at") @db.Timestamptz(6)

  user UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, isActive])
  @@map("push_devices")
}

model IntegrationConnection {
  id                    String              @id @default(uuid()) @db.Uuid
  userId                String              @map("user_id") @db.Uuid
  provider              IntegrationProvider
  externalAccountId     String              @map("external_account_id") @db.VarChar(255)
  externalEmail         String?             @map("external_email") @db.VarChar(320)
  status                IntegrationStatus   @default(CONNECTED)
  scopes                String[]            @default([])
  accessTokenEncrypted  String?             @map("access_token_encrypted") @db.Text
  refreshTokenEncrypted String?             @map("refresh_token_encrypted") @db.Text
  encryptionKeyVersion  Int                 @default(1) @map("encryption_key_version")
  tokenExpiresAt        DateTime?           @map("token_expires_at") @db.Timestamptz(6)
  lastSyncedAt          DateTime?           @map("last_synced_at") @db.Timestamptz(6)
  metadataJson          Json?               @map("metadata_json") @db.JsonB
  createdAt             DateTime            @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt             DateTime            @updatedAt @map("updated_at") @db.Timestamptz(6)

  user           UserProfile     @relation(fields: [userId], references: [id], onDelete: Cascade)
  calendarEvents CalendarEvent[]

  @@unique([userId, provider, externalAccountId])
  @@index([userId, status])
  @@map("integration_connections")
}

model AuditLog {
  id            String         @id @default(uuid()) @db.Uuid
  userId        String         @map("user_id") @db.Uuid
  agentRunId    String?        @map("agent_run_id") @db.Uuid
  actorType     AuditActorType @map("actor_type")
  actorId       String         @map("actor_id") @db.VarChar(128)
  action        String         @db.VarChar(120)
  resourceType  String         @map("resource_type") @db.VarChar(60)
  resourceId    String?        @map("resource_id") @db.Uuid
  requestId     String?        @map("request_id") @db.VarChar(64)
  ipAddressHash String?        @map("ip_address_hash") @db.VarChar(64)
  userAgent     String?        @db.VarChar(255)
  detailsJson   Json?          @map("details_json") @db.JsonB
  createdAt     DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt     DateTime       @updatedAt @map("updated_at") @db.Timestamptz(6)

  user     UserProfile @relation(fields: [userId], references: [id], onDelete: Cascade)
  agentRun AgentRun?   @relation(fields: [agentRunId], references: [id], onDelete: SetNull)

  @@index([userId, createdAt(sort: Desc)])
  @@index([resourceType, resourceId])
  @@index([agentRunId])
  @@map("audit_logs")
}
```

### 5.1 Companion SQL Migration Enhancements (Applied Alongside Initial Prisma Migration)

Certain PostgreSQL-native constraints and indexes are not natively expressible in Prisma schema syntax and will be added directly to the SQL migration file during implementation:

1. **Calendar Duration Check:** `ALTER TABLE calendar_events ADD CONSTRAINT chk_calendar_events_range CHECK (end_at > start_at);`
2. **NoteLink Exclusivity Check:** Ensure exactly one of `(task_id, project_id, goal_id)` is non-null matching `target_type`.
3. **Partial Unique Index for External Calendar Sync:** `CREATE UNIQUE INDEX uq_calendar_events_external ON calendar_events (integration_connection_id, external_event_id) WHERE external_event_id IS NOT NULL AND deleted_at IS NULL;`
4. **Full-Text Search on `notes`:** Add generated `search_vector TSVECTOR` column (`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(content_markdown, '')), 'B')`) with a `GIN` index.

---

## 6. Schema Review & Consistency Audit

| Check                                  |  Result  | Notes / Verification                                                                                                                                                                                                                                                                                                                                                                       |
| :------------------------------------- | :------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **All 19 requested entities modeled**  |   Pass   | `UserProfile`, `Task`, `Project`, `ProjectMember`, `Goal`, `Habit`, `HabitLog`, `CalendarEvent`, `Note`, `NoteTag`, `Conversation`, `Message`, `AgentRun`, `AgentExecution`, `ToolCall`, `ApprovalRequest`, `Notification`, `IntegrationConnection`, `AuditLog` (+ supporting `ProjectMilestone`, `GoalCheckIn`, `NoteTagAssignment`, `NoteLink`, `NotificationPreference`, `PushDevice`). |
| **Multi-user isolation (`userId` FK)** |   Pass   | Every personal table holds `user_id` referencing `user_profiles(id)` with `ON DELETE CASCADE` and leading `user_id` indexes.                                                                                                                                                                                                                                                               |
| **Prisma relation disambiguation**     |   Pass   | Named relations applied on `UserProfile <-> Project` (`ProjectOwner`), `UserProfile <-> ProjectMember` (`MemberUser`, `MemberInviter`), `Task <-> Task` (`TaskSubtasks`), and `Message <-> AgentRun` (`TriggerMessage`, `ResponseMessage`).                                                                                                                                                |
| **Consistent timestamps & types**      |   Pass   | Every model has `createdAt` and `updatedAt` (`@db.Timestamptz(6)`); PKs/FKs consistently use `@db.Uuid`; `HabitLog.localDate` / `GoalCheckIn.localDate` use `@db.Char(10)`.                                                                                                                                                                                                                |
| **Soft-delete integrity**              |   Pass   | `UserProfile`, `Task`, `Project`, `Goal`, `Habit`, `CalendarEvent`, `Note`, `Conversation` include `deletedAt`; `NoteTag` avoids soft delete and `CalendarEvent` external ID uniqueness uses a partial index.                                                                                                                                                                              |
| **Sensitive data & AI auditability**   |   Pass   | `IntegrationConnection` uses encrypted token columns; `AgentRun` -> `AgentExecution` -> `ToolCall` <-> `ApprovalRequest` -> `AuditLog` provides end-to-end execution lineage.                                                                                                                                                                                                              |
| **Note on `Task.tags` vs `NoteTag`**   | Verified | `Note` uses normalized `NoteTag` + `NoteTagAssignment`; `Task.tags` (`String[]`) is kept lightweight for fast task filtering without extra joins, with option to normalize later if needed.                                                                                                                                                                                                |
