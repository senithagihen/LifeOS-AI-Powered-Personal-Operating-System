import {
  AgentRunDetailDtoSchema,
  AiChatRequestSchema,
  AiChatResponseDtoSchema,
  AiContextPreviewDtoSchema,
  AiContextPreviewRequestSchema,
  AiConversationDtoSchema,
  AiMessageDtoSchema,
  AiReindexNotesDtoSchema,
  AiReindexNotesRequestSchema,
  AiRunTraceSummaryDtoSchema,
  ApprovalDecisionRequestSchema,
  ApprovalIdParamsSchema,
  ApprovalRequestDtoSchema,
  ConversationIdParamsSchema,
  ListApprovalsQuerySchema,
  ListConversationsQuerySchema,
  ListToolCallsQuerySchema,
  RunIdParamsSchema,
  ToolCallRecordDtoSchema,
} from "@lifeos/shared";
import { z } from "zod";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerAiOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("AiChatRequest", AiChatRequestSchema);
  registry.registerSchema("AiChatResponse", AiChatResponseDtoSchema);
  registry.registerSchema("AiContextPreviewRequest", AiContextPreviewRequestSchema);
  registry.registerSchema("AiContextPreview", AiContextPreviewDtoSchema);
  registry.registerSchema("AiReindexNotesRequest", AiReindexNotesRequestSchema);
  registry.registerSchema("AiReindexNotes", AiReindexNotesDtoSchema);
  registry.registerSchema("AiConversation", AiConversationDtoSchema);
  registry.registerSchema("AiMessage", AiMessageDtoSchema);
  registry.registerSchema("ApprovalRequest", ApprovalRequestDtoSchema);
  registry.registerSchema("ApprovalDecisionRequest", ApprovalDecisionRequestSchema);
  registry.registerSchema("ToolCallRecord", ToolCallRecordDtoSchema);
  registry.registerSchema("AgentRunDetail", AgentRunDetailDtoSchema);
  registry.registerSchema("AiRunTraceSummary", AiRunTraceSummaryDtoSchema);

  registry.registerEndpoint({
    method: "post",
    path: "/ai/chat",
    tags: ["AI Assistant"],
    summary: "Send a message to the LifeOS Gemini AI assistant (JSON or SSE stream)",
    bodySchema: AiChatRequestSchema,
    responses: {
      200: { description: "Generated AI assistant response", schema: AiChatResponseDtoSchema },
      429: { description: "Per-user AI rate limit exceeded" },
      503: { description: "AI provider unavailable or unconfigured" },
    },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/ai/context/preview",
    tags: ["AI Assistant"],
    summary: "Preview token-aware retrieved cross-domain & RAG context for a user query",
    bodySchema: AiContextPreviewRequestSchema,
    responses: {
      200: {
        description: "Context retrieval telemetry and selected chunks",
        schema: AiContextPreviewDtoSchema,
      },
    },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/ai/notes/reindex",
    tags: ["AI Assistant"],
    summary: "Chunk and embed personal notes into the user's RAG vector index",
    bodySchema: AiReindexNotesRequestSchema,
    responses: {
      200: { description: "Reindex summary", schema: AiReindexNotesDtoSchema },
    },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/ai/conversations",
    tags: ["AI Assistant"],
    summary: "List authenticated user's AI conversations",
    querySchema: ListConversationsQuerySchema,
    responses: {
      200: { description: "Paginated conversation list", schema: z.array(AiConversationDtoSchema) },
    },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/ai/conversations/{conversationId}/messages",
    tags: ["AI Assistant"],
    summary: "List messages in an owned AI conversation",
    paramsSchema: ConversationIdParamsSchema,
    responses: {
      200: { description: "Ordered conversation messages", schema: z.array(AiMessageDtoSchema) },
    },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/ai/approvals",
    tags: ["AI Assistant"],
    summary: "List AI action approval requests for the authenticated user",
    querySchema: ListApprovalsQuerySchema,
    responses: {
      200: {
        description: "Paginated approval requests",
        schema: z.array(ApprovalRequestDtoSchema),
      },
    },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/ai/approvals/{approvalId}",
    tags: ["AI Assistant"],
    summary: "Get details of an owned AI approval request",
    paramsSchema: ApprovalIdParamsSchema,
    responses: {
      200: { description: "Approval request details", schema: ApprovalRequestDtoSchema },
      404: { description: "Approval request not found" },
    },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/ai/approvals/{approvalId}/decision",
    tags: ["AI Assistant"],
    summary: "Approve (and execute) or reject a pending AI tool action plan",
    paramsSchema: ApprovalIdParamsSchema,
    bodySchema: ApprovalDecisionRequestSchema,
    responses: {
      200: {
        description: "Updated approval request with execution outcome",
        schema: ApprovalRequestDtoSchema,
      },
      404: { description: "Approval request not found" },
      409: { description: "Approval request expired or already processed" },
    },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/ai/tool-calls",
    tags: ["AI Assistant"],
    summary: "List recorded AI tool executions and proposals for the authenticated user",
    querySchema: ListToolCallsQuerySchema,
    responses: {
      200: {
        description: "Paginated tool execution audit records",
        schema: z.array(ToolCallRecordDtoSchema),
      },
    },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/ai/orchestrate",
    tags: ["AI Assistant"],
    summary:
      "Execute the multi-agent LifeOS workflow with specialist delegation and approval gating",
    bodySchema: AiChatRequestSchema,
    responses: {
      200: {
        description: "Multi-agent workflow result and staged approval plan",
        schema: AiChatResponseDtoSchema,
      },
      429: { description: "Per-user AI rate limit exceeded" },
      503: { description: "AI provider unavailable" },
    },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/ai/runs/{runId}",
    tags: ["AI Assistant"],
    summary:
      "Inspect persisted multi-agent execution steps, tool calls, and approval for an owned run",
    paramsSchema: RunIdParamsSchema,
    responses: {
      200: { description: "Detailed agent run execution trace", schema: AgentRunDetailDtoSchema },
      404: { description: "Agent run not found" },
    },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/ai/runs/{runId}/trace",
    tags: ["AI Assistant"],
    summary:
      "Inspect privacy-sanitized execution trace spans, handoffs, latency, and cost for an owned run",
    paramsSchema: RunIdParamsSchema,
    responses: {
      200: { description: "Privacy-safe AI run trace summary", schema: AiRunTraceSummaryDtoSchema },
      404: { description: "Agent run trace not found" },
    },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/ai/runs/{runId}/cancel",
    tags: ["AI Assistant"],
    summary: "Cancel an active owned AI orchestration run",
    paramsSchema: RunIdParamsSchema,
    responses: {
      200: { description: "Updated cancelled agent run detail", schema: AgentRunDetailDtoSchema },
      404: { description: "Agent run not found" },
    },
  });
}
