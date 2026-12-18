import { selectFilms, sortFilms, type ViewState } from "@readograph/core/catalogue";
import type { Catalogue } from "@readograph/core/catalogue-loader";
import type { EventOccurrence, FacetKey, Film } from "@readograph/core/data";
import { DEFAULT_DISPLAY, type TitleMode } from "@readograph/core/display";
import { eventFacetCounts, matchingEvents } from "@readograph/core/event-view";
import { facetCounts, filterFilms } from "@readograph/core/filters";
import { radarEntries, radarFilms, type RadarEntry } from "@readograph/core/radar";
import { catalogueDecades, countYears } from "@readograph/core/years";
import { myCinemasUnavailable } from "../cinemas/my-cinemas";
import {
  eligibleEvents,
  eligibleFilms,
  NO_PERSONAL,
  personalFilter,
  type Personal,
} from "../watchlist/eligibility";

/**
 * What each list tab shows for a `ViewState`, and the counts its Filters sheet prints, computed
 * the way the website's app.tsx computes them. The list screen and its Filters sheet both call
 * these, so the sheet's heading and Show button always state the list's live count.
 *
 * `personal` is the reader's eligibility (`watchlist/eligibility.ts`). With My watchlist on,
 * or a Find a film together comparison shown in Films home (plan 06C), the catalogue is
 * restricted to eligible films (and their events) before the shared core selectors and counts
 * run; a list that cannot be used yields nothing, never every film.
 * Radar's scarcity and format qualification stay based on the full catalogue (`radarIndex`).
 */
export type ScopeKind = "films" | "events" | "radar";

export type RadarSection = NonNullable<ViewState["radarSection"]>;

/** The Radar tab's open section; stored in the Radar store's `radarSection`. */
export function radarSection(state: ViewState): RadarSection {
  return state.radarSection ?? "limited";
}

/**
 * The last list each tab computed, so the Filters sheet's count reuses the list's work instead
 * of filtering the whole catalogue a second time (about 300 ms for the Films tab in a release
 * build on the emulator). A remembered list counts when the catalogue, the `ViewState` and the
 * personal data are the same objects and it is less than a minute old, the interval at which
 * the list itself moves on (`useNow`). A new import gives a new `Personal`, so it recounts.
 */
type Remembered<T> = {
  catalogue: Catalogue;
  state: ViewState;
  personal: Personal;
  time: number;
  value: T;
};
const remembered: {
  films?: Remembered<Film[]>;
  events?: Remembered<EventOccurrence[]>;
  radar?: Remembered<Film[]>;
} = {};
const FRESH_MS = 60_000;

function recall<T>(
  entry: Remembered<T> | undefined,
  catalogue: Catalogue,
  state: ViewState,
  personal: Personal,
  now: Date,
): T | undefined {
  return entry &&
    entry.catalogue === catalogue &&
    entry.state === state &&
    entry.personal === personal &&
    Math.abs(now.getTime() - entry.time) < FRESH_MS
    ? entry.value
    : undefined;
}

/**
 * The Films list: `sortFilms(filterFilms(selectFilms(films, state)))`. Title sorting and its
 * tie-breaks use the title the reader sees (`titleMode`, plan 05A); a title choice changes only
 * the order, never which films match, so the remembered count stays valid across it.
 */
export function filmResults(
  catalogue: Catalogue,
  state: ViewState,
  now: Date,
  personal: Personal = NO_PERSONAL,
  titleMode: TitleMode = DEFAULT_DISPLAY.titleMode,
): Film[] {
  // My cinemas with no cinemas shows setup, never every cinema (plan 02B); the same for a
  // watchlist that cannot be used (plan 03).
  const ids = personalFilter(state, personal);
  if (myCinemasUnavailable(state, catalogue.meta) || ids === "unavailable") return [];
  const selected = filterFilms(
    selectFilms(eligibleFilms(catalogue.films, ids), state),
    catalogue.meta,
    state,
    now,
  );
  const value = sortFilms(selected, state.sort, state.direction, undefined, titleMode);
  remembered.films = { catalogue, state, personal, time: now.getTime(), value };
  return value;
}

export function eventResults(
  catalogue: Catalogue,
  state: ViewState,
  now: Date,
  personal: Personal = NO_PERSONAL,
): EventOccurrence[] {
  const ids = personalFilter(state, personal);
  if (myCinemasUnavailable(state, catalogue.meta) || ids === "unavailable") return [];
  const value = matchingEvents(
    eligibleEvents(catalogue.events, ids),
    eligibleFilms(catalogue.films, ids),
    catalogue.meta,
    state,
    now,
  );
  remembered.events = { catalogue, state, personal, time: now.getTime(), value };
  return value;
}

