import type { ApiError, ApiMeta, PaginationMeta } from "@lifeos/shared";

export interface ValidatedRequestData {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta: ApiMeta;
}

export type ApiErrorResponse = ApiError;
export type { PaginationMeta };

declare module "express-serve-static-core" {
  interface Request {
    requestId: string;
    clerkIdentity?: import("./auth.types.js").ClerkAuthIdentity;
    authContext?: import("./auth.types.js").AuthenticatedUserContext;
    validated?: ValidatedRequestData;
  }
}
