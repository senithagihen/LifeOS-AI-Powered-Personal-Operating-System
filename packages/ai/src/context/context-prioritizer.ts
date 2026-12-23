import { computeLexicalOverlap, tokenizeSearchTerms } from "../rag/chunker.js";
import type {
  AssembledContextResult,
  CalendarContextCandidate,
  ContextBudgetConfig,
  ContextCandidateBundle,
  GoalContextCandidate,
  HabitContextCandidate,
  KnowledgeChunkContextCandidate,
  TaskContextCandidate,
} from "./context.types.js";
import { estimateTokens, truncateToTokenBudget } from "./token-estimator.js";

const UNTRUSTED_FENCE_TAG_REGEX =
  /<\/?(user_data|system|instructions?|prompt|tool_call|function_call|developer|assistant)[^>]*>/gi;

function stripControlCharacters(text: string): string {
  let result = "";
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (
      code <= 0x08 ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    ) {
      continue;
    }
    result += text[i];
  }
  return result;
}

export function sanitizeUserDataFence(text: string): string {
  return stripControlCharacters(text).replace(UNTRUSTED_FENCE_TAG_REGEX, "").trim();
}

export interface QueryDomainWeights {
  tasks: number;
  calendar: number;
  goals: number;
  habits: number;
  notes: number;
}

export function inferQueryDomainWeights(query: string): QueryDomainWeights {
  const q = query.toLowerCase();
  const has = (pattern: RegExp) => pattern.test(q);
  return {
    tasks: has(/\btask|todo|overdue|priority|backlog|work|project|deadline|deliverable\b/)
      ? 1.5
      : 1.0,
    calendar: has(/\bcalendar|schedule|time|slot|free|meeting|block|tomorrow|morning|afternoon\b/)
      ? 1.6
      : 1.0,
    goals: has(/\bgoal|objective|milestone|target|quarter|annual|progress|confidence\b/)
      ? 1.5
      : 0.9,
    habits: has(/\bhabit|routine|streak|daily|check-?in|consistency\b/) ? 1.5 : 0.9,
    notes: has(/\bnote|doc|knowledge|summary|wrote|ideas?|research|spec|meeting notes?\b/)
      ? 1.6
      : 1.0,
  };
}

export function buildContextBudget(maxContextTokens = 3200): ContextBudgetConfig {
  const total = Math.max(400, Math.min(8000, maxContextTokens));
  return {
    totalContextTokens: total,
    profileTokens: Math.round(total * 0.08),
    summaryTokens: Math.round(total * 0.14),
    tasksTokens: Math.round(total * 0.24),
    calendarTokens: Math.round(total * 0.16),
    goalsHabitsTokens: Math.round(total * 0.16),
    notesTokens: Math.round(total * 0.22),
  };
}

function priorityScore(priority: TaskContextCandidate["priority"]): number {
  switch (priority) {
    case "URGENT":
      return 4;
    case "HIGH":
      return 3;
    case "MEDIUM":
      return 2;
    default:
      return 1;
  }
}

export function scoreAndFilterTasks(
  tasks: TaskContextCandidate[],
  queryTerms: string[],
  includeCompleted: boolean,
): TaskContextCandidate[] {
  const filtered = tasks.filter(
    (t) => t.status !== "CANCELLED" && (includeCompleted || t.status !== "DONE"),
  );
  return [...filtered].sort((a, b) => {
    const score = (task: TaskContextCandidate) => {
      const text = `${task.title} ${task.projectTitle ?? ""} ${task.tags.join(" ")}`;
      const lex = computeLexicalOverlap(queryTerms, text);
      return (
        lex * 6 +
        (task.isOverdue ? 4.5 : 0) +
        (task.isDueToday ? 3.5 : 0) +
        priorityScore(task.priority) * 0.9 +
        (task.status === "IN_PROGRESS" ? 1 : 0)
      );
    };
    return score(b) - score(a);
  });
}

export function scoreAndFilterCalendar(
  events: CalendarContextCandidate[],
  queryTerms: string[],
): CalendarContextCandidate[] {
  const active = events.filter((e) => e.status !== "CANCELLED");
  return [...active].sort((a, b) => {
    const score = (ev: CalendarContextCandidate) => {
      const lex = computeLexicalOverlap(queryTerms, `${ev.title} ${ev.eventType}`);
      return lex * 4 + (ev.hasConflict ? 2 : 0);
    };
    const diff = score(b) - score(a);
    if (Math.abs(diff) > 0.5) return diff;
    return a.startAt.localeCompare(b.startAt);
  });
}

