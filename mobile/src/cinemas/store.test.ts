import { describe, expect, it, vi } from "vitest";
import { AccountError } from "@readograph/core/account";
import { createCinemasStore, type CinemaRequest } from "./store";

const browserId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
function setup(initial: string | null = JSON.stringify({ browserId, venues: ["guest"] })) {
  let value = initial;
  const storage = {
    read: vi.fn(async () => value),
    write: vi.fn(async (next: string) => {
      value = next;
    }),
  };
  const generate = vi.fn(() => browserId);
  const request = vi.fn(async () => ({ venues: ["remote", "guest"], version: 1 }));
  const store = createCinemasStore(storage, generate);
  const account = (userId = "a", generation = 1) => ({
    userId,
    generation,
    request: request as CinemaRequest,
  });
  return { store, storage, request, account, generate, saved: () => value };
}

describe("cinema persistence", () => {
  it("persists a guest identity once before merging even when there are no favourites", async () => {
    const x = setup(null);
    await x.store.start();
    await x.store.start();
    expect(x.generate).toHaveBeenCalledTimes(1);
    expect(x.storage.write).toHaveBeenCalledTimes(1);
    await x.store.setAccount(x.account());
    expect(x.request).toHaveBeenCalledWith("/api/cinemas", "POST", { browserId, venues: [] });
    expect(JSON.parse(x.saved()!)).toEqual({ browserId, venues: [] });
  });
  it("restores guest choices on restart, de-duplicates them and retains unknown catalogue IDs", async () => {
    const x = setup();
    await x.store.start();
    x.store.edit(["unknown.venue", "unknown.venue", "other"]);
    await x.store.save();
    const next = createCinemasStore(x.storage, () => otherId);
    await next.start();
    expect(next.getState().venues).toEqual(["unknown.venue", "other"]);
    expect(JSON.parse(x.saved()!).browserId).toBe(browserId);
  });
  it("uses the account version for replacements and keeps guest choices separate on sign-out", async () => {
    const x = setup();
    await x.store.setAccount(x.account());
    x.request.mockResolvedValueOnce({ venues: ["remote-only"], version: 2 });
    x.store.edit(["remote-only"]);
    await x.store.save();
    expect(x.request).toHaveBeenLastCalledWith("/api/cinemas", "PUT", {
      venues: ["remote-only"],
      version: 1,
    });
    await x.store.setAccount(null);
    expect(x.store.getState()).toMatchObject({
      venues: ["guest"],
      userId: null,
      authGeneration: null,
    });
    expect(JSON.parse(x.saved()!).venues).toEqual(["guest"]);
  });
  it("reuses the merge identity across accounts and logins while trusting server removals", async () => {
    const x = setup();
    await x.store.setAccount(x.account());
    await x.store.setAccount(null);
    x.request.mockResolvedValueOnce({ venues: [], version: 4 });
    await x.store.setAccount(x.account("a", 2));
    expect(x.store.getState().venues).toEqual([]);
    await x.store.setAccount(x.account("b", 3));
    for (const call of x.request.mock.calls as unknown[][])
      expect(call[2]).toMatchObject({ browserId });
  });
  it("performs GET after the first merge and does not overwrite a dirty draft on foreground reload", async () => {
    const x = setup();
    await x.store.setAccount(x.account());
    await x.store.reload();
    expect(x.request).toHaveBeenLastCalledWith("/api/cinemas", "GET", undefined);
    x.store.edit(["draft"]);
    const calls = x.request.mock.calls.length;
    expect(await x.store.reload()).toBe(false);
    expect(x.request).toHaveBeenCalledTimes(calls);
    expect(x.store.getState().venues).toEqual(["draft"]);
  });
  it("retains failed saves for retry using the acknowledged version", async () => {
    const x = setup();
    await x.store.setAccount(x.account());
    x.store.edit(["draft"]);
    x.request.mockRejectedValueOnce(new AccountError("Offline"));
    expect(await x.store.save()).toBe(false);
    expect(x.store.getState()).toMatchObject({
      dirty: true,
      venues: ["draft"],
      version: 1,
      saved: false,
    });
    x.request.mockResolvedValueOnce({ venues: ["draft"], version: 2 });
    expect(await x.store.retry()).toBe(true);
    expect(x.store.getState()).toMatchObject({ dirty: false, version: 2, saved: true });
  });
  it("requires explicit discard/reload on conflict and never silently overwrites another device", async () => {
    const x = setup();
    await x.store.setAccount(x.account());
    x.store.edit(["draft"]);
    x.request.mockRejectedValueOnce(new AccountError("Changed on another device", 409));
    await x.store.save();
    expect(x.store.getState().conflict).toBe(true);
    const calls = x.request.mock.calls.length;
    expect(await x.store.retry()).toBe(false);
    expect(await x.store.save()).toBe(false);
    expect(x.request).toHaveBeenCalledTimes(calls);
    x.request.mockRejectedValueOnce(new AccountError("Offline"));
    await x.store.discardAndReload();
    expect(x.store.getState().venues).toEqual(["draft"]);
    x.request.mockResolvedValueOnce({ venues: ["new-remote"], version: 8 });
    await x.store.discardAndReload();
    expect(x.store.getState()).toMatchObject({
      conflict: false,
      dirty: false,
      venues: ["new-remote"],
      version: 8,
    });
  });
  it.each([
    null,
    {},
    { venues: ["ok"], version: -1 },
    { venues: ["../bad"], version: 1 },
    { venues: [], version: 1.5 },
  ])("rejects malformed remote preferences %j", async (value) => {
    const x = setup();
    x.request.mockResolvedValueOnce(value as never);
    expect(await x.store.setAccount(x.account())).toBe(false);
    expect(x.store.getState()).toMatchObject({ venues: [], version: null });
    expect(x.store.getState().error).toContain("could not be read");
  });
  it("does not merge a fresh identity after storage failure, but still supports account reads and saves", async () => {
    const x = setup(null);
    x.storage.write.mockRejectedValue(new Error("Disk unavailable"));
    await x.store.setAccount(x.account());
    expect(x.request).toHaveBeenCalledWith("/api/cinemas", "GET", undefined);
    expect(x.store.getState().storageError).toContain("guest cinemas");
    x.store.edit(["account"]);
    x.request.mockResolvedValueOnce({ venues: ["account"], version: 2 });
    expect(await x.store.save()).toBe(true);
    x.storage.write.mockImplementation(async (next) => {
      /* recovered storage */ void next;
    });
    await x.store.reload();
    expect(x.generate).toHaveBeenCalledTimes(1);
    expect(x.request).toHaveBeenLastCalledWith("/api/cinemas", "POST", { browserId, venues: [] });
  });
  it("a guest storage write failure keeps choices for the session and preserves them across sign-in/out", async () => {
    const x = setup();
    await x.store.start();
    x.store.edit(["draft"]);
    x.storage.write.mockRejectedValue(new Error("Disk"));
    expect(await x.store.save()).toBe(false);
    await x.store.setAccount(x.account());
    await x.store.setAccount(null);
    expect(x.store.getState()).toMatchObject({ venues: ["draft"], dirty: true, saved: false });
    x.storage.write.mockResolvedValue();
    expect(await x.store.retry()).toBe(true);
  });
  it.each([
    "{bad JSON",
    "null",
    JSON.stringify({ browserId: "bad", venues: ["old"] }),
    JSON.stringify({ browserId, venues: ["invalid/id"] }),
  ])(
    "repairs corrupt storage %s with an empty persisted identity before merging",
    async (initial) => {
      const x = setup(initial);
      await x.store.setAccount(x.account());
      expect(x.generate).toHaveBeenCalledTimes(1);
      expect(JSON.parse(x.saved()!)).toEqual({ browserId, venues: [] });
      expect(x.request).toHaveBeenCalledWith("/api/cinemas", "POST", { browserId, venues: [] });
    },
  );
  it("does not overwrite unreadable storage and retains an in-memory guest draft", async () => {
    const x = setup();
    x.storage.read.mockRejectedValue(new Error("locked"));
    await x.store.start();
    x.store.edit(["session-only"]);
    expect(await x.store.save()).toBe(false);
    await x.store.setAccount(x.account());
    expect(x.generate).not.toHaveBeenCalled();
    expect(x.storage.write).not.toHaveBeenCalled();
    expect(x.request).toHaveBeenCalledWith("/api/cinemas", "GET", undefined);
    await x.store.setAccount(null);
    expect(x.store.getState()).toMatchObject({ venues: ["session-only"], dirty: true });
    x.storage.read.mockResolvedValue(JSON.stringify({ browserId, venues: ["guest"] }));
    expect(await x.store.retry()).toBe(true);
    expect(JSON.parse(x.saved()!).venues).toEqual(["session-only"]);
  });
  it("ignores a startup hydration result for a superseded account", async () => {
    const x = setup();
    const read = deferred<string | null>();
    x.storage.read.mockReturnValueOnce(read.promise);
    const old = x.store.setAccount(x.account("a", 1));
    const current = x.store.setAccount(x.account("b", 2));
    read.resolve(JSON.stringify({ browserId, venues: ["guest"] }));
    await Promise.all([old, current]);
    expect(x.request).toHaveBeenCalledTimes(1);
    expect(x.store.getState().userId).toBe("b");
  });
  it("ignores late reads after same-user reauthentication", async () => {
    const x = setup();
    const response = deferred<{ venues: string[]; version: number }>();
    x.request.mockReturnValueOnce(response.promise);
    const old = x.store.setAccount(x.account());
    await vi.waitFor(() => expect(x.request).toHaveBeenCalledTimes(1));
    x.request.mockResolvedValueOnce({ venues: ["new-session"], version: 3 });
    await x.store.setAccount(x.account("a", 2));
    response.resolve({ venues: ["old"], version: 1 });
    await old;
    expect(x.store.getState()).toMatchObject({
      venues: ["new-session"],
      userId: "a",
      authGeneration: 2,
    });
  });
  it("ignores late writes/errors after another account replaces the owner", async () => {
    const x = setup();
    await x.store.setAccount(x.account());
    x.store.edit(["old-draft"]);
    const response = deferred<{ venues: string[]; version: number }>();
    x.request.mockReturnValueOnce(response.promise);
    const old = x.store.save();
    x.request.mockResolvedValueOnce({ venues: ["b"], version: 5 });
    await x.store.setAccount(x.account("b", 2));
    response.reject(new AccountError("Old conflict", 409));
    await old;
    expect(x.store.getState()).toMatchObject({
      userId: "b",
      venues: ["b"],
      conflict: false,
      busy: false,
      error: "",
    });
  });
  it("waits for a pending guest write before merging on sign-in", async () => {
    const x = setup();
    await x.store.start();
    x.store.edit(["new-guest"]);
    const write = deferred<void>();
    x.storage.write.mockImplementationOnce(async (next) => {
      await write.promise;
      void next;
    });
    const saving = x.store.save();
    const login = x.store.setAccount(x.account());
    expect(x.request).not.toHaveBeenCalled();
    write.resolve();
    await Promise.all([saving, login]);
    expect(x.request).toHaveBeenCalledWith("/api/cinemas", "POST", {
      browserId,
      venues: ["new-guest"],
    });
    expect(x.store.getState().userId).toBe("a");
  });
  it.each(["read", "save"])(
    "silently discards a cancelled %s while retaining existing account choices",
    async (action) => {
      const x = setup();
      await x.store.setAccount(x.account());
      if (action === "save") x.store.edit(["draft"]);
      x.request.mockRejectedValueOnce(
        Object.assign(new Error("Account request cancelled"), { name: "AbortError" }),
      );
      expect(await (action === "save" ? x.store.save() : x.store.reload())).toBe(false);
      expect(x.store.getState()).toMatchObject({
        error: "",
        busy: false,
        loading: false,
        venues: action === "save" ? ["draft"] : ["remote", "guest"],
      });
    },
  );
  it("blocks duplicate saves and invalid input, protects published arrays and notifies subscribers", async () => {
    const x = setup();
    const listener = vi.fn();
    const unsubscribe = x.store.subscribe(listener);
    await x.store.start();
    expect(x.store.edit(["bad/id"])).toBe(false);
    x.store.edit(["ok"]);
    const write = deferred<void>();
    x.storage.write.mockReturnValueOnce(write.promise);
    const saving = x.store.save();
    expect(await x.store.save()).toBe(false);
    expect(x.store.edit(["another"])).toBe(false);
    write.resolve();
    await saving;
    expect(Object.isFrozen(x.store.getState().venues)).toBe(true);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });
  it("keeps the acknowledged set apart from an unsaved or failed draft", async () => {
    const x = setup();
    await x.store.setAccount(x.account());
    x.store.edit(["draft-only"]);
    expect(x.store.getState()).toMatchObject({
      venues: ["draft-only"],
      acknowledged: ["remote", "guest"],
    });
    x.request.mockRejectedValueOnce(new Error("offline"));
    await x.store.save();
    expect(x.store.getState().acknowledged).toEqual(["remote", "guest"]);
    x.request.mockResolvedValueOnce({ venues: ["draft-only"], version: 2 });
    await x.store.retry();
    expect(x.store.getState()).toMatchObject({ acknowledged: ["draft-only"], dirty: false });
    await x.store.setAccount(null);
    expect(x.store.getState().acknowledged).toEqual(["guest"]);
  });
  it("retries a failed save against the version the draft was based on", async () => {
    const x = setup();
    await x.store.setAccount(x.account());
    x.request.mockResolvedValueOnce({ venues: ["newer"], version: 2 });
    await x.store.reload();
    x.store.edit(["mine"]);
    x.request.mockRejectedValueOnce(new Error("offline"));
    expect(await x.store.save(1)).toBe(false);
    x.request.mockRejectedValueOnce(new AccountError("changed", 409));
    expect(await x.store.retry()).toBe(false);
    expect(x.request).toHaveBeenLastCalledWith("/api/cinemas", "PUT", {
      venues: ["mine"],
      version: 1,
    });
    expect(x.store.getState().conflict).toBe(true);
  });
});
