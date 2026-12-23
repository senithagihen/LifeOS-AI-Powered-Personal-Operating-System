import {
  defaultLifeOsToolRegistry,
  getAgentDefinition,
  isToolPermittedForAgent,
  sanitizeUserDataFence,
  type CalendarSlotWindow,
  type ExistingCalendarSpan,
} from "@lifeos/ai";
import type {
  AgentExecutionRecordDto,
  CalendarEventDto,
  ExecutionPlanStep,
  GoalDto,
  HabitDto,
  LifeOsToolName,
  ProjectDto,
  SpecialistConflict,
  SpecialistInput,
  SpecialistOutput,
  SpecialistProposedAction,
  TaskDto,
} from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import type { AnalyticsService } from "../../analytics/analytics.service.js";
import type { CalendarService } from "../../calendar/calendar.service.js";
import type { GoalsService } from "../../goals/goals.service.js";
import type { HabitsService } from "../../habits/habits.service.js";
import type { NotesService } from "../../notes/notes.service.js";
import type { ProjectsService } from "../../projects/projects.service.js";
import type { TasksService } from "../../tasks/tasks.service.js";
import type { NoteRagService } from "../rag/note-rag.service.js";
import type { ToolExecutionRepositoryPort } from "../tools/tool-executor.repository.js";
import type { AgentOrchestratorRepositoryPort } from "./agent-orchestrator.repository.js";

export class SpecialistTimeoutError extends Error {
  constructor(agentName: string, timeoutMs: number) {
    super(`Agent '${agentName}' exceeded timeout of ${timeoutMs}ms`);
    this.name = "SpecialistTimeoutError";
  }
}

export class SpecialistCancelledError extends Error {
  constructor(agentName: string) {
    super(`Agent '${agentName}' was cancelled before completion`);
    this.name = "SpecialistCancelledError";
  }
}

async function runWithAbortAndTimeout<T>(
  work: () => Promise<T>,
  timeoutMs: number,
  agentName: string,
  abortSignal?: AbortSignal,
): Promise<T> {
  if (abortSignal?.aborted) {
    throw new SpecialistCancelledError(agentName);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;

  try {
    return await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new SpecialistTimeoutError(agentName, timeoutMs));
        }, timeoutMs);
        if (abortSignal) {
          onAbort = () => reject(new SpecialistCancelledError(agentName));
          abortSignal.addEventListener("abort", onAbort, { once: true });
        }
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    if (abortSignal && onAbort) {
      abortSignal.removeEventListener("abort", onAbort);
    }
  }
}

export interface SpecialistRunnerServices {
  tasksService: TasksService;
  projectsService: ProjectsService;
  calendarService: CalendarService;
  goalsService: GoalsService;
  habitsService: HabitsService;
  notesService: NotesService;
  analyticsService?: AnalyticsService;
  noteRagService?: NoteRagService;
}

export interface SpecialistStepOutcome {
  executionRecord: AgentExecutionRecordDto;
  output: SpecialistOutput;
}

const PRIORITY_RANK: Record<string, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function sanitizeOutputForSchema(
  agentName: SpecialistInput["agentName"],
  raw: SpecialistOutput,
): SpecialistOutput {
  const def = getAgentDefinition(agentName);
  const filteredProposals: SpecialistProposedAction[] = [];
  const conflicts: SpecialistConflict[] = [...raw.conflicts];

  for (const proposal of raw.proposedActions) {
    if (!isToolPermittedForAgent(agentName, proposal.toolName, "propose")) {
      conflicts.push({
        kind: "PERMISSION_DENIED",
        description: `Blocked unauthorized tool proposal '${proposal.toolName}' from ${agentName} agent.`,
        resolvedBy: "stripped_by_policy_gate",
        affectedTool: proposal.toolName,
      });
      continue;
    }

    const validation = defaultLifeOsToolRegistry.validateToolArguments(
      proposal.toolName,
      proposal.arguments,
    );
    if (!validation.valid) {
      conflicts.push({
        kind: "PERMISSION_DENIED",
        description: `Rejected invalid '${proposal.toolName}' proposal from ${agentName}: ${validation.message}`,
        resolvedBy: "stripped_by_schema_gate",
        affectedTool: proposal.toolName,
      });
      continue;
    }

    filteredProposals.push({
      ...proposal,
      arguments: validation.data as Record<string, unknown>,
    });
  }

  return def.outputSchema.parse({
    ...raw,
    proposedActions: filteredProposals,
    conflicts,
  });
}

