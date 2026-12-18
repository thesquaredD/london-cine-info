import { letterboxdSlug } from "@readograph/core/account";
import { clearFilters } from "@readograph/core/filters";
import type { ViewState } from "@readograph/core/catalogue";
import type { EventOccurrence, Film } from "@readograph/core/data";
import type { ShortcutItem } from "@readograph/core/shortcuts";
import { watchlistSnapshot, type WatchlistSnapshot, type WatchlistState } from "./store";

/**
 * The mobile eligibility adapter (plan 03): what the reader's own watchlist allows a list to
 * show, from the catalogue and plan 01B's snapshot. Pure, so the list, its Filters sheet, the
 * counts and the markers all read the same answer.
 *
 * A film is on the watchlist only when its Letterboxd URL gives a valid slug that the imported
 * list contains: never by title, year or fuzzy search. An empty successful import is valid
 * data. A list that cannot be used (signed out, not connected, not imported, failed, loading)
 * never turns a selected My watchlist filter into "every film".
 */
export type WatchlistAccess =
  /** The imported list, as catalogue film IDs. */
  | {
      status: "ready";
      films: ReadonlySet<string>;
      /** Films on the list in the whole catalogue, with or without screenings. */
      count: number;
      /** Films on the list with at least one screening listed. */
      showing: number;
      /** Letterboxd films on the imported list (from the import, not the catalogue). */
      imported: number;
    }
  /** The last good list while a new import runs, or a list the server marks as stale. */
  | {
      status: "stale";
      films: ReadonlySet<string>;
      count: number;
      showing: number;
      imported: number;
      updating: boolean;
    }
  | { status: "needsSignIn" }
  | { status: "loading" }
  | { status: "needsConnection" }
  | { status: "needsImport"; updating: boolean }
  | { status: "failed"; message: string };

export type UsableAccess = Extract<WatchlistAccess, { status: "ready" | "stale" }>;
export const usable = (access: WatchlistAccess): access is UsableAccess =>
  access.status === "ready" || access.status === "stale";

/**
 * Everything personal the shared results pipeline reads. Its object identity is the
 * personal-data revision: `usePersonal` returns a new object exactly when the usable answer
 * changes (a new import, a sign-out, an account switch), so cached lists and counts that
 * remember it recompute even when the catalogue and the ViewState are the same objects.
 * Plan 06 adds comparison lists here.
 */
export type Personal = {
  watchlist: WatchlistAccess;
  /**
   * Find a film together's comparison (plan 06C), for the Films home list only; absent
   * elsewhere. Independent of My watchlist: Mine's membership inside a comparison is not a
   * `ViewState.watchlist` intersection.
   */
  comparison?: ComparisonAccess | null;
};

/** A comparison shown in Films: its catalogue film IDs, or why it cannot be shown now. */
export type ComparisonAccess =
  | { status: "ready"; films: ReadonlySet<string>; label: string }
  | { status: "loading"; label: string }
  | { status: "unavailable"; reason: string; label: string };

/** For callers that never apply personal filters (Discover overview counts). */
export const NO_PERSONAL: Personal = Object.freeze({ watchlist: { status: "needsSignIn" } });

const slugIndexes = new WeakMap<readonly Film[], Map<string, string[]>>();
/** Letterboxd slug → catalogue film IDs, built once per catalogue. Invalid URLs are skipped. */
export function filmSlugIndex(films: readonly Film[]): Map<string, string[]> {
  let index = slugIndexes.get(films);
  if (!index) {
    index = new Map();
    for (const film of films) {
      const slug = letterboxdSlug(film.ra.lb?.url);
      if (!slug) continue;
      const ids = index.get(slug);
      if (ids) ids.push(film.id);
      else index.set(slug, [film.id]);
    }
    slugIndexes.set(films, index);
  }
  return index;
}

