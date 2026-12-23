import type { Request } from "express";
import { InternalError } from "./errors.js";

export function getValidatedBody<T>(req: Request): T {
  if (!req.validated || req.validated.body === undefined) {
    throw new InternalError("Validated request body is missing");
  }
  return req.validated.body as T;
}

export function getValidatedQuery<T>(req: Request): T {
  if (!req.validated || req.validated.query === undefined) {
    throw new InternalError("Validated request query is missing");
  }
  return req.validated.query as T;
}

export function getValidatedParams<T>(req: Request): T {
  if (!req.validated || req.validated.params === undefined) {
    throw new InternalError("Validated request params are missing");
  }
  return req.validated.params as T;
}
