import { describe, expect, it, vi } from "vitest";
import { AccountError } from "@readograph/core/account";
import { createEmailStore, readEmailServer, shownValues, type EmailRequest } from "./email-store";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

type Row = {
  digest_weekday: number | null;
  letterboxd_username: string | null;
  app_username: string | null;
  friends_digest: boolean;
  email: string;
};

/**
 * A fake account service with the real handlers' field rules: `PUT /api/me` keeps the
 * Letterboxd username when none is sent and stores no day without one; `PUT
 * /api/friends/profile` needs a Readograph username and keeps it when none is sent.
 */
function server(initial: Partial<Row> = {}) {
  const row: Row = {
    digest_weekday: null,
    letterboxd_username: "reader",
    app_username: "reader",
    friends_digest: true,
    email: "reader@example.com",
    ...initial,
  };
  const bodies: { path: string; method: string; body: unknown }[] = [];
  const request = vi.fn(async (path: string, method = "GET", body?: unknown) => {
    bodies.push({ path, method, body });
    if (path === "/api/me" && method === "GET")
      return {
        user: {
          id: "u1",
          email: row.email,
          username: row.letterboxd_username,
          appUsername: row.app_username,
          friendsDigest: row.friends_digest,
          digestWeekday: row.digest_weekday,
          pending: false,
        },
      };
    if (path === "/api/me" && method === "PUT") {
      const input = body as Record<string, unknown>;
      const day = input.digestWeekday === undefined ? row.digest_weekday : input.digestWeekday;
      if (day !== null && (typeof day !== "number" || day < 0 || day > 6))
        throw new AccountError("Invalid digest day", 400);
      row.digest_weekday = row.letterboxd_username ? (day as number | null) : null;
      return { ok: true };
    }
    if (path === "/api/friends/profile" && method === "PUT") {
      if (!row.app_username) throw new AccountError("Choose an app username.", 400);
      const input = body as Record<string, unknown>;
      if (input.friendsDigest !== undefined) row.friends_digest = !!input.friendsDigest;
      return { ok: true };
    }
    throw new Error(`Unexpected ${method} ${path}`);
  });
  return { request, row, bodies };
}
const account = (request: unknown, userId = "u1", generation = 1) => ({
  userId,
  generation,
  request: request as EmailRequest,
});

describe("reading the account", () => {
  it("takes only the email fields and rejects malformed values", () => {
    expect(
      readEmailServer({
        user: {
          id: "u",
          username: "lb",
          appUsername: null,
          digestWeekday: 3,
          friendsDigest: false,
        },
      }),
    ).toEqual({ digestWeekday: 3, letterboxd: "lb", appUsername: null, friendsDigest: false });
    // A missing friends option is the server default, on.
    expect(readEmailServer({ user: { id: "u", digestWeekday: null } })?.friendsDigest).toBe(true);
    expect(readEmailServer({ user: { id: "u", digestWeekday: 7 } })).toBeNull();
    expect(readEmailServer({ user: { id: "u", digestWeekday: "3" } })).toBeNull();
    expect(readEmailServer({ user: null })).toBeNull();
    expect(readEmailServer(null)).toBeNull();
  });
});

