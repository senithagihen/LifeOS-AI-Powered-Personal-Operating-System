import type { CompleteOnboardingInput, UpdateUserProfileInput } from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { sendNoContent, sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedBody } from "../../utils/request.js";
import type { UsersService } from "./users.service.js";

export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  getMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const profile = await this.usersService.getMyProfile(actor);
      sendSuccess(res, req, profile, 200);
    } catch (error) {
      next(error);
    }
  };

  updateMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<UpdateUserProfileInput>(req);
      const profile = await this.usersService.updateMyProfile(actor, body);
      sendSuccess(res, req, profile, 200);
    } catch (error) {
      next(error);
    }
  };

  completeOnboarding = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<CompleteOnboardingInput>(req);
      const profile = await this.usersService.completeOnboarding(actor, body);
      sendSuccess(res, req, profile, 200);
    } catch (error) {
      next(error);
    }
  };

  exportData = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const exported = await this.usersService.exportMyData(actor);
      sendSuccess(res, req, exported, 200);
    } catch (error) {
      next(error);
    }
  };

  deleteAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      await this.usersService.deleteMyAccount(actor);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  };
}
