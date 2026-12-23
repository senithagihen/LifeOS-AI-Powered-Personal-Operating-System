import type { AiContextTelemetry } from "@lifeos/shared";

export interface UserProfileContextData {
  userId: string;
  displayName: string;
  timezone: string;
  workHoursStart: string;
  workHoursEnd: string;
  focusAreas: string[];
  localDate: string;
}

export interface TaskContextCandidate {
  id: string;
  title: string;
  status: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  dueAt: string | null;
  estimatedMinutes: number | null;
  projectTitle: string | null;
  tags: string[];
  isOverdue: boolean;
  isDueToday: boolean;
}

export interface GoalContextCandidate {
  id: string;
  title: string;
  category: string;
  timeframe: string;
  confidence: string;
  progressPercentage: number;
  targetDate: string | null;
}

export interface HabitContextCandidate {
  id: string;
  title: string;
  preferredWindow: string;
  completedToday: boolean;
  currentStreak: number;
  completionRate30d: number;
}

export interface CalendarContextCandidate {
  id: string;
  title: string;
  eventType: string;
  status: string;
  startAt: string;
  endAt: string;
  hasConflict: boolean;
}

export interface KnowledgeChunkContextCandidate {
  noteId: string;
  title: string;
  chunkIndex: number;
  headingPath: string | null;
  folder: string | null;
  tagSlugs: string[];
  content: string;
  score: number;
}

export interface ContextCandidateBundle {
  profile: UserProfileContextData;
  tasks: TaskContextCandidate[];
  goals: GoalContextCandidate[];
  habits: HabitContextCandidate[];
  calendarEvents: CalendarContextCandidate[];
  knowledgeChunks: KnowledgeChunkContextCandidate[];
  conversationSummary?: string | null;
  summarizedHistoryTurns?: number;
}

export interface ContextBudgetConfig {
  totalContextTokens: number;
  profileTokens: number;
  summaryTokens: number;
  tasksTokens: number;
  calendarTokens: number;
  goalsHabitsTokens: number;
  notesTokens: number;
}

export interface AssembledContextResult {
  contextXml: string;
  telemetry: AiContextTelemetry;
  selectedKnowledgeChunks: KnowledgeChunkContextCandidate[];
}
