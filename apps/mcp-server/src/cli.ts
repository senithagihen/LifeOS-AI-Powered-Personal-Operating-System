import "dotenv/config";
import { HttpLifeOsBackendClient } from "./adapters/http-backend.client.js";
import { parseMcpEnv } from "./config/env.js";
import { StderrMcpLogger } from "./logging/mcp-logger.js";
import { startStdioMcpServer } from "./transports/stdio.js";
import { createAuthenticatedMcpHttpServer } from "./transports/streamable-http.js";

async function main(): Promise<void> {
  const env = parseMcpEnv(process.env);
  const logger = new StderrMcpLogger(env.logLevel === "silent");
  const backend = new HttpLifeOsBackendClient(env.apiBaseUrl, env.requestTimeoutMs);

  if (env.transport === "http") {
    const { httpServer, closeAll } = createAuthenticatedMcpHttpServer({
      backend,
      logger,
      allowedOrigins: env.allowedOrigins,
      approvedProjectIds: env.approvedProjectIds,
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(env.httpPort, env.httpHost, resolve);
    });

    logger.info(
      { event: "mcp.http.listening", status: "ok" },
      `LifeOS authenticated MCP HTTP server listening on http://${env.httpHost}:${env.httpPort}/mcp`,
    );

    const shutdown = async () => {
      await closeAll();
      process.exit(0);
    };
    process.on("SIGINT", () => void shutdown());
    process.on("SIGTERM", () => void shutdown());
    return;
  }

  const stdioHandle = await startStdioMcpServer({ env, backend, logger });
  const shutdown = async () => {
    await stdioHandle.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

main().catch((error) => {
  process.stderr.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      service: "lifeos-mcp-server",
      event: "mcp.startup.failed",
      message: error instanceof Error ? error.message : "Startup failure",
    })}\n`,
  );
  process.exit(1);
});
