import { AccountError } from "@readograph/core/account";
import {
  MAX_SELECTED_WATCHLISTS,
  normalizeUsername,
  validAppUsername,
  type Friend,
  type FriendsResponse,
} from "@readograph/core/friends";
import {
  readFriendLists,
  readFriendMutation,
  readFriends,
} from "@readograph/core/friends-response";

/**
 * Saved Readograph friendships for the signed-in reader (plan 06A).
 *
 * Pure state machine, like the watchlist store: the provider supplies a request function bound
 * to one authentication generation (`mobile/src/session/README.md`), app-state changes and the
 * Friends screens' visibility. Everything here is private account data and stays in memory: a
 * sign-out, an account switch or a new authentication generation drops it at once, and late
 * results from an earlier identity are discarded.
 *
 * Friends' imported watchlists come only from `POST /api/friends/watchlists`, for accepted
 * friends who have an import, at most 20 per request. A list that could not be read is never
 * shown as an empty one.
 */
export type FriendsRequest = <T>(
  path: string,
  method?: string,
  body?: unknown,
  options?: { signal?: AbortSignal },
) => Promise<T>;
export type FriendsAccount = { userId: string; generation: number; request: FriendsRequest };

/** One accepted friend's imported list, as far as this session knows it. */
export type FriendList =
  | { status: "loading" }
  /** An empty list is a real, successful import. */
  | {
      status: "ready";
      slugs: ReadonlySet<string>;
      /** Seconds, as the API returns them. */
      fetchedAt: number | null;
      /** The server's own stale flag: an older import or a failed refresh. */
      stale: boolean;
    }
  | { status: "failed"; message: string };

export type FriendsPhase = "signedOut" | "loading" | "ready" | "failed";
export type MutationKind = "send" | "accept" | "decline" | "cancel" | "remove";

export type FriendsState = {
  phase: FriendsPhase;
  userId: string | null;
  authGeneration: number | null;
  /** The last good response for this account; kept through a failed refresh. */
  data: FriendsResponse | null;
  /** A read is in flight. */
  refreshing: boolean;
  /** Why the last read failed, already safe to show. Data may still be the last good. */
  readError: string;
  /** Lists of accepted friends with an import, by friend ID. */
  lists: ReadonlyMap<string, FriendList>;
  /** Changes whenever `lists` changes, for cached counts. */
  listsRevision: number;
  /** The mutation in progress ("accept:<id>", "send:"); mutations are serialised. */
  busy: string;
  /** The last mutation's failure, already safe to show. */
  actionError: string;
  /** Seconds; only from a Retry-After header. */
  retryAt: number | null;
  /** The last mutation's success message. */
  notice: string;
  /** A relationship changed on the server since it was read: offer Reload. */
  changed: boolean;
};

const cancelled = (failure: unknown) => failure instanceof Error && failure.name === "AbortError";
const message = (failure: unknown, fallback: string) =>
  failure instanceof Error && failure.message ? failure.message : fallback;
const EMPTY_LISTS: ReadonlyMap<string, FriendList> = new Map();
export const LIST_CHANGED = "A friendship changed while loading. Reload your friends.";

/** Accepted friends with an imported watchlist: the only lists this store reads. */
export const listable = (friend: Friend) =>
  friend.status === "accepted" && friend.fetchedAt !== null;

