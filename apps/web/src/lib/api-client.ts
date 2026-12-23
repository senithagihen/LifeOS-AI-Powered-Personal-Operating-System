import { API_V1_PREFIX, type ApiErrorDetail, type ApiMeta } from "@lifeos/shared";

export class LifeOsApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly requestId?: string;
  public readonly details?: ApiErrorDetail[];

  constructor(params: {
    statusCode: number;
    code: string;
    message: string;
    requestId?: string;
    details?: ApiErrorDetail[];
  }) {
    super(params.message);
    this.name = "LifeOsApiError";
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta: ApiMeta;
}

export type TokenGetter = () => Promise<string | null>;

function resolveApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured && configured.length > 0) {
    return `${configured.replace(/\/+$/, "")}${API_V1_PREFIX}`;
  }
  return `http://localhost:4000${API_V1_PREFIX}`;
}

export function buildQueryString(params?: Record<string, unknown>): string {
  if (!params) return "";
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    sp.set(key, String(value));
  }
  const qs = sp.toString();
  return qs.length > 0 ? `?${qs}` : "";
}

export class ApiClient {
  private readonly baseUrl: string;

  constructor(
    private readonly getToken: TokenGetter,
    baseUrl: string = resolveApiBaseUrl(),
  ) {
    this.baseUrl = baseUrl;
  }

  async request<T>(
    path: string,
    init: {
      method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
      body?: unknown;
      query?: Record<string, unknown>;
    } = {},
  ): Promise<ApiSuccessEnvelope<T>> {
    const token = await this.getToken();
    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const url = `${this.baseUrl}${path}${buildQueryString(init.query)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: init.method ?? "GET",
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    } catch {
      throw new LifeOsApiError({
        statusCode: 0,
        code: "NETWORK_ERROR",
        message: "Unable to reach the LifeOS API server. Please check your connection.",
      });
    }

    if (response.status === 204) {
      return {
        data: undefined as T,
        meta: {
          requestId: response.headers.get("x-request-id") ?? "unknown",
          timestamp: new Date().toISOString(),
        },
      };
    }

    let json: unknown = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }

    if (!response.ok) {
      const errorObj =
        typeof json === "object" && json !== null && "error" in json
          ? (
              json as {
                error: {
                  code?: string;
                  message?: string;
                  requestId?: string;
                  details?: ApiErrorDetail[];
                };
              }
            ).error
          : undefined;

      throw new LifeOsApiError({
        statusCode: response.status,
        code: errorObj?.code ?? "API_ERROR",
        message: errorObj?.message ?? `Request failed with status ${response.status}`,
        requestId: errorObj?.requestId,
        details: errorObj?.details,
      });
    }

    return json as ApiSuccessEnvelope<T>;
  }

  get<T>(path: string, query?: Record<string, unknown>): Promise<ApiSuccessEnvelope<T>> {
    return this.request<T>(path, { method: "GET", query });
  }

  post<T>(
    path: string,
    body?: unknown,
    query?: Record<string, unknown>,
  ): Promise<ApiSuccessEnvelope<T>> {
    return this.request<T>(path, { method: "POST", body, query });
  }

  put<T>(path: string, body?: unknown): Promise<ApiSuccessEnvelope<T>> {
    return this.request<T>(path, { method: "PUT", body });
  }

  patch<T>(path: string, body?: unknown): Promise<ApiSuccessEnvelope<T>> {
    return this.request<T>(path, { method: "PATCH", body });
  }

  delete<T = void>(
    path: string,
    body?: unknown,
    query?: Record<string, unknown>,
  ): Promise<ApiSuccessEnvelope<T>> {
    return this.request<T>(path, { method: "DELETE", body, query });
  }
}
