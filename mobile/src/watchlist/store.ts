import { AccountError, type SyncStatus } from "@readograph/core/account";

/**
 * The Letterboxd connection and import lifecycle for the signed-in reader.
 *
 * Pure state machine: the provider supplies a request function already bound to one
 * authentication generation (`mobile/src/session/README.md`), app-state changes and the
 * Profile screen's visibility. Private account data stays in memory.
 */
export type WatchlistRequest = <T>(
  path: string,
  method?: string,
  body?: unknown,
  options?: { signal?: AbortSignal },
) => Promise<T>;
export type WatchlistAccount = { userId: string; generation: number; request: WatchlistRequest };

/** Seconds between status checks while an import is queued or running (the website's cadence). */
export const POLL_SECONDS = 15;

export type WatchlistPhase =
  | "signedOut"
  | "loading"
  | "disconnected"
  | "notImported"
  | "submitting"
  | "queued"
  | "importing"
  | "completed"
  | "failed";

/** The last successfully imported list. An empty list is a valid import. */
export type ImportedList = {
  /** Normalised (lower-case) Letterboxd username the list belongs to. */
  key: string;
  slugs: readonly string[];
  /** Seconds, as the API returns them. */
  fetchedAt: number;
  count: number;
};

export type WatchlistState = {
  phase: WatchlistPhase;
  userId: string | null;
  authGeneration: number | null;
  /** The Letterboxd username as saved on the account. */
  username: string | null;
  sync: SyncStatus | null;
  stale: boolean;
  list: ImportedList | null;
  /** "save", "refresh", "disconnect" or "". Mutations are serialised. */
  busy: "" | "save" | "refresh" | "disconnect";
  /** A status read is in flight. Independent of `busy`. */
  checking: boolean;
  /** Failure of the last action or read, already safe to show. */
  error: string;
  /** Saved username whose import could not be started; Refresh retries the dispatch only. */
  dispatchFailed: boolean;
  /** Seconds. Only set from Retry-After or the server's sync.retryAt, never invented. */
  retryAt: number | null;
};

const ACTIVE = new Set(["queued", "importing"]);
const SYNC_STATES = new Set(["idle", "queued", "importing", "completed", "failed"]);
const USERNAME = /^[a-zA-Z0-9_-]{1,30}$/;
const SLUG = /^[a-z0-9-]{1,200}$/;
const unreadable = "Watchlist data could not be read. Please try again.";
const changedWhileLoading =
  "Your watchlist changed while loading. Check again to load the latest data.";

export const normaliseUsername = (value: string | null | undefined) =>
  (value ?? "").trim().toLowerCase();
export function validLetterboxdUsername(value: string) {
  return USERNAME.test(value.trim());
}

const seconds = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
function readSync(value: unknown): SyncStatus | null {
  if (value === undefined) return null;
  const sync = value as Partial<SyncStatus> | null;
  if (
    !sync ||
    typeof sync !== "object" ||
    !SYNC_STATES.has(sync.state as string) ||
    !seconds(sync.requestedAt) ||
    !seconds(sync.startedAt) ||
    !seconds(sync.completedAt) ||
    !seconds(sync.retryAt) ||
    !(sync.error === null || typeof sync.error === "string")
  )
    throw new AccountError(unreadable);
  return {
    state: sync.state!,
    requestedAt: sync.requestedAt!,
    startedAt: sync.startedAt!,
    completedAt: sync.completedAt!,
    retryAt: sync.retryAt!,
    error: sync.error!,
  };
}
type MeResponse = { userId: string; username: string | null; fetchedAt: number | null };
function readMe(value: unknown): MeResponse | null {
  const user = (value as { user?: unknown } | null)?.user as Record<string, unknown> | null;
  if (user === null) return null;
  if (
    !user ||
    typeof user !== "object" ||
    typeof user.id !== "string" ||
    !(user.username === null || typeof user.username === "string") ||
    !seconds(user.fetchedAt)
  )
    throw new AccountError(unreadable);
  return { userId: user.id, username: user.username, fetchedAt: user.fetchedAt };
}
type ListResponse = {
  username: string | null | undefined;
  slugs: string[];
  fetchedAt: number | null;
  count: number;
  stale: boolean;
  sync: SyncStatus | null;
};
function readList(value: unknown): ListResponse {
  const list = value as Record<string, unknown> | null;
  if (
    !list ||
    typeof list !== "object" ||
    !Array.isArray(list.slugs) ||
    !list.slugs.every((slug) => typeof slug === "string" && SLUG.test(slug)) ||
    typeof list.count !== "number" ||
    !Number.isInteger(list.count) ||
    list.count < 0 ||
    !seconds(list.fetchedAt) ||
    !(list.username === undefined || list.username === null || typeof list.username === "string")
  )
    throw new AccountError(unreadable);
  return {
    username: list.username as string | null | undefined,
    slugs: list.slugs as string[],
    fetchedAt: list.fetchedAt as number | null,
    count: list.count,
    stale: list.stale === true,
    sync: readSync(list.sync),
  };
}
const cancelled = (failure: unknown) => failure instanceof Error && failure.name === "AbortError";
const message = (failure: unknown, fallback: string) =>
  failure instanceof Error && failure.message ? failure.message : fallback;

