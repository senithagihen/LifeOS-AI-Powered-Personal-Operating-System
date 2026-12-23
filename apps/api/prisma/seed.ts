import "dotenv/config";
import type { PrismaClient } from "@prisma/client";
import { disconnectPrisma, getPrismaClient } from "../src/config/prisma.js";

export const DEV_SEED_IDS = {
  alexUser: "10000000-0000-4000-8000-000000000001",
  mayaUser: "10000000-0000-4000-8000-000000000002",
  alexGoal: "20000000-0000-4000-8000-000000000001",
  mayaGoal: "20000000-0000-4000-8000-000000000002",
  alexProject: "30000000-0000-4000-8000-000000000001",
  mayaProject: "30000000-0000-4000-8000-000000000002",
  alexMilestone: "31000000-0000-4000-8000-000000000001",
  alexParentTask: "40000000-0000-4000-8000-000000000001",
  alexSubtask: "40000000-0000-4000-8000-000000000002",
  mayaTask: "40000000-0000-4000-8000-000000000003",
  alexHabit: "50000000-0000-4000-8000-000000000001",
  alexCalendarEvent: "60000000-0000-4000-8000-000000000001",
  alexNote: "70000000-0000-4000-8000-000000000001",
  alexTag: "71000000-0000-4000-8000-000000000001",
  alexConversation: "80000000-0000-4000-8000-000000000001",
  alexUserMessage: "81000000-0000-4000-8000-000000000001",
  alexAssistantMessage: "81000000-0000-4000-8000-000000000002",
  alexAgentRun: "82000000-0000-4000-8000-000000000001",
  alexAgentExecution: "83000000-0000-4000-8000-000000000001",
  alexApprovalRequest: "84000000-0000-4000-8000-000000000001",
  alexToolCall: "85000000-0000-4000-8000-000000000001",
  alexNotification: "90000000-0000-4000-8000-000000000001",
  alexAuditLog: "95000000-0000-4000-8000-000000000001",
} as const;

