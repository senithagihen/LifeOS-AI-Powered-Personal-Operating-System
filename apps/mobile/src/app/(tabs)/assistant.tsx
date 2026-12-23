import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import * as React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppBadge } from "@/components/ui/badge";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, ScreenContainer } from "@/components/ui/screen";
import { Radii, Spacing } from "@/constants/theme";
import {
  useAiAgentRuns,
  useAiConversations,
  useAiMessages,
  useApproveAiPlan,
  useRejectAiPlan,
  useSendAiPrompt,
} from "@/hooks/use-ai";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { isAiUnavailableError } from "@/services/api-client";
import { triggerSuccessHaptic } from "@/services/haptics";

const STARTER_PROMPTS = [
  "Plan my day around high-priority tasks",
  "Find 90 minutes of open deep work tomorrow",
  "Summarize my active goals and blockers",
];

export default function AssistantTabScreen() {
  const { tokens, reducedMotion } = useLifeOsTheme();
  const [selectedConversationId, setSelectedConversationId] = React.useState<string | null>(null);
  const [showRuns, setShowRuns] = React.useState(false);
  const [promptText, setPromptText] = React.useState("");

  const conversationsQuery = useAiConversations();
  const activeConversationId = selectedConversationId ?? conversationsQuery.data?.[0]?.id ?? null;
  const messagesQuery = useAiMessages(activeConversationId);
  const runsQuery = useAiAgentRuns();

  const sendPrompt = useSendAiPrompt();
  const approvePlan = useApproveAiPlan();
  const rejectPlan = useRejectAiPlan();

  const serviceUnavailable =
    isAiUnavailableError(conversationsQuery.error) ||
    isAiUnavailableError(messagesQuery.error) ||
    isAiUnavailableError(sendPrompt.error);

  const handleSend = async (textOverride?: string) => {
    const content = (textOverride ?? promptText).trim();
    if (!content) return;
    setPromptText("");
    try {
      const msg = await sendPrompt.mutateAsync({
        conversationId: activeConversationId,
        content,
      });
      setSelectedConversationId(msg.conversationId);
    } catch {
      // Error surfaced cleanly via sendPrompt.error / serviceUnavailable banner
    }
  };

  const handleApprove = async (planId: string) => {
    await approvePlan.mutateAsync({
      planId,
      idempotencyKey: Crypto.randomUUID(),
    });
    await triggerSuccessHaptic(reducedMotion);
  };

  const conversations = conversationsQuery.data ?? [];
  const messages = messagesQuery.data ?? [];
  const runs = runsQuery.data ?? [];

  return (
    <ScreenContainer
      scroll={false}
      keyboardAvoiding
      footer={
        <View
          style={[
            styles.composer,
            { backgroundColor: tokens.bg.surface, borderTopColor: tokens.border.subtle },
          ]}
        >
          <View style={styles.flexItem}>
            <AppInput
              placeholder="Ask LifeOS Assistant..."
              value={promptText}
              onChangeText={setPromptText}
              multiline={false}
              returnKeyType="send"
              onSubmitEditing={() => void handleSend()}
            />
          </View>
          <AppButton
            label="Send"
            variant="ai"
            size="md"
            loading={sendPrompt.isPending}
            disabled={!promptText.trim()}
            onPress={() => void handleSend()}
          />
        </View>
      }
    >
      {/* Top Controls */}
      <View style={styles.topBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <Pressable
            onPress={() => setSelectedConversationId(null)}
            style={[
              styles.convChip,
              {
                backgroundColor:
                  selectedConversationId === null ? tokens.ai.surface : tokens.bg.surface,
                borderColor:
                  selectedConversationId === null ? tokens.ai.accent : tokens.border.subtle,
              },
            ]}
          >
            <AppText variant="caption" color={selectedConversationId === null ? "ai" : "secondary"}>
              + New Chat
            </AppText>
          </Pressable>
          {conversations.map((conv) => {
            const active = conv.id === activeConversationId;
            return (
              <Pressable
                key={conv.id}
                onPress={() => setSelectedConversationId(conv.id)}
                style={[
                  styles.convChip,
                  {
                    backgroundColor: active ? tokens.ai.surface : tokens.bg.surface,
                    borderColor: active ? tokens.ai.accent : tokens.border.subtle,
                  },
                ]}
              >
                <AppText variant="caption" color={active ? "ai" : "secondary"} numberOfLines={1}>
                  {conv.title}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>

        <AppButton
          label={showRuns ? "Chat" : "Activity"}
          size="sm"
          variant="secondary"
          onPress={() => setShowRuns((prev) => !prev)}
        />
      </View>

      {serviceUnavailable ? (
        <AppCard variant="ai" style={{ gap: Spacing.xs }}>
          <View style={styles.rowGap}>
            <Ionicons name="cloud-offline-outline" size={18} color={tokens.ai.accent} />
            <AppText variant="h3" color="ai">
              AI Orchestrator Unavailable
            </AppText>
          </View>
          <AppText variant="caption" color="secondary">
            The backend AI assistant service is not enabled or unreachable right now. All core
            Tasks, Projects, Calendar, Habits, Goals, and Notes features remain fully functional.
          </AppText>
          <AppButton
            label="Retry Connection"
            size="sm"
            variant="secondary"
            onPress={() => {
              void conversationsQuery.refetch();
              void runsQuery.refetch();
            }}
          />
        </AppCard>
      ) : null}

      <ScrollView
        style={styles.flexItem}
        contentContainerStyle={styles.feedContent}
        keyboardShouldPersistTaps="handled"
      >
        {showRuns ? (
          runsQuery.isLoading ? (
            <LoadingState label="Loading agent activity..." />
          ) : runsQuery.isError && !isAiUnavailableError(runsQuery.error) ? (
            <ErrorState
              message={runsQuery.error.message}
              onRetry={() => void runsQuery.refetch()}
            />
          ) : runs.length === 0 ? (
            <EmptyState
              icon="pulse-outline"
              title="No agent runs recorded"
              description="Submitted AI instructions and approval executions appear here."
            />
          ) : (
            runs.map((run) => (
              <AppCard key={run.id} style={{ gap: Spacing.xs }}>
                <View style={styles.rowBetween}>
                  <AppBadge label={run.status} variant="ai" />
                  <AppText variant="mono" color="muted">
                    {run.createdAt.slice(0, 10)}
                  </AppText>
                </View>
                <AppText variant="bodyMedium">{run.promptSummary}</AppText>
                <AppText variant="caption" color="secondary">
                  Agents: {run.agentsInvoked.join(" -> ")}
                </AppText>
              </AppCard>
            ))
          )
        ) : messagesQuery.isLoading ? (
          <LoadingState label="Loading conversation..." />
        ) : messagesQuery.isError && !isAiUnavailableError(messagesQuery.error) ? (
          <ErrorState
            message={messagesQuery.error.message}
            onRetry={() => void messagesQuery.refetch()}
          />
        ) : messages.length === 0 ? (
          <View style={styles.emptyPrompts}>
            <EmptyState
              icon="sparkles-outline"
              title="LifeOS Multi-Agent Assistant"
              description="Ask across your Tasks, Calendar, Goals, Habits, and Notes. State-changing actions always require your approval."
            />
            {STARTER_PROMPTS.map((prompt) => (
              <Pressable
                key={prompt}
                onPress={() => void handleSend(prompt)}
                style={[
                  styles.starterChip,
                  { backgroundColor: tokens.bg.surface, borderColor: tokens.border.subtle },
                ]}
              >
                <AppText variant="body" color="brand">
                  {prompt}
                </AppText>
              </Pressable>
            ))}
          </View>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "USER";
            return (
              <View key={msg.id} style={{ gap: Spacing.xs }}>
                <AppCard
                  variant={isUser ? "elevated" : "default"}
                  style={{
                    alignSelf: isUser ? "flex-end" : "stretch",
                    maxWidth: isUser ? "86%" : "100%",
                    gap: Spacing.xs,
                  }}
                >
                  {msg.agentTrail && msg.agentTrail.length > 0 ? (
                    <AppText variant="mono" color="ai">
                      {msg.agentTrail.join(" -> ")}
                    </AppText>
                  ) : null}
                  <AppText variant="body">{msg.contentMarkdown}</AppText>
                </AppCard>

                {msg.approvalRequest ? (
                  <AppCard variant="ai" style={{ gap: Spacing.sm }}>
                    <View style={styles.rowBetween}>
                      <AppBadge label={`Approval: ${msg.approvalRequest.status}`} variant="ai" />
                      <AppText variant="mono" color="muted">
                        Expires {msg.approvalRequest.expiresAt.slice(11, 16)} UTC
                      </AppText>
                    </View>
                    <AppText variant="bodyMedium">{msg.approvalRequest.summary}</AppText>
                    {msg.approvalRequest.actions.map((act, idx) => (
                      <AppText key={`${act.toolName}-${idx}`} variant="caption" color="secondary">
                        • [{act.toolName}] {act.summary}
                      </AppText>
                    ))}
                    {msg.approvalRequest.status === "PENDING" ? (
                      <View style={styles.rowGap}>
                        <AppButton
                          label="Reject"
                          variant="secondary"
                          size="sm"
                          loading={rejectPlan.isPending}
                          onPress={() => void rejectPlan.mutateAsync(msg.approvalRequest!.id)}
                          style={styles.flexItem}
                        />
                        <AppButton
                          label="Approve & Execute"
                          variant="ai"
                          size="sm"
                          loading={approvePlan.isPending}
                          onPress={() => void handleApprove(msg.approvalRequest!.id)}
                          style={styles.flexItem}
                        />
                      </View>
                    ) : null}
                  </AppCard>
                ) : null}
              </View>
            );
          })
        )}

        {sendPrompt.error && !isAiUnavailableError(sendPrompt.error) ? (
          <ErrorState message={sendPrompt.error.message} />
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  chipsRow: {
    gap: Spacing.xs,
    alignItems: "center",
  },
  convChip: {
    maxWidth: 160,
    minHeight: 36,
    borderRadius: Radii.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    justifyContent: "center",
  },
  flexItem: {
    flex: 1,
  },
  feedContent: {
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  emptyPrompts: {
    gap: Spacing.sm,
  },
  starterChip: {
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: Spacing.md,
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.sm,
  },
  rowGap: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
});
