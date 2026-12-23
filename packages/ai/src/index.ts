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

export * from "./agents/agent-definitions.js";
export * from "./agents/agent.types.js";
export * from "./agents/conflict-resolver.js";
export * from "./agents/execution-planner.js";
export * from "./context/context-prioritizer.js";
export * from "./context/context.types.js";
export * from "./context/conversation-summarizer.js";
export * from "./context/token-estimator.js";
export * from "./evaluation/evaluation-metrics.js";
export * from "./gemini/gemini.config.js";
export * from "./gemini/gemini.embedding.js";
export * from "./gemini/gemini.provider.js";
export * from "./observability/cost-estimator.js";
export * from "./observability/execution-tracer.js";
export * from "./observability/privacy-redactor.js";
export * from "./provider.types.js";
export * from "./rag/chunker.js";
export * from "./system-instructions.js";
export * from "./tools/tool-orchestrator.js";
export * from "./tools/tool-registry.js";
export * from "./tools/tool.types.js";