export async function seedDevelopmentData(prisma: PrismaClient): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run development seed in production environment");
  }

  const now = new Date();
  const oneHourLater = new Date(now.getTime() + 60 * 60 * 1000);
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const localToday = now.toISOString().slice(0, 10);

  await prisma.$transaction(async (tx) => {
    // 1. Two isolated development users (synthetic Clerk IDs, zero real secrets)
    await tx.userProfile.upsert({
      where: { id: DEV_SEED_IDS.alexUser },
      update: { displayName: "Alex Rivera", timezone: "America/New_York" },
      create: {
        id: DEV_SEED_IDS.alexUser,
        clerkUserId: "clerk_dev_alex_001",
        email: "alex.dev@lifeos.local",
        displayName: "Alex Rivera",
        timezone: "America/New_York",
        weekStartsOn: 1,
        workHoursStart: "09:00",
        workHoursEnd: "17:30",
        focusAreas: ["Work", "Health", "Learning"],
        role: "USER",
        onboardingCompleted: true,
      },
    });

    await tx.userProfile.upsert({
      where: { id: DEV_SEED_IDS.mayaUser },
      update: { displayName: "Maya Lin", timezone: "Asia/Colombo" },
      create: {
        id: DEV_SEED_IDS.mayaUser,
        clerkUserId: "clerk_dev_maya_002",
        email: "maya.dev@lifeos.local",
        displayName: "Maya Lin",
        timezone: "Asia/Colombo",
        weekStartsOn: 1,
        workHoursStart: "08:30",
        workHoursEnd: "17:00",
        focusAreas: ["Research", "Learning"],
        role: "USER",
        onboardingCompleted: true,
      },
    });

    // 2. Notification Preferences
    await tx.notificationPreference.upsert({
      where: {
        userId_type: {
          userId: DEV_SEED_IDS.alexUser,
          type: "TASK_DUE",
        },
      },
      update: {},
      create: {
        userId: DEV_SEED_IDS.alexUser,
        type: "TASK_DUE",
        inAppEnabled: true,
        pushEnabled: true,
        leadTimeMinutes: 15,
        quietHoursStart: "22:00",
        quietHoursEnd: "07:00",
      },
    });

    // 3. Goals & Check-ins
    await tx.goal.upsert({
      where: { id: DEV_SEED_IDS.alexGoal },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexGoal,
        userId: DEV_SEED_IDS.alexUser,
        title: "Ship LifeOS MVP",
        motivation: "Unify tasks, schedules, and personal knowledge in one system.",
        category: "CAREER",
        timeframe: "QUARTERLY",
        targetDate: nextWeek,
        metricType: "PROJECT_ROLLUP",
        confidence: "ON_TRACK",
        status: "ACTIVE",
      },
    });

    await tx.goal.upsert({
      where: { id: DEV_SEED_IDS.mayaGoal },
      update: {},
      create: {
        id: DEV_SEED_IDS.mayaGoal,
        userId: DEV_SEED_IDS.mayaUser,
        title: "Complete Thesis Literature Review",
        motivation: "Establish strong academic foundation for Chapter 2.",
        category: "LEARNING",
        timeframe: "QUARTERLY",
        targetDate: nextWeek,
        metricType: "NUMERIC",
        startValue: 0,
        targetValue: 20,
        currentValue: 8,
        unit: "papers",
        confidence: "ON_TRACK",
        status: "ACTIVE",
      },
    });

    // 4. Projects, ProjectMembers (OWNER), and Milestones
    await tx.project.upsert({
      where: { id: DEV_SEED_IDS.alexProject },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexProject,
        userId: DEV_SEED_IDS.alexUser,
        goalId: DEV_SEED_IDS.alexGoal,
        title: "LifeOS Backend Foundation",
        description: "Express modular monolith, Prisma schema, and Clerk auth.",
        status: "ACTIVE",
        targetStartDate: now,
        targetEndDate: nextWeek,
        colorHex: "#4F46E5",
        icon: "layers",
      },
    });

    await tx.projectMember.upsert({
      where: {
        projectId_userId: {
          projectId: DEV_SEED_IDS.alexProject,
          userId: DEV_SEED_IDS.alexUser,
        },
      },
      update: {},
      create: {
        projectId: DEV_SEED_IDS.alexProject,
        userId: DEV_SEED_IDS.alexUser,
        role: "OWNER",
      },
    });

    await tx.projectMilestone.upsert({
      where: { id: DEV_SEED_IDS.alexMilestone },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexMilestone,
        projectId: DEV_SEED_IDS.alexProject,
        userId: DEV_SEED_IDS.alexUser,
        title: "Database Schema & Migrations Verified",
        dueDate: tomorrow,
        isCompleted: true,
        completedAt: now,
        sortOrder: 1,
      },
    });

    await tx.project.upsert({
      where: { id: DEV_SEED_IDS.mayaProject },
      update: {},
      create: {
        id: DEV_SEED_IDS.mayaProject,
        userId: DEV_SEED_IDS.mayaUser,
        goalId: DEV_SEED_IDS.mayaGoal,
        title: "Chapter 2 Synthesis",
        status: "ACTIVE",
        colorHex: "#059669",
      },
    });

    await tx.projectMember.upsert({
      where: {
        projectId_userId: {
          projectId: DEV_SEED_IDS.mayaProject,
          userId: DEV_SEED_IDS.mayaUser,
        },
      },
      update: {},
      create: {
        projectId: DEV_SEED_IDS.mayaProject,
        userId: DEV_SEED_IDS.mayaUser,
        role: "OWNER",
      },
    });

    // 5. Tasks & Subtasks
    await tx.task.upsert({
      where: { id: DEV_SEED_IDS.alexParentTask },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexParentTask,
        userId: DEV_SEED_IDS.alexUser,
        projectId: DEV_SEED_IDS.alexProject,
        title: "Implement Core Domain Modules",
        description: "Build tasks, projects, and calendar API services.",
        status: "IN_PROGRESS",
        priority: "HIGH",
        dueAt: tomorrow,
        estimatedMinutes: 90,
        tags: ["backend", "api"],
        sortOrder: 1,
      },
    });

    await tx.task.upsert({
      where: { id: DEV_SEED_IDS.alexSubtask },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexSubtask,
        userId: DEV_SEED_IDS.alexUser,
        projectId: DEV_SEED_IDS.alexProject,
        parentTaskId: DEV_SEED_IDS.alexParentTask,
        title: "Write Zod contracts in @lifeos/shared",
        status: "TODO",
        priority: "MEDIUM",
        estimatedMinutes: 30,
        sortOrder: 1,
      },
    });

    await tx.task.upsert({
      where: { id: DEV_SEED_IDS.mayaTask },
      update: {},
      create: {
        id: DEV_SEED_IDS.mayaTask,
        userId: DEV_SEED_IDS.mayaUser,
        projectId: DEV_SEED_IDS.mayaProject,
        title: "Summarize 3 transformer papers",
        status: "TODO",
        priority: "HIGH",
        dueAt: tomorrow,
        estimatedMinutes: 60,
        tags: ["research"],
      },
    });

    // 6. Habits & HabitLogs
    await tx.habit.upsert({
      where: { id: DEV_SEED_IDS.alexHabit },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexHabit,
        userId: DEV_SEED_IDS.alexUser,
        goalId: DEV_SEED_IDS.alexGoal,
        title: "Deep Work Morning Block",
        frequencyType: "DAILY",
        targetCountPerPeriod: 1,
        preferredWindow: "MORNING",
      },
    });

    await tx.habitLog.upsert({
      where: {
        habitId_localDate: {
          habitId: DEV_SEED_IDS.alexHabit,
          localDate: localToday,
        },
      },
      update: {},
      create: {
        habitId: DEV_SEED_IDS.alexHabit,
        userId: DEV_SEED_IDS.alexUser,
        localDate: localToday,
        completedCount: 1,
        isCompleted: true,
        note: "Focused 60m on schema review.",
      },
    });

    // 7. CalendarEvent (time-blocking)
    await tx.calendarEvent.upsert({
      where: { id: DEV_SEED_IDS.alexCalendarEvent },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexCalendarEvent,
        userId: DEV_SEED_IDS.alexUser,
        taskId: DEV_SEED_IDS.alexParentTask,
        projectId: DEV_SEED_IDS.alexProject,
        title: "Deep Work: Backend Domain Modules",
        startAt: now,
        endAt: oneHourLater,
        eventType: "FOCUS",
        status: "SCHEDULED",
      },
    });

    // 8. Notes, NoteTags & NoteLinks
    await tx.note.upsert({
      where: { id: DEV_SEED_IDS.alexNote },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexNote,
        userId: DEV_SEED_IDS.alexUser,
        title: "Architecture Decisions Summary",
        contentMarkdown:
          "# LifeOS Architecture\n\n- Modular monolith in Express\n- Prisma ORM + PostgreSQL\n- Human-approved MCP tool mutations",
        folder: "Engineering",
        isPinned: true,
      },
    });

    await tx.noteTag.upsert({
      where: {
        userId_slug: {
          userId: DEV_SEED_IDS.alexUser,
          slug: "architecture",
        },
      },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexTag,
        userId: DEV_SEED_IDS.alexUser,
        name: "Architecture",
        slug: "architecture",
        colorHex: "#6366F1",
      },
    });

    await tx.noteTagAssignment.upsert({
      where: {
        noteId_tagId: {
          noteId: DEV_SEED_IDS.alexNote,
          tagId: DEV_SEED_IDS.alexTag,
        },
      },
      update: {},
      create: {
        noteId: DEV_SEED_IDS.alexNote,
        tagId: DEV_SEED_IDS.alexTag,
        userId: DEV_SEED_IDS.alexUser,
      },
    });

    await tx.noteLink.upsert({
      where: {
        noteId_projectId: {
          noteId: DEV_SEED_IDS.alexNote,
          projectId: DEV_SEED_IDS.alexProject,
        },
      },
      update: {},
      create: {
        userId: DEV_SEED_IDS.alexUser,
        noteId: DEV_SEED_IDS.alexNote,
        targetType: "PROJECT",
        projectId: DEV_SEED_IDS.alexProject,
      },
    });

    // 9. AI Conversation, AgentRun, ApprovalRequest, ToolCall, Notification & AuditLog
    await tx.conversation.upsert({
      where: { id: DEV_SEED_IDS.alexConversation },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexConversation,
        userId: DEV_SEED_IDS.alexUser,
        title: "Weekly Planning Sample",
        lastMessageAt: now,
      },
    });

    await tx.message.upsert({
      where: { id: DEV_SEED_IDS.alexUserMessage },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexUserMessage,
        conversationId: DEV_SEED_IDS.alexConversation,
        userId: DEV_SEED_IDS.alexUser,
        role: "USER",
        content: "Plan my backend work block for today.",
      },
    });

    await tx.message.upsert({
      where: { id: DEV_SEED_IDS.alexAssistantMessage },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexAssistantMessage,
        conversationId: DEV_SEED_IDS.alexConversation,
        userId: DEV_SEED_IDS.alexUser,
        role: "ASSISTANT",
        content: "Prepared a 1-hour focus block linked to your LifeOS Backend Foundation project.",
      },
    });

    await tx.agentRun.upsert({
      where: { id: DEV_SEED_IDS.alexAgentRun },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexAgentRun,
        userId: DEV_SEED_IDS.alexUser,
        conversationId: DEV_SEED_IDS.alexConversation,
        triggerMessageId: DEV_SEED_IDS.alexUserMessage,
        responseMessageId: DEV_SEED_IDS.alexAssistantMessage,
        requestId: "req_seed_sample_001",
        status: "COMPLETED",
        intentSummary: "Schedule deep work block",
        modelName: "gemini-2.5-flash",
        totalPromptTokens: 120,
        totalCompletionTokens: 64,
        durationMs: 420,
        completedAt: now,
      },
    });

    await tx.agentExecution.upsert({
      where: { id: DEV_SEED_IDS.alexAgentExecution },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexAgentExecution,
        agentRunId: DEV_SEED_IDS.alexAgentRun,
        userId: DEV_SEED_IDS.alexUser,
        agentName: "CALENDAR",
        stepOrder: 1,
        taskBrief: "Find open focus slot and propose calendar event",
        status: "COMPLETED",
        modelName: "gemini-2.5-flash",
        promptTokens: 80,
        completionTokens: 40,
        durationMs: 210,
        completedAt: now,
      },
    });

    await tx.approvalRequest.upsert({
      where: { id: DEV_SEED_IDS.alexApprovalRequest },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexApprovalRequest,
        userId: DEV_SEED_IDS.alexUser,
        conversationId: DEV_SEED_IDS.alexConversation,
        agentRunId: DEV_SEED_IDS.alexAgentRun,
        messageId: DEV_SEED_IDS.alexAssistantMessage,
        status: "EXECUTED",
        summary: "Schedule 60-minute focus block for backend domain modules",
        proposedActionsJson: [{ tool: "calendar.create_block", title: "Deep Work" }],
        expiresAt: oneHourLater,
        decidedAt: now,
        executedAt: now,
      },
    });

    await tx.toolCall.upsert({
      where: { id: DEV_SEED_IDS.alexToolCall },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexToolCall,
        agentExecutionId: DEV_SEED_IDS.alexAgentExecution,
        agentRunId: DEV_SEED_IDS.alexAgentRun,
        userId: DEV_SEED_IDS.alexUser,
        approvalRequestId: DEV_SEED_IDS.alexApprovalRequest,
        mcpToolName: "calendar.create_block",
        approvalTier: "TIER_1_WRITE",
        status: "EXECUTED",
        sanitizedInputJson: { title: "Deep Work: Backend Domain Modules" },
        sanitizedOutputJson: { calendarEventId: DEV_SEED_IDS.alexCalendarEvent },
        affectedEntityType: "CalendarEvent",
        affectedEntityId: DEV_SEED_IDS.alexCalendarEvent,
        durationMs: 35,
        executedAt: now,
      },
    });

    await tx.notification.upsert({
      where: { id: DEV_SEED_IDS.alexNotification },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexNotification,
        userId: DEV_SEED_IDS.alexUser,
        type: "AI_ACTION_COMPLETED",
        title: "Focus block scheduled",
        body: "Deep Work: Backend Domain Modules was added to your calendar.",
        targetEntityType: "CalendarEvent",
        targetEntityId: DEV_SEED_IDS.alexCalendarEvent,
        idempotencyKey: `seed-notif-${DEV_SEED_IDS.alexCalendarEvent}`,
        scheduledFor: now,
        deliveredAt: now,
      },
    });

    await tx.auditLog.upsert({
      where: { id: DEV_SEED_IDS.alexAuditLog },
      update: {},
      create: {
        id: DEV_SEED_IDS.alexAuditLog,
        userId: DEV_SEED_IDS.alexUser,
        agentRunId: DEV_SEED_IDS.alexAgentRun,
        actorType: "AI_AGENT",
        actorId: "CALENDAR",
        action: "CALENDAR_EVENT_CREATED",
        resourceType: "CalendarEvent",
        resourceId: DEV_SEED_IDS.alexCalendarEvent,
        requestId: "req_seed_sample_001",
        detailsJson: { source: "dev_seed" },
      },
    });
  });
}

async function main(): Promise<void> {
  const prisma = getPrismaClient();
  try {
    await seedDevelopmentData(prisma);
    console.info("LifeOS development seed completed successfully.");
  } finally {
    await disconnectPrisma();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isDirectExecution) {
  main().catch((error: unknown) => {
    console.error("Failed to seed LifeOS database:", error);
    process.exit(1);
  });
}
