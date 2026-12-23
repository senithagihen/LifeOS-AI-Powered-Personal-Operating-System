import type {
  ExecutionPlanDto,
  ExecutionPlanStep,
  LifeOsAgentName,
  TaskComplexity,
} from "@lifeos/shared";
import { getAgentDefinition } from "./agent-definitions.js";

const DOMAIN_SIGNAL_PATTERNS: Record<Exclude<LifeOsAgentName, "ORCHESTRATOR">, RegExp[]> = {
  TASK: [
    /\btasks?\b/i,
    /\btodo\b/i,
    /\bunfinished\b/i,
    /\bproject\b/i,
    /\bdeadline\b/i,
    /\boverdue\b/i,
  ],
  PLANNING: [
    /\borganize\b/i,
    /\bplan\b/i,
    /\bnext week\b/i,
    /\bthis week\b/i,
    /\bschedule my\b/i,
    /\broadmap\b/i,
    /\bprioritize\b/i,
    /\bprepare\b/i,
  ],
  GOAL: [
    /\bgoals?\b/i,
    /\bhabits?\b/i,
    /\bstreak\b/i,
    /\btarget\b/i,
    /\bmilestone\b/i,
    /\bpersonal goals?\b/i,
  ],
  CALENDAR: [
    /\bcalendar\b/i,
    /\bschedule\b/i,
    /\bevents?\b/i,
    /\bfree slots?\b/i,
    /\btime[- ]?block/i,
    /\bnext week\b/i,
    /\btomorrow\b/i,
  ],
  KNOWLEDGE: [
    /\bnotes?\b/i,
    /\bknowledge\b/i,
    /\bwhat did i write\b/i,
    /\bjourn(al|ey)\b/i,
    /\bdocs?\b/i,
  ],
  REVIEW: [
    /\breview\b/i,
    /\bproductivity\b/i,
    /\banalytics\b/i,
    /\bretrospective\b/i,
    /\bhow did i do\b/i,
    /\bsummary of my week\b/i,
  ],
};

const AMBIGUOUS_DESTRUCTIVE_PATTERNS = [
  /^\s*(delete|clear|wipe|remove|erase)\s+(everything|all|it|them|my stuff)\s*[.!?]*$/i,
  /^\s*(reschedule|move|change)\s+(it|that|this|everything)\s*[.!?]*$/i,
  /\b(clean up|wipe|erase)\s+(all\s+)?(my\s+)?(everything|stuff|items)\b/i,
  /\b(delete|remove)\s+(all\s+)?(my\s+)?old\s+(items|things|stuff)\b/i,
  /\b(update|reschedule)\s+(all\s+)?(my\s+)?(everything|stuff)\b/i,
];

function countPatternHits(text: string, patterns: readonly RegExp[]): number {
  let score = 0;
  for (const re of patterns) {
    if (re.test(text)) score += 1;
  }
  return score;
}

export interface ExecutionPlannerOptions {
  maxSpecialistSteps?: number;
  defaultTokenBudget?: number;
  forceMultiAgent?: boolean;
}

