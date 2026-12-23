import { Router, type RequestHandler } from "express";
import type { OpenApiRegistry } from "../config/openapi.js";
import type { AuthController } from "../controllers/auth.controller.js";
import type { HealthController } from "../controllers/health.controller.js";
import type { AnalyticsController } from "../modules/analytics/analytics.controller.js";
import { createAnalyticsRouter } from "../modules/analytics/analytics.routes.js";
import type { AiController } from "../modules/ai/ai.controller.js";
import { createAiRouter } from "../modules/ai/ai.routes.js";
import type { CalendarController } from "../modules/calendar/calendar.controller.js";
import { createCalendarRouter } from "../modules/calendar/calendar.routes.js";
import type { GoalsController } from "../modules/goals/goals.controller.js";
import { createGoalsRouter } from "../modules/goals/goals.routes.js";
import type { HabitsController } from "../modules/habits/habits.controller.js";
import { createHabitsRouter } from "../modules/habits/habits.routes.js";
import type { NotesController } from "../modules/notes/notes.controller.js";
import { createNotesRouter } from "../modules/notes/notes.routes.js";
import type { NotificationsController } from "../modules/notifications/notifications.controller.js";
import { createNotificationsRouter } from "../modules/notifications/notifications.routes.js";
import type { ProjectsController } from "../modules/projects/projects.controller.js";
import { createProjectsRouter } from "../modules/projects/projects.routes.js";
import type { TasksController } from "../modules/tasks/tasks.controller.js";
import { createTasksRouter } from "../modules/tasks/tasks.routes.js";
import type { UsersController } from "../modules/users/users.controller.js";
import { createUsersRouter } from "../modules/users/users.routes.js";
import { createAuthRouter } from "./auth.routes.js";
import { createDocsRouter } from "./docs.routes.js";
import { createHealthRouter } from "./health.routes.js";

export interface ApiV1RouterDeps {
  healthController: HealthController;
  authController: AuthController;
  usersController: UsersController;
  projectsController: ProjectsController;
  tasksController: TasksController;
  goalsController: GoalsController;
  habitsController: HabitsController;
  calendarController: CalendarController;
  notesController: NotesController;
  notificationsController: NotificationsController;
  analyticsController: AnalyticsController;
  aiController: AiController;
  aiRateLimiter: RequestHandler;
  sensitiveRateLimiter?: RequestHandler;
  enableOpenApiDocs?: boolean;
  requireAuth: RequestHandler[];
  openApiRegistry: OpenApiRegistry;
}

export function createApiV1Router(deps: ApiV1RouterDeps): Router {
  const router = Router();

  router.use(createHealthRouter(deps.healthController));
  if (deps.enableOpenApiDocs !== false) {
    router.use(createDocsRouter(() => deps.openApiRegistry.buildDocument()));
  }
  router.use(
    "/auth",
    createAuthRouter({ controller: deps.authController, requireAuth: deps.requireAuth }),
  );
  router.use(
    "/users",
    createUsersRouter(deps.usersController, deps.requireAuth, deps.sensitiveRateLimiter),
  );
  router.use("/projects", createProjectsRouter(deps.projectsController, deps.requireAuth));
  router.use("/tasks", createTasksRouter(deps.tasksController, deps.requireAuth));
  router.use("/goals", createGoalsRouter(deps.goalsController, deps.requireAuth));
  router.use("/habits", createHabitsRouter(deps.habitsController, deps.requireAuth));
  router.use("/calendar-events", createCalendarRouter(deps.calendarController, deps.requireAuth));
  router.use("/notes", createNotesRouter(deps.notesController, deps.requireAuth));
  router.use(
    "/notifications",
    createNotificationsRouter(deps.notificationsController, deps.requireAuth),
  );
  router.use("/analytics", createAnalyticsRouter(deps.analyticsController, deps.requireAuth));
  router.use("/ai", createAiRouter(deps.aiController, deps.requireAuth, deps.aiRateLimiter));

  return router;
}
