import { z } from "zod";

export const AGENT_NAMES = [
  "ORCHESTRATOR",
  "TASK",
  "PLANNING",
  "GOAL",
  "CALENDAR",
  "KNOWLEDGE",
  "REVIEW",
] as const;

export const AgentNameSchema = z.enum(AGENT_NAMES);
export type AgentName = z.infer<typeof AgentNameSchema>;

export const AIModelConfigSchema = z.object({
  fastModel: z.string().default("gemini-2.5-flash"),
  reasoningModel: z.string().default("gemini-2.5-pro"),
});

export type AIModelConfig = z.infer<typeof AIModelConfigSchema>;
