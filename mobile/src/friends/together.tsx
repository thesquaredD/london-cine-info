import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { SITE_ORIGIN } from "@readograph/core/site";
import type { Friend } from "@readograph/core/friends";
import type { Film } from "@readograph/core/data";
import type { ComparisonAccess } from "@/watchlist/eligibility";
import { useFilmsHomeStore } from "@/films/view-context";
import { createAccountApi } from "@/session/api";
import { useSession } from "@/session/provider";
import { useWatchlist } from "@/watchlist/provider";
import { currentSnapshot } from "@/watchlist/eligibility";
import type { WatchlistSnapshot } from "@/watchlist/store";
import { listFilmIds } from "./overlap";
import {
  compareLists,
  comparisonLabel,
  friendKey,
  publicKey,
  type CompareMode,
  type CompareResult,
  type SourceData,
  type SourceKey,
} from "./comparison";
import { useFriends } from "./provider";
import { friendGroups, type FriendList, type FriendsState } from "./store";
import {
  createTogetherStore,
  usablePublic,
  type PublicList,
  type TogetherState,
  type TogetherStore,
  type YouChoice,
} from "./together-store";

/** What opening the sheet starts from: the current choices, or a given selection. */
export type OpenTogether = {
  select?: { keys: SourceKey[]; you: YouChoice; mode?: CompareMode };
};
/** The Films command that shows a comparison (registered by plan 06C). */
export type ShowComparison = (comparison: {
  keys: SourceKey[];
  mode: CompareMode;
  names?: Record<string, string>;
}) => void;

type Context = {
  store: TogetherStore;
  open: (options?: OpenTogether) => void;
  close: () => void;
  visible: boolean;
  show: { current: ShowComparison | null; listeners: Set<() => void> };
};
const TogetherContext = createContext<Context | null>(null);

const accountOrigin =
  __DEV__ && process.env.EXPO_PUBLIC_ACCOUNT_API_URL
    ? process.env.EXPO_PUBLIC_ACCOUNT_API_URL
    : SITE_ORIGIN;

/**
 * Find a film together's session store and sheet. Public lists are read without the reader's
 * session (the endpoint needs none; the Origin header satisfies its write check), and the
 * store is cleared whenever the reader signs in, signs out or changes account.
 */
export function TogetherProvider({
  children,
  sheet: Sheet,
}: {
  children: ReactNode;
  sheet: (props: { onClose: () => void }) => ReactNode;
}) {
  const { user, authGeneration, loading } = useSession();
  const [store] = useState(() => {
    const api = createAccountApi(accountOrigin);
    return createTogetherStore((body, signal) =>
      api("/api/watchlists/public", "POST", body, null, { signal }),
    );
  });
  const identity = user ? `${user.id}:${authGeneration}` : loading ? null : "guest";
  useEffect(() => {
    if (identity) store.setIdentity(identity);
  }, [store, identity]);
  const [visible, setVisible] = useState(false);
  const [show] = useState<Context["show"]>(() => ({ current: null, listeners: new Set() }));
  const open = useCallback(
    (options?: OpenTogether) => {
      if (options?.select)
        store.select(options.select.keys, options.select.you, options.select.mode);
      store.dismissError();
      setVisible(true);
    },
    [store],
  );
  const close = useCallback(() => setVisible(false), []);
  const value = useMemo(
    () => ({ store, open, close, visible, show }),
    [store, open, close, visible, show],
  );
  return (
    <TogetherContext.Provider value={value}>
      {children}
      {visible ? <Sheet onClose={close} /> : null}
    </TogetherContext.Provider>
  );
}

function useContextValue() {
  const value = useContext(TogetherContext);
  if (!value) throw new Error("useTogether must be used inside TogetherProvider.");
  return value;
}

/** Opens Find a film together. */
export function useOpenTogether() {
  return useContextValue().open;
}

export function useTogetherStore(): TogetherStore {
  return useContextValue().store;
}

/** The Films command, or null until plan 06C registers it. */
export function useShowComparison(): ShowComparison | null {
  const { show } = useContextValue();
  return useSyncExternalStore(
    (listener) => {
      show.listeners.add(listener);
      return () => {
        show.listeners.delete(listener);
      };
    },
    () => show.current,
  );
}
export function useRegisterShowComparison(handler: ShowComparison) {
  const { show } = useContextValue();
  useEffect(() => {
    show.current = handler;
    show.listeners.forEach((listener) => listener());
    return () => {
      if (show.current === handler) show.current = null;
      show.listeners.forEach((listener) => listener());
    };
  }, [show, handler]);
}

/** Why the reader's own list cannot be used, or null when it can (or is loading). */
export function ownSource(snapshot: WatchlistSnapshot): SourceData {
  switch (snapshot.status) {
    case "ready":
      return { status: "ready", slugs: snapshot.slugs, stale: snapshot.stale || snapshot.updating };
    case "loading":
      return { status: "loading" };
    case "signedOut":
      return { status: "unavailable", reason: "Sign in to use your watchlist" };
    case "disconnected":
      return { status: "unavailable", reason: "Connect Letterboxd in Account → Profile" };
    case "notImported":
      return snapshot.updating
        ? { status: "unavailable", reason: "Your watchlist is importing" }
        : { status: "unavailable", reason: "Import your watchlist in Account → Profile" };
    case "error":
      return { status: "unavailable", reason: "Your last import failed" };
  }
}

