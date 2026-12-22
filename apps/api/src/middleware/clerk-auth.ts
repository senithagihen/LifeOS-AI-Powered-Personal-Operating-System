import { clerkMiddleware, getAuth } from "@clerk/express";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { AppEnv } from "../config/env.js";
import type { ClerkAuthIdentity } from "../types/auth.types.js";
import { UnauthorizedError } from "../utils/errors.js";

export type ClerkAuthResolver = (
  req: Request,
) => Promise<ClerkAuthIdentity | null> | ClerkAuthIdentity | null;

export interface ClerkAuthMiddlewareDeps {
  clerkEnabled: boolean;
  resolveAuth?: ClerkAuthResolver;
}

export function createClerkSessionMiddleware(env: AppEnv): RequestHandler {
  if (!env.clerkSecretKey) {
    return (_req: Request, _res: Response, next: NextFunction) => {
      next();
    };
  }

  return clerkMiddleware({
    secretKey: env.clerkSecretKey,
    publishableKey: env.clerkPublishableKey,
  });
}

function defaultResolveClerkAuth(req: Request): ClerkAuthIdentity | null {
  const auth = getAuth(req);
  if (!auth.userId) {
    return null;
  }

  const sessionClaims = auth.sessionClaims as Record<string, unknown> | null | undefined;
  const email = typeof sessionClaims?.email === "string" ? sessionClaims.email : undefined;
  const displayName =
    typeof sessionClaims?.full_name === "string"
      ? sessionClaims.full_name
      : typeof sessionClaims?.name === "string"
        ? sessionClaims.name
        : undefined;

  return {
    clerkUserId: auth.userId,
    sessionId: auth.sessionId ?? null,
    email,
    displayName,
  };
}

export function createRequireClerkAuthMiddleware(deps: ClerkAuthMiddlewareDeps): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!deps.resolveAuth && !deps.clerkEnabled) {
        next(new UnauthorizedError("Authentication provider is not configured"));
        return;
      }

      const resolver = deps.resolveAuth ?? defaultResolveClerkAuth;
      const identity = await resolver(req);

      if (!identity || !identity.clerkUserId) {
        next(new UnauthorizedError("Valid authentication token is required"));
        return;
      }

      req.clerkIdentity = identity;
      next();
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        next(error);
        return;
      }
      next(new UnauthorizedError("Invalid or expired authentication token"));
    }
  };
}
