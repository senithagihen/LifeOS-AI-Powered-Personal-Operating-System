import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { seedDevelopmentData } from "../../prisma/seed.js";
import { checkDatabaseHealth, createPrismaBundle } from "../config/prisma.js";

const API_ROOT = path.resolve(import.meta.dirname, "../..");
const SCHEMA_PATH = path.join(API_ROOT, "prisma", "schema.prisma");
const MIGRATION_PATH = path.join(
  API_ROOT,
  "prisma",
  "migrations",
  "20261223000000_init",
  "migration.sql",
);
const SEED_PATH = path.join(API_ROOT, "prisma", "seed.ts");

const schemaSource = fs.readFileSync(SCHEMA_PATH, "utf8");
const migrationSource = fs.readFileSync(MIGRATION_PATH, "utf8");
const seedSource = fs.readFileSync(SEED_PATH, "utf8");

describe("Database Schema, Migration Constraints & Seed Safety", () => {
  it("defines all 19 approved core models plus normalized supporting models", () => {
    const requiredModels = [
      "UserProfile",
      "Task",
      "Project",
      "ProjectMember",
      "ProjectMilestone",
      "Goal",
      "GoalCheckIn",
      "Habit",
      "HabitLog",
      "CalendarEvent",
      "Note",
      "NoteTag",
      "NoteTagAssignment",
      "NoteLink",
      "Conversation",
      "Message",
      "AgentRun",
      "AgentExecution",
      "ToolCall",
      "ApprovalRequest",
      "Notification",
      "NotificationPreference",
      "PushDevice",
      "IntegrationConnection",
      "AuditLog",
    ];

    for (const modelName of requiredModels) {
      expect(schemaSource).toMatch(new RegExp(`model\\s+${modelName}\\s+\\{`));
    }
  });

  it("enforces multi-user isolation, timestamps, and soft deletion across personal records", () => {
    const userOwnedModels = [
      "Goal",
      "GoalCheckIn",
      "Project",
      "ProjectMember",
      "ProjectMilestone",
      "Task",
      "Habit",
      "HabitLog",
      "CalendarEvent",
      "Note",
      "NoteTag",
      "NoteTagAssignment",
      "NoteLink",
      "Conversation",
      "Message",
      "AgentRun",
      "AgentExecution",
      "ApprovalRequest",
      "ToolCall",
      "Notification",
      "NotificationPreference",
      "PushDevice",
      "IntegrationConnection",
      "AuditLog",
    ];

    for (const modelName of userOwnedModels) {
      const modelMatch = schemaSource.match(
        new RegExp(`model\\s+${modelName}\\s+\\{([\\s\\S]*?)\\n\\}`),
      );
      expect(modelMatch, `Missing model block for ${modelName}`).not.toBeNull();
      const body = modelMatch?.[1] ?? "";
      expect(body).toContain("userId");
      expect(body).toContain("createdAt");
      expect(body).toContain("updatedAt");
    }

    const softDeletableModels = [
      "UserProfile",
      "Goal",
      "Project",
      "Task",
      "Habit",
      "CalendarEvent",
      "Note",
      "Conversation",
    ];

    for (const modelName of softDeletableModels) {
      const modelMatch = schemaSource.match(
        new RegExp(`model\\s+${modelName}\\s+\\{([\\s\\S]*?)\\n\\}`),
      );
      expect(modelMatch?.[1] ?? "").toContain("deletedAt");
    }
  });

  it("includes PostgreSQL CHECK, partial unique, and GIN FTS constraints in initial migration", () => {
    expect(migrationSource).toContain('CREATE TABLE "user_profiles"');
    expect(migrationSource).toContain('CREATE TABLE "audit_logs"');
    expect(migrationSource).toContain('CONSTRAINT "chk_calendar_events_range"');
    expect(migrationSource).toContain('CHECK ("end_at" > "start_at")');
    expect(migrationSource).toContain('CONSTRAINT "chk_tasks_estimated_minutes_positive"');
    expect(migrationSource).toContain('CONSTRAINT "chk_goals_numeric_bounds"');
    expect(migrationSource).toContain('CONSTRAINT "chk_note_links_target_exclusivity"');
    expect(migrationSource).toContain('CREATE UNIQUE INDEX "uq_calendar_events_external"');
    expect(migrationSource).toContain('CREATE INDEX "idx_notes_search_vector"');
    expect(migrationSource).toContain("ON DELETE CASCADE");
  });

  it("keeps development seed free of real secrets and blocked in production", () => {
    expect(seedSource).toContain('process.env.NODE_ENV === "production"');
    expect(seedSource).not.toMatch(/sk_live_|pk_live_|AIza[0-9A-Za-z_-]{20,}/);
    expect(seedSource).toContain("clerk_dev_alex_001");
    expect(seedSource).toContain("clerk_dev_maya_002");
  });
});

const liveDbUrl = process.env.LIFEOS_TEST_DATABASE_URL;

describe.skipIf(!liveDbUrl)("Live PostgreSQL Constraint Verification", () => {
  it("verifies database connectivity, check/unique constraints, seed idempotency, and cascade deletion", async () => {
    if (!liveDbUrl) {
      return;
    }
    const { client, pool } = createPrismaBundle(liveDbUrl);
    try {
      const healthy = await checkDatabaseHealth(client);
      expect(healthy).toBe(true);

      await seedDevelopmentData(client);
      await seedDevelopmentData(client);

      const uniqueTag = `${Date.now()}`;
      const user = await client.userProfile.create({
        data: {
          clerkUserId: `test_clerk_${uniqueTag}`,
          email: `dbtest_${uniqueTag}@lifeos.local`,
          displayName: "Constraint Test User",
        },
      });

      try {
        // 1. CalendarEvent end_at > start_at CHECK constraint
        await expect(
          client.calendarEvent.create({
            data: {
              userId: user.id,
              title: "Invalid Range Block",
              startAt: new Date("2026-12-23T12:00:00Z"),
              endAt: new Date("2026-12-23T11:00:00Z"),
            },
          }),
        ).rejects.toThrow();

        // 2. HabitLog (habit_id, local_date) unique constraint
        const habit = await client.habit.create({
          data: { userId: user.id, title: "Daily Walk" },
        });
        await client.habitLog.create({
          data: { habitId: habit.id, userId: user.id, localDate: "2026-12-23" },
        });
        await expect(
          client.habitLog.create({
            data: { habitId: habit.id, userId: user.id, localDate: "2026-12-23" },
          }),
        ).rejects.toThrow();

        // 3. NoteLink target exclusivity CHECK constraint
        const note = await client.note.create({
          data: { userId: user.id, title: "Constraint Note" },
        });
        await expect(
          client.noteLink.create({
            data: { userId: user.id, noteId: note.id, targetType: "TASK" },
          }),
        ).rejects.toThrow();
      } finally {
        await client.userProfile.delete({ where: { id: user.id } });
      }
    } finally {
      await client.$disconnect();
      await pool.end();
    }
  });
});
