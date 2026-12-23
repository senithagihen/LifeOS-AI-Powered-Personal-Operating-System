import { describe, expect, it } from "vitest";
import {
  createDeterministicExecutionPlan,
  getAgentDefinition,
  isToolPermittedForAgent,
  listAgentDefinitions,
  resolveActionPlanConflicts,
} from "../index.js";

describe("Multi-Agent Definitions, Planner & Conflict Resolver", () => {
  it("defines all 7 logical agents with scoped permissions and schemas", () => {
    const all = listAgentDefinitions();
    expect(all.map((a) => a.name)).toEqual([
      "ORCHESTRATOR",
      "TASK",
      "PLANNING",
      "GOAL",
      "CALENDAR",
      "KNOWLEDGE",
      "REVIEW",
    ]);

    for (const def of all) {
      expect(def.scope.length).toBeGreaterThan(20);
      expect(def.instructions.length).toBeGreaterThan(20);
      expect(def.limits.defaultTimeoutMs).toBeGreaterThan(0);
    }

    // Strict permission boundaries
    expect(getAgentDefinition("REVIEW").permissions.readOnly).toBe(true);
    expect(isToolPermittedForAgent("REVIEW", "createTask", "propose")).toBe(false);
    expect(isToolPermittedForAgent("KNOWLEDGE", "searchNotes", "read")).toBe(true);
    expect(isToolPermittedForAgent("KNOWLEDGE", "createGoal", "propose")).toBe(false);
    expect(isToolPermittedForAgent("TASK", "createTask", "propose")).toBe(true);
    expect(isToolPermittedForAgent("TASK", "createGoal", "propose")).toBe(false);
    expect(isToolPermittedForAgent("GOAL", "logHabit", "propose")).toBe(true);
    expect(isToolPermittedForAgent("CALENDAR", "createCalendarEvent", "propose")).toBe(true);
  });

  it("plans complex multi-agent execution for weekly organization and flags ambiguous destructive requests", () => {
    const plan = createDeterministicExecutionPlan(
      "Organize my next week. I have three unfinished tasks, two personal goals and an upcoming project deadline.",
    );

    expect(plan.complexity).toBe("MULTI_AGENT");
    expect(plan.requiresClarification).toBe(false);
    expect(plan.steps.length).toBeLessThanOrEqual(plan.maxSteps);

    const agentSequence = plan.steps.map((s) => s.agentName);
    expect(agentSequence).toContain("TASK");
    expect(agentSequence).toContain("GOAL");
    expect(agentSequence).toContain("CALENDAR");
    expect(agentSequence[agentSequence.length - 1]).toBe("PLANNING");

    // Essential clarification path avoids unnecessary planning or writes
    const ambiguous = createDeterministicExecutionPlan("Delete everything");
    expect(ambiguous.requiresClarification).toBe(true);
    expect(ambiguous.clarifyingQuestions.length).toBeGreaterThan(0);
    expect(ambiguous.steps).toHaveLength(0);
  });

  it("deduplicates actions and auto-shifts conflicting calendar proposals to free slots", () => {
    const existingStart = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const existingEnd = new Date(existingStart.getTime() + 60 * 60 * 1000);
    const freeStart = new Date(existingEnd.getTime() + 60 * 60 * 1000);
    const freeEnd = new Date(freeStart.getTime() + 3 * 60 * 60 * 1000);

    const result = resolveActionPlanConflicts({
      proposals: [
        {
          toolName: "createTask",
          approvalTier: "TIER_1_WRITE",
          rationale: "From Task Agent",
          arguments: { title: "Review Spec", priority: "HIGH" },
        },
        {
          toolName: "createTask",
          approvalTier: "TIER_1_WRITE",
          rationale: "Duplicate from Planning Agent",
          arguments: { title: "  review   spec ", priority: "MEDIUM" },
        },
        {
          toolName: "createCalendarEvent",
          approvalTier: "TIER_1_WRITE",
          rationale: "Overlaps existing standup",
          arguments: {
            title: "Architecture Deep Work",
            startAt: existingStart.toISOString(),
            endAt: existingEnd.toISOString(),
            eventType: "FOCUS",
          },
        },
      ],
      existingEvents: [
        {
          id: "evt-1",
          title: "Team Standup",
          startAt: existingStart.toISOString(),
          endAt: existingEnd.toISOString(),
        },
      ],
      availableFreeSlots: [
        {
          startAt: freeStart.toISOString(),
          endAt: freeEnd.toISOString(),
          durationMinutes: 180,
        },
      ],
    });

    expect(result.resolvedActions).toHaveLength(2);
    expect(result.conflicts.some((c) => c.kind === "DUPLICATE_ACTION")).toBe(true);
    expect(result.conflicts.some((c) => c.kind === "CALENDAR_OVERLAP")).toBe(true);

    const shiftedEvent = result.resolvedActions.find((a) => a.toolName === "createCalendarEvent");
    expect(shiftedEvent?.arguments.startAt).toBe(freeStart.toISOString());
  });
});
