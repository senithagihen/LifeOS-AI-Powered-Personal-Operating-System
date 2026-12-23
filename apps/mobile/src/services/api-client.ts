export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
}

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: unknown[];
  };
}

export class LifeOsMobileApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: unknown[];
  readonly isNetworkError: boolean;

  constructor(options: {
    message: string;
    status: number;
    code: string;
    requestId?: string;
    details?: unknown[];
    isNetworkError?: boolean;
  }) {
    super(options.message);
    this.name = "LifeOsMobileApiError";
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.details = options.details;
    this.isNetworkError = Boolean(options.isNetworkError);
  }
}

export function resolveMobileApiBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_API_URL?.trim() || "http://localhost:4000";
  return `${raw.replace(/\/+$/, "")}/api/v1`;
}

export type QueryParams = Record<string, string | number | boolean | undefined | null>;

function buildUrl(baseUrl: string, path: string, query?: QueryParams): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${baseUrl}${normalized}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

export class MobileApiClient {
  private readonly baseUrl: string;
  private readonly getToken: () => Promise<string | null>;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(
    getToken: () => Promise<string | null>,
    options: { baseUrl?: string; timeoutMs?: number; fetchImpl?: typeof fetch } = {},
  ) {
    this.baseUrl = options.baseUrl ?? resolveMobileApiBaseUrl();
    this.getToken = getToken;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    options?: {
      body?: unknown;
      query?: QueryParams;
      headers?: Record<string, string>;
    },
  ): Promise<ApiSuccessEnvelope<T>> {
    const token = await this.getToken();
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...options?.headers,
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let payload: string | undefined;
    if (options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(options.body);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(buildUrl(this.baseUrl, path, options?.query), {
        method,
        headers,
        body: payload,
        signal: controller.signal,
      });

      if (response.status === 204) {
        return { data: undefined as T };
      }

      const rawText = await response.text();
      let parsed: unknown = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
      }

      if (!response.ok) {
        const errEnvelope = parsed as Partial<ApiErrorEnvelope> | null;
        throw new LifeOsMobileApiError({
          status: response.status,
          code: errEnvelope?.error?.code ?? `HTTP_${response.status}`,
          message:
            errEnvelope?.error?.message ??
            (response.statusText || `Request failed (${response.status})`),
          requestId: errEnvelope?.error?.requestId,
          details: errEnvelope?.error?.details,
        });
      }

      if (parsed && typeof parsed === "object" && "data" in parsed) {
        return parsed as ApiSuccessEnvelope<T>;
      }

      return { data: parsed as T };
    } catch (error) {
      if (error instanceof LifeOsMobileApiError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new LifeOsMobileApiError({
          status: 0,
          code: "REQUEST_TIMEOUT",
          message: "The server took too long to respond. Check your connection and retry.",
          isNetworkError: true,
        });
      }
      throw new LifeOsMobileApiError({
        status: 0,
        code: "NETWORK_ERROR",
        message: "Unable to reach the LifeOS server. Check your internet connection.",
        isNetworkError: true,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  get<T>(path: string, query?: QueryParams) {
    return this.request<T>("GET", path, { query });
  }

  post<T>(path: string, body?: unknown, options?: { headers?: Record<string, string> }) {
    return this.request<T>("POST", path, { body, headers: options?.headers });
  }

  put<T>(path: string, body?: unknown) {
    return this.request<T>("PUT", path, { body });
  }

  patch<T>(path: string, body?: unknown) {
    return this.request<T>("PATCH", path, { body });
  }

  delete<T = void>(path: string, body?: unknown, query?: QueryParams) {
    return this.request<T>("DELETE", path, { body, query });
  }
}

export function isAiUnavailableError(error: unknown): boolean {
  if (!(error instanceof LifeOsMobileApiError)) return false;
  return (
    error.status === 404 ||
    error.status === 501 ||
    error.status === 503 ||
    error.code === "AI_UNAVAILABLE" ||
    error.code === "NOT_FOUND"
  );
}
