import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import type { ViewState } from "@readograph/core/catalogue";
import { createViewStore, initialView, type ViewStore } from "./view-store";

/**
 * A session store for Films and for each Discover category. List, detail and iOS Filters
 * routes share a ViewScope; Android's modal receives that exact store as well. Revisiting a
 * category restores its search and filters without affecting another category or Films.
 */
export type ViewScopeName = "films" | "events" | "radar";

type GetStore = ((key: string, initial: ViewState, fixed?: Partial<ViewState>) => ViewStore) & {
  /** Every store created so far, for app-wide adapters such as My cinemas. */
  all: () => ViewStore[];
};
const ViewStoresContext = createContext<GetStore | null>(null);
const ViewScopeContext = createContext<ViewStore | null>(null);

export function ViewStoresProvider({ children }: { children: ReactNode }) {
  const [getStore] = useState<GetStore>(() => {
    const stores = new Map<string, ViewStore>();
    const get = (key: string, initial: ViewState, fixed?: Partial<ViewState>) => {
      let store = stores.get(key);
      if (!store) {
        store = createViewStore(initial, fixed);
        stores.set(key, store);
      }
      return store;
    };
    return Object.assign(get, { all: () => [...stores.values()] });
  });
  return <ViewStoresContext.Provider value={getStore}>{children}</ViewStoresContext.Provider>;
}

/** Wraps a tab's stack so its screens read that tab's store. */
export function ViewScope({
  name,
  storeKey = name,
  initial,
  fixed,
  store,
  children,
}: {
  name: ViewScopeName;
  storeKey?: string;
  initial?: ViewState;
  fixed?: Partial<ViewState>;
  store?: ViewStore;
  children: ReactNode;
}) {
  const getStore = useContext(ViewStoresContext);
  if (!getStore) throw new Error("ViewScope must be used inside ViewStoresProvider.");
  const selected =
    store ?? getStore(storeKey, initial ?? initialView(name === "films" ? "/" : `/${name}`), fixed);
  return <ViewScopeContext.Provider value={selected}>{children}</ViewScopeContext.Provider>;
}

/** All view stores (Films and each visited Discover category). */
export function useAllViewStores(): () => ViewStore[] {
  const getStore = useContext(ViewStoresContext);
  if (!getStore) throw new Error("useAllViewStores must be used inside ViewStoresProvider.");
  return getStore.all;
}

/**
 * The Films home store, for commands outside any ViewScope (Profile's See my watchlist, plan
 * 06's comparisons). The same store Films' ViewScope uses; never a second one.
 */
export function useFilmsHomeStore(): ViewStore {
  const getStore = useContext(ViewStoresContext);
  if (!getStore) throw new Error("useFilmsHomeStore must be used inside ViewStoresProvider.");
  return getStore("films", initialView("/"));
}

/** The ViewScope's store, or null outside any (the Friends and Account screens). */
export function useOptionalViewStore(): ViewStore | null {
  return useContext(ViewScopeContext);
}

export function useViewStore(): ViewStore {
  const store = useContext(ViewScopeContext);
  if (!store) throw new Error("useView must be used inside a ViewScope.");
  return store;
}

export function useView(): ViewState {
  const store = useViewStore();
  return useSyncExternalStore(store.subscribe, store.getState);
}

/**
 * Starts a list again at its first result when its store is reset by a command (See my
 * watchlist, plan 06's comparisons) or a recovery action (Turn off My watchlist, Show all my
 * watchlist films). Films, Events and Radar all use it.
 */
export function useScrollToTopOnReset(
  list: RefObject<{
    scrollToOffset: (params: { offset: number; animated?: boolean }) => void;
  } | null>,
) {
  const store = useViewStore();
  useEffect(
    () => store.onReset(() => list.current?.scrollToOffset({ offset: 0, animated: false })),
    [store, list],
  );
}
