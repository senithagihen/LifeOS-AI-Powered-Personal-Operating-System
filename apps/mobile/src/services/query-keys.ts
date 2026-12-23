export const mobileQueryKeys = {
  userProfile: ["user", "me"] as const,
  tasks: (params?: Record<string, unknown>) => ["tasks", params ?? {}] as const,
  task: (id: string) => ["tasks", "detail", id] as const,
  projects: (params?: Record<string, unknown>) => ["projects", params ?? {}] as const,
  project: (id: string) => ["projects", "detail", id] as const,
  goals: (params?: Record<string, unknown>) => ["goals", params ?? {}] as const,
  goal: (id: string) => ["goals", "detail", id] as const,
  habits: (params?: Record<string, unknown>) => ["habits", params ?? {}] as const,
  habitLogs: (id: string, params?: Record<string, unknown>) =>
    ["habits", id, "logs", params ?? {}] as const,
  calendarEvents: (params?: Record<string, unknown>) =>
    ["calendar", "events", params ?? {}] as const,
  freeSlots: (params?: Record<string, unknown>) =>
    ["calendar", "free-slots", params ?? {}] as const,
  notes: (params?: Record<string, unknown>) => ["notes", params ?? {}] as const,
  note: (id: string) => ["notes", "detail", id] as const,
  noteTags: ["notes", "tags"] as const,
  notifications: (params?: Record<string, unknown>) => ["notifications", params ?? {}] as const,
  notificationPreferences: ["notifications", "preferences"] as const,
  analytics: (params?: Record<string, unknown>) => ["analytics", params ?? {}] as const,
  aiConversations: ["ai", "conversations"] as const,
  aiMessages: (conversationId: string) => ["ai", "messages", conversationId] as const,
  aiAgentRuns: ["ai", "agent-runs"] as const,
};
