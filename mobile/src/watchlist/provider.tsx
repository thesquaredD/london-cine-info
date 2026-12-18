import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useSession } from "@/session/provider";
import {
  createWatchlistStore,
  watchlistSnapshot,
  type SeeMyWatchlistIntent,
  type WatchlistRequest,
  type WatchlistStore,
} from "./store";

type Navigator = (intent: SeeMyWatchlistIntent) => void;
type Context = {
  store: WatchlistStore;
  navigator: { current: Navigator | null; listeners: Set<() => void> };
};
const WatchlistContext = createContext<Context | null>(null);

/** Binds the watchlist store to the current authentication generation. */
export function WatchlistProvider({ children }: { children: ReactNode }) {
  const { store: session, authGeneration, user } = useSession();
  const [value] = useState<Context>(() => ({
    store: createWatchlistStore(),
    navigator: { current: null, listeners: new Set() },
  }));
  const { store } = value;
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      void store.setAccount(null);
      return;
    }
    // Every call carries the generation this identity was created for (session README).
    const request: WatchlistRequest = (path, method, body, options) =>
      session.request(path, method, body, { ...options, expectedAuthGeneration: authGeneration });
    void store.setAccount({ userId, generation: authGeneration, request });
  }, [session, store, userId, authGeneration]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) =>
      store.setForeground(status === "active"),
    );
    return () => subscription.remove();
  }, [store]);
  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>;
}

function useContextValue() {
  const value = useContext(WatchlistContext);
  if (!value) throw new Error("useWatchlist must be used inside WatchlistProvider.");
  return value;
}

/** The full connection state, for Profile. */
export function useWatchlist() {
  const { store } = useContextValue();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  return { ...state, store };
}

/** The ready/error/loading snapshot plan 03 uses to filter and mark films. */
export function useWatchlistSnapshot() {
  const { store } = useContextValue();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  return watchlistSnapshot(state);
}

/**
 * Plan 03 registers the shared Films command here. Returns null while no handler exists, so
 * See my watchlist stays visibly unavailable instead of opening unfiltered Films.
 */
export function useSeeMyWatchlist(): Navigator | null {
  const { navigator } = useContextValue();
  return useSyncExternalStore(
    (listener) => {
      navigator.listeners.add(listener);
      return () => {
        navigator.listeners.delete(listener);
      };
    },
    () => navigator.current,
  );
}
export function useRegisterSeeMyWatchlist(handler: Navigator) {
  const { navigator } = useContextValue();
  useEffect(() => {
    navigator.current = handler;
    navigator.listeners.forEach((listener) => listener());
    return () => {
      if (navigator.current === handler) navigator.current = null;
      navigator.listeners.forEach((listener) => listener());
    };
  }, [navigator, handler]);
}

/** Profile is open and focused: poll while an import is pending. */
export function useWatchlistPolling() {
  const { store } = useContextValue();
  useFocusEffect(useCallback(() => store.watch(), [store]));
}
