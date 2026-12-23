import "dotenv/config";
import { createApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { disconnectPrisma, getPrismaClient } from "./config/prisma.js";

const env = getEnv();
const logger = createLogger(env.logLevel);

// Initialize Prisma singleton so connection pool lifecycle is bound to server startup/shutdown
getPrismaClient();

const app = createApp({ env, logger });

const server = app.listen(env.port, () => {
  logger.info({ port: env.port, nodeEnv: env.nodeEnv }, "LifeOS API server listening");
});

const SHUTDOWN_TIMEOUT_MS = 10_000;
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  logger.info({ signal }, "Shutting down LifeOS API server");

  const forceTimer = setTimeout(() => {
    logger.error({ timeoutMs: SHUTDOWN_TIMEOUT_MS }, "Forced shutdown after timeout");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceTimer.unref();

  server.close(async (closeError) => {
    if (closeError) {
      logger.error({ err: closeError }, "Error closing HTTP server");
      process.exitCode = 1;
    }
    try {
      await disconnectPrisma();
    } catch (dbError) {
      logger.error({ err: dbError }, "Error disconnecting Prisma client");
      process.exitCode = 1;
    } finally {
      clearTimeout(forceTimer);
      process.exit();
    }
  });
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection detected");
});

process.on("uncaughtException", (error) => {
  logger.fatal({ err: error }, "Uncaught exception; shutting down");
  process.exit(1);
});
