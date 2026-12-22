import type { UserRole } from "@lifeos/shared";
import type { Request } from "express";
import type { AuthenticatedUserContext } from "../types/auth.types.js";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "./errors.js";

export function getAuthenticatedContext(req: Request): AuthenticatedUserContext {
  if (!req.authContext) {
    throw new UnauthorizedError("Authenticated user context is missing");
  }
  return req.authContext;
}

export function assertRole(
  context: AuthenticatedUserContext,
  allowedRoles: readonly UserRole[],
): void {
  if (!allowedRoles.includes(context.role)) {
    throw new ForbiddenError("Insufficient role permissions");
  }
}

/**
 * Enforces resource ownership against the server-verified userId.
 * Returns NotFoundError by default so cross-tenant UUID probes cannot enumerate existence.
 */
export function assertOwnership(
  ownerUserId: string | null | undefined,
  context: AuthenticatedUserContext,
  resourceName = "Resource",
): void {
  if (!ownerUserId || ownerUserId !== context.userId) {
    throw new NotFoundError(`${resourceName} not found`);
  }
}

export function scopeByUser(context: AuthenticatedUserContext): { userId: string } {
  return { userId: context.userId };
}
