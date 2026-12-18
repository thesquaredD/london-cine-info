import { hasCustomSort, RATINGS, type ViewState } from "@readograph/core/catalogue";
import type { Film, RatingKey } from "@readograph/core/data";
import {
  DEFAULT_DISPLAY,
  displayTitle,
  moveRating,
  watchlistDisplay,
  type DisplayState,
  type TitleMode,
} from "@readograph/core/display";

/**
 * The phone app's display choices (plan 05A): title display, rating order and Hide ratings in
 * My watchlist. They live in memory for one app process and start from core's
 * `DEFAULT_DISPLAY` every time; nothing here is stored on the device or the account.
 */

/** A fresh copy of the defaults, so no screen can change `DEFAULT_DISPLAY` itself. */
export function initialDisplay(): DisplayState {
  return {
    ...DEFAULT_DISPLAY,
    hideWatchlistRatings: !!DEFAULT_DISPLAY.hideWatchlistRatings,
    ratingOrder: [...DEFAULT_DISPLAY.ratingOrder],
  };
}

/** The title choices, in the Settings order, with the labels on the approved board. */
export const TITLE_MODES: readonly { value: TitleMode; label: string }[] = [
  { value: "both", label: "Title and original title" },
  { value: "title", label: "Title only" },
  { value: "original", label: "Original title" },
];

export function setTitleMode(display: DisplayState, titleMode: TitleMode): DisplayState {
  return display.titleMode === titleMode ? display : { ...display, titleMode };
}

export function setHideWatchlistRatings(display: DisplayState, hide: boolean): DisplayState {
  return !!display.hideWatchlistRatings === hide
    ? display
    : { ...display, hideWatchlistRatings: hide };
}

/**
 * Moves one rating up (-1) or down (+1) with core's `moveRating`. A move past either end, or
 * of a key that is not in the order, returns the same object, so nothing re-renders.
 */
export function stepRating(display: DisplayState, key: RatingKey, step: -1 | 1): DisplayState {
  const index = display.ratingOrder.indexOf(key);
  const destination = index + step;
  if (index < 0 || destination < 0 || destination >= display.ratingOrder.length) return display;
  return { ...display, ratingOrder: moveRating(display.ratingOrder, key, destination) };
}

/** The rating's full name, "Letterboxd", for labels and announcements. */
export function ratingName(key: RatingKey): string {
  return RATINGS.find((rating) => rating.key === key)?.name ?? key;
}

/**
 * The display a list or detail screen uses for a view: with Hide ratings in My watchlist on and
 * the reader's own My watchlist filter selected, no rating is shown (core's `watchlistDisplay`
 * empties the order). Catalogue data and the chosen sort are untouched.
 */
export function viewDisplay(
  display: DisplayState,
  state: Pick<ViewState, "path" | "watchlist">,
): DisplayState {
  return watchlistDisplay(display, state);
}

/** The title lines a row or the detail screen prints for the chosen mode. */
export function titleLines(
  film: Pick<Film, "ti" | "o_ti">,
  mode: TitleMode,
): { title: string; original: string | null } {
  const title = displayTitle(film as Film, mode);
  const original = mode === "both" && film.o_ti && film.o_ti !== film.ti ? film.o_ti : null;
  return { title, original };
}

/**
 * The single rating a list row prints. An explicitly chosen rating sort keeps its own source;
 * otherwise the first rating in the reader's order. Null when ratings are hidden (an empty
 * order), so neither the text nor its accessibility label is shown.
 */
export function listRating(
  film: Film,
  state: ViewState,
  order: readonly RatingKey[],
): { short: string; value: string } | null {
  if (!order.length) return null;
  const sorted = hasCustomSort(state) ? RATINGS.find((rating) => rating.key === state.sort) : null;
  const rating = sorted ?? RATINGS.find((item) => item.key === order[0]) ?? RATINGS[0]!;
  const value = film.ra[rating.key]?.value;
  return { short: rating.short, value: value == null ? "–" : String(value) };
}
