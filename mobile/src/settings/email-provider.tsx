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
  createEmailStore,
  type EmailRequest,
  type EmailSnapshot,
  type EmailStore,
} from "./email-store";

const EmailContext = createContext<EmailStore | null>(null);

/**
 * Binds the weekly email store (plan 05B) to the session's authentication generation, as the
 * calendar and watchlist do: a new identity clears it, and it reads again on returning to the
 * foreground. It sits above the tabs so an unsaved choice survives a visit to Profile.
 */
export function EmailSettingsProvider({ children }: { children: ReactNode }) {
  const { store: session, authGeneration, user } = useSession();
  const [store] = useState(createEmailStore);
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      void store.setAccount(null);
      return;
    }
    const request: EmailRequest = (path, method, body) =>
      session.request(path, method, body, { expectedAuthGeneration: authGeneration });
    void store.setAccount({ userId, generation: authGeneration, request });
  }, [session, store, userId, authGeneration]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") void store.reload();
    });
    return () => subscription.remove();
  }, [store]);
  return <EmailContext.Provider value={store}>{children}</EmailContext.Provider>;
}

export function useEmailStore(): EmailStore {
  const store = useContext(EmailContext);
  if (!store) throw new Error("useEmailSettings must be used inside EmailSettingsProvider.");
  return store;
}

/** The live snapshot; one from a previous identity is shown as not loaded. */
export function useEmailSettings(): EmailSnapshot {
  const store = useEmailStore();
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
            server: null,
            draft: {},
            loading: userId !== null,
            readError: "",
            saving: false,
            saveError: "",
            saved: false,
            notice: "",
          }
        : state,
    [state, stale, userId],
  );
}