describe("email settings store", () => {
  it("loads the server values for a signed-in account and clears them on sign-out", async () => {
    const api = server({ digest_weekday: 1 });
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    expect(store.getState().server).toEqual({
      digestWeekday: 1,
      letterboxd: "reader",
      appUsername: "reader",
      friendsDigest: true,
    });
    store.change({ digestWeekday: 4 });
    await store.setAccount(null);
    expect(store.getState()).toMatchObject({ server: null, draft: {}, userId: null });
  });

  it("saves only digestWeekday to /api/me, then reads again and reports success", async () => {
    const api = server();
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    store.change({ digestWeekday: 3 });
    expect(shownValues(store.getState().server!, store.getState().draft).digestWeekday).toBe(3);
    expect(await store.save()).toBe(true);
    expect(api.bodies.filter((call) => call.method === "PUT")).toEqual([
      { path: "/api/me", method: "PUT", body: { digestWeekday: 3 } },
    ]);
    expect(api.row).toMatchObject({ digest_weekday: 3, letterboxd_username: "reader" });
    expect(store.getState()).toMatchObject({ draft: {}, saved: true, saveError: "" });
    expect(api.bodies.at(-1)).toMatchObject({ path: "/api/me", method: "GET" });
  });

  it("saves only friendsDigest to /api/friends/profile, keeping the username", async () => {
    const api = server();
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    store.change({ friendsDigest: false });
    expect(await store.save()).toBe(true);
    expect(api.bodies.filter((call) => call.method === "PUT")).toEqual([
      { path: "/api/friends/profile", method: "PUT", body: { friendsDigest: false } },
    ]);
    expect(api.row).toMatchObject({ friends_digest: false, app_username: "reader" });
  });

  it("reports what the service kept when it drops a day saved without a Letterboxd username", async () => {
    const api = server();
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    store.change({ digestWeekday: 3 });
    // Letterboxd is disconnected on the website before the app saves.
    api.row.letterboxd_username = null;
    expect(await store.save()).toBe(true);
    expect(api.bodies.filter((call) => call.method === "PUT")).toEqual([
      { path: "/api/me", method: "PUT", body: { digestWeekday: 3 } },
    ]);
    expect(store.getState()).toMatchObject({
      saved: false,
      saving: false,
      draft: {},
      server: { digestWeekday: null, letterboxd: null },
    });
    expect(store.getState().notice).toMatch(/needs a saved Letterboxd username/);
    // The next change clears the explanation.
    store.change({ digestWeekday: null });
    expect(store.getState().notice).toBe("");
  });

  it("never drafts the friends option without a Readograph username", async () => {
    const store = createEmailStore();
    await store.setAccount(account(server({ app_username: null }).request));
    store.change({ friendsDigest: false });
    expect(store.getState().draft).toEqual({});
  });

  it("keeps the two choices independent: a failed friends save keeps only that choice", async () => {
    const api = server();
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    store.change({ digestWeekday: 5, friendsDigest: false });
    api.request.mockImplementation(async (path, method = "GET", body) => {
      if (path === "/api/friends/profile") throw new AccountError("Network down", 0);
      return server().request(path, method, body) as never;
    });
    expect(await store.save()).toBe(false);
    expect(store.getState().draft).toEqual({ friendsDigest: false });
    expect(store.getState().server?.digestWeekday).toBe(5);
    expect(store.getState().saveError).toBe("Network down");
  });

  it("preserves the unsaved choice when a save fails, for a retry", async () => {
    const api = server();
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    store.change({ digestWeekday: 2 });
    api.request.mockRejectedValueOnce(new AccountError("Could not reach Readograph.", 0));
    expect(await store.save()).toBe(false);
    expect(store.getState()).toMatchObject({
      draft: { digestWeekday: 2 },
      saving: false,
      saveError: "Could not reach Readograph.",
    });
    expect(await store.save()).toBe(true);
    expect(api.row.digest_weekday).toBe(2);
  });

  it("never lets a background read overwrite an unsaved choice", async () => {
    const api = server({ digest_weekday: 1 });
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    store.change({ digestWeekday: 6 });
    // The website changes the day meanwhile; the next foreground read brings it in.
    api.row.digest_weekday = 0;
    await store.reload();
    expect(store.getState().server?.digestWeekday).toBe(0);
    expect(store.getState().draft).toEqual({ digestWeekday: 6 });
    // The same value saved elsewhere makes the choice no longer unsaved.
    api.row.digest_weekday = 6;
    await store.reload();
    expect(store.getState().draft).toEqual({});
  });

  it("stops saying saved once a later read brings a change from the website", async () => {
    const api = server();
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    store.change({ digestWeekday: 4 });
    await store.save();
    expect(store.getState().saved).toBe(true);
    await store.reload();
    expect(store.getState().saved).toBe(true);
    api.row.digest_weekday = null;
    await store.reload();
    expect(store.getState()).toMatchObject({ saved: false, server: { digestWeekday: null } });
  });

  it("drops an unsaved choice that returns to the server's value", async () => {
    const store = createEmailStore();
    await store.setAccount(account(server({ digest_weekday: 2 }).request));
    store.change({ digestWeekday: null });
    store.change({ digestWeekday: 2 });
    expect(store.getState().draft).toEqual({});
  });

  it("refuses a day without a Letterboxd username and the friends option without a username", async () => {
    const api = server({ letterboxd_username: null, app_username: null });
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    store.change({ digestWeekday: 3 });
    expect(await store.save()).toBe(false);
    expect(store.getState().saveError).toMatch(/Letterboxd/);
    store.discard();
    store.change({ friendsDigest: false });
    expect(store.getState().draft).toEqual({});
    expect(api.bodies.filter((call) => call.method === "PUT")).toEqual([]);
  });

  it("ignores a late read from a previous identity", async () => {
    const late = deferred<unknown>();
    const first = vi.fn(() => late.promise);
    const store = createEmailStore();
    const loading = store.setAccount(account(first, "a", 1));
    const second = server({ digest_weekday: 4 });
    await store.setAccount(account(second.request, "b", 2));
    late.resolve({ user: { id: "a", digestWeekday: 1, username: "a", appUsername: "a" } });
    await loading;
    expect(store.getState()).toMatchObject({ userId: "b", server: { digestWeekday: 4 } });
  });

  it("ignores a late save from a previous identity and clears its pending state", async () => {
    const late = deferred<unknown>();
    const api = server();
    const store = createEmailStore();
    await store.setAccount(account(api.request, "a", 1));
    store.change({ digestWeekday: 1 });
    api.request.mockImplementationOnce(() => late.promise as never);
    const saving = store.save();
    expect(store.getState().saving).toBe(true);
    await store.setAccount(account(server().request, "a", 2));
    late.resolve({ ok: true });
    expect(await saving).toBe(false);
    expect(store.getState()).toMatchObject({ saving: false, draft: {}, authGeneration: 2 });
  });

  it("repeats a read that overlaps a confirmed save, so it cannot restore the old day", async () => {
    const api = server({ digest_weekday: 1 });
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    const stale = deferred<unknown>();
    api.request.mockImplementationOnce(() => stale.promise as never);
    const reading = store.reload();
    store.change({ digestWeekday: 5 });
    expect(await store.save()).toBe(true);
    stale.resolve({
      user: { id: "u1", digestWeekday: 1, username: "reader", appUsername: "reader" },
    });
    await reading;
    expect(store.getState().server?.digestWeekday).toBe(5);
  });

  it("keeps the last good values when a read fails, and says so", async () => {
    const api = server({ digest_weekday: 2 });
    const store = createEmailStore();
    await store.setAccount(account(api.request));
    api.request.mockRejectedValueOnce(new AccountError("Could not reach Readograph.", 0));
    await store.reload();
    expect(store.getState()).toMatchObject({
      server: { digestWeekday: 2 },
      readError: "Could not reach Readograph.",
    });
    api.request.mockResolvedValueOnce({ user: { id: "u1", digestWeekday: 9 } });
    await store.reload();
    expect(store.getState().readError).toMatch(/could not be read/);
    expect(store.getState().server?.digestWeekday).toBe(2);
  });
});