export class SpecialistAgentsRunner {
  constructor(
    private readonly orchRepo: AgentOrchestratorRepositoryPort,
    private readonly toolRepo: ToolExecutionRepositoryPort,
    private readonly services: SpecialistRunnerServices,
  ) {}

  private async auditReadTool(params: {
    actor: AuthenticatedUserContext;
    runId: string;
    executionId: string;
    toolName: LifeOsToolName;
    entityType: string;
    input: Record<string, unknown>;
    output: Record<string, unknown>;
  }): Promise<void> {
    await this.toolRepo.recordToolCall({
      agentExecutionId: params.executionId,
      agentRunId: params.runId,
      userId: params.actor.userId,
      toolName: params.toolName,
      approvalTier: "TIER_0_READ",
      status: "EXECUTED",
      sanitizedInput: params.input,
      sanitizedOutput: params.output,
      affectedEntityType: params.entityType,
      executedAt: new Date(),
    });
  }

  async executeStep(params: {
    actor: AuthenticatedUserContext;
    runId: string;
    requestId: string;
    modelName: string;
    step: ExecutionPlanStep;
    input: SpecialistInput;
    abortSignal?: AbortSignal;
  }): Promise<SpecialistStepOutcome> {
    const def = getAgentDefinition(params.step.agentName);
    const validatedInput = def.inputSchema.parse(params.input);

    const execution = await this.orchRepo.createAgentExecutionStep({
      agentRunId: params.runId,
      userId: params.actor.userId,
      agentName: params.step.agentName,
      stepOrder: params.step.stepOrder,
      taskBrief: params.step.taskBrief,
      modelName: "deterministic-specialist-v1",
    });

    const startedAt = Date.now();
    const effectiveTimeout = Math.min(params.step.timeoutMs, def.limits.defaultTimeoutMs);

    try {
      const rawOutput = await runWithAbortAndTimeout(
        () => this.dispatchSpecialist(params.actor, params.runId, execution.id, validatedInput),
        effectiveTimeout,
        def.name,
        params.abortSignal,
      );

      const safeOutput = sanitizeOutputForSchema(def.name, rawOutput);
      const durationMs = Math.max(0, Date.now() - startedAt);
      const finished =
        (await this.orchRepo.finishAgentExecutionStep({
          executionId: execution.id,
          userId: params.actor.userId,
          status: "COMPLETED",
          durationMs,
          outputSummary: {
            summary: safeOutput.summary,
            insightCount: safeOutput.insights.length,
            proposedActionCount: safeOutput.proposedActions.length,
          },
        })) ?? execution;

      return { executionRecord: finished, output: safeOutput };
    } catch (error) {
      const durationMs = Math.max(0, Date.now() - startedAt);
      const isTimeout = error instanceof SpecialistTimeoutError;
      const status = isTimeout ? "TIMED_OUT" : "FAILED";
      const message = error instanceof Error ? error.message : `${def.name} failed`;

      const finished =
        (await this.orchRepo.finishAgentExecutionStep({
          executionId: execution.id,
          userId: params.actor.userId,
          status,
          durationMs,
          errorMessage: message,
        })) ?? execution;

      return {
        executionRecord: finished,
        output: {
          agentName: def.name,
          status,
          summary: `${def.roleTitle} did not complete: ${message}`,
          insights: [],
          proposedActions: [],
          conflicts: [],
          warnings: [message],
          handoffHints: [],
          data: {},
        },
      };
    }
  }

  private async dispatchSpecialist(
    actor: AuthenticatedUserContext,
    runId: string,
    executionId: string,
    input: SpecialistInput,
  ): Promise<SpecialistOutput> {
    switch (input.agentName) {
      case "TASK":
        return this.runTaskAgent(actor, runId, executionId, input);
      case "GOAL":
        return this.runGoalAgent(actor, runId, executionId, input);
      case "CALENDAR":
        return this.runCalendarAgent(actor, runId, executionId, input);
      case "KNOWLEDGE":
        return this.runKnowledgeAgent(actor, runId, executionId, input);
      case "REVIEW":
        return this.runReviewAgent(actor, runId, executionId);
      case "PLANNING":
        return this.runPlanningAgent(actor, runId, executionId, input);
      case "ORCHESTRATOR":
        return {
          agentName: "ORCHESTRATOR",
          status: "COMPLETED",
          summary: "Orchestrator coordination step ready",
          insights: [],
          proposedActions: [],
          conflicts: [],
          warnings: [],
          handoffHints: [],
          data: {},
        };
    }
  }

