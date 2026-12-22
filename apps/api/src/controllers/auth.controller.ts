import type { Request, Response } from "express";
import { sendSuccess } from "../utils/api-response.js";
import { getAuthenticatedContext } from "../utils/authorization.js";

export class AuthController {
  getCurrentUser = (req: Request, res: Response): void => {
    const context = getAuthenticatedContext(req);
    sendSuccess(res, req, context, 200);
  };
}
