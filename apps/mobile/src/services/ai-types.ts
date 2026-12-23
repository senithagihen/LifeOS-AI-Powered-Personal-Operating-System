import { z } from "zod";

export interface AiApprovalActionSummary {
  toolName: string;
  summary: string;
  tier: 0 | 1 | 2;
}

export interface AiApprovalProposal {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXECUTED" | "EXPIRED" | "FAILED";
  expiresAt: string;
  summary: string;
  actions: AiApprovalActionSummary[];
}

export interface AiConversationDto {
  id: string;
  title: string;
  updatedAt: string;
}

export interface AiMessageDto {
  id: string;
  conversationId: string;
  role: "USER" | "ASSISTANT";
  contentMarkdown: string;
  agentTrail?: string[];
  approvalRequest?: AiApprovalProposal | null;
  createdAt: string;
}

export interface AiAgentRunDto {
  id: string;
  promptSummary: string;
  status: "RUNNING" | "COMPLETED" | "FAILED" | "WAITING_APPROVAL";
  agentsInvoked: string[];
  createdAt: string;
}

export const SendAiPromptSchema = z.object({
  content: z.string().trim().min(1, "Enter an instruction").max(4000),
});