  private async runTaskAgent(
    actor: AuthenticatedUserContext,
    runId: string,
    executionId: string,
    input: SpecialistInput,
  ): Promise<SpecialistOutput> {
    const [taskRes, projectRes] = await Promise.all([
      this.services.tasksService.listTasks(actor, {
        page: 1,
        limit: Math.min(input.maxItems, 15),
        view: "all",
        includeSubtasks: true,
        sortBy: "dueAt",
        sortOrder: "asc",
      }),
      this.services.projectsService.listProjects(actor, {
        page: 1,
        limit: 10,
        includeArchived: false,
        sortBy: "targetEndDate",
        sortOrder: "asc",
      }),
    ]);

    const unfinishedTasks = taskRes.items.filter(
      (t) => t.status === "TODO" || t.status === "IN_PROGRESS",
    );
    const activeProjects = projectRes.items.filter(
      (p) => p.status === "PLANNING" || p.status === "ACTIVE",
    );

    await this.auditReadTool({
      actor,
      runId,
      executionId,
      toolName: "searchTasks",
      entityType: "TASK",
      input: { view: "all", limit: Math.min(input.maxItems, 15) },
      output: { totalUnfinished: unfinishedTasks.length, activeProjects: activeProjects.length },
    });

    const sortedTasks = [...unfinishedTasks].sort(
      (a, b) => (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0),
    );

    const insights: string[] = [
      `Identified ${sortedTasks.length} unfinished task(s): ${
        sortedTasks
          .slice(0, 5)
          .map((t) => `"${t.title}" [${t.priority}]`)
          .join(", ") || "None"
      }.`,
    ];
    for (const proj of activeProjects.slice(0, 3)) {
      insights.push(
        `Project "${proj.title}" (${proj.status}, ${proj.progress.percentage}% done, target deadline: ${proj.targetEndDate ?? "unset"}).`,
      );
    }

    return {
      agentName: "TASK",
      status: "COMPLETED",
      summary: `Found ${sortedTasks.length} unfinished task(s) and ${activeProjects.length} active project(s).`,
      insights,
      proposedActions: [],
      conflicts: [],
      warnings: [],
      handoffHints:
        sortedTasks.length > 0
          ? ["Schedule dedicated focus blocks for top priority tasks and deadline deliverables."]
          : [],
      data: {
        unfinishedTasks: sortedTasks.map(serializeTaskSummary),
        activeProjects: activeProjects.map(serializeProjectSummary),
      },
    };
  }

  private async runGoalAgent(
    actor: AuthenticatedUserContext,
    runId: string,
    executionId: string,
    input: SpecialistInput,
  ): Promise<SpecialistOutput> {
    const [goalsRes, habitsRes] = await Promise.all([
      this.services.goalsService.listGoals(actor, {
        page: 1,
        limit: Math.min(input.maxItems, 10),
        status: "ACTIVE",
        sortBy: "targetDate",
        sortOrder: "asc",
      }),
      this.services.habitsService.listHabits(actor, {
        page: 1,
        limit: 10,
        includeArchived: false,
        sortBy: "createdAt",
        sortOrder: "asc",
      }),
    ]);

    await this.auditReadTool({
      actor,
      runId,
      executionId,
      toolName: "searchTasks",
      entityType: "GOAL",
      input: { scope: "active_goals_and_habits" },
      output: { goalsCount: goalsRes.items.length, habitsCount: habitsRes.items.length },
    });

    const insights = goalsRes.items.map(
      (g: GoalDto) =>
        `Goal "${g.title}" (${g.category}, ${g.progressPercentage}% complete, ${g.confidence}, target: ${g.targetDate ?? "unset"}).`,
    );
    const incompleteTodayHabits = habitsRes.items.filter((h: HabitDto) => !h.stats.completedToday);
    if (incompleteTodayHabits.length > 0) {
      insights.push(
        `${incompleteTodayHabits.length} active habit(s) remain unlogged today (${incompleteTodayHabits
          .map((h) => h.title)
          .slice(0, 3)
          .join(", ")}).`,
      );
    }

    return {
      agentName: "GOAL",
      status: "COMPLETED",
      summary: `Evaluated ${goalsRes.items.length} active goal(s) and ${habitsRes.items.length} habit(s).`,
      insights,
      proposedActions: [],
      conflicts: [],
      warnings: goalsRes.items
        .filter((g) => g.confidence !== "ON_TRACK")
        .map((g) => `Goal "${g.title}" is marked ${g.confidence}.`),
      handoffHints:
        goalsRes.items.length > 0 ? ["Reserve weekly milestone blocks toward active goals."] : [],
      data: {
        activeGoals: goalsRes.items.map((g) => ({
          id: g.id,
          title: g.title,
          category: g.category,
          confidence: g.confidence,
          progressPercentage: g.progressPercentage,
          targetDate: g.targetDate,
        })),
        activeHabits: habitsRes.items.map((h) => ({
          id: h.id,
          title: h.title,
          preferredWindow: h.preferredWindow,
          currentStreak: h.stats.currentStreak,
          completedToday: h.stats.completedToday,
        })),
      },
    };
  }

