import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountError, type SyncStatus } from "@readograph/core/account";
import { AccountRequestCancelled } from "../session/api";
import {
  POLL_SECONDS,
  createWatchlistStore,
  watchlistSnapshot,
  type WatchlistAccount,
} from "./store";

const NOW = 1_800_000_000; // seconds
const idle: SyncStatus = {
  state: "idle",
  requestedAt: null,
  startedAt: null,
  completedAt: null,
  retryAt: null,
  error: null,
};

/** A small in-memory account service with the same contract as functions/api. */
function server(userId = "one") {
  const db = {
    username: null as string | null,
    slugs: [] as string[],
    fetchedAt: null as number | null,
    sync: { ...idle } as SyncStatus,
  };
  const calls: string[] = [];
  const faults: Array<(path: string, method: string) => unknown> = [];
  const respond = async (path: string, method: string, body?: unknown): Promise<unknown> => {
    calls.push(`${method} ${path}`);
    const fault = faults.shift();
    if (fault) {
      const result = await fault(path, method);
      if (result instanceof Error) throw result;
      if (result !== undefined) return result;
    }
    if (path === "/api/me" && method === "GET")
      return {
        user: {
          id: userId,
          email: "reader@example.com",
          username: db.username,
          fetchedAt: db.fetchedAt,
          count: db.slugs.length,
          pending: ["queued", "importing"].includes(db.sync.state),
          stale: false,
          digestWeekday: null,
          sync: db.sync,
        },
      };
    if (path === "/api/me" && method === "PUT") {
      const next = (body as { username: string }).username.trim() || null;
      if (next?.toLowerCase() !== db.username?.toLowerCase()) {
        db.slugs = [];
        db.fetchedAt = null;
        db.sync = { ...idle };
      }
      db.username = next;
      return { ok: true };
    }
    if (path === "/api/watchlist")
      return {
        username: db.username,
        slugs: db.slugs,
        fetchedAt: db.fetchedAt,
        count: db.slugs.length,
        stale: db.sync.state === "failed",
        sync: db.sync,
      };
    if (path === "/api/watchlist/refresh") {
      db.sync = { ...idle, state: "queued", requestedAt: NOW, retryAt: NOW + 3600 };
      return { ok: true };
    }
    throw new AccountError("Not found", 404);
  };
  const request = vi.fn(
    (path: string, method = "GET", body?: unknown, options?: { signal?: AbortSignal }) =>
      new Promise((resolve, reject) => {
        if (options?.signal?.aborted) return reject(new AccountRequestCancelled());
        options?.signal?.addEventListener("abort", () => reject(new AccountRequestCancelled()));
        respond(path, method, body).then(resolve, reject);
      }),
  );
  const account = (generation = 1): WatchlistAccount => ({
    userId,
    generation,
    request: request as WatchlistAccount["request"],
  });
  return { db, calls, faults, request, account };
}
const importDone = (db: ReturnType<typeof server>["db"], slugs: string[], at = NOW + 60) => {
  db.slugs = slugs;
  db.fetchedAt = at;
  db.sync = { ...db.sync, state: "completed", startedAt: NOW + 10, completedAt: at };
};
function deferred<T = unknown>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
});
afterEach(() => vi.useRealTimers());

