import { describe, expect, it } from "vitest";
import { AccountError } from "@readograph/core/account";
import type { Friend } from "@readograph/core/friends";
import { AccountRequestCancelled } from "../session/api";
import {
  createFriendsStore,
  currentFriends,
  friendGroups,
  LIST_CHANGED,
  type FriendsAccount,
} from "./store";

const friend = (id: string, extra: Partial<Friend> = {}): Friend => ({
  id,
  username: `user_${id}`,
  letterboxdUsername: `lb_${id}`,
  status: "accepted",
  direction: "outgoing",
  fetchedAt: 1_800_000_000,
  count: 2,
  stale: false,
  ...extra,
});

/** An in-memory friends service with the contract of server/friends.ts. */
function server() {
  const db = {
    appUsername: "reader" as string | null,
    friends: [] as Friend[],
    slugs: new Map<string, string[]>(),
  };
  const calls: string[] = [];
  const faults: Array<(path: string, method: string, body: unknown) => unknown> = [];
  const respond = async (path: string, method: string, body?: unknown): Promise<unknown> => {
    calls.push(`${method} ${path}${body ? ` ${JSON.stringify(body)}` : ""}`);
    const fault = faults.shift();
    if (fault) {
      const result = await fault(path, method, body);
      if (result instanceof Error) throw result;
      if (result !== undefined) return result;
    }
    if (path === "/api/friends" && method === "GET")
      return { appUsername: db.appUsername, friendsDigest: false, friends: db.friends };
    if (path === "/api/friends/watchlists") {
      const ids = (body as { ids: string[] }).ids;
      const accepted = ids.filter((id) =>
        db.friends.some((item) => item.id === id && item.status === "accepted"),
      );
      if (accepted.length !== ids.length)
        throw new AccountError("A selected friendship changed. Reload your friends.", 409);
      return {
        watchlists: accepted.map((id) => ({
          id,
          username: `user_${id}`,
          slugs: db.slugs.get(id) ?? [],
          fetchedAt: 1_800_000_000,
          stale: false,
        })),
      };
    }
    if (path === "/api/friends" && method === "POST") {
      const username = (body as { username: string }).username;
      if (username === "nobody") throw new AccountError("No user has that app username.", 404);
      db.friends.push(
        friend("new", { username, status: "pending", direction: "outgoing", fetchedAt: null }),
      );
      return { ok: true };
    }
    if (path === "/api/friends" && method === "PUT") {
      const target = db.friends.find((item) => item.id === (body as { id: string }).id);
      if (!target || target.status !== "pending" || target.direction !== "incoming")
        throw new AccountError(
          "That incoming request is no longer available. Reload your friends.",
          409,
        );
      target.status = "accepted";
      return { ok: true };
    }
    if (path === "/api/friends" && method === "DELETE") {
      db.friends = db.friends.filter((item) => item.id !== (body as { id: string }).id);
      return { ok: true };
    }
    throw new Error(`unexpected ${method} ${path}`);
  };
  const account = (userId = "me", generation = 1): FriendsAccount => ({
    userId,
    generation,
    request: async <T>(
      path: string,
      method = "GET",
      body?: unknown,
      options?: { signal?: AbortSignal },
    ) => {
      if (options?.signal?.aborted) throw new AccountRequestCancelled();
      const result = await respond(path, method, body);
      if (options?.signal?.aborted) throw new AccountRequestCancelled();
      return result as T;
    },
  });
  return { db, calls, faults, account };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("friends store", () => {
  it("reads friends and only the lists of accepted friends with an import", async () => {
    const api = server();
    api.db.friends = [
      friend("a"),
      friend("b", { fetchedAt: null }),
      friend("c", { status: "pending", direction: "incoming" }),
      friend("d", { letterboxdUsername: null, fetchedAt: null }),
    ];
    api.db.slugs.set("a", ["harakiri"]);
    const store = createFriendsStore();
    await store.setAccount(api.account());
    await settle();
    const state = store.getState();
    expect(state.phase).toBe("ready");
    expect(api.calls).toContain('POST /api/friends/watchlists {"ids":["a"]}');
    expect([...state.lists.keys()]).toEqual(["a"]);
    const list = state.lists.get("a");
    expect(list?.status === "ready" && [...list.slugs]).toEqual(["harakiri"]);
    const groups = friendGroups(state.data);
    expect(groups.accepted.map((item) => item.id)).toEqual(["a", "b", "d"]);
    expect(groups.received.map((item) => item.id)).toEqual(["c"]);
  });

  it("reads lists in groups of at most 20 friends", async () => {
    const api = server();
    api.db.friends = Array.from({ length: 45 }, (_, index) => friend(`f${index}`));
    const store = createFriendsStore();
    await store.setAccount(api.account());
    await settle();
    const sizes = api.calls
      .filter((call) => call.startsWith("POST /api/friends/watchlists"))
      .map((call) => JSON.parse(call.slice(call.indexOf("{"))).ids.length);
    expect(sizes).toEqual([20, 20, 5]);
    expect(store.getState().lists.size).toBe(45);
  });

  it("keeps an imported empty list as a real, empty list", async () => {
    const api = server();
    api.db.friends = [friend("a")];
    api.db.slugs.set("a", []);
    const store = createFriendsStore();
    await store.setAccount(api.account());
    await settle();
    const list = store.getState().lists.get("a");
    expect(list?.status).toBe("ready");
    expect(list?.status === "ready" && list.slugs.size).toBe(0);
  });

  it("marks lists failed, never empty, when a friendship is revoked during the read", async () => {
    const api = server();
    api.db.friends = [friend("a")];
    api.faults.push(() => undefined);
    // The friendship goes between the friends read and the list read.
    api.faults.push(() => {
      api.db.friends = [];
      return undefined;
    });
    const store = createFriendsStore();
    await store.setAccount(api.account());
    await settle();
    const state = store.getState();
    expect(state.lists.get("a")).toEqual({ status: "failed", message: LIST_CHANGED });
    expect(state.changed).toBe(true);
    // Reloading drops the list of someone who is no longer a friend.
    await store.reload();
    await settle();
    expect(store.getState().lists.has("a")).toBe(false);
    expect(store.getState().changed).toBe(false);
  });

  it("rejects a list response that does not answer for exactly the friends asked for", async () => {
    const api = server();
    api.db.friends = [friend("a"), friend("b")];
    api.faults.push(() => undefined);
    api.faults.push(() => ({
      watchlists: [
        { id: "a", username: "user_a", slugs: [], fetchedAt: 1, stale: false },
        { id: "x", username: "user_x", slugs: ["persona"], fetchedAt: 1, stale: false },
      ],
    }));
    const store = createFriendsStore();
    await store.setAccount(api.account());
    await settle();
    expect(store.getState().lists.get("a")?.status).toBe("failed");
    expect(store.getState().lists.has("x")).toBe(false);
  });

  it("keeps the last good friends through a failed refresh", async () => {
    const api = server();
    api.db.friends = [friend("a")];
    const store = createFriendsStore();
    await store.setAccount(api.account());
    await settle();
    api.faults.push(() => new AccountError("We could not reach the account service."));
    await store.reload();
    const state = store.getState();
    expect(state.phase).toBe("ready");
    expect(state.data?.friends).toHaveLength(1);
    expect(state.readError).toBe("We could not reach the account service.");
  });

  it("fails without data on a first read error and recovers on retry", async () => {
    const api = server();
    api.faults.push(() => new AccountError("Friends data could not be read. Please retry."));
    const store = createFriendsStore();
    await store.setAccount(api.account());
    expect(store.getState().phase).toBe("failed");
    await store.reload();
    expect(store.getState().phase).toBe("ready");
  });

  it("rejects malformed responses", async () => {
    const api = server();
    api.faults.push(() => ({ appUsername: "reader", friendsDigest: false, friends: [{ id: 1 }] }));
    const store = createFriendsStore();
    await store.setAccount(api.account());
    expect(store.getState().phase).toBe("failed");
    expect(store.getState().readError).toMatch(/could not be read/);
  });

  it("sends a request, then reads friends again; a pending request is not a friendship", async () => {
    const api = server();
    const store = createFriendsStore();
    await store.setAccount(api.account());
    expect(await store.send(" @Sam_Reads ")).toBe(true);
    expect(api.calls).toContain('POST /api/friends {"username":"sam_reads"}');
    const state = store.getState();
    expect(state.notice).toBe("Request sent to sam_reads.");
    const groups = friendGroups(state.data);
    expect(groups.sent.map((item) => item.username)).toEqual(["sam_reads"]);
    expect(groups.accepted).toHaveLength(0);
    expect(state.lists.size).toBe(0);
  });

  it("validates usernames locally and refuses the reader's own", async () => {
    const api = server();
    const store = createFriendsStore();
    await store.setAccount(api.account());
    expect(await store.send("a")).toBe(false);
    expect(store.getState().actionError).toMatch(/Readograph username/);
    expect(await store.send("reader")).toBe(false);
    expect(store.getState().actionError).toMatch(/your own/);
    expect(api.calls.filter((call) => call.startsWith("POST /api/friends "))).toHaveLength(0);
  });

  it("shows the server's reason for an unknown user", async () => {
    const api = server();
    const store = createFriendsStore();
    await store.setAccount(api.account());
    expect(await store.send("nobody")).toBe(false);
    expect(store.getState().actionError).toMatch(/No one has that Readograph username/);
    expect(store.getState().busy).toBe("");
  });

  it("explains an existing relationship without sending a duplicate", async () => {
    const api = server();
    api.db.friends = [
      friend("a", { username: "sam_reads" }),
      friend("b", { username: "kit_p", status: "pending", direction: "outgoing" }),
      friend("c", { username: "tom_h", status: "pending", direction: "incoming" }),
    ];
    const store = createFriendsStore();
    await store.setAccount(api.account());
    expect(await store.send("sam_reads")).toBe(false);
    expect(store.getState().actionError).toMatch(/already your friend/);
    expect(await store.send("kit_p")).toBe(false);
    expect(store.getState().actionError).toMatch(/already sent kit_p/);
    expect(await store.send("tom_h")).toBe(false);
    expect(store.getState().actionError).toMatch(/Accept it in Friend requests/);
    expect(api.calls.filter((call) => call.startsWith("POST /api/friends "))).toHaveLength(0);
  });

  it("accepts an incoming request and reads the friend's list", async () => {
    const api = server();
    api.db.friends = [friend("c", { status: "pending", direction: "incoming" })];
    api.db.slugs.set("c", ["persona"]);
    const store = createFriendsStore();
    await store.setAccount(api.account());
    expect(await store.accept("c")).toBe(true);
    await settle();
    const state = store.getState();
    expect(state.notice).toBe("You and user_c are friends.");
    expect(friendGroups(state.data).accepted.map((item) => item.id)).toEqual(["c"]);
    expect(state.lists.get("c")?.status).toBe("ready");
  });

  it("reloads after a rejected accept (409) and says why", async () => {
    const api = server();
    api.db.friends = [friend("c", { status: "pending", direction: "incoming" })];
    const store = createFriendsStore();
    await store.setAccount(api.account());
    // The request was cancelled on another phone.
    api.db.friends = [];
    expect(await store.accept("c")).toBe(false);
    await settle();
    const state = store.getState();
    expect(state.actionError).toMatch(/no longer available/);
    expect(state.data?.friends).toHaveLength(0);
  });

  it("serialises mutations", async () => {
    const api = server();
    api.db.friends = [friend("a"), friend("b")];
    let release!: () => void;
    api.faults.push(
      () => undefined,
      () => undefined,
    );
    const store = createFriendsStore();
    await store.setAccount(api.account());
    await settle();
    api.faults.push(() => new Promise((resolve) => (release = () => resolve(undefined))));
    const first = store.remove("a");
    expect(store.getState().busy).toBe("remove:a");
    expect(await store.remove("b")).toBe(false);
    release();
    expect(await first).toBe(true);
    expect(api.calls.filter((call) => call.startsWith("DELETE"))).toHaveLength(1);
  });

  it("keeps a failed removal and allows a retry", async () => {
    const api = server();
    api.db.friends = [friend("a")];
    const store = createFriendsStore();
    await store.setAccount(api.account());
    await settle();
    api.faults.push(() => new AccountError("We could not reach the account service."));
    expect(await store.remove("a")).toBe(false);
    expect(store.getState().actionError).toMatch(/could not reach/);
    expect(friendGroups(store.getState().data).accepted).toHaveLength(1);
    expect(await store.remove("a")).toBe(true);
    expect(friendGroups(store.getState().data).accepted).toHaveLength(0);
    expect(store.getState().lists.size).toBe(0);
  });

  it("passes on a Retry-After time for a rate limit", async () => {
    const api = server();
    const store = createFriendsStore();
    await store.setAccount(api.account());
    api.faults.push(() => new AccountError("Too many requests.", 429, 1_900_000_000));
    expect(await store.send("sam_reads")).toBe(false);
    expect(store.getState().retryAt).toBe(1_900_000_000);
  });

  it("discards late replies after the identity is replaced and clears all private data", async () => {
    const api = server();
    api.db.friends = [friend("a")];
    let release!: (value: unknown) => void;
    api.faults.push(() => new Promise((resolve) => (release = resolve)));
    const store = createFriendsStore();
    const pending = store.setAccount(api.account("me", 1));
    // Sign-in as someone else before the first read returns.
    const other = server();
    other.db.appUsername = "other";
    await store.setAccount(other.account("other", 2));
    release({ appUsername: "reader", friendsDigest: false, friends: [friend("secret")] });
    await pending;
    await settle();
    const state = store.getState();
    expect(state.data?.appUsername).toBe("other");
    expect(state.data?.friends).toHaveLength(0);
    expect(state.lists.size).toBe(0);
    await store.setAccount(null);
    expect(store.getState()).toMatchObject({ phase: "signedOut", data: null });
    expect(store.getState().lists.size).toBe(0);
  });

  it("treats a same-user re-sign-in as a new identity", async () => {
    const api = server();
    api.db.friends = [friend("a")];
    const store = createFriendsStore();
    await store.setAccount(api.account("me", 1));
    await settle();
    expect(currentFriends(store.getState(), { userId: "me", authGeneration: 2 })).toBeNull();
    await store.setAccount(api.account("me", 2));
    expect(currentFriends(store.getState(), { userId: "me", authGeneration: 2 })).not.toBeNull();
  });

  it("refreshes on focus and on returning to the foreground only while watched", async () => {
    const api = server();
    const store = createFriendsStore();
    await store.setAccount(api.account());
    const reads = () => api.calls.filter((call) => call === "GET /api/friends").length;
    expect(reads()).toBe(1);
    store.setForeground(false);
    store.setForeground(true);
    expect(reads()).toBe(1);
    const stop = store.watch();
    expect(reads()).toBe(2);
    store.setForeground(false);
    store.setForeground(true);
    expect(reads()).toBe(3);
    stop();
    store.setForeground(false);
    store.setForeground(true);
    expect(reads()).toBe(3);
  });
});
