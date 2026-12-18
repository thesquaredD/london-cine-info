import { useMemo, useSyncExternalStore } from "react";
import type { Film } from "@readograph/core/data";
import { useCatalogue } from "@/catalogue/provider";
import { useSession } from "@/session/provider";
import { useWatchlist } from "./provider";
import { useFilmsHomeStore, useOptionalViewStore } from "@/films/view-context";
import { useFilmsComparison } from "@/friends/together";
import {
  currentSnapshot,
  usable,
  watchlistAccess,
  type Personal,
  type WatchlistAccess,
} from "./eligibility";

const NO_FILMS: Film[] = [];

/**
 * The reader's eligibility for the current catalogue. The returned object only changes when
 * what it filters or marks changes, so it doubles as the personal-data revision for cached
 * lists and counts (`filters/results.ts`); in Films home it also carries the comparison shown
 * there. Bound to the watchlist store, which is itself bound
 * to the authentication generation: a sign-out or account switch replaces it at once, and late
 * results from an earlier identity never reach it (plan 01B).
 */
export function usePersonal(): Personal {
  const { catalogue } = useCatalogue();
  const { store } = useWatchlist();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const { user, authGeneration } = useSession();
  const userId = user?.id ?? null;
  const films = catalogue?.films ?? NO_FILMS;
  // Read against the session's identity now, not the one the store was last handed.
  const access = useMemo(
    () => watchlistAccess(films, currentSnapshot(state, { userId, authGeneration })),
    [films, state, userId, authGeneration],
  );
  // Only what filters or marks counts toward the revision (see `sameAccess`).
  const listFilms = usable(access) ? access.films : null;
  const imported = usable(access) ? access.imported : 0;
  const updating =
    access.status === "stale" || access.status === "needsImport" ? access.updating : false;
  const message = access.status === "failed" ? access.message : "";
  // A Find a film together comparison applies to the Films home list only (plan 06C): never
  // to a Discover category or a film opened from Account or Friends.
  const home = useFilmsHomeStore();
  const scope = useOptionalViewStore();
  const comparison = useFilmsComparison(films);
  const applied = scope === home ? comparison : null;
  return useMemo(
    () => ({ watchlist: access, comparison: applied }),
    [access.status, listFilms, imported, updating, message, applied],
  );
}

/** Film IDs to mark with the watchlist ribbon: the reader's own list, whatever is filtered. */
export function watchlistMarks(access: WatchlistAccess): ReadonlySet<string> | null {
  return usable(access) ? access.films : null;
}
