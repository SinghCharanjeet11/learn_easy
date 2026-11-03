import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, UNAUTHORIZED_EVENT, errorMessage, http } from "./http";

function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(
      async () => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } }),
    );
}

describe("http client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.cookie = "csrf_token=; max-age=0";
  });

  it("sends credentials and the CSRF header on mutations only", async () => {
    document.cookie = "csrf_token=abc123";
    const fetchMock = respond(200, { ok: true });
    await http("/api/v1/notes", { method: "POST", json: { title: "x" } });
    await http("/api/v1/notes");
    const post = fetchMock.mock.calls[0][1];
    const get = fetchMock.mock.calls[1][1];
    expect(post?.credentials).toBe("include");
    expect((post?.headers as Record<string, string>)["X-CSRF-Token"]).toBe("abc123");
    expect((get?.headers as Record<string, string>)["X-CSRF-Token"]).toBeUndefined();
  });

  it("turns the error envelope into an ApiError with code and request id", async () => {
    respond(409, { error: { code: "version_conflict", message: "Note changed", details: { current_version: 4 } }, request_id: "req-1" });
    const error = await http("/api/v1/notes/1").catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: "version_conflict", message: "Note changed", requestId: "req-1", details: { current_version: 4 } });
  });

  it("explains rate limits with the server's retry time", async () => {
    respond(429, { error: { code: "rate_limited", message: "Too many requests" } }, { "Retry-After": "12" });
    const error = (await http("/api/v1/x").catch((reason: unknown) => reason)) as ApiError;
    expect(error.retryAfter).toBe(12);
    expect(errorMessage(error, "fallback")).toBe("Too many requests. Try again in 12 seconds.");
  });

  it("announces 401 so the shell can return to sign-in", async () => {
    respond(401, { error: { code: "auth_required", message: "Authentication required" } });
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    await http("/api/v1/auth/me").catch(() => undefined);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    expect(listener).toHaveBeenCalledOnce();
  });
});
