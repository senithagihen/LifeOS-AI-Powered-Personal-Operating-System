import { describe, expect, it, vi } from "vitest";
import { isAiUnavailableError, LifeOsMobileApiError, MobileApiClient } from "../api-client";

describe("MobileApiClient", () => {
  it("attaches Clerk Bearer token and serializes query params", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [{ id: "t-1", title: "Ship Mobile" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const client = new MobileApiClient(async () => "clerk-jwt-abc", {
      baseUrl: "http://localhost:4000/api/v1",
      fetchImpl: fetchMock,
    });

    const result = await client.get<Array<{ id: string; title: string }>>("/tasks", {
      view: "today",
      search: "",
      priority: undefined,
    });

    expect(result.data).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/tasks?view=today",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer clerk-jwt-abc",
          Accept: "application/json",
        }),
      }),
    );
  });

  it("normalizes backend API error envelopes into LifeOsMobileApiError", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "Title is required",
            requestId: "req-123",
          },
        }),
        { status: 400 },
      ),
    );

    const client = new MobileApiClient(async () => "token", {
      baseUrl: "http://localhost:4000/api/v1",
      fetchImpl: fetchMock,
    });

    await expect(client.post("/tasks", {})).rejects.toMatchObject({
      name: "LifeOsMobileApiError",
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Title is required",
      requestId: "req-123",
      isNetworkError: false,
    });
  });

  it("handles 204 No Content and network failures cleanly", async () => {
    const fetch204 = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const client204 = new MobileApiClient(async () => "token", {
      baseUrl: "http://localhost:4000/api/v1",
      fetchImpl: fetch204,
    });

    const deleted = await client204.delete("/tasks/123");
    expect(deleted.data).toBeUndefined();

    const fetchOffline = vi.fn().mockRejectedValue(new TypeError("Network request failed"));
    const clientOffline = new MobileApiClient(async () => "token", {
      baseUrl: "http://localhost:4000/api/v1",
      fetchImpl: fetchOffline,
    });

    await expect(clientOffline.get("/users/me")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      isNetworkError: true,
    });
  });

  it("identifies AI unavailable responses cleanly", () => {
    expect(
      isAiUnavailableError(
        new LifeOsMobileApiError({ status: 503, code: "AI_UNAVAILABLE", message: "Down" }),
      ),
    ).toBe(true);
    expect(
      isAiUnavailableError(
        new LifeOsMobileApiError({ status: 404, code: "NOT_FOUND", message: "Not mounted" }),
      ),
    ).toBe(true);
    expect(
      isAiUnavailableError(
        new LifeOsMobileApiError({ status: 400, code: "VALIDATION_ERROR", message: "Bad" }),
      ),
    ).toBe(false);
  });
});