  private async runCalendarAgent(
    actor: AuthenticatedUserContext,
    runId: string,
    executionId: string,
    input: SpecialistInput,
  ): Promise<SpecialistOutput> {
    const [eventsRes, freeSlots] = await Promise.all([
      this.services.calendarService.listEvents(actor, {
        page: 1,
        limit: Math.min(input.maxItems, 20),
        startAt: input.planningWindowStart,
        endAt: input.planningWindowEnd,
        sortOrder: "asc",
      }),
      this.services.calendarService.findFreeSlots(actor, {
        startAt: input.planningWindowStart,
        endAt: input.planningWindowEnd,
        minDurationMinutes: 45,
        respectWorkingHours: true,
      }),
    ]);

    await this.auditReadTool({
      actor,
      runId,
      executionId,
      toolName: "getUpcomingEvents",
      entityType: "CALENDAR_EVENT",
      input: {
        startAt: input.planningWindowStart,
        endAt: input.planningWindowEnd,
      },
      output: {
        scheduledEvents: eventsRes.items.length,
        availableFreeSlots: freeSlots.length,
      },
    });

    const totalFreeMinutes = freeSlots.reduce((sum, s) => sum + s.durationMinutes, 0);

    return {
      agentName: "CALENDAR",
      status: "COMPLETED",
      summary: `Found ${eventsRes.items.length} existing event(s) and ${freeSlots.length} open slot(s) (${Math.round(totalFreeMinutes / 60)}h available).`,
      insights: [
        `${eventsRes.items.length} scheduled commitment(s) and ${freeSlots.length} open focus windows detected in planning range.`,
      ],
      proposedActions: [],
      conflicts: [],
      warnings:
        freeSlots.length === 0
          ? ["No free slots >= 45m found in the requested planning window."]
          : [],
      handoffHints: ["Assign deep-work focus blocks only inside verified free slots."],
      data: {
        existingEvents: eventsRes.items.map(serializeEventSpan),
        freeSlots,
      },
    };
  }

  private async runKnowledgeAgent(
    actor: AuthenticatedUserContext,
    runId: string,
    executionId: string,
    input: SpecialistInput,
  ): Promise<SpecialistOutput> {
    let matches: Array<{ noteId: string; title: string; excerpt: string }>;

    if (this.services.noteRagService) {
      const chunks = await this.services.noteRagService.retrieveRelevantChunks(
        actor.userId,
        input.taskBrief,
        { topK: 4 },
      );
      matches = chunks.map((c) => ({
        noteId: c.noteId,
        title: c.title,
        excerpt: sanitizeUserDataFence(c.content).slice(0, 350),
      }));
    } else {
      const notesRes = await this.services.notesService.listNotes(actor, {
        page: 1,
        limit: 4,
        isArchived: false,
        includeDeleted: false,
        sortBy: "updatedAt",
        sortOrder: "desc",
      });
      matches = notesRes.items.map((n) => ({
        noteId: n.id,
        title: n.title,
        excerpt: sanitizeUserDataFence(n.contentMarkdown).slice(0, 350),
      }));
    }

    await this.auditReadTool({
      actor,
      runId,
      executionId,
      toolName: "searchNotes",
      entityType: "NOTE",
      input: { query: input.taskBrief.slice(0, 120) },
      output: { matchCount: matches.length },
    });

    return {
      agentName: "KNOWLEDGE",
      status: "COMPLETED",
      summary: `Retrieved ${matches.length} relevant personal note(s).`,
      insights: matches.map((m) => `Note "${m.title}": ${m.excerpt.slice(0, 120)}`),
      proposedActions: [],
      conflicts: [],
      warnings: [],
      handoffHints: [],
      data: { matchedNotes: matches },
    };
  }

