import { APP_NAME } from "@lifeos/shared";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createSilentMcpLogger, type McpLoggerPort } from "../logging/mcp-logger.js";
import type { LifeOsBackendPort } from "../ports/lifeos-backend.port.js";
import { registerLifeOsPrompts } from "../prompts/register-prompts.js";
import { registerLifeOsResources } from "../resources/register-resources.js";
import type { McpUserAuthContext } from "../security/auth.js";
import { registerLifeOsTools } from "../tools/register-tools.js";

export interface CreateLifeOsMcpServerOptions {
  backend: LifeOsBackendPort;
  logger?: McpLoggerPort;
  /**
   * Optional session-bound user identity (used for STDIO development sessions where HTTP headers are absent).
   * Never defaults to an unverified user; remains null unless verified at startup.
   */
  fallbackAuth?: McpUserAuthContext | null;
}

export function createLifeOsMcpServer(options: CreateLifeOsMcpServerOptions): McpServer {
  const logger = options.logger ?? createSilentMcpLogger();
  const server = new McpServer(
    {
      name: `${APP_NAME.toLowerCase()}-mcp-server`,
      version: "0.1.0",
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
    },
  );

  registerLifeOsTools({
    server,
    backend: options.backend,
    logger,
    fallbackAuth: options.fallbackAuth,
  });

  registerLifeOsResources({
    server,
    backend: options.backend,
    logger,
    fallbackAuth: options.fallbackAuth,
  });

  registerLifeOsPrompts({
    server,
    logger,
  });

  return server;
}
