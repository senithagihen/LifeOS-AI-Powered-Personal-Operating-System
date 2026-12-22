import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { APP_NAME } from "@lifeos/shared";

export function createLifeOSMcpServer(): McpServer {
  const server = new McpServer({
    name: `${APP_NAME.toLowerCase()}-mcp-server`,
    version: "0.1.0",
  });

  server.registerTool(
    "system_health",
    {
      description: "Verify the LifeOS MCP server is initialized.",
    },
    async () => ({
      content: [
        {
          type: "text",
          text: JSON.stringify({ status: "ok", service: `${APP_NAME}-mcp-server` }),
        },
      ],
    }),
  );

  return server;
}