type Matched = { films: ReadonlySet<string>; count: number; showing: number };
const matches = new WeakMap<readonly Film[], WeakMap<ReadonlySet<string>, Matched>>();
function match(films: readonly Film[], slugs: ReadonlySet<string>): Matched {
  let bySlugs = matches.get(films);
  if (!bySlugs) matches.set(films, (bySlugs = new WeakMap()));
  let found = bySlugs.get(slugs);
  if (!found) {
    const index = filmSlugIndex(films);
    const ids = new Set<string>();
    for (const slug of slugs) for (const id of index.get(slug) ?? []) ids.add(id);
    const showing = films.filter((film) => ids.has(film.id) && film.sc.length > 0).length;
    found = { films: ids, count: ids.size, showing };
    bySlugs.set(slugs, found);
  }
  return found;
}

/**
 * The snapshot for the session's current identity only. The provider hands a new account to
 * the watchlist store in an effect, so for one render after a sign-out, an account switch or a
 * new authentication generation the store can still hold the previous identity's list. That
 * list is never usable here: signed out shows as needing sign-in, anything else as loading.
 */
export function currentSnapshot(
  state: WatchlistState,
  session: { userId: string | null; authGeneration: number },
): WatchlistSnapshot {
  if (!session.userId) return { status: "signedOut" };
  if (state.userId !== session.userId || state.authGeneration !== session.authGeneration)
    return { status: "loading" };
  return watchlistSnapshot(state);
}

/** The snapshot of plan 01B, read against one catalogue. */
export function watchlistAccess(
  films: readonly Film[],
  snapshot: WatchlistSnapshot,
): WatchlistAccess {
  switch (snapshot.status) {
    case "signedOut":
      return { status: "needsSignIn" };
    case "loading":
      return { status: "loading" };
    case "disconnected":
      return { status: "needsConnection" };
    case "notImported":
      return { status: "needsImport", updating: snapshot.updating };
    case "error":
      return { status: "failed", message: snapshot.message };
    case "ready": {
      const found = match(films, snapshot.slugs);
      const base = { ...found, imported: snapshot.count };
      return snapshot.updating || snapshot.stale
        ? { status: "stale", ...base, updating: snapshot.updating }
        : { status: "ready", ...base };
    }
  }
}

/** Two answers that filter and mark exactly the same way. */
export function sameAccess(a: WatchlistAccess, b: WatchlistAccess): boolean {
  if (a.status !== b.status) return false;
  if (usable(a) && usable(b))
    return (
      a.films === b.films &&
      a.imported === b.imported &&
      (a.status !== "stale" || b.status !== "stale" || a.updating === b.updating)
    );
  if (a.status === "needsImport" && b.status === "needsImport") return a.updating === b.updating;
  if (a.status === "failed" && b.status === "failed") return a.message === b.message;
  return true;
}

/**
 * What My watchlist does to a list: no restriction when it is off, the eligible film IDs when
 * it is on and the list is usable, and "unavailable" otherwise (the list shows setup).
 */
export function watchlistFilter(
  state: Pick<ViewState, "watchlist">,
  personal: Personal,
): ReadonlySet<string> | null | "unavailable" {
  if (!state.watchlist) return null;
  return usable(personal.watchlist) ? personal.watchlist.films : "unavailable";
}

export const watchlistUnavailable = (state: Pick<ViewState, "watchlist">, personal: Personal) =>
  watchlistFilter(state, personal) === "unavailable";

const intersections = new WeakMap<ReadonlySet<string>, WeakMap<ReadonlySet<string>, Set<string>>>();
/**
 * Everything personal that restricts a list: My watchlist and, in Films home, a comparison.
 * Either one that cannot be used now makes the list show its setup or recovery state, never
 * every film. Both together are intersected (cached, so counts stay cheap).
 */
export function personalFilter(
  state: Pick<ViewState, "watchlist">,
  personal: Personal,
): ReadonlySet<string> | null | "unavailable" {
  const own = watchlistFilter(state, personal);
  const comparison = personal.comparison;
  if (!comparison) return own;
  if (own === "unavailable" || comparison.status !== "ready") return "unavailable";
  if (!own) return comparison.films;
  let byOwn = intersections.get(own);
  if (!byOwn) intersections.set(own, (byOwn = new WeakMap()));
  let both = byOwn.get(comparison.films);
  if (!both) {
    both = new Set([...comparison.films].filter((id) => own.has(id)));
    byOwn.set(comparison.films, both);
  }
  return both;
}

