import {
  DailyPlanningPromptArgsSchema,
  GoalProgressReviewPromptArgsSchema,
  TaskPrioritizationPromptArgsSchema,
  WeeklyReviewPromptArgsSchema,
} from "@lifeos/shared";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpLoggerPort } from "../logging/mcp-logger.js";

export function registerLifeOsPrompts(params: { server: McpServer; logger: McpLoggerPort }): void {
  const { server, logger } = params;

  server.registerPrompt(
    "daily_planning",
    {
      title: "Daily Planning Prompt",
      description:
        "Guide the AI assistant to inspect today's tasks, calendar events, and active goals before proposing a conflict-free daily schedule for approval.",
      argsSchema: DailyPlanningPromptArgsSchema.shape,
    },
    (args) => {
      logger.info(
        { event: "mcp.prompt.rendered", promptName: "daily_planning", status: "ok" },
        "Rendered prompt",
      );
      const targetDate = args.targetDate ?? "today";
      const focusLine = args.focusGoal ? `Primary focus goal: ${args.focusGoal}.` : "";
      const energyLine = args.energyLevel ? `Reported energy level: ${args.energyLevel}.` : "";

      return {
        description: "LifeOS Daily Planning workflow",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `Help me plan ${targetDate} using my LifeOS workspace.`,
                focusLine,
                energyLine,
                "First call `search_tasks` (view: 'today'), `get_calendar_events` (daysAhead: 2), and `get_goal_progress`.",
                "Present top 3 priorities, identify schedule conflicts, and ask for explicit approval before suggesting any calendar/task mutations.",
              ]
                .filter(Boolean)
                .join("\n"),
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "weekly_review",
    {
      title: "Weekly Review Prompt",
      description:
        "Guide a structured retrospective across completed/open tasks, project deadlines, calendar commitments, and goal progress.",
      argsSchema: WeeklyReviewPromptArgsSchema.shape,
    },
    (args) => {
      logger.info(
        { event: "mcp.prompt.rendered", promptName: "weekly_review", status: "ok" },
        "Rendered prompt",
      );
      const weekLabel = args.weekStartDate ? `starting ${args.weekStartDate}` : "this week";
      const completedNote =
        args.includeCompleted === "false"
          ? "Focus strictly on open/overdue backlog items."
          : "Compare completed work against remaining open/overdue tasks.";

      return {
        description: "LifeOS Weekly Review workflow",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `Conduct a structured weekly productivity review (${weekLabel}).`,
                completedNote,
                "Use `search_tasks`, `search_projects`, `get_calendar_events`, and `get_goal_progress`.",
                "Summarize key wins, overdue bottlenecks, and concrete adjustments for next week.",
              ].join("\n"),
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "task_prioritization",
    {
      title: "Task Prioritization Prompt",
      description:
        "Triage unfinished tasks by urgency, project deadline impact, and effort estimate.",
      argsSchema: TaskPrioritizationPromptArgsSchema.shape,
    },
    (args) => {
      logger.info(
        { event: "mcp.prompt.rendered", promptName: "task_prioritization", status: "ok" },
        "Rendered prompt",
      );
      const maxTasks = args.maxTasks ?? "5";
      const constraint = args.constraintNote ? `Constraints: ${args.constraintNote}.` : "";

      return {
        description: "LifeOS Task Prioritization workflow",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `Prioritize my open tasks and highlight the top ${maxTasks} highest-leverage actions.`,
                constraint,
                "Inspect `search_tasks` (view: 'all') and `search_projects` to weight project deadlines, then use `get_task_details` on ambiguous items.",
              ]
                .filter(Boolean)
                .join("\n"),
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "goal_progress_review",
    {
      title: "Goal Progress Review Prompt",
      description:
        "Evaluate active goal confidence, linked project progress, and recommended focus adjustments.",
      argsSchema: GoalProgressReviewPromptArgsSchema.shape,
    },
    (args) => {
      logger.info(
        { event: "mcp.prompt.rendered", promptName: "goal_progress_review", status: "ok" },
        "Rendered prompt",
      );
      const categoryFilter = args.category
        ? `Filter specifically to ${args.category} goals.`
        : "Review all active goal categories.";

      return {
        description: "LifeOS Goal Progress Review workflow",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                "Review my current LifeOS goals and alignment with active projects.",
                categoryFilter,
                "Call `get_goal_progress` and `search_projects`, identify AT_RISK or OFF_TRACK goals, and suggest next concrete milestones.",
              ].join("\n"),
            },
          },
        ],
      };
    },
  );
}
