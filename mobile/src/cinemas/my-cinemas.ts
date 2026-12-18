import type { ViewState } from "@readograph/core/catalogue";
import type { DataMeta } from "@readograph/core/data";
import { distanceMiles, type Coordinates } from "@readograph/core/distance";
import type { ShortcutItem } from "@readograph/core/shortcuts";

/**
 * The pure half of My cinemas in the app (plan 02B): the picker's ordering and search, the
 * changes Save applies to a list's ViewState, and the mobile adapter that keeps the My cinemas
 * quick filter visible before setup. The website's shortcut rules are unchanged.
 */

export type PickerVenue = {
  id: string;
  name: string;
  borough: string;
  /** Straight-line miles from the reader's position; null without a position or coordinates. */
  distance: number | null;
};
export type PickerSection = { key: string; title: string | null; venues: PickerVenue[] };
export type PickerOrder = "distance" | "borough";

const OTHER = "Other cinemas";
const fold = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’']/g, "").trim();
const byName = (a: PickerVenue, b: PickerVenue) =>
  a.name.localeCompare(b.name, "en-GB") || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Every listed cinema with its borough name and, given a position, its distance. */
export function pickerVenues(
  meta: Pick<DataMeta, "venues" | "boroughs">,
  point: Coordinates | null,
): PickerVenue[] {
  const boroughs = new Map(meta.boroughs.map((borough) => [borough.id, borough.name]));
  return meta.venues.map((venue) => ({
    id: venue.id,
    name: venue.name,
    borough: boroughs.get(venue.borough) ?? OTHER,
    distance: point ? distanceMiles(point, venue) : null,
  }));
}

function boroughSections(venues: PickerVenue[], prefix = ""): PickerSection[] {
  const groups = new Map<string, PickerVenue[]>();
  for (const venue of venues)
    groups.set(venue.borough, [...(groups.get(venue.borough) ?? []), venue]);
  return [...groups.keys()]
    .sort((a, b) => (a === OTHER ? 1 : b === OTHER ? -1 : a.localeCompare(b, "en-GB")))
    .map((title) => ({
      key: `${prefix}${title}`,
      title,
      venues: groups.get(title)!.sort(byName),
    }));
}

/**
 * The picker's list. Nearest first: one section by straight-line distance (ties by name, then
 * ID), then cinemas without usable coordinates under their boroughs. By borough: alphabetical
 * boroughs, Other cinemas last. Search filters the current order by cinema or borough name;
 * the order never changes which cinemas are listed.
 */
export function pickerSections(
  venues: PickerVenue[],
  order: PickerOrder,
  search: string,
): PickerSection[] {
  const query = fold(search);
  const shown = query
    ? venues.filter((venue) => fold(`${venue.name} ${venue.borough}`).includes(query))
    : venues;
  if (order === "borough") return boroughSections(shown);
  const located = shown
    .filter((venue) => venue.distance !== null)
    .sort((a, b) => a.distance! - b.distance! || byName(a, b));
  const unlocated = shown.filter((venue) => venue.distance === null);
  return [
    ...(located.length ? [{ key: "nearest", title: null, venues: located }] : []),
    ...boroughSections(unlocated, "unlocated:"),
  ];
}

/** "0.4 miles", "1 mile", "12 miles". */
export function milesText(distance: number): string {
  const value = distance < 10 ? distance.toFixed(1) : String(Math.round(distance));
  return `${value} ${value === "1.0" || value === "1" ? "mile" : "miles"}`;
}

/** The label for a chosen ID, including one that today's programme no longer lists. */
export function chosenLabel(meta: Pick<DataMeta, "venues">, id: string): string {
  return meta.venues.find((venue) => venue.id === id)?.name ?? "Cinema not listed now";
}

/** Toggling one cinema in the picker's draft keeps the draft's order of choice. */
export function toggleChoice(draft: readonly string[], id: string): string[] {
  return draft.includes(id) ? draft.filter((value) => value !== id) : [...draft, id];
}

/** The footer's primary action. */
export function saveLabel(count: number): string {
  return count ? `Save ${count} ${count === 1 ? "cinema" : "cinemas"}` : "Save no cinemas";
}

/**
 * What Save applies to the originating list once the save succeeded: My cinemas on with the
 * concrete saved IDs, and no contradictory cinema exclusions. Other choices stay. Saving an
 * empty set turns My cinemas off instead, because no cinemas must never mean all cinemas.
 */
export function myCinemasChanges(state: ViewState, venues: readonly string[]): Partial<ViewState> {
  return {
    myCinemas: venues.length > 0,
    filters: { ...state.filters, venue: [...venues] },
    excluded: { ...state.excluded, venue: [] },
    page: 1,
  };
}

/**
 * Keeps an active My cinemas filter in step with the saved set (another device, sign-in or
 * sign-out). Returns null when nothing needs to change.
 */
export function syncMyCinemas(
  state: ViewState,
  venues: readonly string[],
): Partial<ViewState> | null {
  if (!state.myCinemas) return null;
  const current = state.filters.venue ?? [];
  if (
    current.length === venues.length &&
    current.every((id, index) => id === venues[index]) &&
    !state.excluded.venue?.length
  )
    return null;
  return {
    myCinemas: true,
    filters: { ...state.filters, venue: [...venues] },
    excluded: { ...state.excluded, venue: [] },
  };
}

const listedIds = new WeakMap<object, Set<string>>();
function listed(meta: Pick<DataMeta, "venues">): Set<string> {
  let ids = listedIds.get(meta);
  if (!ids) {
    ids = new Set(meta.venues.map((venue) => venue.id));
    listedIds.set(meta, ids);
  }
  return ids;
}

/** How many of the chosen cinemas today's programme lists. Stored IDs themselves are kept. */
export function usableCinemaCount(state: ViewState, meta: Pick<DataMeta, "venues">): number {
  const ids = listed(meta);
  return (state.filters.venue ?? []).filter((id) => ids.has(id)).length;
}

/**
 * My cinemas is on but no chosen cinema is listed today (none chosen, or only cinemas missing
 * from the programme): the list shows setup, never all cinemas.
 */
export function myCinemasUnavailable(state: ViewState, meta: Pick<DataMeta, "venues">): boolean {
  return !!state.myCinemas && usableCinemaCount(state, meta) === 0;
}

/**
 * The mobile shortcut adapter. Core leaves My cinemas out until cinemas are saved; the app keeps
 * it visible, and an item without `changes` opens setup instead of toggling.
 */
export function mobileShortcuts(items: ShortcutItem[], loading: boolean): ShortcutItem[] {
  if (items.some((item) => item.id === "cinemas")) return items;
  const setup: ShortcutItem = {
    id: "cinemas",
    label: "My cinemas",
    group: "personal",
    active: false,
    disabled: loading,
  };
  const nearby = items.findIndex((item) => item.id === "nearby");
  return nearby < 0
    ? [...items, setup]
    : [...items.slice(0, nearby), setup, ...items.slice(nearby)];
}

/** The Filters root line while My cinemas is on. */
export function myCinemasSummary(state: ViewState, meta: Pick<DataMeta, "venues">): string {
  const chosen = state.filters.venue?.length ?? 0;
  const usable = usableCinemaCount(state, meta);
  if (!chosen) return "My cinemas · none chosen";
  if (!usable) return "My cinemas · none listed now";
  return `My cinemas · ${usable} ${usable === 1 ? "cinema" : "cinemas"}`;
}
