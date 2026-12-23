import type { CalendarEventDto, GoalDto, NoteDto, ProjectDto, TaskDto } from "@lifeos/shared";

const MAX_EXCERPT_LENGTH = 500;
const SECRET_LIKE_PATTERN =
  /(sk_(live|test)_[a-zA-Z0-9]+|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._-]{16,})/g;

export function redactSensitivePatterns(text: string): string {
  return text.replace(SECRET_LIKE_PATTERN, "[REDACTED]");
}

export function sanitizeTaskSummary(task: TaskDto) {
  return {
    id: task.id,
    projectId: task.projectId,
    parentTaskId: task.parentTaskId,
    title: redactSensitivePatterns(task.title),
    status: task.status,
    priority: task.priority,
    dueAt: task.dueAt,
    scheduledDate: task.scheduledDate,
    estimatedMinutes: task.estimatedMinutes,
    tags: task.tags,
    subtaskStats: task.subtaskStats,
    updatedAt: task.updatedAt,
  };
}

export function sanitizeTaskDetails(task: TaskDto) {
  return {
    ...sanitizeTaskSummary(task),
    description: task.description ? redactSensitivePatterns(task.description).slice(0, 2000) : null,
    completedAt: task.completedAt,
    createdAt: task.createdAt,
  };
}

export function sanitizeProjectSummary(project: ProjectDto) {
  return {
    id: project.id,
    goalId: project.goalId,
    title: redactSensitivePatterns(project.title),
    description: project.description
      ? redactSensitivePatterns(project.description).slice(0, MAX_EXCERPT_LENGTH)
      : null,
    status: project.status,
    targetStartDate: project.targetStartDate,
    targetEndDate: project.targetEndDate,
    progress: project.progress,
    milestones: project.milestones?.map((m) => ({
      id: m.id,
      title: redactSensitivePatterns(m.title),
      dueDate: m.dueDate,
      isCompleted: m.isCompleted,
    })),
    updatedAt: project.updatedAt,
  };
}

export function sanitizeCalendarEvent(event: CalendarEventDto) {
  return {
    id: event.id,
    title: redactSensitivePatterns(event.title),
    startAt: event.startAt,
    endAt: event.endAt,
    isAllDay: event.isAllDay,
    eventType: event.eventType,
    status: event.status,
    location: event.location ? redactSensitivePatterns(event.location) : null,
    taskId: event.taskId,
    projectId: event.projectId,
  };
}

export function sanitizeNoteExcerpt(note: NoteDto) {
  return {
    id: note.id,
    title: redactSensitivePatterns(note.title),
    folder: note.folder,
    tags: note.tags.map((t) => t.slug),
    excerpt: redactSensitivePatterns(note.contentMarkdown).slice(0, MAX_EXCERPT_LENGTH),
    truncated: note.contentMarkdown.length > MAX_EXCERPT_LENGTH,
    updatedAt: note.updatedAt,
  };
}

export function sanitizeGoalProgress(goal: GoalDto) {
  return {
    id: goal.id,
    title: redactSensitivePatterns(goal.title),
    category: goal.category,
    timeframe: goal.timeframe,
    targetDate: goal.targetDate,
    metricType: goal.metricType,
    startValue: goal.startValue,
    targetValue: goal.targetValue,
    currentValue: goal.currentValue,
    unit: goal.unit,
    confidence: goal.confidence,
    status: goal.status,
    progressPercentage: goal.progressPercentage,
    linkedProjectCount: goal.linkedProjectCount,
    linkedHabitCount: goal.linkedHabitCount,
    updatedAt: goal.updatedAt,
  };
}