export function radarResults(
  catalogue: Catalogue,
  entries: RadarEntry[],
  state: ViewState,
  now: Date,
  personal: Personal = NO_PERSONAL,
  titleMode: TitleMode = DEFAULT_DISPLAY.titleMode,
): Film[] {
  const ids = personalFilter(state, personal);
  if (myCinemasUnavailable(state, catalogue.meta) || ids === "unavailable") return [];
  const section = radarSection(state);
  // Each entry's scarcity and formats were computed from the whole catalogue; the watchlist
  // only removes entries, it never recomputes them from the personal subset.
  const value = radarFilms(
    ids ? entries.filter((entry) => ids.has(entry.film.id)) : entries,
    catalogue.meta,
    {
      ...state,
      radarSection: section,
      filmGauge: section === "film" ? state.filmGauge : undefined,
    },
    section,
    now,
    undefined,
    titleMode,
  );
  remembered.radar = { catalogue, state, personal, time: now.getTime(), value };
  return value;
}

/** Radar's per-film screening lists, computed once per catalogue and minute. */
export function radarIndex(catalogue: Catalogue, now: Date): RadarEntry[] {
  return radarEntries(catalogue.films, catalogue.meta, now);
}

/** The number the sheet's heading and the Show button state. */
export function resultCount(
  kind: ScopeKind,
  catalogue: Catalogue,
  state: ViewState,
  now: Date,
  personal: Personal = NO_PERSONAL,
): number {
  const known = recall<readonly unknown[]>(remembered[kind], catalogue, state, personal, now);
  if (known) return known.length;
  if (kind === "events") return eventResults(catalogue, state, now, personal).length;
  if (kind === "radar")
    return radarResults(catalogue, radarIndex(catalogue, now), state, now, personal).length;
  return filmResults(catalogue, state, now, personal).length;
}

/** "44 films", "1 event". */
export function resultLabel(kind: ScopeKind, count: number): string {
  const noun = kind === "events" ? "event" : "film";
  return `${count.toLocaleString("en-GB")} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * The option counts beside one facet's choices, as the website computes them. One facet at a
 * time: all nine together take about 2.6 seconds in a release build on the emulator, and the
 * sheet only shows the counts of a facet the reader has opened.
 */
export function optionCounts(
  kind: ScopeKind,
  catalogue: Catalogue,
  state: ViewState,
  now: Date,
  facet: FacetKey,
  personal: Personal = NO_PERSONAL,
): Map<string, number> {
  // The list shows no films then, so no option may claim any.
  const ids = personalFilter(state, personal);
  if (myCinemasUnavailable(state, catalogue.meta) || ids === "unavailable") return new Map();
  if (kind === "events")
    return eventFacetCounts(
      eligibleEvents(catalogue.events, ids),
      eligibleFilms(catalogue.films, ids),
      catalogue.meta,
      state,
      now,
      [facet],
    )[facet];
  return facetCounts(
    selectFilms(eligibleFilms(catalogue.films, ids), { ...state, filters: {} }),
    catalogue.meta,
    { ...state, radarSection: undefined },
    now,
    [facet],
  )[facet];
}

/** The decades offered in the Year row, with how many films each would show. */
export function decadeCounts(
  kind: ScopeKind,
  catalogue: Catalogue,
  state: ViewState,
  now: Date,
  personal: Personal = NO_PERSONAL,
): { decade: number; count: number }[] {
  const eligible = personalFilter(state, personal);
  if (myCinemasUnavailable(state, catalogue.meta) || eligible === "unavailable")
    return catalogueDecades(catalogue.films).map((decade) => ({ decade, count: 0 }));
  const withoutYears = { ...state, decades: [], years: [], radarSection: undefined };
  const source = eligibleFilms(catalogue.films, eligible);
  const films =
    kind === "events"
      ? (() => {
          const ids = new Set(
            matchingEvents(
              eligibleEvents(catalogue.events, eligible),
              source,
              catalogue.meta,
              withoutYears,
              now,
            ).map((event) => event.filmId),
          );
          return source.filter((film) => ids.has(film.id));
        })()
      : filterFilms(selectFilms(source, withoutYears), catalogue.meta, withoutYears, now);
  const years = countYears(films);
  return catalogueDecades(catalogue.films).map((decade) => {
    let count = 0;
    for (let year = decade; year < decade + 10; year++) count += years.get(year) ?? 0;
    return { decade, count };
  });
}
