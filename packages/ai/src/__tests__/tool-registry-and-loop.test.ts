import type { GenerateContentResponse } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import {
  defaultLifeOsToolRegistry,
  GeminiAiProvider,
  GeminiToolOrchestrator,
  type GeminiModelsPort,
  type ToolExecutionContext,
  type ToolTurnDispatcherPort,
} from "../index.js";

const SAMPLE_CONTEXT: ToolExecutionContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  userTimezone: "America/New_York",
  userRole: "USER",
  requestId: "req-test-1",
  aiRunId: "22222222-2222-4222-8222-222222222222",
  conversationId: "33333333-3333-4333-8333-333333333333",
};

describe("LifeOsToolRegistry & GeminiToolOrchestrator", () => {
  it("registers all 11 required tools with correct approval tiers and Gemini JSON schemas", () => {
    const tools = defaultLifeOsToolRegistry.listTools();
    const names = tools.map((t) => t.name);

    expect(names).toEqual([
      "createTask",
      "updateTask",
      "searchTasks",
      "getTaskDetails",
      "createProject",
      "getProjectDetails",
      "createCalendarEvent",
      "getUpcomingEvents",
      "createGoal",
      "logHabit",
      "searchNotes",
    ]);

    expect(defaultLifeOsToolRegistry.isReadOnlyTool("searchTasks")).toBe(true);
    expect(defaultLifeOsToolRegistry.isReadOnlyTool("getTaskDetails")).toBe(true);
    expect(defaultLifeOsToolRegistry.isReadOnlyTool("getProjectDetails")).toBe(true);
    expect(defaultLifeOsToolRegistry.isReadOnlyTool("getUpcomingEvents")).toBe(true);
    expect(defaultLifeOsToolRegistry.isReadOnlyTool("searchNotes")).toBe(true);

    expect(defaultLifeOsToolRegistry.getTool("createTask")?.approvalTier).toBe("TIER_1_WRITE");
    expect(defaultLifeOsToolRegistry.getTool("updateTask")?.approvalTier).toBe("TIER_2_SENSITIVE");
    expect(defaultLifeOsToolRegistry.getTool("createTask")?.supportsIdempotency).toBe(true);

    const declarations = defaultLifeOsToolRegistry.toGeminiDeclarations(tools);
    expect(declarations).toHaveLength(11);
    for (const decl of declarations) {
      expect(decl.description.length).toBeGreaterThan(20);
      expect(decl.parametersJsonSchema.type).toBe("object");
      expect(decl.parametersJsonSchema.$schema).toBeUndefined();
      expect(decl.parametersJsonSchema.additionalProperties).toBeUndefined();
    }
  });

  it("selects domain-relevant tools and enforces readOnlyOnly and allowedDomains filters", () => {
    const tasksOnly = defaultLifeOsToolRegistry.selectToolsForQuery("Show my overdue tasks", {
      allowedDomains: ["TASKS"],
      readOnlyOnly: true,
    });
    expect(tasksOnly.map((t) => t.name)).toEqual(["searchTasks", "getTaskDetails"]);

    const ranked = defaultLifeOsToolRegistry.selectToolsForQuery(
      "Search my personal notes about system architecture",
      { maxTools: 3 },
    );
    expect(ranked.some((t) => t.name === "searchNotes")).toBe(true);
  });

  it("rejects unknown tools, injected userId, invalid dates, and malformed payloads via Zod", () => {
    expect(defaultLifeOsToolRegistry.validateToolArguments("dropDatabase", {})).toMatchObject({
      valid: false,
      errorCode: "UNKNOWN_TOOL",
    });

    // Prompt injection attempting to supply userId in tool input must be rejected by .strict()
    const injectedUser = defaultLifeOsToolRegistry.validateToolArguments("createTask", {
      title: "Sneaky task",
      userId: "99999999-9999-4999-8999-999999999999",
    });
    expect(injectedUser.valid).toBe(false);

    // Invalid calendar duration (< 5 mins or end <= start)
    const badCalendar = defaultLifeOsToolRegistry.validateToolArguments("createCalendarEvent", {
      title: "Too short",
      startAt: "2026-12-23T10:00:00.000Z",
      endAt: "2026-12-23T10:02:00.000Z",
    });
    expect(badCalendar.valid).toBe(false);

    // updateTask requires at least one update field
    const emptyUpdate = defaultLifeOsToolRegistry.validateToolArguments("updateTask", {
      taskId: "11111111-1111-4111-8111-111111111111",
    });
    expect(emptyUpdate.valid).toBe(false);

    // Valid searchNotes input passes with defaults applied
    const validNotes = defaultLifeOsToolRegistry.validateToolArguments("searchNotes", {
      query: "quarterly goals",
    });
    expect(validNotes).toEqual({
      valid: true,
      data: {
        query: "quarterly goals",
        includeArchived: false,
        limit: 5,
      },
    });
  });

  it("executes a controlled multi-round Gemini function-calling loop and aggregates token usage", async () => {
    const generateContent = vi
      .fn()
      .mockResolvedValueOnce({
        text: undefined,
        modelVersion: "gemini-2.5-flash",
        functionCalls: [
          {
            id: "fc-1",
            name: "searchTasks",
            args: { view: "today", limit: 5 },
          },
        ],
        candidates: [
          {
            content: {
              role: "model",
              parts: [
                {
                  functionCall: {
                    id: "fc-1",
                    name: "searchTasks",
                    args: { view: "today", limit: 5 },
                  },
                },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, totalTokenCount: 120 },
      } as unknown as GenerateContentResponse)
      .mockResolvedValueOnce({
        text: "You have 1 high-priority task due today: Ship tool registry.",
        modelVersion: "gemini-2.5-flash",
        functionCalls: undefined,
        usageMetadata: { promptTokenCount: 150, candidatesTokenCount: 30, totalTokenCount: 180 },
      } as unknown as GenerateContentResponse);

    const modelsClient: GeminiModelsPort = {
      generateContent,
      generateContentStream: vi.fn(),
    };

    const provider = new GeminiAiProvider(
      { apiKey: "test-key" },
      { modelsClient, sleep: async () => undefined },
    );

    const dispatcher: ToolTurnDispatcherPort = {
      dispatchModelToolCall: vi.fn().mockResolvedValue({
        functionResponse: {
          output: {
            status: "EXECUTED",
            summary: "Found 1 task",
            data: { tasks: [{ title: "Ship tool registry", priority: "HIGH" }] },
          },
        },
        toolCallRecord: {
          id: "44444444-4444-4444-8444-444444444444",
          agentRunId: SAMPLE_CONTEXT.aiRunId,
          agentExecutionId: "55555555-5555-4555-8555-555555555555",
          approvalRequestId: null,
          toolName: "searchTasks",
          approvalTier: "TIER_0_READ",
          status: "EXECUTED",
          input: { view: "today", limit: 5 },
          output: { total: 1 },
          affectedEntityType: "TASK",
          affectedEntityId: null,
          errorMessage: null,
          durationMs: 12,
          executedAt: "2026-12-23T02:00:00.000Z",
          createdAt: "2026-12-23T02:00:00.000Z",
        },
      }),
      finalizePendingApprovals: vi.fn().mockResolvedValue(null),
    };

    const orchestrator = new GeminiToolOrchestrator(provider, dispatcher);
    const result = await orchestrator.runToolCallingTurn({
      modelTier: "fast",
      systemInstruction: "System prompt",
      history: [],
      userMessage: "What tasks do I have today?",
      context: SAMPLE_CONTEXT,
    });

    expect(result.roundsExecuted).toBe(2);
    expect(result.content).toContain("Ship tool registry");
    expect(result.usage).toEqual({
      promptTokens: 250,
      completionTokens: 50,
      totalTokens: 300,
    });
    expect(result.toolExecutions).toHaveLength(1);
    expect(result.pendingApproval).toBeNull();
    expect(generateContent).toHaveBeenCalledTimes(2);
  });
});
