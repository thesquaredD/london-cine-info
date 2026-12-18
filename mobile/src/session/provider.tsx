import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import * as SecureStore from "expo-secure-store";
import { SITE_ORIGIN } from "@readograph/core/site";
import { accountAnalyticsHeader } from "@/analytics/account-header";
import { consent } from "@/analytics/instance";
import { createAccountApi } from "./api";
import { createSessionStore, type SessionStore } from "./store";

const SESSION_KEY = "london-cine.session.v1";
const SessionContext = createContext<SessionStore | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() =>
    createSessionStore(
      createAccountApi(
        __DEV__ && process.env.EXPO_PUBLIC_ACCOUNT_API_URL
          ? process.env.EXPO_PUBLIC_ACCOUNT_API_URL
          : SITE_ORIGIN,
        fetch,
        // Read on every request; always "0" until the maintainer decides on server-side events.
        accountAnalyticsHeader(consent),
      ),
      {
        read: () => SecureStore.getItemAsync(SESSION_KEY),
        write: (session) =>
          SecureStore.setItemAsync(SESSION_KEY, session, {
            keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
          }),
        clear: () => SecureStore.deleteItemAsync(SESSION_KEY),
      },
    ),
  );
  useEffect(() => {
    void store.start();
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active" && store.getState().hasSession) void store.reload();
    });
    return () => subscription.remove();
  }, [store]);
  return <SessionContext.Provider value={store}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const store = useContext(SessionContext);
  if (!store) throw new Error("useSession must be used inside SessionProvider.");
  const state = useSyncExternalStore(store.subscribe, store.getState);
  return { ...state, store };
}
