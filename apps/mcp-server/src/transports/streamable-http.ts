import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import type { McpLoggerPort } from "../logging/mcp-logger.js";
import type { LifeOsBackendPort } from "../ports/lifeos-backend.port.js";
import { toSdkAuthInfo } from "../security/auth.js";
import { createLifeOsMcpServer } from "../server/create-mcp-server.js";

const MAX_BODY_BYTES = 1_048_576;

interface ManagedHttpSession {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
  ownerUserId: string;
}

export interface CreateAuthenticatedMcpHttpServerOptions {
  backend: LifeOsBackendPort;
  logger: McpLoggerPort;
  allowedOrigins?: readonly string[];
  approvedProjectIds?: readonly string[];
}

function writeJsonResponse(
  res: ServerResponse,
  statusCode: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): void {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    ...headers,
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error("Request body exceeds maximum allowed size");
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return undefined;
  return JSON.parse(raw) as unknown;
}

function extractBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export function createAuthenticatedMcpHttpServer(
  options: CreateAuthenticatedMcpHttpServerOptions,
): {
  httpServer: Server;
  closeAll: () => Promise<void>;
} {
  const sessions = new Map<string, ManagedHttpSession>();
  const allowedOriginSet = new Set(options.allowedOrigins ?? []);

  const httpServer = createServer(async (req, res) => {
    const requestUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    const method = (req.method ?? "GET").toUpperCase();

    if (method === "GET" && requestUrl.pathname === "/health") {
      writeJsonResponse(res, 200, { status: "ok", service: "lifeos-mcp-server" });
      return;
    }

    if (requestUrl.pathname !== "/mcp") {
      writeJsonResponse(res, 404, { error: { code: "NOT_FOUND", message: "Route not found" } });
      return;
    }

    // DNS rebinding / CORS origin guard
    const originHeader = req.headers.origin;
    if (originHeader && allowedOriginSet.size > 0 && !allowedOriginSet.has(originHeader)) {
      options.logger.warn(
        { event: "mcp.http.origin_rejected", status: "denied" },
        "Rejected MCP HTTP request from disallowed origin",
      );
      writeJsonResponse(res, 403, {
        error: { code: "FORBIDDEN_ORIGIN", message: "Origin not allowed" },
      });
      return;
    }

    // Authenticate bearer token strictly before inspecting or reusing any session
    const bearerToken = extractBearerToken(req);
    if (!bearerToken) {
      writeJsonResponse(
        res,
        401,
        { error: { code: "UNAUTHORIZED", message: "Missing Bearer authorization token" } },
        { "WWW-Authenticate": 'Bearer realm="lifeos-mcp"' },
      );
      return;
    }

    let verifiedAuth;
    try {
      verifiedAuth = await options.backend.verifyUserToken(bearerToken);
    } catch {
      writeJsonResponse(res, 503, {
        error: { code: "AUTH_UNAVAILABLE", message: "Unable to verify authorization token" },
      });
      return;
    }

    if (!verifiedAuth) {
      options.logger.warn(
        { event: "mcp.http.auth_failed", status: "denied" },
        "Rejected invalid MCP HTTP bearer token",
      );
      writeJsonResponse(
        res,
        401,
        { error: { code: "UNAUTHORIZED", message: "Invalid or expired Bearer token" } },
        { "WWW-Authenticate": 'Bearer error="invalid_token"' },
      );
      return;
    }

    const effectiveAuth = options.approvedProjectIds
      ? { ...verifiedAuth, approvedProjectIds: [...options.approvedProjectIds] }
      : verifiedAuth;

    const authedReq = req as IncomingMessage & { auth?: AuthInfo };
    authedReq.auth = toSdkAuthInfo(effectiveAuth);

    let parsedBody: unknown;
    if (method === "POST") {
      try {
        parsedBody = await readJsonBody(req);
      } catch {
        writeJsonResponse(res, 400, {
          jsonrpc: "2.0",
          error: { code: -32700, message: "Invalid JSON payload" },
          id: null,
        });
        return;
      }
    }

    const rawSessionId = req.headers["mcp-session-id"];
    const sessionId = typeof rawSessionId === "string" ? rawSessionId : undefined;

    if (sessionId) {
      const existing = sessions.get(sessionId);
      if (!existing) {
        writeJsonResponse(res, 404, {
          jsonrpc: "2.0",
          error: { code: -32001, message: "MCP session not found" },
          id: null,
        });
        return;
      }
      if (existing.ownerUserId !== effectiveAuth.userId) {
        options.logger.warn(
          {
            event: "mcp.http.session_hijack_blocked",
            userId: effectiveAuth.userId,
            sessionId,
            status: "denied",
          },
          "Blocked cross-user MCP session access",
        );
        writeJsonResponse(res, 403, {
          jsonrpc: "2.0",
          error: { code: -32003, message: "Forbidden: session belongs to a different user" },
          id: null,
        });
        return;
      }

      await existing.transport.handleRequest(authedReq, res, parsedBody);
      return;
    }

    if (method !== "POST" || !isInitializeRequest(parsedBody)) {
      writeJsonResponse(res, 400, {
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: "Bad Request: initialization required without mcp-session-id",
        },
        id: null,
      });
      return;
    }

    const server = createLifeOsMcpServer({
      backend: options.backend,
      logger: options.logger,
    });

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (newSessionId) => {
        sessions.set(newSessionId, {
          server,
          transport,
          ownerUserId: effectiveAuth.userId,
        });
        options.logger.info(
          {
            event: "mcp.http.session_initialized",
            userId: effectiveAuth.userId,
            sessionId: newSessionId,
            status: "ok",
          },
          "Initialized authenticated MCP HTTP session",
        );
      },
    });

    transport.onclose = () => {
      if (transport.sessionId) {
        sessions.delete(transport.sessionId);
      }
    };

    await server.connect(transport);
    await transport.handleRequest(authedReq, res, parsedBody);
  });

  return {
    httpServer,
    closeAll: async () => {
      for (const session of sessions.values()) {
        await session.transport.close();
        await session.server.close();
      }
      sessions.clear();
      await new Promise<void>((resolve, reject) => {
        if (!httpServer.listening) {
          resolve();
          return;
        }
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}