  private async runReviewAgent(
    actor: AuthenticatedUserContext,
    runId: string,
    executionId: string,
  ): Promise<SpecialistOutput> {
    if (!this.services.analyticsService) {
      return {
        agentName: "REVIEW",
        status: "COMPLETED",
        summary: "Productivity review completed using task/calendar context.",
        insights: ["Detailed analytics aggregator unavailable in current runtime configuration."],
        proposedActions: [],
        conflicts: [],
        warnings: [],
        handoffHints: [],
        data: {},
      };
    }

    const summary = await this.services.analyticsService.getSummary(actor, { range: "7d" });

    await this.auditReadTool({
      actor,
      runId,
      executionId,
      toolName: "searchTasks",
      entityType: "ANALYTICS",
      input: { range: "7d" },
      output: {
        completionRate: summary.tasks.completionRate,
        scheduledMinutes: summary.calendar.scheduledMinutes,
      },
    });

    return {
      agentName: "REVIEW",
      status: "COMPLETED",
      summary: `7-day productivity review: ${summary.tasks.completed}/${summary.tasks.planned} tasks completed (${summary.tasks.completionRate}%), ${summary.calendar.scheduledMinutes}m scheduled focus.`,
      insights: [
        `Task completion rate: ${summary.tasks.completionRate}% (${summary.tasks.overdue} overdue).`,
        `Habit adherence: ${summary.habits.adherenceRate}% across ${summary.habits.activeCount} active habit(s).`,
      ],
      proposedActions: [],
      conflicts: [],
      warnings:
        summary.tasks.overdue > 0
          ? [`${summary.tasks.overdue} overdue task(s) may require reprioritization.`]
          : [],
      handoffHints: ["Balance next week's deep work blocks to address overdue items first."],
      data: { analyticsSummary: summary },
    };
  }