describe("Letterboxd connection store", () => {
  it("is signed out without an account and disconnected without a username", async () => {
    const store = createWatchlistStore();
    expect(store.getState().phase).toBe("signedOut");
    expect(watchlistSnapshot(store.getState())).toEqual({ status: "signedOut" });
    const api = server();
    const loading = store.setAccount(api.account());
    expect(store.getState().phase).toBe("loading");
    await loading;
    expect(store.getState().phase).toBe("disconnected");
    expect(watchlistSnapshot(store.getState())).toEqual({ status: "disconnected" });
  });

  it("connects: PUT then POST, then queued → importing → completed by polling", async () => {
    const api = server();
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    const stop = store.watch();
    await vi.runOnlyPendingTimersAsync();
    api.calls.length = 0;
    const saving = store.connect(" Reader_1 ");
    expect(store.getState()).toMatchObject({ phase: "submitting", busy: "save" });
    expect(await saving).toBe(true);
    expect(api.calls).toEqual([
      "PUT /api/me",
      "POST /api/watchlist/refresh",
      "GET /api/me",
      "GET /api/watchlist",
    ]);
    expect(api.request.mock.calls.find((call) => call[1] === "PUT")?.[2]).toEqual({
      username: "Reader_1",
    });
    expect(store.getState()).toMatchObject({ phase: "queued", username: "Reader_1", busy: "" });
    expect(watchlistSnapshot(store.getState())).toMatchObject({
      status: "notImported",
      updating: true,
    });

    api.db.sync = { ...api.db.sync, state: "importing", startedAt: NOW + 10 };
    await vi.advanceTimersByTimeAsync(POLL_SECONDS * 1000);
    expect(store.getState().phase).toBe("importing");

    importDone(api.db, ["alien", "heat"]);
    await vi.advanceTimersByTimeAsync(POLL_SECONDS * 1000);
    expect(store.getState().phase).toBe("completed");
    expect(store.getState().list).toMatchObject({ key: "reader_1", fetchedAt: NOW + 60, count: 2 });
    const snapshot = watchlistSnapshot(store.getState());
    expect(snapshot).toMatchObject({ status: "ready", count: 2, updating: false });
    expect(snapshot.status === "ready" && snapshot.slugs.has("heat")).toBe(true);

    // Terminal state: no more polling.
    const before = api.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_SECONDS * 5000);
    expect(api.calls.length).toBe(before);
    stop();
  });

  it("treats a valid empty import as ready, not as never imported", async () => {
    const api = server();
    api.db.username = "reader";
    importDone(api.db, []);
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    expect(store.getState().phase).toBe("completed");
    expect(watchlistSnapshot(store.getState())).toMatchObject({ status: "ready", count: 0 });
    api.db.fetchedAt = null;
    api.db.sync = { ...idle };
    await store.reload();
    expect(store.getState().phase).toBe("notImported");
  });

  it("keeps the same list object across status reads of an unchanged list", async () => {
    const api = server();
    api.db.username = "reader";
    importDone(api.db, ["persona", "harakiri"]);
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    const first = store.getState().list;
    const firstSet = (watchlistSnapshot(store.getState()) as { slugs: ReadonlySet<string> }).slugs;
    // A fresh but equal response, as every poll, focus and foreground read returns.
    api.db.slugs = ["persona", "harakiri"];
    await store.reload();
    expect(store.getState().list).toBe(first);
    expect((watchlistSnapshot(store.getState()) as { slugs: ReadonlySet<string> }).slugs).toBe(
      firstSet,
    );
    // A real change gives a new list.
    importDone(api.db, ["persona", "harakiri", "ran"], NOW + 120);
    await store.reload();
    expect(store.getState().list).not.toBe(first);
    expect(store.getState().list?.slugs).toEqual(["persona", "harakiri", "ran"]);
  });

  it("reports a failed first import with the server's safe text and no list", async () => {
    const api = server();
    api.db.username = "reader";
    api.db.sync = {
      ...idle,
      state: "failed",
      requestedAt: NOW - 100,
      completedAt: NOW - 50,
      retryAt: NOW + 3500,
      error: "Letterboxd could not find this watchlist.",
    };
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    expect(store.getState()).toMatchObject({ phase: "failed", list: null, retryAt: NOW + 3500 });
    expect(watchlistSnapshot(store.getState())).toMatchObject({
      status: "error",
      message: "Letterboxd could not find this watchlist.",
    });
  });

  it("keeps the last good list during a same-username refresh and after its failure", async () => {
    const api = server();
    api.db.username = "reader";
    importDone(api.db, ["alien"], NOW - 86400);
    api.db.sync.retryAt = null;
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    expect(await store.refresh()).toBe(true);
    expect(store.getState().phase).toBe("queued");
    expect(watchlistSnapshot(store.getState())).toMatchObject({ status: "ready", updating: true });
    // A network failure while checking keeps the list.
    api.faults.push(() => new AccountError("We could not reach the account service."));
    await store.reload();
    expect(store.getState()).toMatchObject({
      phase: "queued",
      error: "We could not reach the account service.",
    });
    expect(store.getState().list?.slugs).toEqual(["alien"]);
    api.db.sync = { ...api.db.sync, state: "failed", completedAt: NOW, error: "Unavailable." };
    await store.reload();
    expect(store.getState()).toMatchObject({ phase: "failed", error: "" });
    expect(store.getState().list?.fetchedAt).toBe(NOW - 86400);
    expect(watchlistSnapshot(store.getState())).toMatchObject({ status: "ready" });
  });

  it("shows a stalled (queued but never started) job as the server's failure", async () => {
    const api = server();
    api.db.username = "reader";
    api.db.sync = {
      ...idle,
      state: "failed",
      requestedAt: NOW - 3600,
      retryAt: null,
      error: "The import has not finished in time.",
    };
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    expect(store.getState()).toMatchObject({ phase: "failed", retryAt: null });
  });

  it("honours 429 Retry-After and refuses a second refresh while cooling", async () => {
    const api = server();
    api.db.username = "reader";
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    api.faults.push(() => new AccountError("Refresh is available once per hour", 429, NOW + 600));
    expect(await store.refresh()).toBe(false);
    expect(store.getState()).toMatchObject({
      error: "Refresh is available once per hour",
      retryAt: NOW + 600,
      busy: "",
    });
    const posts = () => api.calls.filter((call) => call.startsWith("POST")).length;
    expect(posts()).toBe(1);
    expect(await store.refresh()).toBe(false);
    expect(posts()).toBe(1);
    vi.setSystemTime((NOW + 601) * 1000);
    store.tick();
    expect(store.getState().retryAt).toBeNull();
  });

  it("does not double-submit while a refresh is in flight", async () => {
    const api = server();
    api.db.username = "reader";
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    const gate = deferred();
    api.faults.push(() => gate.promise.then(() => undefined));
    const first = store.refresh();
    expect(await store.refresh()).toBe(false);
    expect(await store.connect("someone")).toBe(false);
    gate.resolve(undefined);
    await first;
    expect(api.calls.filter((call) => call.startsWith("POST") || call.startsWith("PUT"))).toEqual([
      "POST /api/watchlist/refresh",
    ]);
  });

  it("keeps the saved username when dispatch fails after PUT and retries with POST only", async () => {
    const api = server();
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    api.faults.push(
      () => undefined,
      () =>
        new AccountError(
          "The import could not be queued. You can retry now; daily sync will also try again.",
          503,
        ),
    );
    expect(await store.connect("reader")).toBe(false);
    expect(store.getState()).toMatchObject({
      username: "reader",
      dispatchFailed: true,
      phase: "notImported",
      error: "The import could not be queued. You can retry now; daily sync will also try again.",
    });
    api.calls.length = 0;
    expect(await store.refresh()).toBe(true);
    expect(api.calls[0]).toBe("POST /api/watchlist/refresh");
    expect(api.calls).not.toContain("PUT /api/me");
    expect(store.getState()).toMatchObject({ dispatchFailed: false, phase: "queued" });
  });

  it("drops the not-started notice once the server reports a newer import request", async () => {
    const api = server();
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    api.faults.push(
      () => undefined,
      () => new AccountError("The import could not be queued.", 503),
    );
    expect(await store.connect("reader")).toBe(false);
    expect(store.getState().dispatchFailed).toBe(true);
    // The daily sync queues and finishes an import without this device's Refresh.
    api.db.sync = { ...idle, state: "queued", requestedAt: NOW + 120 };
    importDone(api.db, ["a-film"], NOW + 300);
    await store.reload();
    expect(store.getState()).toMatchObject({ dispatchFailed: false, phase: "completed" });
  });

  it("offers Check again when the account read returns no user", async () => {
    const api = server();
    const store = createWatchlistStore();
    api.faults.push(() => ({ user: null }));
    await store.setAccount(api.account());
    expect(store.getState()).toMatchObject({
      phase: "loading",
      error: "Your watchlist status could not be checked. Please try again.",
    });
    await store.reload();
    expect(store.getState().phase).toBe("disconnected");
    expect(store.getState().error).toBe("");
  });

  it("keeps entered state recoverable when the PUT fails", async () => {
    const api = server();
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    api.faults.push(() => new AccountError("Please wait before changing usernames again", 429));
    expect(await store.connect("reader")).toBe(false);
    expect(store.getState()).toMatchObject({
      phase: "disconnected",
      username: null,
      error: "Please wait before changing usernames again",
    });
    expect(api.calls).not.toContain("POST /api/watchlist/refresh");
  });

  it("rejects URLs without a request", async () => {
    const api = server();
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    api.calls.length = 0;
    expect(await store.connect("https://letterboxd.com/reader")).toBe(false);
    expect(api.calls).toEqual([]);
    expect(store.getState().error).toMatch(/not a URL/);
  });

  it("retries once when account and list disagree, then shows a recoverable notice", async () => {
    const api = server();
    api.db.username = "reader";
    importDone(api.db, ["alien"]);
    const store = createWatchlistStore();
    const mismatch = (path: string) =>
      path === "/api/watchlist"
        ? { username: "other", slugs: ["heat"], fetchedAt: 5, count: 1, stale: false }
        : undefined;
    api.faults.push(() => undefined, mismatch);
    await store.setAccount(api.account());
    expect(store.getState()).toMatchObject({ phase: "completed", error: "" });
    expect(store.getState().list?.slugs).toEqual(["alien"]);
    api.faults.push(
      () => undefined,
      mismatch,
      () => undefined,
      mismatch,
    );
    await store.reload();
    expect(store.getState().error).toMatch(/changed while loading/);
    // Lists from different usernames are never mixed.
    expect(store.getState().list?.slugs).toEqual(["alien"]);
    await store.reload();
    expect(store.getState().error).toBe("");
  });

  it("changing the username mid-read never shows the old username's list", async () => {
    const api = server();
    api.db.username = "reader";
    importDone(api.db, ["alien"]);
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    const gate = deferred();
    // A slow status read is in flight when the reader changes the username; it answers with
    // the old username once the change has completed.
    const old = { user: { id: "one", username: "reader", fetchedAt: NOW + 60 } };
    api.faults.push(() => gate.promise.then(() => old));
    const slowRead = store.reload();
    await store.connect("someone");
    gate.resolve(undefined);
    await slowRead;
    expect(store.getState()).toMatchObject({ username: "someone", list: null, phase: "queued" });
    expect(watchlistSnapshot(store.getState())).toMatchObject({
      status: "notImported",
      username: "someone",
    });
  });

  it("rejects malformed responses without committing them", async () => {
    const api = server();
    api.db.username = "reader";
    importDone(api.db, ["alien"]);
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    for (const bad of [
      { username: "reader", slugs: "alien", fetchedAt: NOW + 60, count: 1 },
      { username: "reader", slugs: ["<b>"], fetchedAt: NOW + 60, count: 1 },
      { username: "reader", slugs: [], fetchedAt: NOW + 60, count: 0, sync: { state: "done" } },
    ]) {
      api.faults.push(
        () => undefined,
        (path) => (path === "/api/watchlist" ? bad : undefined),
      );
      await store.reload();
      expect(store.getState().error).toMatch(/could not be read/);
      expect(store.getState().list?.slugs).toEqual(["alien"]);
    }
    api.faults.push(() => ({ user: { id: 3 } }));
    await store.reload();
    expect(store.getState().error).toMatch(/could not be read/);
  });

  it("disconnect removes the list and username", async () => {
    const api = server();
    api.db.username = "reader";
    importDone(api.db, ["alien"]);
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    expect(await store.disconnect()).toBe(true);
    expect(api.request.mock.calls.at(-1)?.slice(0, 3)).toEqual([
      "/api/me",
      "PUT",
      { username: "" },
    ]);
    expect(store.getState()).toMatchObject({ phase: "disconnected", list: null, username: null });
  });

  it("sign-out and re-sign-in discard late replies and never restore an old list", async () => {
    const api = server();
    api.db.username = "reader";
    importDone(api.db, ["alien"]);
    const store = createWatchlistStore();
    const gate = deferred();
    api.faults.push(() => gate.promise.then(() => undefined));
    const first = store.setAccount(api.account(1));
    await store.setAccount(null);
    expect(store.getState().phase).toBe("signedOut");
    gate.resolve(undefined);
    expect(await first).toBe(false);
    expect(store.getState()).toMatchObject({ phase: "signedOut", list: null, username: null });

    // Same user, new session: a fresh read, with nothing carried across.
    const other = server("one");
    other.db.username = null;
    await store.setAccount(other.account(2));
    expect(store.getState()).toMatchObject({ phase: "disconnected", list: null });
  });

  it("account A's in-flight work cannot populate account B", async () => {
    const a = server("a");
    a.db.username = "alice";
    importDone(a.db, ["alien"]);
    const b = server("b");
    const store = createWatchlistStore();
    await store.setAccount(a.account(1));
    const gate = deferred();
    a.faults.push(() => gate.promise.then(() => undefined));
    const lateRefresh = store.refresh();
    await store.setAccount(b.account(2));
    gate.resolve(undefined);
    expect(await lateRefresh).toBe(false);
    expect(store.getState()).toMatchObject({ userId: "b", phase: "disconnected", list: null });
    expect(watchlistSnapshot(store.getState())).toEqual({ status: "disconnected" });
  });

  it("ignores a reply for a different user id", async () => {
    const store = createWatchlistStore();
    const intruder = server("two");
    intruder.db.username = "intruder";
    await store.setAccount({ ...intruder.account(1), userId: "one" });
    expect(store.getState()).toMatchObject({ phase: "loading", username: null, list: null });
    expect(intruder.calls).not.toContain("GET /api/watchlist");
  });

  it("cancelled work stays silent", async () => {
    const api = server();
    const store = createWatchlistStore();
    api.faults.push(() => new AccountRequestCancelled());
    await store.setAccount(api.account());
    expect(store.getState().error).toBe("");
  });

  it("polls only while watched, foregrounded and pending; refreshes on foreground", async () => {
    const api = server();
    api.db.username = "reader";
    api.db.sync = { ...idle, state: "queued", requestedAt: NOW, retryAt: NOW + 3600 };
    const store = createWatchlistStore();
    await store.setAccount(api.account());
    const count = () => api.calls.length;

    // Not watched: no polling.
    let before = count();
    await vi.advanceTimersByTimeAsync(POLL_SECONDS * 3000);
    expect(count()).toBe(before);

    const stop = store.watch();
    await vi.advanceTimersByTimeAsync(0);
    before = count();
    await vi.advanceTimersByTimeAsync(POLL_SECONDS * 1000);
    expect(count()).toBe(before + 2);

    // Background: stops. Foreground: one immediate refresh, then polling resumes.
    store.setForeground(false);
    before = count();
    await vi.advanceTimersByTimeAsync(POLL_SECONDS * 3000);
    expect(count()).toBe(before);
    store.setForeground(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(count()).toBe(before + 2);
    await vi.advanceTimersByTimeAsync(POLL_SECONDS * 1000);
    expect(count()).toBe(before + 4);

    // Closing Profile stops polling.
    stop();
    before = count();
    await vi.advanceTimersByTimeAsync(POLL_SECONDS * 3000);
    expect(count()).toBe(before);

    // Identity change stops polling too.
    const again = store.watch();
    await vi.advanceTimersByTimeAsync(0);
    await store.setAccount(null);
    before = count();
    await vi.advanceTimersByTimeAsync(POLL_SECONDS * 3000);
    expect(count()).toBe(before);
    again();
  });

  it("a session expiry (401) during a read is left to the session store", async () => {
    const api = server();
    const store = createWatchlistStore();
    api.faults.push(() => new AccountError("Your session has expired.", 401));
    await store.setAccount(api.account());
    expect(store.getState().error).toBe("");
  });
});
