import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { useSession } from "@/session/provider";
import {
  CINEMA_STORAGE,
  createCinemasStore,
  type CinemaRequest,
  type CinemasSnapshot,
  type CinemasStore,
} from "./store";

const CinemasContext = createContext<CinemasStore | null>(null);

/**
 * Binds the My cinemas store (plan 02A) to AsyncStorage, an SDK UUID for the stable guest merge
 * identity, and the session's authentication generation (the same pattern as the watchlist).
 */
export function CinemasProvider({ children }: { children: ReactNode }) {
  const { store: session, authGeneration, user } = useSession();
  const [store] = useState(() =>
    createCinemasStore(
      {
        read: () => AsyncStorage.getItem(CINEMA_STORAGE),
        write: (value) => AsyncStorage.setItem(CINEMA_STORAGE, value),
      },
      randomUUID,
    ),
  );
  const userId = user?.id ?? null;
  useEffect(() => {
    void store.start();
  }, [store]);
  useEffect(() => {
    if (!userId) {
      void store.setAccount(null);
      return;
    }
    // Each call carries the generation this identity was created for (session README).
    const request: CinemaRequest = (path, method, body) =>
      session.request(path, method, body, { expectedAuthGeneration: authGeneration });
    void store.setAccount({ userId, generation: authGeneration, request });
  }, [session, store, userId, authGeneration]);
  useEffect(() => {
    // Foreground reads pick up another device's changes; the store never discards a draft here.
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") void store.reload();
    });
    return () => subscription.remove();
  }, [store]);
  return <CinemasContext.Provider value={store}>{children}</CinemasContext.Provider>;
}

export function useCinemasStore(): CinemasStore {
  const store = useContext(CinemasContext);
  if (!store) throw new Error("useCinemas must be used inside CinemasProvider.");
  return store;
}

/**
 * The live snapshot. A snapshot that still belongs to a previous identity (the effect that
 * switches the store has not run yet) is shown as loading with no cinemas, never as this
 * reader's choices.
 */
export function useCinemas(): CinemasSnapshot {
  const store = useCinemasStore();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const { user, authGeneration } = useSession();
  const userId = user?.id ?? null;
  const stale =
    state.userId !== userId || (userId !== null && state.authGeneration !== authGeneration);
  return useMemo(
    () =>
      stale
        ? {
            ...state,
            venues: [],
            acknowledged: [],
            version: null,
            loading: true,
            dirty: false,
            error: "",
          }
        : state,
    [state, stale],
  );
}
