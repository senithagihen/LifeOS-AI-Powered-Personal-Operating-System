import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";

export interface McpUserAuthContext {
  userId: string;
  token: string;
  scopes: string[];
  timezone: string;
  approvedProjectIds?: string[];
}

export interface McpTokenVerifierPort {
  verifyToken(token: string): Promise<McpUserAuthContext | null>;
}

export function toSdkAuthInfo(ctx: McpUserAuthContext): AuthInfo {
  return {
    token: ctx.token,
    clientId: ctx.userId,
    scopes: ctx.scopes,
    extra: {
      userId: ctx.userId,
      timezone: ctx.timezone,
      approvedProjectIds: ctx.approvedProjectIds,
    },
  };
}

export function extractAuthContextFromExtra(
  extra: { authInfo?: AuthInfo } | undefined,
  fallbackAuth?: McpUserAuthContext | null,
): McpUserAuthContext {
  const authInfo = extra?.authInfo;
  if (authInfo?.extra && typeof authInfo.extra.userId === "string" && authInfo.token) {
    const approvedIds = Array.isArray(authInfo.extra.approvedProjectIds)
      ? authInfo.extra.approvedProjectIds.filter((v): v is string => typeof v === "string")
      : undefined;
    return {
      userId: authInfo.extra.userId,
      token: authInfo.token,
      scopes: authInfo.scopes,
      timezone: typeof authInfo.extra.timezone === "string" ? authInfo.extra.timezone : "UTC",
      approvedProjectIds: approvedIds,
    };
  }

  if (fallbackAuth && fallbackAuth.userId && fallbackAuth.token) {
    return fallbackAuth;
  }

  throw new McpError(
    ErrorCode.InvalidRequest,
    "Unauthorized: valid user authentication is required to access LifeOS resources and tools",
  );
}

export function requireScope(auth: McpUserAuthContext, requiredScope: string): void {
  if (auth.scopes.length === 0) return;
  if (!auth.scopes.includes(requiredScope) && !auth.scopes.includes("mcp:read")) {
    throw new McpError(
      ErrorCode.InvalidRequest,
      `Forbidden: missing required scope '${requiredScope}'`,
    );
  }
}

export function isProjectApprovedForUser(auth: McpUserAuthContext, projectId: string): boolean {
  if (!auth.approvedProjectIds || auth.approvedProjectIds.length === 0) {
    return true;
  }
  return auth.approvedProjectIds.includes(projectId);
}
