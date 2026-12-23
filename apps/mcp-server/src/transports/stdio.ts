import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { McpServerEnv } from "../config/env.js";
import type { McpLoggerPort } from "../logging/mcp-logger.js";
import type { LifeOsBackendPort } from "../ports/lifeos-backend.port.js";
import type { McpUserAuthContext } from "../security/auth.js";
import { createLifeOsMcpServer } from "../server/create-mcp-server.js";

export async function startStdioMcpServer(params: {
  env: McpServerEnv;
  backend: LifeOsBackendPort;
  logger: McpLoggerPort;
}): Promise<{ close: () => Promise<void> }> {
  let verifiedAuth: McpUserAuthContext | null = null;

  if (params.env.stdioAuthToken) {
    const resolved = await params.backend.verifyUserToken(params.env.stdioAuthToken);
    if (!resolved) {
      params.logger.error(
        { event: "mcp.stdio.auth_failed", status: "denied" },
        "Provided LIFEOS_MCP_AUTH_TOKEN failed backend verification",
      );
      throw new Error("Invalid LIFEOS_MCP_AUTH_TOKEN for STDIO MCP server");
    }
    verifiedAuth = {
      ...resolved,
      approvedProjectIds: params.env.approvedProjectIds,
    };
  } else {
    params.logger.warn(
      { event: "mcp.stdio.unauthenticated_boot", status: "ok" },
      "Started STDIO server without LIFEOS_MCP_AUTH_TOKEN; user-specific tools and resources will fail closed until authorized",
    );
  }

  const server = createLifeOsMcpServer({
    backend: params.backend,
    logger: params.logger,
    fallbackAuth: verifiedAuth,
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  params.logger.info(
    {
      event: "mcp.stdio.started",
      userId: verifiedAuth?.userId,
      status: "ok",
    },
    "LifeOS MCP STDIO transport connected",
  );

  return {
    close: async () => {
      await server.close();
      await transport.close();
    },
  };
}
