import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  SendAiPromptSchema,
  type AiAgentRunDto,
  type AiConversationDto,
  type AiMessageDto,
} from "@/services/ai-types";
import { mobileQueryKeys } from "@/services/query-keys";
import { useMobileApiClient } from "./use-api-client";

export type {
  AiAgentRunDto,
  AiApprovalActionSummary,
  AiApprovalProposal,
  AiConversationDto,
  AiMessageDto,
} from "@/services/ai-types";
export { SendAiPromptSchema } from "@/services/ai-types";

export function useAiConversations() {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.aiConversations,
    enabled: isLoaded && isSignedIn,
    retry: false,
    queryFn: async () => {
      const res = await api.get<AiConversationDto[]>("/ai/conversations");
      return res.data;
    },
  });
}

export function useAiMessages(conversationId: string | null) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.aiMessages(conversationId ?? "new"),
    enabled: isLoaded && isSignedIn && Boolean(conversationId),
    retry: false,
    queryFn: async () => {
      const res = await api.get<AiMessageDto[]>(`/ai/conversations/${conversationId}/messages`);
      return res.data;
    },
  });
}

export function useAiAgentRuns() {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.aiAgentRuns,
    enabled: isLoaded && isSignedIn,
    retry: false,
    queryFn: async () => {
      const res = await api.get<AiAgentRunDto[]>("/ai/agent-runs");
      return res.data;
    },
  });
}

export function useSendAiPrompt() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      conversationId,
      content,
    }: {
      conversationId?: string | null;
      content: string;
    }) => {
      const validated = SendAiPromptSchema.parse({ content });
      if (conversationId) {
        const res = await api.post<AiMessageDto>(
          `/ai/conversations/${conversationId}/messages`,
          validated,
        );
        return res.data;
      }
      const res = await api.post<AiMessageDto>("/ai/conversations", validated);
      return res.data;
    },
    onSuccess: (msg) => {
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.aiConversations });
      void queryClient.invalidateQueries({
        queryKey: mobileQueryKeys.aiMessages(msg.conversationId),
      });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.aiAgentRuns });
    },
  });
}

export function useApproveAiPlan() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ planId, idempotencyKey }: { planId: string; idempotencyKey: string }) => {
      const res = await api.post<{ status: string }>(`/ai/plans/${planId}/approve`, undefined, {
        headers: { "Idempotency-Key": idempotencyKey },
      });
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ai"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["calendar"] });
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
      void queryClient.invalidateQueries({ queryKey: ["habits"] });
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useRejectAiPlan() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (planId: string) => {
      const res = await api.post<{ status: string }>(`/ai/plans/${planId}/reject`);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ai"] });
    },
  });
}