/** A friend's list as a comparison source. */
export function friendSource(friend: Friend | undefined, list: FriendList | undefined): SourceData {
  if (!friend || friend.status !== "accepted")
    return { status: "unavailable", reason: "No longer your friend" };
  if (!friend.letterboxdUsername)
    return { status: "unavailable", reason: "Hasn't connected Letterboxd" };
  if (friend.fetchedAt === null)
    return { status: "unavailable", reason: "Hasn't imported a watchlist yet" };
  if (!list || list.status === "loading") return { status: "loading" };
  if (list.status === "failed") return { status: "unavailable", reason: list.message };
  return { status: "ready", slugs: list.slugs, stale: list.stale };
}

/** A public list as a comparison source. */
export function publicSource(list: PublicList | undefined): SourceData {
  const ready = usablePublic(list);
  // A failed re-read keeps the earlier good copy, marked as possibly out of date.
  if (ready) return { status: "ready", slugs: ready.slugs, stale: list?.status === "failed" };
  if (list?.status === "reading") return { status: "loading" };
  if (list?.status === "failed") return { status: "unavailable", reason: list.message };
  return { status: "unavailable", reason: "This list is no longer available" };
}

export type Comparison = {
  state: TogetherState;
  friends: FriendsState | null;
  /** Accepted friends, in the server's order. */
  accepted: Friend[];
  own: SourceData;
  youOn: boolean;
  /** The selected sources in order, the reader's own first. */
  keys: SourceKey[];
  data: (key: SourceKey) => SourceData;
  result: CompareResult;
  /** Display names by key. */
  name: (key: SourceKey) => string;
};

/** The sources' data and names for the current identity. */
function useSources() {
  const store = useTogetherStore();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const friends = useFriends();
  const watchlist = useWatchlist();
  const { user, authGeneration } = useSession();
  const snapshot = currentSnapshot(watchlist, { userId: user?.id ?? null, authGeneration });
  const own = useMemo(() => ownSource(snapshot), [snapshot]);
  const usableOwn = own.status === "ready";
  useEffect(() => store.setOwnUsable(usableOwn), [store, usableOwn]);
  const accepted = useMemo(() => friendGroups(friends?.data ?? null).accepted, [friends?.data]);
  const lists = friends?.lists;
  const publicLists = state.publicLists;
  const { data, name } = useMemo(() => {
    const byId = new Map(accepted.map((friend) => [friend.id, friend]));
    return {
      data: (key: SourceKey): SourceData => {
        if (key === "you") return own;
        if (key.startsWith("f:"))
          return friendSource(byId.get(key.slice(2)), lists?.get(key.slice(2)));
        return publicSource(publicLists.get(key.slice(2)));
      },
      name: (key: SourceKey) =>
        key === "you"
          ? "You"
          : key.startsWith("f:")
            ? (byId.get(key.slice(2))?.username ?? "A former friend")
            : key.slice(2),
    };
  }, [accepted, lists, publicLists, own]);
  return { state, friends, accepted, own, usableOwn, data, name };
}

/** Everything the sheet needs, for the current identity. */
export function useComparison(): Comparison {
  const { state, friends, accepted, own, usableOwn, data, name } = useSources();
  const youOn = state.you === "on" || (state.you === "default" && usableOwn);
  return useMemo(() => {
    const keys: SourceKey[] = [...(youOn ? (["you"] as const) : []), ...state.selected];
    return {
      state,
      friends,
      accepted,
      own,
      youOn,
      keys,
      data,
      result: compareLists(keys, state.mode, data),
      name,
    };
  }, [state, friends, accepted, own, youOn, data, name]);
}

/**
 * The comparison Films home shows (plan 06C), as catalogue film IDs, or why it cannot be shown
 * now; null when Films is ordinary. The object only changes when what it filters changes, so
 * ticking boxes in the sheet does not recount Films until Show is pressed.
 */
export function useFilmsComparison(films: readonly Film[]): ComparisonAccess | null {
  const { state, data, name } = useSources();
  const applied = state.applied;
  const next = useMemo((): ComparisonAccess | null => {
    if (!applied) return null;
    const named = (key: SourceKey) =>
      key.startsWith("f:") && applied.names?.[key] ? applied.names[key] : name(key);
    const label = comparisonLabel(applied.keys.filter((key) => key !== "you").map(named));
    const result = compareLists(applied.keys, applied.mode, data);
    if (result.status === "ready")
      return { status: "ready", films: listFilmIds(films, result.slugs), label };
    if (result.status === "loading") return { status: "loading", label };
    if (result.status === "none")
      return { status: "unavailable", reason: "No lists are ticked.", label };
    return {
      status: "unavailable",
      reason: `${named(result.keys[0]!)}: ${result.reason.replace(/\.$/, "")}.`,
      label,
    };
  }, [applied, data, name, films]);
  const status = next?.status ?? null;
  const ids = next?.status === "ready" ? next.films : null;
  const reason = next?.status === "unavailable" ? next.reason : "";
  const label = next?.label ?? "";
  // The identity follows only what filters, so unrelated store changes keep Films' cache.
  return useMemo(() => next, [status, ids, reason, label]);
}

/** Clears Films' comparison (the chip's ×, Clear all, Reset all, See my watchlist). */
export function useClearComparison() {
  const store = useTogetherStore();
  const home = useFilmsHomeStore();
  return useCallback(() => {
    if (!store.getState().applied) return;
    store.clearApplied();
    // Every film again, from the first one (the list may have been scrolled before).
    home.reset({ ...home.getState(), page: 1 });
  }, [store, home]);
}

/** Reopens the sheet with the comparison Films shows, from the chip. */
export function useEditComparison() {
  const store = useTogetherStore();
  const open = useOpenTogether();
  return useCallback(() => {
    const applied = store.getState().applied;
    if (!applied) return open();
    open({
      select: {
        keys: applied.keys.filter((key) => key !== "you"),
        you: applied.keys.includes("you") ? "on" : "off",
        mode: applied.mode,
      },
    });
  }, [store, open]);
}

export { friendKey, publicKey };
