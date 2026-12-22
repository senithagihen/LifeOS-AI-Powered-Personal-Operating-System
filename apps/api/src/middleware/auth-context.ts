import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { AuthContextService } from "../services/auth-context.service.js";
import { UnauthorizedError } from "../utils/errors.js";

export function createAuthContextMiddleware(
  authContextService: AuthContextService,
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.clerkIdentity) {
        next(new UnauthorizedError("Verified Clerk identity is missing"));
        return;
      }

      const context = await authContextService.resolveAuthenticatedUser(req.clerkIdentity);
      req.authContext = context;
      next();
    } catch (error) {
      next(error);
    }
  };
}
