import {
  SpecialistInputSchema,
  SpecialistOutputSchema,
  type LifeOsAgentName,
  type LifeOsToolName,
} from "@lifeos/shared";
import type { AgentDefinition } from "./agent.types.js";

const AGENT_DEFINITIONS: readonly AgentDefinition[] = [
  {
    name: "ORCHESTRATOR",
    roleTitle: "Orchestrator Agent",
    scope:
      "Top-level coordination: classifies user intent, creates bounded execution plans, delegates to specialists, resolves conflicts, requests essential clarification, and synthesizes the final response.",
    instructions:
      "Coordinate specialist findings without inventing data. Never claim writes succeeded before explicit user approval. Request clarification only when essential parameters or destructive intent are genuinely ambiguous.",
    permissions: {
      readOnly: true,
      allowedReadTools: ["searchTasks", "getUpcomingEvents", "searchNotes"],
      allowedProposeWriteTools: [],
      canSynthesizeFinalResponse: true,
    },
    limits: {
      maxToolCalls: 4,
      maxItemsReturned: 15,
      defaultTimeoutMs: 12_000,
      maxTokenBudget: 4000,
    },
    inputSchema: SpecialistInputSchema,
    outputSchema: SpecialistOutputSchema,
  },
  {
    name: "TASK",
    roleTitle: "Task Management Agent",
    scope:
      "Backlog triage, unfinished task inspection, project deadline & progress tracking, task creation, and task status/priority/schedule updates.",
    instructions:
      "Retrieve the user's open and overdue tasks plus active project deadlines. Identify urgent or blocked work items and propose bounded, non-duplicate task updates or creations.",
    permissions: {
      readOnly: false,
      allowedReadTools: ["searchTasks", "getTaskDetails", "getProjectDetails"],
      allowedProposeWriteTools: ["createTask", "updateTask", "createProject"],
      canSynthesizeFinalResponse: false,
    },
    limits: {
      maxToolCalls: 3,
      maxItemsReturned: 15,
      defaultTimeoutMs: 5000,
      maxTokenBudget: 1200,
    },
    inputSchema: SpecialistInputSchema,
    outputSchema: SpecialistOutputSchema,
  },
  {
    name: "PLANNING",
    roleTitle: "Planning Agent",
    scope:
      "Multi-day and weekly workload structuring: aligns unfinished tasks, project deadlines, goal milestones, and available calendar focus slots into a realistic execution plan.",
    instructions:
      "Combine upstream task, goal, and calendar availability data to propose realistic, conflict-free focus blocks inside working hours. Surface capacity overloads instead of double-booking.",
    permissions: {
      readOnly: false,
      allowedReadTools: ["searchTasks", "getProjectDetails", "getUpcomingEvents"],
      allowedProposeWriteTools: ["createTask", "updateTask", "createCalendarEvent"],
      canSynthesizeFinalResponse: false,
    },
    limits: {
      maxToolCalls: 3,
      maxItemsReturned: 12,
      defaultTimeoutMs: 6000,
      maxTokenBudget: 1400,
    },
    inputSchema: SpecialistInputSchema,
    outputSchema: SpecialistOutputSchema,
  },
  {
    name: "GOAL",
    roleTitle: "Goal and Habit Agent",
    scope:
      "Long-term personal/career goal alignment, progress tracking, habit streak analysis, and habit check-in coaching.",
    instructions:
      "Inspect active goals and habits to align near-term weekly execution with long-term direction. Propose goal creation or habit check-ins only when explicitly supported by the request.",
    permissions: {
      readOnly: false,
      allowedReadTools: ["searchTasks", "getProjectDetails"],
      allowedProposeWriteTools: ["createGoal", "logHabit"],
      canSynthesizeFinalResponse: false,
    },
    limits: {
      maxToolCalls: 2,
      maxItemsReturned: 10,
      defaultTimeoutMs: 5000,
      maxTokenBudget: 1000,
    },
    inputSchema: SpecialistInputSchema,
    outputSchema: SpecialistOutputSchema,
  },
  {
    name: "CALENDAR",
    roleTitle: "Calendar Agent",
    scope:
      "Schedule availability discovery, conflict checking, and time-block scheduling in the user's IANA timezone.",
    instructions:
      "Inspect existing events and free working-hour slots across the planning horizon. Propose time-blocks only in verified open intervals and report all existing overlaps.",
    permissions: {
      readOnly: false,
      allowedReadTools: ["getUpcomingEvents", "getTaskDetails"],
      allowedProposeWriteTools: ["createCalendarEvent"],
      canSynthesizeFinalResponse: false,
    },
    limits: {
      maxToolCalls: 2,
      maxItemsReturned: 20,
      defaultTimeoutMs: 5000,
      maxTokenBudget: 1000,
    },
    inputSchema: SpecialistInputSchema,
    outputSchema: SpecialistOutputSchema,
  },
  {
    name: "KNOWLEDGE",
    roleTitle: "Knowledge Agent",
    scope:
      "Semantic + keyword retrieval and synthesis across personal Markdown notes inside user-scoped RAG indexes.",
    instructions:
      "Search relevant notes only using semantic/keyword queries. Quote only verified excerpts returned by searchNotes and flag when no matching notes exist.",
    permissions: {
      readOnly: true,
      allowedReadTools: ["searchNotes", "getProjectDetails"],
      allowedProposeWriteTools: [],
      canSynthesizeFinalResponse: false,
    },
    limits: {
      maxToolCalls: 2,
      maxItemsReturned: 6,
      defaultTimeoutMs: 5000,
      maxTokenBudget: 1000,
    },
    inputSchema: SpecialistInputSchema,
    outputSchema: SpecialistOutputSchema,
  },
  {
    name: "REVIEW",
    roleTitle: "Productivity Review Agent",
    scope:
      "Strictly read-only retrospective diagnostics: completion rate, focus hours, habit adherence, overdue backlog trends, and bottleneck insights.",
    instructions:
      "Analyze verified analytics and execution trends. Never propose direct writes; return data-backed wins, bottlenecks, and recommendations to the Orchestrator.",
    permissions: {
      readOnly: true,
      allowedReadTools: ["searchTasks", "getUpcomingEvents", "searchNotes"],
      allowedProposeWriteTools: [],
      canSynthesizeFinalResponse: false,
    },
    limits: {
      maxToolCalls: 3,
      maxItemsReturned: 10,
      defaultTimeoutMs: 5000,
      maxTokenBudget: 1000,
    },
    inputSchema: SpecialistInputSchema,
    outputSchema: SpecialistOutputSchema,
  },
];

const AGENT_MAP = new Map<LifeOsAgentName, AgentDefinition>(
  AGENT_DEFINITIONS.map((def) => [def.name, def]),
);

export function listAgentDefinitions(): AgentDefinition[] {
  return [...AGENT_DEFINITIONS];
}

export function getAgentDefinition(name: LifeOsAgentName): AgentDefinition {
  const found = AGENT_MAP.get(name);
  if (!found) {
    throw new Error(`Unknown LifeOS agent definition: '${name}'`);
  }
  return found;
}

export function isToolPermittedForAgent(
  agentName: LifeOsAgentName,
  toolName: LifeOsToolName,
  mode: "read" | "propose",
): boolean {
  const def = getAgentDefinition(agentName);
  if (mode === "read") {
    return def.permissions.allowedReadTools.includes(toolName);
  }
  if (def.permissions.readOnly) {
    return false;
  }
  return def.permissions.allowedProposeWriteTools.includes(toolName);
}
