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
import { createAccountApi } from "@/session/api";
import { useSession } from "@/session/provider";
import { useWatchlist } from "@/watchlist/provider";
import { currentSnapshot } from "@/watchlist/eligibility";
import type { WatchlistSnapshot } from "@/watchlist/store";
import {
  compareLists,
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
export type ShowComparison = (comparison: { keys: SourceKey[]; mode: CompareMode }) => void;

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

/** Everything the sheet and the Films comparison need, for the current identity. */
export function useComparison(): Comparison {
  const store = useTogetherStore();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const friends = useFriends();
  const watchlist = useWatchlist();
  const { user, authGeneration } = useSession();
  const snapshot = currentSnapshot(watchlist, { userId: user?.id ?? null, authGeneration });
  const own = useMemo(() => ownSource(snapshot), [snapshot.status, snapshot]);
  const usableOwn = own.status === "ready";
  useEffect(() => store.setOwnUsable(usableOwn), [store, usableOwn]);
  const accepted = useMemo(() => friendGroups(friends?.data ?? null).accepted, [friends?.data]);
  const youOn = state.you === "on" || (state.you === "default" && usableOwn);
  return useMemo(() => {
    const byId = new Map(accepted.map((friend) => [friend.id, friend]));
    const data = (key: SourceKey): SourceData => {
      if (key === "you") return own;
      if (key.startsWith("f:"))
        return friendSource(byId.get(key.slice(2)), friends?.lists.get(key.slice(2)));
      return publicSource(state.publicLists.get(key.slice(2)));
    };
    const name = (key: SourceKey) =>
      key === "you"
        ? "You"
        : key.startsWith("f:")
          ? (byId.get(key.slice(2))?.username ?? "A former friend")
          : key.slice(2);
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
  }, [state, friends, accepted, own, youOn]);
}

export { friendKey, publicKey };
