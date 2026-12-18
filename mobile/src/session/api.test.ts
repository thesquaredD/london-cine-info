import { afterEach, describe, expect, it, vi } from "vitest";
import { createAccountApi } from "./api";

afterEach(() => vi.useRealTimers());
describe("native account requests", () => {
  it("sends public writes with Origin and analytics disabled, without cookies", async () => {
    const fetcher = vi.fn(async () => Response.json({ ok: true }));
    await createAccountApi("https://readograph.com", fetcher)("/api/auth/request", "POST", {
      email: "reader@example.com",
    });
    expect(fetcher).toHaveBeenCalledWith(
      "https://readograph.com/api/auth/request",
      expect.objectContaining({
        credentials: "omit",
        redirect: "error",
        method: "POST",
        headers: {
          Origin: "https://readograph.com",
        "X-Analytics-Enabled": "0",
          "Content-Type": "application/json",
        },
      }),
    );
  });
  it("sends a bearer token without Origin on account writes", async () => {
    const fetcher = vi.fn(async () => Response.json({ ok: true }));
    await createAccountApi("https://readograph.com", fetcher)(
      "/api/me",
      "DELETE",
      {},
      "a".repeat(64),
    );
    const headers = fetcher.mock.calls[0]![1]!.headers;
    expect(headers).toMatchObject({ Authorization: `Bearer ${"a".repeat(64)}` });
    expect(headers).not.toHaveProperty("Origin");
  });
  it("keeps safe messages for network failures and unexpected HTML", async () => {
    const api = createAccountApi(
      "https://readograph.com",
      vi.fn().mockRejectedValue(new Error("private diagnostic")),
    );
    await expect(api("/api/me")).rejects.toThrow("Check your connection");
    await expect(
      createAccountApi(
        "https://readograph.com",
        async () => new Response("<html>Parking</html>"),
      )("/api/me"),
    ).rejects.toThrow("unexpected response");
  });
  it("recognises expired sessions even if the response is not JSON", async () => {
    const api = createAccountApi(
      "https://readograph.com",
      async () => new Response("", { status: 401 }),
    );
    await expect(api("/api/me")).rejects.toMatchObject({ status: 401 });
  });
  it("parses cooldowns without losing the server's error", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T10:00Z"));
    const api = createAccountApi("https://readograph.com", async () =>
      Response.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": "60" } },
      ),
    );
    await expect(api("/api/auth/request")).rejects.toMatchObject({
      status: 429,
      message: "Too many requests",
      retryAt: Date.now() / 1000 + 60,
    });
  });
  it("aborts a stalled request after 20 seconds", async () => {
    vi.useFakeTimers();
    const api = createAccountApi(
      "https://readograph.com",
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const assertion = expect(api("/api/me")).rejects.toThrow("Check your connection");
    await vi.advanceTimersByTimeAsync(20000);
    await assertion;
  });
});
