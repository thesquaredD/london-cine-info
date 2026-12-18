import type { ViewStore } from "@/films/view-store";
import { seeMyWatchlistState } from "./eligibility";

/**
 * See my watchlist, applied to the Films home store only: search and every other filter
 * cleared, My watchlist on, sort and List/Posters kept, back at the first result. Discover
 * category stores are never touched. The caller then shows Films.
 */
export function applySeeMyWatchlist(home: ViewStore) {
  home.reset(seeMyWatchlistState(home.getState()));
}
