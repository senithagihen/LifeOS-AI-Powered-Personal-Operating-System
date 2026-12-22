import type { ApiErrorDetail } from "@lifeos/shared";

export interface AppErrorOptions {
  statusCode: number;
  code: string;
  message: string;
  details?: ApiErrorDetail[];
  isOperational?: boolean;
  retryable?: boolean;
  cause?: unknown;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ApiErrorDetail[];
  public readonly isOperational: boolean;
  public readonly retryable: boolean;

  constructor(options: AppErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = new.target.name;
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
    this.retryable = options.retryable ?? false;
    Error.captureStackTrace(this, new.target);
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed", details?: ApiErrorDetail[]) {
    super({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message,
      details,
    });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super({
      statusCode: 401,
      code: "UNAUTHORIZED",
      message,
    });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action") {
    super({
      statusCode: 403,
      code: "FORBIDDEN",
      message,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super({
      statusCode: 404,
      code: "NOT_FOUND",
      message,
    });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict") {
    super({
      statusCode: 409,
      code: "CONFLICT",
      message,
    });
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Too many requests, please try again later") {
    super({
      statusCode: 429,
      code: "RATE_LIMITED",
      message,
      retryable: true,
    });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "Service temporarily unavailable", code = "SERVICE_UNAVAILABLE") {
    super({
      statusCode: 503,
      code,
      message,
      retryable: true,
    });
  }
}

export class InternalError extends AppError {
  constructor(message = "An unexpected internal error occurred", cause?: unknown) {
    super({
      statusCode: 500,
      code: "INTERNAL_ERROR",
      message,
      isOperational: false,
      cause,
    });
  }
}

export interface PrismaKnownRequestErrorShape {
  code: string;
  meta?: Record<string, unknown>;
}

export function isPrismaKnownRequestError(error: unknown): error is PrismaKnownRequestErrorShape {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const candidate = error as Record<string, unknown>;
  return (
    typeof candidate.code === "string" &&
    candidate.code.startsWith("P") &&
    candidate.name === "PrismaClientKnownRequestError"
  );
}
