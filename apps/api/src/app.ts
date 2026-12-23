import {
  createGeminiAiProvider,
  createGeminiEmbeddingProvider,
  type AiEmbeddingProvider,
  type AiTextProvider,
} from "@lifeos/ai";
import { API_V1_PREFIX } from "@lifeos/shared";
import express, { type Express } from "express";
import type { Logger } from "pino";
import { getEnv, type AppEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { OpenApiRegistry } from "./config/openapi.js";
import { checkDatabaseHealth, getPrismaClient } from "./config/prisma.js";
import { AuthController } from "./controllers/auth.controller.js";
import { HealthController } from "./controllers/health.controller.js";
import { createAuthContextMiddleware } from "./middleware/auth-context.js";
import {
  createClerkSessionMiddleware,
  createRequireClerkAuthMiddleware,
  type ClerkAuthResolver,
} from "./middleware/clerk-auth.js";
import { createErrorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { createAiRateLimiter, createApiRateLimiter } from "./middleware/rate-limit.js";
import { createRequestLoggerMiddleware } from "./middleware/request-logger.js";
import { createSecurityMiddleware } from "./middleware/security.js";
import { AiController } from "./modules/ai/ai.controller.js";
import { registerAiOpenApi } from "./modules/ai/ai.openapi.js";
import { AiRepository, type AiRepositoryPort } from "./modules/ai/ai.repository.js";
import { AiService } from "./modules/ai/ai.service.js";
import {
  ContextRetrieverRepository,
  type ContextRetrieverRepositoryPort,
} from "./modules/ai/context/context-retriever.repository.js";
import { ContextRetrieverService } from "./modules/ai/context/context-retriever.service.js";
import { NoteRagRepository } from "./modules/ai/rag/note-rag.repository.js";
import { NoteRagService } from "./modules/ai/rag/note-rag.service.js";
import type { KnowledgeVectorStorePort } from "./modules/ai/rag/vector-store.port.js";
import {
  AgentOrchestratorRepository,
  type AgentOrchestratorRepositoryPort,
} from "./modules/ai/agents/agent-orchestrator.repository.js";
import { MultiAgentOrchestratorService } from "./modules/ai/agents/multi-agent-orchestrator.service.js";
import { SpecialistAgentsRunner } from "./modules/ai/agents/specialist-agents.runner.js";
import { AiRunTraceStore } from "./modules/ai/observability/trace-store.js";
import {
  ToolExecutionRepository,
  type ToolExecutionRepositoryPort,
} from "./modules/ai/tools/tool-executor.repository.js";
import { ToolExecutorService } from "./modules/ai/tools/tool-executor.service.js";
import { AnalyticsController } from "./modules/analytics/analytics.controller.js";
import { registerAnalyticsOpenApi } from "./modules/analytics/analytics.openapi.js";
import {
  AnalyticsRepository,
  type AnalyticsRepositoryPort,
} from "./modules/analytics/analytics.repository.js";
import { AnalyticsService } from "./modules/analytics/analytics.service.js";
import { CalendarController } from "./modules/calendar/calendar.controller.js";
import { registerCalendarOpenApi } from "./modules/calendar/calendar.openapi.js";
import {
  CalendarRepository,
  type CalendarRepositoryPort,
} from "./modules/calendar/calendar.repository.js";
import { CalendarService } from "./modules/calendar/calendar.service.js";
import { GoalsController } from "./modules/goals/goals.controller.js";
import { registerGoalsOpenApi } from "./modules/goals/goals.openapi.js";
import { GoalRepository, type GoalRepositoryPort } from "./modules/goals/goals.repository.js";
import { GoalsService } from "./modules/goals/goals.service.js";
import { HabitsController } from "./modules/habits/habits.controller.js";
import { registerHabitsOpenApi } from "./modules/habits/habits.openapi.js";
import { HabitRepository, type HabitRepositoryPort } from "./modules/habits/habits.repository.js";
import { HabitsService } from "./modules/habits/habits.service.js";
import { NotesController } from "./modules/notes/notes.controller.js";
import { registerNotesOpenApi } from "./modules/notes/notes.openapi.js";
import { NoteRepository, type NoteRepositoryPort } from "./modules/notes/notes.repository.js";
import { NotesService } from "./modules/notes/notes.service.js";
import { NotificationsController } from "./modules/notifications/notifications.controller.js";
import { registerNotificationsOpenApi } from "./modules/notifications/notifications.openapi.js";
import {
  NotificationRepository,
  type NotificationRepositoryPort,
} from "./modules/notifications/notifications.repository.js";
import { NotificationsService } from "./modules/notifications/notifications.service.js";
import { ProjectsController } from "./modules/projects/projects.controller.js";
import { registerProjectsOpenApi } from "./modules/projects/projects.openapi.js";
import {
  ProjectRepository,
  type ProjectRepositoryPort,
} from "./modules/projects/projects.repository.js";
import { ProjectsService } from "./modules/projects/projects.service.js";
import { TasksController } from "./modules/tasks/tasks.controller.js";
import { registerTasksOpenApi } from "./modules/tasks/tasks.openapi.js";
import { TaskRepository, type TaskRepositoryPort } from "./modules/tasks/tasks.repository.js";
import { TasksService } from "./modules/tasks/tasks.service.js";
import { UsersController } from "./modules/users/users.controller.js";
import { registerUsersOpenApi } from "./modules/users/users.openapi.js";
import { UsersRepository, type UsersRepositoryPort } from "./modules/users/users.repository.js";
import { UsersService } from "./modules/users/users.service.js";
import {
  UserProfileRepository,
  type UserProfileRepositoryPort,
} from "./repositories/user-profile.repository.js";
import { createApiV1Router } from "./routes/index.js";
import { AuthContextService } from "./services/auth-context.service.js";
import { HealthService } from "./services/health.service.js";

export interface CreateAppDeps {
  env?: AppEnv;
  logger?: Logger;
  checkDatabase?: () => Promise<boolean>;
  userProfileRepository?: UserProfileRepositoryPort;
  usersRepository?: UsersRepositoryPort;
  projectRepository?: ProjectRepositoryPort;
  taskRepository?: TaskRepositoryPort;
  goalRepository?: GoalRepositoryPort;
  habitRepository?: HabitRepositoryPort;
  calendarRepository?: CalendarRepositoryPort;
  noteRepository?: NoteRepositoryPort;
  notificationRepository?: NotificationRepositoryPort;
  analyticsRepository?: AnalyticsRepositoryPort;
  aiRepository?: AiRepositoryPort;
  aiProvider?: AiTextProvider;
  aiEmbeddingProvider?: AiEmbeddingProvider;
  knowledgeVectorStore?: KnowledgeVectorStorePort;
  contextRetrieverRepository?: ContextRetrieverRepositoryPort;
  toolExecutionRepository?: ToolExecutionRepositoryPort;
  agentOrchestratorRepository?: AgentOrchestratorRepositoryPort;
  resolveClerkAuth?: ClerkAuthResolver;
}

export function createApp(deps: CreateAppDeps = {}): Express {
  const env = deps.env ?? getEnv();
  const logger = deps.logger ?? createLogger(env.logLevel);

  const checkDatabase = deps.checkDatabase ?? (() => checkDatabaseHealth());
  const needsPrisma =
    !deps.userProfileRepository ||
    !deps.usersRepository ||
    !deps.projectRepository ||
    !deps.taskRepository ||
    !deps.goalRepository ||
    !deps.habitRepository ||
    !deps.calendarRepository ||
    !deps.noteRepository ||
    !deps.notificationRepository ||
    !deps.analyticsRepository ||
    !deps.aiRepository ||
    !deps.knowledgeVectorStore ||
    !deps.contextRetrieverRepository ||
    !deps.toolExecutionRepository ||
    !deps.agentOrchestratorRepository;
  const prisma = needsPrisma ? getPrismaClient() : undefined;

  const userProfileRepo = deps.userProfileRepository ?? new UserProfileRepository(prisma!);
  const usersRepo = deps.usersRepository ?? new UsersRepository(prisma!);
  const projectRepo = deps.projectRepository ?? new ProjectRepository(prisma!);
  const taskRepo = deps.taskRepository ?? new TaskRepository(prisma!);
  const goalRepo = deps.goalRepository ?? new GoalRepository(prisma!);
  const habitRepo = deps.habitRepository ?? new HabitRepository(prisma!);
  const calendarRepo = deps.calendarRepository ?? new CalendarRepository(prisma!);
  const noteRepo = deps.noteRepository ?? new NoteRepository(prisma!);
  const notificationRepo = deps.notificationRepository ?? new NotificationRepository(prisma!);
  const analyticsRepo = deps.analyticsRepository ?? new AnalyticsRepository(prisma!);
  const aiRepo = deps.aiRepository ?? new AiRepository(prisma!);
  const vectorStore = deps.knowledgeVectorStore ?? new NoteRagRepository(prisma!);
  const contextRepo = deps.contextRetrieverRepository ?? new ContextRetrieverRepository(prisma!);
  const toolExecRepo = deps.toolExecutionRepository ?? new ToolExecutionRepository(prisma!);
  const orchRepo = deps.agentOrchestratorRepository ?? new AgentOrchestratorRepository(prisma!);
  const aiProvider =
    deps.aiProvider ??
    createGeminiAiProvider({
      apiKey: env.geminiApiKey,
      fastModel: env.geminiModelFast,
      reasoningModel: env.geminiModelReasoning,
      timeoutMs: env.geminiTimeoutMs,
      maxRetries: env.geminiMaxRetries,
    });
  const embeddingProvider =
    deps.aiEmbeddingProvider ??
    createGeminiEmbeddingProvider({
      apiKey: env.geminiApiKey,
      timeoutMs: env.geminiTimeoutMs,
    });
  const noteRagService = new NoteRagService(vectorStore, embeddingProvider, logger);
  const contextRetrieverService = new ContextRetrieverService(contextRepo, noteRagService);

  const healthService = new HealthService(checkDatabase);
  const authContextService = new AuthContextService(userProfileRepo);
  const usersService = new UsersService(usersRepo);
  const projectsService = new ProjectsService(projectRepo);
  const tasksService = new TasksService(taskRepo);
  const goalsService = new GoalsService(goalRepo);
  const habitsService = new HabitsService(habitRepo);
  const calendarService = new CalendarService(calendarRepo);
  const notesService = new NotesService(noteRepo, noteRagService);
  const notificationsService = new NotificationsService(notificationRepo);
  const analyticsService = new AnalyticsService(analyticsRepo);
  const toolExecutorService = new ToolExecutorService(
    toolExecRepo,
    {
      tasksService,
      projectsService,
      calendarService,
      goalsService,
      habitsService,
      notesService,
      noteRagService,
    },
    logger,
  );
  const specialistRunner = new SpecialistAgentsRunner(orchRepo, toolExecRepo, {
    tasksService,
    projectsService,
    calendarService,
    goalsService,
    habitsService,
    notesService,
    analyticsService,
    noteRagService,
  });
  const aiTraceStore = new AiRunTraceStore();
  const orchestratorService = new MultiAgentOrchestratorService(
    aiRepo,
    orchRepo,
    specialistRunner,
    toolExecutorService,
    aiProvider,
    logger,
    contextRetrieverService,
    aiTraceStore,
  );
  const aiService = new AiService(
    aiRepo,
    aiProvider,
    logger,
    contextRetrieverService,
    noteRagService,
    toolExecutorService,
    orchestratorService,
    aiTraceStore,
  );

  const healthController = new HealthController(healthService);
  const authController = new AuthController();
  const usersController = new UsersController(usersService);
  const projectsController = new ProjectsController(projectsService);
  const tasksController = new TasksController(tasksService);
  const goalsController = new GoalsController(goalsService);
  const habitsController = new HabitsController(habitsService);
  const calendarController = new CalendarController(calendarService);
  const notesController = new NotesController(notesService);
  const notificationsController = new NotificationsController(notificationsService);
  const analyticsController = new AnalyticsController(analyticsService);
  const aiController = new AiController(aiService);

  const openApiRegistry = new OpenApiRegistry();
  registerUsersOpenApi(openApiRegistry);
  registerProjectsOpenApi(openApiRegistry);
  registerTasksOpenApi(openApiRegistry);
  registerGoalsOpenApi(openApiRegistry);
  registerHabitsOpenApi(openApiRegistry);
  registerCalendarOpenApi(openApiRegistry);
  registerNotesOpenApi(openApiRegistry);
  registerNotificationsOpenApi(openApiRegistry);
  registerAnalyticsOpenApi(openApiRegistry);
  registerAiOpenApi(openApiRegistry);

  const requireClerkAuth = createRequireClerkAuthMiddleware({
    clerkEnabled: Boolean(env.clerkSecretKey),
    resolveAuth: deps.resolveClerkAuth,
  });
  const requireAuthContext = createAuthContextMiddleware(authContextService);
  const aiRateLimiter = createAiRateLimiter({
    windowMs: env.aiRateLimitWindowMs,
    maxRequests: env.aiRateLimitMaxRequests,
  });

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env.trustProxy);

  app.use(createRequestLoggerMiddleware(logger));
  app.use(createSecurityMiddleware(env.corsOrigins));
  app.use(express.json({ limit: "1mb" }));
  app.use(
    createApiRateLimiter({
      windowMs: env.rateLimitWindowMs,
      maxRequests: env.rateLimitMaxRequests,
    }),
  );

  if (!deps.resolveClerkAuth) {
    app.use(createClerkSessionMiddleware(env));
  }

  const sensitiveRateLimiter = createAiRateLimiter({
    windowMs: env.aiRateLimitWindowMs,
    maxRequests: Math.min(env.aiRateLimitMaxRequests, 10),
  });

  app.get("/health", healthController.getLiveness);

  app.use(
    API_V1_PREFIX,
    createApiV1Router({
      healthController,
      authController,
      usersController,
      projectsController,
      tasksController,
      goalsController,
      habitsController,
      calendarController,
      notesController,
      notificationsController,
      analyticsController,
      aiController,
      aiRateLimiter,
      sensitiveRateLimiter,
      enableOpenApiDocs: env.nodeEnv !== "production",
      requireAuth: [requireClerkAuth, requireAuthContext],
      openApiRegistry,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