const sameSlugs = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((slug, index) => slug === b[index]);

export function createWatchlistStore(clock: { now: () => number } = { now: Date.now }) {
  let account: WatchlistAccount | null = null;
  /** Changes on every identity change; late work from an older epoch is discarded. */
  let epoch = 0;
  let read = 0;
  let loaded = false;
  let username: string | null = null;
  let sync: SyncStatus | null = null;
  let stale = false;
  let list: ImportedList | null = null;
  let busy: WatchlistState["busy"] = "";
  let checking = false;
  let error = "";
  let dispatchFailed = false;
  // The request time the server reported when dispatch failed; a newer one means an import was
  // requested since (by Refresh elsewhere or the daily sync), so the failure no longer applies.
  let dispatchBaseline: number | null = null;
  let failureRetryAt: number | null = null;
  let watchers = 0;
  let foreground = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const controllers = new Set<AbortController>();
  const listeners = new Set<() => void>();

  const phase = (): WatchlistPhase => {
    if (!account) return "signedOut";
    if (busy === "save" || busy === "refresh") return "submitting";
    if (!loaded) return "loading";
    if (!username) return "disconnected";
    const state = sync?.state ?? "idle";
    if (state === "idle") return list ? "completed" : "notImported";
    return state;
  };
  const retryAt = () => {
    const latest = Math.max(failureRetryAt ?? 0, sync?.retryAt ?? 0);
    return latest > clock.now() / 1000 ? latest : null;
  };
  const snapshot = (): WatchlistState => ({
    phase: phase(),
    userId: account?.userId ?? null,
    authGeneration: account?.generation ?? null,
    username,
    sync,
    stale,
    list,
    busy,
    checking,
    error,
    dispatchFailed,
    retryAt: retryAt(),
  });
  let state = snapshot();
  const emit = () => {
    state = snapshot();
    listeners.forEach((listener) => listener());
  };

  const stopPolling = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const schedule = () => {
    stopPolling();
    if (!account || !watchers || !foreground || busy || !ACTIVE.has(sync?.state ?? "")) return;
    const current = epoch;
    timer = setTimeout(() => {
      timer = null;
      if (current === epoch) void load();
    }, POLL_SECONDS * 1000);
  };

  /** Run one authenticated request that is aborted on identity change. */
  const call = async <T>(
    target: WatchlistAccount,
    path: string,
    method = "GET",
    body?: unknown,
  ) => {
    const controller = new AbortController();
    controllers.add(controller);
    try {
      return await target.request<T>(path, method, body, { signal: controller.signal });
    } finally {
      controllers.delete(controller);
    }
  };

  const commit = (me: MeResponse, next: ListResponse) => {
    const key = normaliseUsername(me.username);
    if (key !== normaliseUsername(username) || !me.username) list = null;
    username = me.username;
    sync = next.sync;
    const requestedAt = next.sync?.requestedAt ?? null;
    if (dispatchFailed && requestedAt !== null && requestedAt !== dispatchBaseline) {
      dispatchFailed = false;
    }
    stale = next.stale;
    // The server keeps one list per account; it is authoritative for the current username.
    // An unchanged list keeps its object (and frozen slugs), so a routine status read does not
    // give plan 03's filters and counts a new revision to recompute.
    const previous = list;
    list =
      me.username && next.fetchedAt !== null
        ? previous &&
          previous.key === key &&
          previous.fetchedAt === next.fetchedAt &&
          previous.count === next.count &&
          sameSlugs(previous.slugs, next.slugs)
          ? previous
          : {
              key,
              slugs: Object.freeze([...next.slugs]),
              fetchedAt: next.fetchedAt,
              count: next.count,
            }
        : null;
    loaded = true;
  };

  /** Reads account and list together; retries once when they disagree. */
  const load = async (retry = true): Promise<boolean> => {
    const target = account;
    if (!target) return false;
    const current = epoch,
      request = ++read;
    stopPolling();
    checking = true;
    emit();
    try {
      const me = readMe(await call<unknown>(target, "/api/me"));
      if (current !== epoch || request !== read) return false;
      // Session expiry and account replacement are handled by the session store, but the reader
      // still needs a way out if that has not happened yet (GET /api/me answers 200 {user:null}).
      if (!me || me.userId !== target.userId) {
        error = "Your watchlist status could not be checked. Please try again.";
        return false;
      }
      const next = readList(await call<unknown>(target, "/api/watchlist"));
      if (current !== epoch || request !== read) return false;
      if (
        (next.username !== undefined && next.username !== me.username) ||
        next.fetchedAt !== me.fetchedAt
      ) {
        if (retry) {
          checking = false;
          return load(false);
        }
        error = changedWhileLoading;
        return false;
      }
      commit(me, next);
      // During a mutation the mutation owns the error text.
      if (!busy) error = "";
      return true;
    } catch (failure) {
      if (cancelled(failure) || current !== epoch || request !== read) return false;
      if (failure instanceof AccountError && failure.status === 401) return false;
      error = message(failure, "Your watchlist status could not be checked. Please try again.");
      return false;
    } finally {
      if (current === epoch && request === read) {
        checking = false;
        schedule();
        emit();
      }
    }
  };

  /** Mutations are serialised and bound to the identity they started with. */
  const mutate = async (
    name: Exclude<WatchlistState["busy"], "">,
    work: (target: WatchlistAccount, current: number) => Promise<void>,
  ) => {
    const target = account;
    if (!target || busy || !loaded) return false;
    const current = epoch;
    busy = name;
    // Results of reads started before this mutation must not overwrite its outcome.
    read++;
    checking = false;
    error = "";
    failureRetryAt = null;
    stopPolling();
    emit();
    try {
      await work(target, current);
      return current === epoch;
    } catch (failure) {
      if (cancelled(failure) || current !== epoch) return false;
      if (failure instanceof AccountError && failure.status === 401) return false;
      error = message(failure, "Please try again later.");
      failureRetryAt = failure instanceof AccountError ? failure.retryAt : null;
      return false;
    } finally {
      if (current === epoch) {
        busy = "";
        schedule();
        emit();
      }
    }
  };

  /** POST refresh, then read the status. Dispatch failures keep the saved username. */
  const dispatch = async (target: WatchlistAccount, current: number) => {
    try {
      await call(target, "/api/watchlist/refresh", "POST", {});
      if (current !== epoch) return;
      dispatchFailed = false;
    } catch (failure) {
      if (cancelled(failure) || current !== epoch) throw failure;
      // 409 (already pending or settings changed), 429 and 503: show the server's state too.
      await load();
      throw failure;
    }
    await load();
  };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Call for every authentication-generation change, including same-user re-sign-in. */
    setAccount(next: WatchlistAccount | null) {
      if (account?.userId === next?.userId && account?.generation === next?.generation) {
        account = next;
        return Promise.resolve(false);
      }
      epoch++;
      read++;
      stopPolling();
      [...controllers].forEach((controller) => controller.abort());
      controllers.clear();
      account = next;
      loaded = false;
      username = null;
      sync = null;
      stale = false;
      list = null;
      busy = "";
      checking = false;
      error = "";
      dispatchFailed = false;
      failureRetryAt = null;
      emit();
      return next ? load() : Promise.resolve(false);
    },
    /** Status check: initial load, foreground return, polling and manual "Check again". */
    reload: () => (busy ? Promise.resolve(false) : load()),
    /** Profile is visible: polls while an import is pending. Returns the stop function. */
    watch() {
      watchers++;
      if (account && !busy) void load();
      return () => {
        watchers = Math.max(0, watchers - 1);
        if (!watchers) stopPolling();
      };
    },
    setForeground(active: boolean) {
      if (active === foreground) return;
      foreground = active;
      if (!active) stopPolling();
      else if (account && !busy) void load();
    },
    /** Saves the username, then starts its import. Never re-saves to retry the dispatch. */
    connect(input: string) {
      const value = input.trim();
      if (!validLetterboxdUsername(value)) {
        error = "Enter a Letterboxd username, not a URL. Use letters, numbers, _ or -.";
        emit();
        return Promise.resolve(false);
      }
      return mutate("save", async (target, current) => {
        await call(target, "/api/me", "PUT", { username: value });
        if (current !== epoch) return;
        if (normaliseUsername(value) !== normaliseUsername(username)) {
          list = null;
          sync = null;
        }
        username = value;
        try {
          await dispatch(target, current);
        } catch (failure) {
          if (cancelled(failure) || current !== epoch) throw failure;
          if (failure instanceof AccountError && failure.status === 401) throw failure;
          dispatchFailed = true;
          dispatchBaseline = sync?.requestedAt ?? null;
          throw failure;
        }
      });
    },
    /** Queues a new import for the saved username. */
    refresh() {
      if (!username || ACTIVE.has(sync?.state ?? "") || retryAt()) return Promise.resolve(false);
      return mutate("refresh", dispatch);
    },
    disconnect() {
      return mutate("disconnect", async (target, current) => {
        await call(target, "/api/me", "PUT", { username: "" });
        if (current !== epoch) return;
        username = null;
        list = null;
        sync = null;
        stale = false;
        dispatchFailed = false;
      });
    },
    /** Re-derives time-based fields (retry availability) without a request. */
    tick: emit,
    dismissError() {
      error = "";
      emit();
    },
  };
}
export type WatchlistStore = ReturnType<typeof createWatchlistStore>;

