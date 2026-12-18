import { describe, expect, it, vi } from "vitest";
import { AccountError, type Account } from "@readograph/core/account";
import { createSessionStore, type SessionStorage } from "./store";
import { AccountRequestCancelled, type AccountApi } from "./api";

const token = "a".repeat(64);
const user: Account = {
  id: "one",
  email: "reader@example.com",
  appUsername: "reader",
  username: null,
  digestWeekday: null,
  fetchedAt: null,
  count: 0,
  stale: false,
  pending: false,
};
function setup(stored: string | null = null) {
  let value = stored;
  const storage: SessionStorage = {
    read: vi.fn(async () => value),
    write: vi.fn(async (next) => {
      value = next;
    }),
    clear: vi.fn(async () => {
      value = null;
    }),
  };
  const request = vi.fn(async (path: string) => {
    if (path === "/api/auth/verify-code") return { session: token, expiresAt: 9999999999 };
    if (path === "/api/me") return { user };
    return { ok: true };
  });
  const store = createSessionStore(request as AccountApi, storage);
  return { storage, request, store, saved: () => value };
}

describe("native account sessions", () => {
  it("does not fetch or persist guest account data", async () => {
    const { store, request, storage } = setup();
    await store.start();
    await store.start();
    expect(request).not.toHaveBeenCalled();
    expect(storage.read).toHaveBeenCalledTimes(1);
    expect(store.getState()).toMatchObject({ user: null, loading: false, hasSession: false });
  });
  it("restores the secure token and reads the real profile", async () => {
    const { store, request } = setup(token);
    await store.start();
    expect(request).toHaveBeenCalledWith("/api/me", "GET", undefined, token);
    expect(store.getState().user).toEqual(user);
  });
  it("ignores malformed stored tokens", async () => {
    const { store, request, saved } = setup("invalid");
    await store.start();
    expect(request).not.toHaveBeenCalled();
    expect(saved()).toBeNull();
  });
  it("normalises email and securely saves the token before publishing the profile", async () => {
    const { store, request, storage, saved } = setup();
    await store.start();
    await store.requestCode(" Reader@Example.com ");
    expect(request).toHaveBeenCalledWith("/api/auth/request", "POST", {
      email: "reader@example.com",
    });
    let persistedWhenPublished = false;
    store.subscribe(() => {
      if (store.getState().user) persistedWhenPublished = saved() === token;
    });
    expect(await store.verifyCode(" Reader@Example.com ", "123456")).toBe(true);
    expect(storage.write).toHaveBeenCalledWith(token);
    expect(persistedWhenPublished).toBe(true);
  });
  it("keeps wrong-code failures recoverable and honours retry information", async () => {
    const { store, request, storage } = setup();
    await store.start();
    request.mockRejectedValueOnce(new AccountError("That code is wrong or has expired.", 400, 123));
    expect(await store.verifyCode(user.email, "000000")).toBe(false);
    expect(storage.write).not.toHaveBeenCalled();
    expect(store.getState()).toMatchObject({ retryAt: 123, busy: "", hasSession: false });
    expect(await store.verifyCode(user.email, "123456")).toBe(true);
    expect(store.getState().error).toBe("");
  });
  it("revokes a new token when secure storage fails", async () => {
    const { store, request, storage } = setup();
    await store.start();
    vi.mocked(storage.write).mockRejectedValueOnce(new Error("keychain"));
    await store.verifyCode(user.email, "123456");
    expect(request).toHaveBeenLastCalledWith("/api/auth/logout", "POST", {}, token);
    expect(store.getState()).toMatchObject({ user: null, hasSession: false });
    expect(store.getState().error).toContain("could not save your session");
  });
  it("rejects an invalid verify response before storing anything", async () => {
    const { store, request, storage } = setup();
    await store.start();
    request.mockResolvedValueOnce({ session: "bad" } as never);
    await store.verifyCode(user.email, "123456");
    expect(storage.write).not.toHaveBeenCalled();
    expect(store.getState().error).toContain("Request a new email");
  });
  it("keeps a saved token when the first profile read is offline and can retry", async () => {
    const { store, request, saved } = setup();
    await store.start();
    request
      .mockResolvedValueOnce({ session: token, expiresAt: 9999999999 } as never)
      .mockRejectedValueOnce(new AccountError("Offline"));
    await store.verifyCode(user.email, "123456");
    expect(saved()).toBe(token);
    expect(store.getState().hasSession).toBe(true);
    await store.reload();
    expect(store.getState().user).toEqual(user);
  });
  it.each(["null", "401"])(
    "clears the secure token when the server reports an expired session (%s)",
    async (kind) => {
      const { store, request, saved } = setup(token);
      if (kind === "null") request.mockResolvedValueOnce({ user: null } as never);
      else
        request.mockRejectedValueOnce(
          new AccountError("Your session has expired. Please sign in again.", 401),
        );
      await store.start();
      expect(saved()).toBeNull();
      expect(store.getState()).toMatchObject({
        user: null,
        hasSession: false,
        error: "Your session has expired. Please sign in again.",
      });
    },
  );
  it("preserves the profile and secure session through a temporary read failure", async () => {
    const { store, request, saved } = setup(token);
    await store.start();
    request.mockRejectedValueOnce(new AccountError("Offline"));
    await store.reload();
    expect(saved()).toBe(token);
    expect(store.getState().user).toEqual(user);
  });
  it("recovers from a secure-storage read failure", async () => {
    const { store, storage } = setup(token);
    vi.mocked(storage.read).mockRejectedValueOnce(new Error("locked"));
    await store.start();
    expect(store.getState().error).toContain("could not read");
    await store.reload();
    expect(store.getState().user).toEqual(user);
  });
  it("saves only the Readograph username, preserving other account preferences", async () => {
    const { store, request } = setup(token);
    await store.start();
    await store.saveProfile(" updated ");
    expect(request).toHaveBeenCalledWith(
      "/api/friends/profile",
      "PUT",
      { username: "updated" },
      token,
    );
    expect(store.getState().notice).toBe("Profile saved.");
  });
  it("does not overwrite the profile on a failed save", async () => {
    const { store, request } = setup(token);
    await store.start();
    request.mockRejectedValueOnce(new AccountError("Already taken", 409));
    await store.saveProfile("taken");
    expect(store.getState().user).toEqual(user);
    expect(store.getState().error).toBe("Already taken");
  });
  it.each(["signOut", "deleteAccount"] as const)(
    "%s revokes server access and removes the secure token",
    async (action) => {
      const { store, request, saved } = setup(token);
      await store.start();
      await store[action]();
      expect(request).toHaveBeenCalledWith(
        action === "signOut" ? "/api/auth/logout" : "/api/me",
        action === "signOut" ? "POST" : "DELETE",
        {},
        token,
      );
      expect(saved()).toBeNull();
      expect(store.getState().user).toBeNull();
    },
  );
  it("retains the session when logout fails, allowing a retry", async () => {
    const { store, request, saved } = setup(token);
    await store.start();
    request.mockRejectedValueOnce(new AccountError("Offline"));
    await store.signOut();
    expect(saved()).toBe(token);
    expect(store.getState().user).toEqual(user);
    await store.signOut();
    expect(saved()).toBeNull();
  });
  it("reports secure deletion failure and retries cleanup on an already revoked token", async () => {
    const { store, request, storage, saved } = setup(token);
    await store.start();
    vi.mocked(storage.clear).mockRejectedValueOnce(new Error("disk"));
    await store.signOut();
    expect(saved()).toBe(token);
    expect(store.getState().error).toContain("could not remove");
    request.mockRejectedValueOnce(new AccountError("Expired", 401));
    await store.signOut();
    expect(saved()).toBeNull();
  });
  it("blocks foreground reads and duplicate actions during a pending mutation", async () => {
    const { store, request } = setup(token);
    await store.start();
    let finish!: (value: never) => void;
    request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const saving = store.saveProfile("updated");
    expect(await store.reload()).toBe(false);
    expect(await store.signOut()).toBe(false);
    finish({ ok: true } as never);
    await saving;
    expect(store.getState().user).toEqual(user);
    expect(store.getState().busy).toBe("");
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe("authenticated resource boundary", () => {
  it("rejects a stale provider callback before it can use a replacement account token", async () => {
    const { store, request } = setup(token);
    await store.start();
    const expectedAuthGeneration = store.getState().authGeneration;
    await store.signOut();
    await store.verifyCode(user.email, "123456");
    const count = request.mock.calls.length;
    await expect(
      store.request("/api/cinemas", "GET", undefined, { expectedAuthGeneration }),
    ).rejects.toBeInstanceOf(AccountRequestCancelled);
    expect(request.mock.calls).toHaveLength(count);
  });
  it("provides typed bearer reads/writes without exposing the session", async () => {
    const { store, request } = setup(token);
    await store.start();
    await store.request<{ ok: true }>("/api/cinemas");
    await store.request("/api/cinemas", "PUT", { venues: [], version: 0 });
    expect(request).toHaveBeenLastCalledWith(
      "/api/cinemas",
      "PUT",
      { venues: [], version: 0 },
      token,
      { signal: expect.any(AbortSignal) },
    );
    expect(store.getState()).toMatchObject({ busy: "", error: "" });
    expect(JSON.stringify(store.getState())).not.toContain(token);
  });
  it("does not send a resource request without a session or to an external URL", async () => {
    const { store, request } = setup();
    await store.start();
    await expect(store.request("/api/calendar")).rejects.toMatchObject({ status: 401 });
    await store.verifyCode(user.email, "123456");
    const calls = request.mock.calls.length;
    await expect(store.request("https://elsewhere.example/api/me")).rejects.toThrow(
      "valid account endpoint",
    );
    expect(request.mock.calls).toHaveLength(calls);
  });
  it("expires only the current session on a resource 401", async () => {
    const { store, request, saved } = setup(token);
    await store.start();
    const generation = store.getState().authGeneration;
    request.mockRejectedValueOnce(new AccountError("Expired", 401));
    await expect(store.request("/api/calendar")).rejects.toMatchObject({ status: 401 });
    expect(saved()).toBeNull();
    expect(store.getState()).toMatchObject({
      user: null,
      hasSession: false,
      error: "Your session has expired. Please sign in again.",
    });
    expect(store.getState().authGeneration).toBeGreaterThan(generation);
  });
  it.each(["success", "401"])("discards an old %s after same-user re-sign-in", async (kind) => {
    const { store, request, saved } = setup(token);
    await store.start();
    const late = deferred<never>();
    request.mockImplementationOnce(() => late.promise);
    const response = store.request("/api/calendar");
    const assertion = expect(response).rejects.toBeInstanceOf(AccountRequestCancelled);
    const oldGeneration = store.getState().authGeneration;
    await store.signOut();
    await store.verifyCode(user.email, "123456");
    if (kind === "success") late.resolve({ screenings: ["old"] } as never);
    else late.reject(new AccountError("Old expired", 401));
    await assertion;
    expect(saved()).toBe(token);
    expect(store.getState().user).toEqual(user);
    expect(store.getState().authGeneration).toBeGreaterThan(oldGeneration);
    expect(store.getState().error).toBe("");
  });
  it("does not let account A's response populate account B", async () => {
    const { store, request } = setup(token);
    await store.start();
    const late = deferred<never>();
    request.mockImplementationOnce(() => late.promise);
    const assertion = expect(store.request("/api/watchlist")).rejects.toBeInstanceOf(
      AccountRequestCancelled,
    );
    await store.signOut();
    request
      .mockResolvedValueOnce({ session: "b".repeat(64), expiresAt: 9999999999 } as never)
      .mockResolvedValueOnce({ user: { ...user, id: "two", email: "other@example.com" } } as never);
    await store.verifyCode("other@example.com", "123456");
    late.resolve({ slugs: ["account-a-film"] } as never);
    await assertion;
    expect(store.getState().user?.id).toBe("two");
  });
  it.each(["logout", "sign-in"])(
    "coordinates a 401 during %s without clearing a newer session or deadlocking",
    async (action) => {
      const { store, request, saved } = setup(token);
      await store.start();
      const resource = deferred<never>();
      request.mockImplementationOnce(() => resource.promise);
      const assertion = expect(store.request("/api/calendar")).rejects.toBeInstanceOf(
        AccountRequestCancelled,
      );
      const mutation = deferred<never>();
      request.mockImplementationOnce(() => mutation.promise);
      const pending =
        action === "logout" ? store.signOut() : store.verifyCode(user.email, "123456");
      resource.reject(new AccountError("Expired", 401));
      await Promise.resolve();
      expect(store.getState().busy).not.toBe("");
      mutation.resolve(
        (action === "logout"
          ? { ok: true }
          : { session: "b".repeat(64), expiresAt: 9999999999 }) as never,
      );
      await pending;
      await assertion;
      if (action === "logout") await store.verifyCode(user.email, "123456");
      expect(saved()).not.toBeNull();
      expect(store.getState().user).toEqual(user);
      expect(store.getState().error).toBe("");
    },
  );
  it("permits profile work while a resource read is pending", async () => {
    const { store, request } = setup(token);
    await store.start();
    const late = deferred<never>();
    request.mockImplementationOnce(() => late.promise);
    const result = store.request("/api/watchlist");
    expect(store.getState().busy).toBe("");
    expect(await store.saveProfile("updated")).toBe(true);
    late.resolve({ slugs: [] } as never);
    expect(await result).toEqual({ slugs: [] });
  });
  it("retains the session and global feedback on resource network failures", async () => {
    const { store, request, saved } = setup(token);
    await store.start();
    await store.saveProfile("updated");
    request.mockRejectedValueOnce(new AccountError("Offline"));
    await expect(store.request("/api/calendar")).rejects.toThrow("Offline");
    expect(saved()).toBe(token);
    expect(store.getState()).toMatchObject({ error: "", notice: "Profile saved." });
  });
  it("cancels obsolete work on deletion and caller cancellation without global alerts", async () => {
    const { store, request } = setup(token);
    await store.start();
    const late = deferred<never>();
    request.mockImplementationOnce(() => late.promise);
    const controller = new AbortController();
    const assertion = expect(
      store.request("/api/calendar", "GET", undefined, { signal: controller.signal }),
    ).rejects.toBeInstanceOf(AccountRequestCancelled);
    controller.abort();
    late.resolve({ screenings: [] } as never);
    await assertion;
    expect(store.getState().error).toBe("");
    const deleted = deferred<never>();
    request.mockImplementationOnce(() => deleted.promise);
    const deletionAssertion = expect(store.request("/api/calendar")).rejects.toBeInstanceOf(
      AccountRequestCancelled,
    );
    await store.deleteAccount();
    deleted.resolve({ screenings: [] } as never);
    await deletionAssertion;
  });
});
