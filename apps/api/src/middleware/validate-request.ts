import type { ApiErrorDetail } from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { type ZodType, ZodError } from "zod";
import { ValidationError } from "../utils/errors.js";

export interface RequestValidationSchemas<TBody = unknown, TQuery = unknown, TParams = unknown> {
  body?: ZodType<TBody>;
  query?: ZodType<TQuery>;
  params?: ZodType<TParams>;
}

function formatZodIssues(error: ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
    code: issue.code,
  }));
}

export function validateRequest<TBody = unknown, TQuery = unknown, TParams = unknown>(
  schemas: RequestValidationSchemas<TBody, TQuery, TParams>,
) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const validated: { body?: TBody; query?: TQuery; params?: TParams } = {};

      if (schemas.params) {
        validated.params = schemas.params.parse(req.params);
      }

      if (schemas.query) {
        validated.query = schemas.query.parse(req.query);
      }

      if (schemas.body) {
        const parsedBody = schemas.body.parse(req.body);
        req.body = parsedBody;
        validated.body = parsedBody;
      }

      req.validated = validated;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        next(new ValidationError("Request validation failed", formatZodIssues(error)));
        return;
      }
      next(error);
    }
  };
}