export function createDeterministicExecutionPlan(
  userMessage: string,
  options: ExecutionPlannerOptions = {},
): ExecutionPlanDto {
  const maxSteps = Math.max(1, Math.min(options.maxSpecialistSteps ?? 4, 5));
  const tokenBudget = Math.max(800, Math.min(options.defaultTokenBudget ?? 3600, 8000));
  const trimmed = userMessage.trim();

  // Check for essential clarification first
  const isAmbiguousDestructive = AMBIGUOUS_DESTRUCTIVE_PATTERNS.some((re) => re.test(trimmed));
  if (isAmbiguousDestructive) {
    return {
      complexity: "SIMPLE",
      primaryIntent: "clarification_required",
      requiresClarification: true,
      clarifyingQuestions: [
        "Which specific tasks, calendar events, or projects should I modify?",
        "What target date or time window would you like me to use?",
      ],
      tokenBudget: 1000,
      maxSteps: 1,
      steps: [],
    };
  }

  const scores: Array<{ agent: Exclude<LifeOsAgentName, "ORCHESTRATOR">; score: number }> = [
    { agent: "TASK", score: countPatternHits(trimmed, DOMAIN_SIGNAL_PATTERNS.TASK) },
    { agent: "GOAL", score: countPatternHits(trimmed, DOMAIN_SIGNAL_PATTERNS.GOAL) },
    { agent: "CALENDAR", score: countPatternHits(trimmed, DOMAIN_SIGNAL_PATTERNS.CALENDAR) },
    { agent: "KNOWLEDGE", score: countPatternHits(trimmed, DOMAIN_SIGNAL_PATTERNS.KNOWLEDGE) },
    { agent: "REVIEW", score: countPatternHits(trimmed, DOMAIN_SIGNAL_PATTERNS.REVIEW) },
    { agent: "PLANNING", score: countPatternHits(trimmed, DOMAIN_SIGNAL_PATTERNS.PLANNING) },
  ];

  const matchedSpecialists = scores
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.agent);

  const uniqueMatched = [...new Set(matchedSpecialists)];
  const hasMultiDayHorizon = /\b(next week|this week|next month|horizon|multi[- ]day)\b/i.test(
    trimmed,
  );
  const hasPlanningIntent =
    options.forceMultiAgent === true ||
    (uniqueMatched.includes("PLANNING") && (uniqueMatched.length >= 2 || hasMultiDayHorizon));

  // When multi-agent planning is needed, gather relevant domains first before PLANNING synthesizes
  const orderedAgents: Exclude<LifeOsAgentName, "ORCHESTRATOR">[] = [];
  if (hasPlanningIntent) {
    // Prioritize explicitly matched specialists first before adding default planning context agents
    for (const matched of uniqueMatched) {
      if (matched !== "PLANNING" && !orderedAgents.includes(matched)) {
        orderedAgents.push(matched);
      }
    }
    const fallbacks: readonly Exclude<LifeOsAgentName, "ORCHESTRATOR">[] = options.forceMultiAgent
      ? ["TASK", "CALENDAR", "GOAL"]
      : ["TASK", "CALENDAR"];
    for (const fallback of fallbacks) {
      if (!orderedAgents.includes(fallback)) {
        orderedAgents.push(fallback);
      }
    }
    orderedAgents.push("PLANNING");
  } else if (uniqueMatched.length === 1 && uniqueMatched[0] === "PLANNING") {
    orderedAgents.push("TASK");
  } else {
    orderedAgents.push(...uniqueMatched);
  }

  // Cap specialist executions strictly to maxSteps (preserving PLANNING last if present)
  let boundedAgents = orderedAgents.slice(0, maxSteps);
  if (orderedAgents.includes("PLANNING") && !boundedAgents.includes("PLANNING")) {
    boundedAgents = [...orderedAgents.slice(0, Math.max(0, maxSteps - 1)), "PLANNING"];
  }

  const complexity: TaskComplexity =
    hasPlanningIntent ||
    options.forceMultiAgent === true ||
    (uniqueMatched.includes("REVIEW") && uniqueMatched.length >= 2)
      ? "MULTI_AGENT"
      : boundedAgents.length >= 1
        ? "SINGLE_DOMAIN"
        : "SIMPLE";

  const steps: ExecutionPlanStep[] = boundedAgents.map((agentName, idx) => {
    const def = getAgentDefinition(agentName);
    return {
      stepOrder: idx + 1,
      agentName,
      phase: agentName === "PLANNING" ? "SYNTHESIS" : "PARALLEL_GATHER",
      taskBrief: buildStepBrief(agentName, trimmed),
      timeoutMs: def.limits.defaultTimeoutMs,
      allowedTools: [
        ...def.permissions.allowedReadTools,
        ...def.permissions.allowedProposeWriteTools,
      ],
    };
  });

  const primaryIntent = hasPlanningIntent
    ? "multi_domain_planning"
    : boundedAgents.length > 0
      ? `domain_${boundedAgents.map((a) => a.toLowerCase()).join("_")}`
      : "general_coaching";

  return {
    complexity,
    primaryIntent,
    requiresClarification: false,
    clarifyingQuestions: [],
    tokenBudget,
    maxSteps,
    steps,
  };
}

function buildStepBrief(
  agent: Exclude<LifeOsAgentName, "ORCHESTRATOR">,
  userMessage: string,
): string {
  const snippet = userMessage.replace(/\s+/g, " ").slice(0, 180);
  switch (agent) {
    case "TASK":
      return `Inspect unfinished/overdue tasks and active project deadlines relevant to: "${snippet}"`;
    case "GOAL":
      return `Inspect active goals, progress percentages, and habit adherence relevant to: "${snippet}"`;
    case "CALENDAR":
      return `Inspect scheduled events and compute conflict-free working-hour slots for: "${snippet}"`;
    case "KNOWLEDGE":
      return `Search relevant personal notes for context related to: "${snippet}"`;
    case "REVIEW":
      return `Compute recent productivity analytics metrics and bottlenecks for: "${snippet}"`;
    case "PLANNING":
      return `Synthesize unfinished tasks, goal milestones, project deadlines, and free slots into conflict-free schedule proposals for: "${snippet}"`;
  }
}
