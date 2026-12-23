import type { AiConversationTurn, AiTextProvider } from "../provider.types.js";
import { sanitizeUserDataFence } from "./context-prioritizer.js";
import { truncateToTokenBudget } from "./token-estimator.js";

export interface PartitionedConversation {
  olderTurns: AiConversationTurn[];
  recentTurns: AiConversationTurn[];
}

export function partitionConversationTurns(
  turns: AiConversationTurn[],
  recentWindowSize = 8,
): PartitionedConversation {
  if (turns.length <= recentWindowSize) {
    return { olderTurns: [], recentTurns: turns };
  }
  const splitIdx = turns.length - recentWindowSize;
  return {
    olderTurns: turns.slice(0, splitIdx),
    recentTurns: turns.slice(splitIdx),
  };
}

function buildExtractiveFallbackSummary(
  existingSummary: string | null | undefined,
  olderTurns: AiConversationTurn[],
  maxTokens = 320,
): string {
  const lines: string[] = [];
  if (existingSummary?.trim()) {
    lines.push(sanitizeUserDataFence(existingSummary));
  }
  for (const turn of olderTurns) {
    const prefix = turn.role === "user" ? "User" : "Assistant";
    const snippet = truncateToTokenBudget(sanitizeUserDataFence(turn.content), 40);
    lines.push(`- ${prefix}: ${snippet}`);
  }
  return truncateToTokenBudget(lines.join("\n"), maxTokens);
}

export async function summarizeConversationHistory(params: {
  aiProvider: AiTextProvider;
  existingSummary?: string | null;
  olderTurns: AiConversationTurn[];
  maxSummaryTokens?: number;
}): Promise<string> {
  const maxTokens = params.maxSummaryTokens ?? 320;
  if (params.olderTurns.length === 0) {
    return params.existingSummary?.trim() ?? "";
  }

  const transcript = params.olderTurns
    .map((t) => `${t.role.toUpperCase()}: ${sanitizeUserDataFence(t.content)}`)
    .join("\n");

  const prompt = [
    params.existingSummary?.trim()
      ? `Previous summary:\n${sanitizeUserDataFence(params.existingSummary)}`
      : "",
    `Older conversation turns to fold into the running summary:\n${transcript}`,
    "Produce a concise bullet summary preserving key user goals, decisions, constraints, dates, and open questions.",
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const res = await params.aiProvider.generateText({
      modelTier: "fast",
      systemInstruction:
        "You compress prior conversation history into accurate, factual bullet notes under 250 words. Never invent facts.",
      history: [],
      userMessage: prompt,
      temperature: 0.1,
      maxOutputTokens: 400,
    });
    return truncateToTokenBudget(res.content, maxTokens);
  } catch {
    return buildExtractiveFallbackSummary(params.existingSummary, params.olderTurns, maxTokens);
  }
}
