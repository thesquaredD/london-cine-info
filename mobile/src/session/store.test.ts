import { describe, expect, it, vi } from "vitest";
import { AccountError, type Account } from "@readograph/core/account";
import { createSessionStore, type SessionStorage } from "./store";
import type { AccountApi } from "./api";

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