export function scoreAndFilterGoals(
  goals: GoalContextCandidate[],
  queryTerms: string[],
): GoalContextCandidate[] {
  return [...goals].sort((a, b) => {
    const score = (g: GoalContextCandidate) => {
      const lex = computeLexicalOverlap(queryTerms, `${g.title} ${g.category}`);
      const riskBoost = g.confidence === "OFF_TRACK" ? 2 : g.confidence === "AT_RISK" ? 1.5 : 0.5;
      return lex * 5 + riskBoost;
    };
    return score(b) - score(a);
  });
}

export function scoreAndFilterHabits(
  habits: HabitContextCandidate[],
  queryTerms: string[],
): HabitContextCandidate[] {
  return [...habits].sort((a, b) => {
    const score = (h: HabitContextCandidate) => {
      const lex = computeLexicalOverlap(queryTerms, `${h.title} ${h.preferredWindow}`);
      return lex * 4 + (h.completedToday ? 0 : 1.5);
    };
    return score(b) - score(a);
  });
}

function compressTaskLine(t: TaskContextCandidate): string {
  const flags: string[] = [t.priority];
  if (t.isOverdue) flags.push("OVERDUE");
  else if (t.isDueToday) flags.push("DUE_TODAY");
  else if (t.dueAt) flags.push(`DUE:${t.dueAt.slice(0, 10)}`);
  if (t.estimatedMinutes) flags.push(`${t.estimatedMinutes}m`);
  const proj = t.projectTitle ? ` (${sanitizeUserDataFence(t.projectTitle)})` : "";
  return `- [${flags.join("|")}] ${sanitizeUserDataFence(t.title)}${proj}`;
}

function compressEventLine(ev: CalendarContextCandidate): string {
  const conflict = ev.hasConflict ? " [CONFLICT]" : "";
  return `- ${ev.startAt.slice(0, 16)}..${ev.endAt.slice(11, 16)} [${ev.eventType}/${ev.status}]${conflict} ${sanitizeUserDataFence(ev.title)}`;
}

function compressGoalLine(g: GoalContextCandidate): string {
  const target = g.targetDate ? ` target:${g.targetDate}` : "";
  return `- [${g.confidence}|${g.progressPercentage}%] ${sanitizeUserDataFence(g.title)} (${g.category}${target})`;
}

function compressHabitLine(h: HabitContextCandidate): string {
  const todayState = h.completedToday ? "DONE" : "OPEN";
  return `- [${todayState}|${h.currentStreak}d streak|${h.completionRate30d}%] ${sanitizeUserDataFence(h.title)} (${h.preferredWindow})`;
}

function compressNoteLine(chunk: KnowledgeChunkContextCandidate, maxSnippetTokens: number): string {
  const header = `[Note: ${sanitizeUserDataFence(chunk.title)}${chunk.headingPath ? ` > ${sanitizeUserDataFence(chunk.headingPath)}` : ""} | score:${chunk.score.toFixed(2)}]`;
  const excerpt = truncateToTokenBudget(sanitizeUserDataFence(chunk.content), maxSnippetTokens);
  return `${header}\n${excerpt}`;
}

function fitLinesToBudget<T>(
  items: T[],
  formatter: (item: T) => string,
  budgetTokens: number,
): { lines: string[]; usedTokens: number; kept: T[]; truncated: boolean } {
  const lines: string[] = [];
  const kept: T[] = [];
  let usedTokens = 0;

  for (const item of items) {
    const formatted = formatter(item);
    const tokens = estimateTokens(formatted);
    if (usedTokens + tokens > budgetTokens) {
      return { lines, usedTokens, kept, truncated: true };
    }
    lines.push(formatted);
    kept.push(item);
    usedTokens += tokens;
  }

  return { lines, usedTokens, kept, truncated: false };
}

