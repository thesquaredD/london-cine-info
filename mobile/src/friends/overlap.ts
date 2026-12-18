import type { Film } from "@readograph/core/data";
import { filmSlugIndex, usable, type WatchlistAccess } from "../watchlist/eligibility";
import type { FriendList } from "./store";

/**
 * Catalogue film IDs on a Letterboxd list, matched by slug only (plan 03's rule), restricted to
 * films with at least one screening listed. Cached per catalogue and list.
 */
const showing = new WeakMap<readonly Film[], WeakMap<ReadonlySet<string>, ReadonlySet<string>>>();
export function screeningFilmIds(
  films: readonly Film[],
  slugs: ReadonlySet<string>,
): ReadonlySet<string> {
  let bySlugs = showing.get(films);
  if (!bySlugs) showing.set(films, (bySlugs = new WeakMap()));
  let ids = bySlugs.get(slugs);
  if (!ids) {
    const index = filmSlugIndex(films);
    const screening = new Set(films.filter((film) => film.sc.length > 0).map((film) => film.id));
    const found = new Set<string>();
    for (const slug of slugs)
      for (const id of index.get(slug) ?? []) if (screening.has(id)) found.add(id);
    ids = found;
    bySlugs.set(slugs, ids);
  }
  return ids;
}

/**
 * Films both the reader and a friend want to see that are showing now, or null while either
 * list is unavailable (the count is hidden then, never shown as zero).
 */
export function sharedFilmIds(
  films: readonly Film[],
  own: WatchlistAccess,
  list: FriendList | undefined,
): ReadonlySet<string> | null {
  if (!usable(own) || list?.status !== "ready") return null;
  const theirs = screeningFilmIds(films, list.slugs);
  const shared = new Set<string>();
  for (const id of theirs) if (own.films.has(id)) shared.add(id);
  return shared;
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
