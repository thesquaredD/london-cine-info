import { AccountError } from "@readograph/core/account";
import { normalizeUsername, validLetterboxdUsername } from "@readograph/core/friends";
import { readPublicPage } from "@readograph/core/friends-response";
import { MAX_SOURCES, publicKey, uniqueKeys, type CompareMode, type SourceKey } from "./comparison";

/**
 * Find a film together's session state (plan 06B): who is ticked, the mode, and public
 * Letterboxd lists read for this app session. All in memory: navigating to Films and back
 * keeps it; closing the app, signing in, signing out or changing account removes it. Nothing
 * here creates a friendship, a saved preference or a server-side record, and a public username
 * never reaches `/api/me`.
 *
 * Public lists are read only through `POST /api/watchlists/public`, one page at a time, with
 * the service's own limits and caching. The read checks every page against the first (same
 * count and page total, no repeated films) and the total against the reported count. A
 * cancelled or failed read never publishes a partial list and never replaces an earlier good
 * copy of the same list.
 */
export type PublicRead = (
  body: { username: string; page: number },
  signal: AbortSignal,
) => Promise<unknown>;
export type Sleep = (ms: number, signal: AbortSignal) => Promise<void>;

export type ReadyPublicList = {
  status: "ready";
  slugs: ReadonlySet<string>;
  count: number;
};
export type PublicList =
  | ReadyPublicList
  | {
      status: "reading";
      /** Page being read, from 1. */
      page: number;
      /** Known after the first page. */
      pages: number | null;
      /** Films read so far. */
      read: number;
      /** Waiting for the service's Retry-After, in seconds since the epoch. */
      waitingUntil: number | null;
      previous: ReadyPublicList | null;
    }
  | { status: "failed"; message: string; previous: ReadyPublicList | null };

/** "default" ticks the reader's own list when it is usable. */
export type YouChoice = "default" | "on" | "off";

export type TogetherState = {
  identity: string | null;
  /** In the order they were added. */
  publicLists: ReadonlyMap<string, PublicList>;
  /** Selected friends and public lists; the reader's own list is `you`. */
  selected: readonly SourceKey[];
  you: YouChoice;
  mode: CompareMode;
  /** The last refused action (limit, invalid or repeated username). */
  error: string;
  /** The comparison Films shows (plan 06C), or null for ordinary Films. */
  applied: AppliedComparison | null;
};

/** A comparison shown in Films: the sources as ticked (the reader's own as "you") and mode. */
export type AppliedComparison = {
  keys: readonly SourceKey[];
  mode: CompareMode;
  /** Names as shown when applied, so a friend removed later is still named in Films. */
  names?: Readonly<Record<string, string>>;
};

/** Retries of one page after a 429 with a short Retry-After. */
export const MAX_RETRIES = 4;
/** The longest Retry-After the sheet waits for by itself, in seconds. */
export const MAX_WAIT_SECONDS = 15;
const MAX_PUBLIC_LISTS = MAX_SOURCES;

const realSleep: Sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new AccountError("Cancelled"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });

const time = (seconds: number) =>
  new Date(seconds * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/London",
  });