/** A comparison is shown in Films but cannot be used now (loading, a list unavailable). */
export const comparisonUnavailable = (personal: Personal) =>
  !!personal.comparison && personal.comparison.status !== "ready";

const filmSubsets = new WeakMap<readonly Film[], WeakMap<ReadonlySet<string>, Film[]>>();
/** The catalogue's films on the list, in catalogue order; cached per catalogue and list. */
export function eligibleFilms(films: Film[], ids: ReadonlySet<string> | null): Film[] {
  if (!ids) return films;
  let byIds = filmSubsets.get(films);
  if (!byIds) filmSubsets.set(films, (byIds = new WeakMap()));
  let subset = byIds.get(ids);
  if (!subset) byIds.set(ids, (subset = films.filter((film) => ids.has(film.id))));
  return subset;
}

const eventSubsets = new WeakMap<
  readonly EventOccurrence[],
  WeakMap<ReadonlySet<string>, EventOccurrence[]>
>();
/**
 * Event occurrences of eligible films only. Core's `matchingEvents` also accepts events whose
 * film is missing from the film array it is given; restricting the events first keeps those
 * out whatever that fallback does.
 */
export function eligibleEvents(
  events: EventOccurrence[],
  ids: ReadonlySet<string> | null,
): EventOccurrence[] {
  if (!ids) return events;
  let byIds = eventSubsets.get(events);
  if (!byIds) eventSubsets.set(events, (byIds = new WeakMap()));
  let subset = byIds.get(ids);
  if (!subset) byIds.set(ids, (subset = events.filter((event) => ids.has(event.filmId))));
  return subset;
}

/**
 * The mobile shortcut adapter for MY WATCHLIST. Core only lists it once a list is imported;
 * the app always shows it. With a usable list it toggles like any shortcut; while it is on it
 * always toggles off. Otherwise it has no `changes`, and the sheet hands off to sign-in or to
 * Account → Profile instead of selecting a filter that cannot work. Placed before My cinemas,
 * as on the website.
 */
export function watchlistShortcut(
  items: ShortcutItem[],
  state: Pick<ViewState, "watchlist">,
  access: WatchlistAccess,
): ShortcutItem[] {
  const on = !!state.watchlist;
  const item: ShortcutItem = {
    id: "watchlist",
    label: "My watchlist",
    group: "personal",
    active: on,
    disabled: !on && access.status === "loading",
    ...(on || usable(access) ? { changes: { watchlist: !on, page: 1 } } : {}),
  };
  const rest = items.filter((existing) => existing.id !== "watchlist");
  const at = rest.findIndex((existing) => existing.id === "cinemas" || existing.id === "nearby");
  return at < 0 ? [...rest, item] : [...rest.slice(0, at), item, ...rest.slice(at)];
}

/** Where a setup handoff sends the reader. */
export type WatchlistSetup = "sign-in" | "profile";
export function watchlistSetup(access: WatchlistAccess): WatchlistSetup | null {
  if (usable(access) || access.status === "loading") return null;
  return access.status === "needsSignIn" ? "sign-in" : "profile";
}

/**
 * The Films-home navigation reset shared by See my watchlist (plan 03) and plan 06's friends
 * comparisons: search, facets and exclusions, years and decades, day/time ranges, director and
 * the independent, availability, runtime and personal constraints all clear; sort, direction
 * and an explicit sort survive; the page is 1 and the path is Films home. `select` names the
 * personal constraint to turn on. Display settings and List/Posters live outside ViewState
 * and are untouched.
 */
export function filmsHomeReset(state: ViewState, select: Partial<ViewState>): ViewState {
  return {
    ...state,
    ...clearFilters("/"),
    path: "/",
    sort: state.sort,
    direction: state.direction,
    sortExplicit: state.sortExplicit,
    radarSection: undefined,
    myCinemas: false,
    watchlist: false,
    ...select,
    page: 1,
  };
}

/** See my watchlist: Films home with only My watchlist on. */
export const seeMyWatchlistState = (state: ViewState) => filmsHomeReset(state, { watchlist: true });