export function assembleTokenAwareContext(
  bundle: ContextCandidateBundle,
  query: string,
  options: {
    maxContextTokens?: number;
    includeCompletedTasks?: boolean;
  } = {},
): AssembledContextResult {
  const queryTerms = tokenizeSearchTerms(query);
  const weights = inferQueryDomainWeights(query);
  const budget = buildContextBudget(options.maxContextTokens ?? 3200);

  // Re-weight domain budgets dynamically based on query intent
  const weightSum =
    weights.tasks + weights.calendar + weights.goals + weights.habits + weights.notes;
  const remainingPool = Math.max(
    200,
    budget.totalContextTokens - budget.profileTokens - budget.summaryTokens,
  );
  const tasksBudget = Math.round((weights.tasks / weightSum) * remainingPool);
  const calendarBudget = Math.round((weights.calendar / weightSum) * remainingPool);
  const goalsHabitsBudget = Math.round(
    ((weights.goals + weights.habits) / weightSum) * remainingPool,
  );
  const notesBudget = Math.max(
    120,
    remainingPool - tasksBudget - calendarBudget - goalsHabitsBudget,
  );

  const profileBlock = truncateToTokenBudget(
    [
      `<user_data type="profile" readonly="true">`,
      `Name: ${sanitizeUserDataFence(bundle.profile.displayName)}`,
      `Timezone: ${bundle.profile.timezone} | Local Date: ${bundle.profile.localDate} | Work Hours: ${bundle.profile.workHoursStart}-${bundle.profile.workHoursEnd}`,
      `Focus Areas: ${bundle.profile.focusAreas.map(sanitizeUserDataFence).join(", ") || "General"}`,
      `</user_data>`,
    ].join("\n"),
    budget.profileTokens,
  );

  const summaryBlock = bundle.conversationSummary
    ? truncateToTokenBudget(
        `<user_data type="conversation_summary" readonly="true">\n${sanitizeUserDataFence(bundle.conversationSummary)}\n</user_data>`,
        budget.summaryTokens,
      )
    : "";

  const rankedTasks = scoreAndFilterTasks(
    bundle.tasks,
    queryTerms,
    Boolean(options.includeCompletedTasks),
  );
  const tasksFit = fitLinesToBudget(rankedTasks, compressTaskLine, tasksBudget);

  const rankedEvents = scoreAndFilterCalendar(bundle.calendarEvents, queryTerms);
  const eventsFit = fitLinesToBudget(rankedEvents, compressEventLine, calendarBudget);

  const halfGh = Math.max(60, Math.floor(goalsHabitsBudget / 2));
  const rankedGoals = scoreAndFilterGoals(bundle.goals, queryTerms);
  const goalsFit = fitLinesToBudget(rankedGoals, compressGoalLine, halfGh);

  const rankedHabits = scoreAndFilterHabits(bundle.habits, queryTerms);
  const habitsFit = fitLinesToBudget(
    rankedHabits,
    compressHabitLine,
    goalsHabitsBudget - goalsFit.usedTokens,
  );

  const sortedNotes = [...bundle.knowledgeChunks].sort((a, b) => b.score - a.score);
  const notesFit = fitLinesToBudget(
    sortedNotes,
    (chunk) => compressNoteLine(chunk, Math.min(220, Math.floor(notesBudget / 2))),
    notesBudget,
  );

  const truncatedDomains: string[] = [];
  if (tasksFit.truncated) truncatedDomains.push("tasks");
  if (eventsFit.truncated) truncatedDomains.push("calendar");
  if (goalsFit.truncated) truncatedDomains.push("goals");
  if (habitsFit.truncated) truncatedDomains.push("habits");
  if (notesFit.truncated) truncatedDomains.push("notes");

  const blocks = [profileBlock];
  if (summaryBlock) blocks.push(summaryBlock);
  if (tasksFit.lines.length > 0) {
    blocks.push(
      `<user_data type="tasks" readonly="true">\n${tasksFit.lines.join("\n")}\n</user_data>`,
    );
  }
  if (eventsFit.lines.length > 0) {
    blocks.push(
      `<user_data type="calendar" readonly="true">\n${eventsFit.lines.join("\n")}\n</user_data>`,
    );
  }
  if (goalsFit.lines.length > 0) {
    blocks.push(
      `<user_data type="goals" readonly="true">\n${goalsFit.lines.join("\n")}\n</user_data>`,
    );
  }
  if (habitsFit.lines.length > 0) {
    blocks.push(
      `<user_data type="habits" readonly="true">\n${habitsFit.lines.join("\n")}\n</user_data>`,
    );
  }
  if (notesFit.lines.length > 0) {
    blocks.push(
      `<user_data type="knowledge_notes" readonly="true">\n${notesFit.lines.join("\n---\n")}\n</user_data>`,
    );
  }

  const contextXml = truncateToTokenBudget(blocks.join("\n\n"), budget.totalContextTokens);

  return {
    contextXml,
    selectedKnowledgeChunks: notesFit.kept,
    telemetry: {
      estimatedContextTokens: estimateTokens(contextXml),
      budgetTokens: budget.totalContextTokens,
      includedTasks: tasksFit.kept.length,
      includedEvents: eventsFit.kept.length,
      includedGoals: goalsFit.kept.length,
      includedHabits: habitsFit.kept.length,
      includedNoteChunks: notesFit.kept.length,
      truncatedDomains,
      summarizedHistoryTurns: bundle.summarizedHistoryTurns ?? 0,
    },
  };
}