export function createTogetherStore(
  read: PublicRead,
  options: { sleep?: Sleep; now?: () => number } = {},
) {
  const sleep = options.sleep ?? realSleep;
  const now = options.now ?? Date.now;
  let identity: string | null = null;
  let lists = new Map<string, PublicList>();
  let selected: SourceKey[] = [];
  let you: YouChoice = "default";
  let mode: CompareMode = "all";
  let error = "";
  let applied: AppliedComparison | null = null;
  const readers = new Map<string, AbortController>();
  const listeners = new Set<() => void>();
  const snapshot = (): TogetherState => ({
    identity,
    publicLists: lists,
    selected,
    you,
    mode,
    error,
    applied,
  });
  let state = snapshot();
  const emit = () => {
    state = snapshot();
    listeners.forEach((listener) => listener());
  };
  const setList = (username: string, list: PublicList) => {
    lists = new Map(lists).set(username, list);
  };
  const previousOf = (list: PublicList | undefined): ReadyPublicList | null =>
    !list ? null : list.status === "ready" ? list : list.previous;

  /** Reads one page, waiting out a short Retry-After; longer waits fail with the time. */
  const page = async (username: string, number: number, signal: AbortSignal) => {
    for (let retry = 0; ; retry++) {
      try {
        return readPublicPage(await read({ username, page: number }, signal), username, number);
      } catch (failure) {
        if (signal.aborted) throw failure;
        const retryAt = failure instanceof AccountError ? failure.retryAt : null;
        if (!(failure instanceof AccountError) || failure.status !== 429) throw failure;
        if (!retryAt || retry >= MAX_RETRIES || retryAt > now() / 1000 + MAX_WAIT_SECONDS)
          throw new AccountError(
            retryAt
              ? `The watchlist service is limiting requests from this connection. Try again after ${time(retryAt)}.`
              : "The watchlist service is busy. Try again shortly.",
            429,
            retryAt,
          );
        const current = lists.get(username);
        if (current?.status === "reading") {
          setList(username, { ...current, waitingUntil: retryAt });
          emit();
        }
        await sleep(Math.max(1000, retryAt * 1000 - now()), signal);
        const after = lists.get(username);
        if (after?.status === "reading") {
          setList(username, { ...after, waitingUntil: null });
          emit();
        }
      }
    }
  };

  const readList = async (username: string) => {
    const owner = identity;
    const controller = new AbortController();
    readers.get(username)?.abort();
    readers.set(username, controller);
    const previous = previousOf(lists.get(username));
    setList(username, {
      status: "reading",
      page: 1,
      pages: null,
      read: 0,
      waitingUntil: null,
      previous,
    });
    emit();
    const live = () => !controller.signal.aborted && owner === identity;
    try {
      const first = await page(username, 1, controller.signal);
      const all = new Set(first.slugs);
      if (all.size !== first.slugs.length)
        throw new AccountError("The watchlist changed during import. Please try again.");
      const stop = () => {
        if (!live()) throw new AccountError("Cancelled");
      };
      for (let number = 2; number <= first.pages; number++) {
        stop();
        setList(username, {
          status: "reading",
          page: number,
          pages: first.pages,
          read: all.size,
          waitingUntil: null,
          previous,
        });
        emit();
        const next = await page(username, number, controller.signal);
        if (
          next.count !== first.count ||
          next.pages !== first.pages ||
          !next.slugs.length ||
          next.slugs.some((slug) => all.has(slug))
        )
          throw new AccountError("The watchlist changed during import. Please try again.");
        for (const slug of next.slugs) all.add(slug);
      }
      if (all.size !== first.count)
        throw new AccountError("The complete watchlist could not be read. Please try again.");
      stop();
      setList(username, { status: "ready", slugs: all, count: all.size });
      const key = publicKey(username);
      // A new list is ticked if there is room; never beyond the limit.
      if (!selected.includes(key) && countSelected() < MAX_SOURCES) selected = [...selected, key];
      emit();
      return true;
    } catch (failure) {
      if (!live()) {
        // A newer read or a removal owns this username now: leave its entry alone.
        if (readers.get(username) !== controller) return false;
        if (owner === identity && lists.has(username)) {
          // Cancelled: keep the earlier good copy, or nothing.
          if (previous) setList(username, previous);
          else {
            lists = new Map(lists);
            lists.delete(username);
            selected = selected.filter((key) => key !== publicKey(username));
          }
          emit();
        }
        return false;
      }
      setList(username, {
        status: "failed",
        message:
          failure instanceof Error && failure.message
            ? failure.message
            : "The watchlist could not be read. Please try again.",
        previous,
      });
      emit();
      return false;
    } finally {
      if (readers.get(username) === controller) readers.delete(username);
    }
  };

  /** Lists ticked now, the reader's own included when chosen explicitly. */
  let ownUsable = false;
  const countSelected = () =>
    uniqueKeys(selected).length + (you === "on" || (you === "default" && ownUsable) ? 1 : 0);
  const limit = `Choose up to ${MAX_SOURCES} lists at once. Untick one to add another.`;

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** "guest" or the account's ID and authentication generation. A change clears everything. */
    setIdentity(next: string | null) {
      if (next === identity) return;
      identity = next;
      readers.forEach((controller) => controller.abort());
      readers.clear();
      lists = new Map();
      selected = [];
      you = "default";
      mode = "all";
      error = "";
      applied = null;
      emit();
    },
    /** Shows a comparison in Films (06C). */
    apply(next: AppliedComparison) {
      applied = { ...next, keys: uniqueKeys(next.keys).slice(0, MAX_SOURCES) };
      emit();
    },
    /** Films is ordinary again: the chip's ×, Clear all, Reset all, See my watchlist. */
    clearApplied() {
      if (!applied) return;
      applied = null;
      emit();
    },
    /** Whether the reader's own list can be used now; for the default tick and the limit. */
    setOwnUsable(usable: boolean) {
      ownUsable = usable;
    },
    toggle(key: SourceKey, ownUsableNow = ownUsable) {
      ownUsable = ownUsableNow;
      error = "";
      if (key === "you") {
        const on = you === "on" || (you === "default" && ownUsable);
        if (!on && countSelected() >= MAX_SOURCES) error = limit;
        else you = on ? "off" : "on";
      } else if (selected.includes(key)) selected = selected.filter((item) => item !== key);
      else if (countSelected() >= MAX_SOURCES) error = limit;
      else selected = [...selected, key];
      emit();
    },
    /** Replace the selection, e.g. "Compare with more friends" or reopening from Films. */
    select(keys: readonly SourceKey[], youChoice: YouChoice, nextMode?: CompareMode) {
      selected = uniqueKeys(keys.filter((key) => key !== "you")).slice(0, MAX_SOURCES);
      you = youChoice;
      if (nextMode) mode = nextMode;
      error = "";
      emit();
    },
    /** Drop selections that can no longer be offered (a removed friend). */
    keepOnly(allowed: (key: SourceKey) => boolean) {
      const next = selected.filter(allowed);
      if (next.length === selected.length) return;
      selected = next;
      emit();
    },
    setMode(next: CompareMode) {
      if (next === mode) return;
      mode = next;
      emit();
    },
    /** Reset: the default selection and mode. Public lists stay available, unticked. */
    reset() {
      selected = [];
      you = "default";
      mode = "all";
      error = "";
      emit();
    },
    /** Reads a public Letterboxd list for this session. False keeps the reader's input. */
    add(input: string, ownUsableNow = ownUsable) {
      ownUsable = ownUsableNow;
      const username = normalizeUsername(input);
      error = "";
      if (!validLetterboxdUsername(username))
        error = "Enter a Letterboxd username, not a profile URL.";
      else if (lists.has(username)) error = `${username} is already in the list.`;
      else if (lists.size >= MAX_PUBLIC_LISTS)
        error = `Up to ${MAX_PUBLIC_LISTS} public lists can be added. Remove one to add another.`;
      if (error) {
        emit();
        return Promise.resolve(false);
      }
      return readList(username);
    },
    /** Try a failed read again. */
    retry(username: string) {
      if (!lists.has(username) || readers.has(username)) return Promise.resolve(false);
      return readList(username);
    },
    /** Stops a read; an earlier good copy stays. */
    cancel(username: string) {
      readers.get(username)?.abort();
    },
    /** Removes a public list and its tick. */
    remove(username: string) {
      readers.get(username)?.abort();
      readers.delete(username);
      lists = new Map(lists);
      lists.delete(username);
      selected = selected.filter((key) => key !== publicKey(username));
      emit();
    },
    dismissError() {
      if (!error) return;
      error = "";
      emit();
    },
  };
}
export type TogetherStore = ReturnType<typeof createTogetherStore>;

/** A public list the comparison can use: ready, or the earlier good copy during a re-read. */
export function usablePublic(list: PublicList | undefined): ReadyPublicList | null {
  if (!list) return null;
  return list.status === "ready" ? list : list.previous;
}