export function createFriendsStore() {
  let account: FriendsAccount | null = null;
  let epoch = 0;
  let read = 0;
  let listRead = 0;
  let data: FriendsResponse | null = null;
  let loaded = false;
  let refreshing = false;
  let readError = "";
  let lists: Map<string, FriendList> = new Map();
  let listsRevision = 0;
  let busy = "";
  /** Counts mutations, so a finished one never clears the flag of the one after it. */
  let mutation = 0;
  let actionError = "";
  let retryAt: number | null = null;
  let notice = "";
  let changed = false;
  let watchers = 0;
  let foreground = true;
  const controllers = new Set<AbortController>();
  const listeners = new Set<() => void>();

  const phase = (): FriendsPhase => {
    if (!account) return "signedOut";
    if (data) return "ready";
    if (!loaded || refreshing) return "loading";
    return "failed";
  };
  const snapshot = (): FriendsState => ({
    phase: phase(),
    userId: account?.userId ?? null,
    authGeneration: account?.generation ?? null,
    data,
    refreshing,
    readError,
    lists: lists.size ? lists : EMPTY_LISTS,
    listsRevision,
    busy,
    actionError,
    retryAt,
    notice,
    changed,
  });
  let state = snapshot();
  const emit = () => {
    state = snapshot();
    listeners.forEach((listener) => listener());
  };
  const setLists = (next: Map<string, FriendList>) => {
    lists = next;
    listsRevision++;
  };

  const call = async <T>(target: FriendsAccount, path: string, method = "GET", body?: unknown) => {
    const controller = new AbortController();
    controllers.add(controller);
    try {
      return await target.request<T>(path, method, body, { signal: controller.signal });
    } finally {
      controllers.delete(controller);
    }
  };

  /**
   * Reads the lists the current response makes readable: accepted friends with an import whose
   * list this session has not read at that import time. Lists of friends who are no longer
   * accepted, or no longer have an import, are dropped.
   */
  const loadLists = async (target: FriendsAccount, current: number) => {
    if (!data) return;
    const request = ++listRead;
    const wanted = data.friends.filter(listable);
    const next = new Map<string, FriendList>();
    const fetch: string[] = [];
    for (const friend of wanted) {
      const known = lists.get(friend.id);
      if (known?.status === "ready" && known.fetchedAt === friend.fetchedAt)
        next.set(friend.id, known);
      else {
        next.set(friend.id, { status: "loading" });
        fetch.push(friend.id);
      }
    }
    const same =
      next.size === lists.size &&
      [...next].every(([id, list]) => lists.get(id) === list) &&
      !fetch.length;
    if (!same) {
      setLists(next);
      emit();
    }
    for (let at = 0; at < fetch.length; at += MAX_SELECTED_WATCHLISTS) {
      const ids = fetch.slice(at, at + MAX_SELECTED_WATCHLISTS);
      let result: Map<string, FriendList>;
      try {
        const response = readFriendLists(
          await call<unknown>(target, "/api/friends/watchlists", "POST", { ids }),
        );
        if (current !== epoch || request !== listRead) return;
        const returned = new Map(response.watchlists.map((list) => [list.id, list]));
        // The server answers for exactly the friends asked for, or with 409.
        if (returned.size !== ids.length || ids.some((id) => !returned.has(id)))
          throw new AccountError(LIST_CHANGED, 409);
        result = new Map(
          ids.map((id) => {
            const list = returned.get(id)!;
            return [
              id,
              {
                status: "ready",
                slugs: new Set(list.slugs),
                fetchedAt: list.fetchedAt,
                stale: list.stale,
              },
            ];
          }),
        );
      } catch (failure) {
        if (cancelled(failure) || current !== epoch || request !== listRead) return;
        if (failure instanceof AccountError && failure.status === 401) return;
        const conflict = failure instanceof AccountError && failure.status === 409;
        if (conflict) changed = true;
        const text = conflict
          ? LIST_CHANGED
          : message(failure, "This watchlist could not be loaded. Please try again.");
        result = new Map(ids.map((id) => [id, { status: "failed", message: text }]));
      }
      setLists(new Map([...lists, ...result]));
      emit();
    }
  };

  const load = async (): Promise<boolean> => {
    const target = account;
    if (!target) return false;
    const current = epoch,
      request = ++read;
    refreshing = true;
    emit();
    try {
      const next = readFriends(await call<unknown>(target, "/api/friends"));
      if (current !== epoch || request !== read) return false;
      data = next;
      loaded = true;
      readError = "";
      changed = false;
      refreshing = false;
      emit();
      void loadLists(target, current);
      return true;
    } catch (failure) {
      if (cancelled(failure) || current !== epoch || request !== read) return false;
      loaded = true;
      if (failure instanceof AccountError && failure.status === 401) return false;
      readError = message(failure, "Friends could not be loaded. Please try again.");
      return false;
    } finally {
      if (current === epoch && request === read && refreshing) {
        refreshing = false;
        emit();
      }
    }
  };

  /** One relationship change at a time, bound to the identity it started with. */
  const mutate = async (
    kind: MutationKind,
    id: string,
    path: string,
    method: string,
    body: unknown,
    success: string,
  ) => {
    const target = account;
    if (!target || busy) return false;
    const current = epoch,
      mine = ++mutation;
    busy = `${kind}:${id}`;
    actionError = "";
    retryAt = null;
    notice = "";
    emit();
    try {
      readFriendMutation(await call<unknown>(target, path, method, body));
      if (current !== epoch) return false;
      notice = success;
      busy = "";
      // The response confirms the change; the list is read again so the screen shows what the
      // service now holds (another phone or the website may have changed it too).
      const before = read;
      const refreshed = await load();
      // A newer read (a focus refresh) superseding this one is not a failure.
      if (current === epoch && !refreshed && !readError && read === before + 1)
        readError = "Friends could not be loaded. Please try again.";
      return current === epoch;
    } catch (failure) {
      if (cancelled(failure) || current !== epoch) return false;
      if (failure instanceof AccountError && failure.status === 401) return false;
      actionError =
        kind === "send" && failure instanceof AccountError && failure.status === 404
          ? "No one has that Readograph username. Check the spelling with your friend."
          : message(failure, "The change could not be completed. Please try again.");
      retryAt = failure instanceof AccountError ? failure.retryAt : null;
      busy = "";
      // A stale request (already accepted, cancelled or removed elsewhere): show what is true.
      if (failure instanceof AccountError && (failure.status === 409 || failure.status === 404))
        void load();
      return false;
    } finally {
      if (current === epoch && mine === mutation && busy) busy = "";
      if (current === epoch) emit();
    }
  };

  const friend = (id: string) => data?.friends.find((item) => item.id === id) ?? null;

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Call for every authentication-generation change, including same-user re-sign-in. */
    setAccount(next: FriendsAccount | null) {
      if (account?.userId === next?.userId && account?.generation === next?.generation) {
        account = next;
        return Promise.resolve(false);
      }
      epoch++;
      read++;
      listRead++;
      [...controllers].forEach((controller) => controller.abort());
      controllers.clear();
      account = next;
      data = null;
      loaded = false;
      refreshing = false;
      readError = "";
      setLists(new Map());
      busy = "";
      actionError = "";
      retryAt = null;
      notice = "";
      changed = false;
      emit();
      return next ? load() : Promise.resolve(false);
    },
    /** Read again (Try again, Reload after a changed friendship). */
    reload: () => (busy ? Promise.resolve(false) : load()),
    /** A Friends screen is focused: read again now. Returns the stop function. */
    watch() {
      watchers++;
      if (account && !busy && foreground) void load();
      return () => {
        watchers = Math.max(0, watchers - 1);
      };
    },
    setForeground(active: boolean) {
      if (active === foreground) return;
      foreground = active;
      if (active && watchers && account && !busy) void load();
    },
    /** Sends a request by Readograph username; false keeps the reader's input. */
    send(input: string) {
      const username = normalizeUsername(input);
      if (!validAppUsername(username)) {
        actionError = "Enter a Readograph username: 3–30 letters, numbers, underscores or hyphens.";
        notice = "";
        emit();
        return Promise.resolve(false);
      }
      if (data?.appUsername && username === data.appUsername) {
        actionError = "That's your own username. Enter a friend's Readograph username.";
        notice = "";
        emit();
        return Promise.resolve(false);
      }
      const existing = data?.friends.find((item) => item.username === username);
      if (existing) {
        actionError =
          existing.status === "accepted"
            ? `${username} is already your friend.`
            : existing.direction === "outgoing"
              ? `You've already sent ${username} a request. It's waiting for them to accept.`
              : `${username} has already sent you a request. Accept it in Friend requests.`;
        notice = "";
        emit();
        return Promise.resolve(false);
      }
      return mutate(
        "send",
        "",
        "/api/friends",
        "POST",
        { username },
        `Request sent to ${username}.`,
      );
    },
    accept(id: string) {
      const name = friend(id)?.username ?? "them";
      return mutate("accept", id, "/api/friends", "PUT", { id }, `You and ${name} are friends.`);
    },
    decline(id: string) {
      return mutate("decline", id, "/api/friends", "DELETE", { id }, "Request declined.");
    },
    cancel(id: string) {
      return mutate("cancel", id, "/api/friends", "DELETE", { id }, "Request cancelled.");
    },
    remove(id: string) {
      const name = friend(id)?.username ?? "Your friend";
      return mutate(
        "remove",
        id,
        "/api/friends",
        "DELETE",
        { id },
        `${name} is no longer your friend.`,
      );
    },
    dismissMessages() {
      actionError = "";
      notice = "";
      retryAt = null;
      emit();
    },
  };
}
export type FriendsStore = ReturnType<typeof createFriendsStore>;

/** Accepted friends, received and sent requests, in the server's username order. */
export function friendGroups(data: FriendsResponse | null) {
  const friends = data?.friends ?? [];
  return {
    accepted: friends.filter((friend) => friend.status === "accepted"),
    received: friends.filter(
      (friend) => friend.status === "pending" && friend.direction === "incoming",
    ),
    sent: friends.filter(
      (friend) => friend.status === "pending" && friend.direction === "outgoing",
    ),
  };
}

/** The state for the session's current identity only (see watchlist `currentSnapshot`). */
export function currentFriends(
  state: FriendsState,
  session: { userId: string | null; authGeneration: number },
): FriendsState | null {
  if (!session.userId) return null;
  if (state.userId !== session.userId || state.authGeneration !== session.authGeneration)
    return null;
  return state;
}
