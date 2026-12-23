export { HttpLifeOsBackendClient } from "./adapters/http-backend.client.js";
export { parseMcpEnv, type McpServerEnv } from "./config/env.js";
export {
  createSilentMcpLogger,
  StderrMcpLogger,
  type McpLoggerPort,
  type McpLogMetadata,
} from "./logging/mcp-logger.js";
export { BackendServiceError, type LifeOsBackendPort } from "./ports/lifeos-backend.port.js";
export {
  extractAuthContextFromExtra,
  isProjectApprovedForUser,
  requireScope,
  toSdkAuthInfo,
  type McpTokenVerifierPort,
  type McpUserAuthContext,
} from "./security/auth.js";
export {
  createLifeOsMcpServer,
  type CreateLifeOsMcpServerOptions,
} from "./server/create-mcp-server.js";
export { startStdioMcpServer } from "./transports/stdio.js";
export {
  createAuthenticatedMcpHttpServer,
  type CreateAuthenticatedMcpHttpServerOptions,
} from "./transports/streamable-http.js";
