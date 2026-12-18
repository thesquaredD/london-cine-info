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
import { useSession } from "@/session/provider";
import {
  createCalendarStore,
  type CalendarRequest,
  type CalendarSnapshot,
  type CalendarStore,
} from "./store";

const CalendarContext = createContext<CalendarStore | null>(null);

/**
 * Binds the saved-screenings store (plan 04A) to the session's authentication generation, the
 * same pattern as the watchlist and My cinemas. Reads again on returning to the foreground.
 */
export function CalendarProvider({ children }: { children: ReactNode }) {
  const { store: session, authGeneration, user } = useSession();
  const [store] = useState(() => createCalendarStore());
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      void store.setAccount(null);
      return;
    }
    // Each call carries the generation this identity was created for (session README).
    const request: CalendarRequest = (path, method, body) =>
      session.request(path, method, body, { expectedAuthGeneration: authGeneration });
    void store.setAccount({ userId, generation: authGeneration, request });
  }, [session, store, userId, authGeneration]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") void store.reload();
    });
    return () => subscription.remove();
  }, [store]);
  return <CalendarContext.Provider value={store}>{children}</CalendarContext.Provider>;
}

export function useCalendarStore(): CalendarStore {
  const store = useContext(CalendarContext);
  if (!store) throw new Error("useCalendar must be used inside CalendarProvider.");
  return store;
}

/**
 * The live snapshot. One that still belongs to a previous identity (the effect that switches
 * the store has not run yet) is shown as not loaded, never as this reader's screenings.
 */
export function useCalendar(): CalendarSnapshot {
  const store = useCalendarStore();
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
            screenings: null,
            loading: userId !== null,
            error: "",
            pending: {},
            failures: {},
          }
        : state,
    [state, stale, userId],
  );
}