  private async runPlanningAgent(
    actor: AuthenticatedUserContext,
    runId: string,
    executionId: string,
    input: SpecialistInput,
  ): Promise<SpecialistOutput> {
    const upstream = input.upstreamFindings ?? {};
    let unfinishedTasks = Array.isArray(upstream.unfinishedTasks)
      ? (upstream.unfinishedTasks as Array<{
          id: string;
          title: string;
          priority: string;
          estimatedMinutes: number | null;
          dueAt: string | null;
          projectId: string | null;
        }>)
      : [];
    const activeProjects = Array.isArray(upstream.activeProjects)
      ? (upstream.activeProjects as Array<{
          id: string;
          title: string;
          targetEndDate: string | null;
          progressPercentage: number;
        }>)
      : [];
    const activeGoals = Array.isArray(upstream.activeGoals)
      ? (upstream.activeGoals as Array<{
          id: string;
          title: string;
          progressPercentage: number;
          confidence: string;
        }>)
      : [];
    let freeSlots = Array.isArray(upstream.freeSlots)
      ? (upstream.freeSlots as CalendarSlotWindow[])
      : [];

    // Fallback read if PLANNING ran directly without upstream TASK/CALENDAR steps
    if (freeSlots.length === 0) {
      freeSlots = await this.services.calendarService.findFreeSlots(actor, {
        startAt: input.planningWindowStart,
        endAt: input.planningWindowEnd,
        minDurationMinutes: 45,
        respectWorkingHours: true,
      });
    }
    if (unfinishedTasks.length === 0) {
      const taskRes = await this.services.tasksService.listTasks(actor, {
        page: 1,
        limit: 10,
        view: "all",
        includeSubtasks: true,
        sortBy: "dueAt",
        sortOrder: "asc",
      });
      unfinishedTasks = taskRes.items
        .filter((t) => t.status === "TODO" || t.status === "IN_PROGRESS")
        .map(serializeTaskSummary);
    }

    await this.auditReadTool({
      actor,
      runId,
      executionId,
      toolName: "getUpcomingEvents",
      entityType: "PLANNING",
      input: {
        planningWindowStart: input.planningWindowStart,
        planningWindowEnd: input.planningWindowEnd,
      },
      output: {
        candidateTasks: unfinishedTasks.length,
        candidateGoals: activeGoals.length,
        candidateProjects: activeProjects.length,
        freeSlotsCount: freeSlots.length,
      },
    });

    const proposedActions: SpecialistProposedAction[] = [];
    const warnings: string[] = [];
    const insights: string[] = [];

    // Build prioritized scheduling queue: urgent/unfinished tasks + deadline project milestone + goal focus
    type WorkItem = {
      title: string;
      durationMinutes: number;
      rationale: string;
      taskId?: string;
      projectId?: string;
      keySuffix: string;
    };

    const workQueue: WorkItem[] = [];

    for (const task of unfinishedTasks.slice(0, 4)) {
      workQueue.push({
        title: `Focus: ${task.title}`,
        durationMinutes: Math.min(Math.max(task.estimatedMinutes ?? 60, 30), 120),
        rationale: `Schedule dedicated execution block for unfinished ${task.priority} task "${task.title}"`,
        taskId: task.id,
        projectId: task.projectId ?? undefined,
        keySuffix: `task-${task.id}`,
      });
    }

    for (const project of activeProjects.slice(0, 1)) {
      workQueue.push({
        title: `Deadline Prep: ${project.title}`,
        durationMinutes: 60,
        rationale: `Prepare upcoming project deadline deliverables for "${project.title}" (${project.targetEndDate ?? "upcoming"})`,
        projectId: project.id,
        keySuffix: `proj-${project.id}`,
      });
    }

    for (const goal of activeGoals.slice(0, 2)) {
      workQueue.push({
        title: `Goal Progress: ${goal.title}`,
        durationMinutes: 60,
        rationale: `Advance active personal goal "${goal.title}" (${goal.progressPercentage}% complete)`,
        keySuffix: `goal-${goal.id}`,
      });
    }

    // Allocate into available free slots deterministically without overlapping
    let slotIndex = 0;
    let slotCursorMs = freeSlots[0] ? new Date(freeSlots[0].startAt).getTime() : 0;

    for (const work of workQueue) {
      let scheduled: { startAt: string; endAt: string } | null = null;
      const neededMs = work.durationMinutes * 60 * 1000;

      while (slotIndex < freeSlots.length) {
        const currentSlot = freeSlots[slotIndex]!;
        const slotStartMs = Math.max(new Date(currentSlot.startAt).getTime(), slotCursorMs);
        const slotEndMs = new Date(currentSlot.endAt).getTime();

        if (slotStartMs + neededMs <= slotEndMs) {
          scheduled = {
            startAt: new Date(slotStartMs).toISOString(),
            endAt: new Date(slotStartMs + neededMs).toISOString(),
          };
          // Leave 15-minute buffer between consecutive blocks
          slotCursorMs = slotStartMs + neededMs + 15 * 60 * 1000;
          break;
        }
        slotIndex += 1;
        slotCursorMs = freeSlots[slotIndex] ? new Date(freeSlots[slotIndex]!.startAt).getTime() : 0;
      }

      if (!scheduled) {
        warnings.push(
          `Capacity notice: insufficient open calendar slots to schedule "${work.title}" (${work.durationMinutes}m).`,
        );
        continue;
      }

      proposedActions.push({
        toolName: "createCalendarEvent",
        approvalTier: "TIER_1_WRITE",
        rationale: work.rationale,
        idempotencyKey: `plan-${runId.slice(0, 8)}-${work.keySuffix}`.slice(0, 120),
        arguments: {
          title: work.title.slice(0, 200),
          description: work.rationale,
          startAt: scheduled.startAt,
          endAt: scheduled.endAt,
          eventType: "FOCUS",
          taskId: work.taskId,
          projectId: work.projectId,
        },
      });
    }

    insights.push(
      `Synthesized ${proposedActions.length} proposed schedule block(s) across ${workQueue.length} prioritized work/goal items.`,
    );

    return {
      agentName: "PLANNING",
      status: "COMPLETED",
      summary: `Proposed ${proposedActions.length} non-overlapping schedule block(s) for user approval.`,
      insights,
      proposedActions,
      conflicts: [],
      warnings,
      handoffHints: [],
      data: {
        scheduledProposalsCount: proposedActions.length,
        unscheduledItemsCount: warnings.length,
      },
    };
  }
}

function serializeTaskSummary(t: TaskDto) {
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    dueAt: t.dueAt,
    estimatedMinutes: t.estimatedMinutes,
    projectId: t.projectId,
  };
}

function serializeProjectSummary(p: ProjectDto) {
  return {
    id: p.id,
    title: p.title,
    status: p.status,
    targetEndDate: p.targetEndDate,
    progressPercentage: p.progress.percentage,
  };
}

function serializeEventSpan(e: CalendarEventDto): ExistingCalendarSpan {
  return {
    id: e.id,
    title: e.title,
    startAt: e.startAt,
    endAt: e.endAt,
  };
}
