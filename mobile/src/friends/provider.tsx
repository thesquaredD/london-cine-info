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
  createFriendsStore,
  currentFriends,
  type FriendsRequest,
  type FriendsState,
  type FriendsStore,
} from "./store";

const FriendsContext = createContext<FriendsStore | null>(null);

/**
 * Binds the friends store to the current authentication generation, above the tabs, so
 * Films can read the same friends' lists for a comparison (plan 06C).
 */
export function FriendsProvider({ children }: { children: ReactNode }) {
  const { store: session, authGeneration, user } = useSession();
  const [store] = useState(createFriendsStore);
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      void store.setAccount(null);
      return;
    }
    const request: FriendsRequest = (path, method, body, options) =>
      session.request(path, method, body, { ...options, expectedAuthGeneration: authGeneration });
    void store.setAccount({ userId, generation: authGeneration, request });
  }, [session, store, userId, authGeneration]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) =>
      store.setForeground(status === "active"),
    );
    return () => subscription.remove();
  }, [store]);
  return <FriendsContext.Provider value={store}>{children}</FriendsContext.Provider>;
}

export function useFriendsStore(): FriendsStore {
  const store = useContext(FriendsContext);
  if (!store) throw new Error("useFriends must be used inside FriendsProvider.");
  return store;
}

/** The friends state for the session's current identity, or null when signed out. */
export function useFriends(): FriendsState | null {
  const store = useFriendsStore();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const { user, authGeneration } = useSession();
  return currentFriends(state, { userId: user?.id ?? null, authGeneration });
}

/**
 * A Friends screen is focused: read again on focus and on returning to the foreground. The last
 * action's message is cleared when the screen loses focus.
 */
export function useFriendsRefresh() {
  const store = useFriendsStore();
  useFocusEffect(
    useCallback(() => {
      const stop = store.watch();
      return () => {
        stop();
        // A result belongs to the screen it happened on.
        store.dismissMessages();
      };
    }, [store]),
  );
}
