import { selectFilms } from "@readograph/core/catalogue";
import type { Catalogue } from "@readograph/core/catalogue-loader";
import type { Film } from "@readograph/core/data";
import { filterFilms } from "@readograph/core/filters";
import { initialView } from "../films/view-store";
import {
  eligibleFilms,
  filmSlugIndex,
  usable,
  type WatchlistAccess,
} from "../watchlist/eligibility";
import type { FriendList } from "./store";

/**
 * Catalogue film IDs on a Letterboxd list, matched by slug only (plan 03's rule). Cached per
 * catalogue and list, so the same list always gives the same set.
 */
const byList = new WeakMap<readonly Film[], WeakMap<ReadonlySet<string>, ReadonlySet<string>>>();
export function listFilmIds(
  films: readonly Film[],
  slugs: ReadonlySet<string>,
): ReadonlySet<string> {
  let bySlugs = byList.get(films);
  if (!bySlugs) byList.set(films, (bySlugs = new WeakMap()));
  let ids = bySlugs.get(slugs);
  if (!ids) {
    const index = filmSlugIndex(films);
    const found = new Set<string>();
    for (const slug of slugs) for (const id of index.get(slug) ?? []) found.add(id);
    ids = found;
    bySlugs.set(slugs, ids);
  }
  return ids;
}

/**
 * Films both the reader and a friend want to see, as catalogue IDs, or null while either list
 * is unavailable (the count is hidden then, never shown as zero).
 */
export function sharedFilmIds(
  films: readonly Film[],
  own: WatchlistAccess,
  list: FriendList | undefined,
): ReadonlySet<string> | null {
  if (!usable(own) || list?.status !== "ready") return null;
  const theirs = listFilmIds(films, list.slugs);
  const shared = new Set<string>();
  for (const id of theirs) if (own.films.has(id)) shared.add(id);
  return shared;
}

const HOME = initialView("/");
/**
 * The films Films home would list for these IDs with search and every other filter cleared,
 * which is what See all and Show N films open (plan 06C): the same core selectors, so a count
 * on Friends always matches the list it opens. Unsorted.
 */
export function homeFilms(catalogue: Catalogue, ids: ReadonlySet<string>, now: Date): Film[] {
  return filterFilms(
    selectFilms(eligibleFilms(catalogue.films, ids), HOME),
    catalogue.meta,
    HOME,
    now,
  );
}

/** "18 December" for a list's import time (seconds), in London. */
export function importDate(seconds: number, now: Date = new Date()): string {
  const date = new Date(seconds * 1000);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
    timeZone: "Europe/London",
  });
}

/** "14 films you both want to see", "1 film you both want to see". */
export const sharedLabel = (count: number) =>
  `${count.toLocaleString("en-GB")} ${count === 1 ? "film" : "films"} you both want to see`;