/** What plan 03 reads to filter and mark films. Never mixes lists from different usernames. */
export type WatchlistSnapshot =
  | { status: "signedOut" }
  | { status: "loading" }
  | { status: "disconnected" }
  | { status: "notImported"; username: string; updating: boolean }
  | {
      status: "ready";
      username: string;
      slugs: ReadonlySet<string>;
      fetchedAt: number;
      count: number;
      /** An import is queued or running; these are the last good results. */
      updating: boolean;
      stale: boolean;
    }
  | { status: "error"; username: string; message: string };

const slugSets = new WeakMap<readonly string[], ReadonlySet<string>>();
export function watchlistSnapshot(state: WatchlistState): WatchlistSnapshot {
  if (state.phase === "signedOut") return { status: "signedOut" };
  if (state.phase === "loading") return { status: "loading" };
  if (!state.username) return { status: "disconnected" };
  const updating = state.phase === "queued" || state.phase === "importing";
  const list = state.list;
  if (list && list.key === normaliseUsername(state.username)) {
    let slugs = slugSets.get(list.slugs);
    if (!slugs) slugSets.set(list.slugs, (slugs = new Set(list.slugs)));
    return {
      status: "ready",
      username: state.username,
      slugs,
      fetchedAt: list.fetchedAt,
      count: list.count,
      updating,
      stale: state.stale,
    };
  }
  if (state.phase === "failed")
    return {
      status: "error",
      username: state.username,
      message: state.sync?.error ?? "The import could not be completed. Please try again later.",
    };
  return { status: "notImported", username: state.username, updating };
}

/**
 * The See my watchlist command. Plan 03 registers the handler that opens Films with search
 * and other filters cleared; until then the action is shown as unavailable.
 */
export type SeeMyWatchlistIntent = { type: "see-my-watchlist" };
export const SEE_MY_WATCHLIST: SeeMyWatchlistIntent = { type: "see-my-watchlist" };
