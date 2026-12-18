import type { ReactElement } from "react";
import { useCatalogue } from "@/catalogue/provider";
import { useView, useViewStore } from "@/films/view-context";
import { Notice } from "@/ui/notice";
import { WatchlistEmpty } from "@/watchlist/list-states";
import { watchlistUnavailable, usable } from "@/watchlist/eligibility";
import { usePersonal } from "@/watchlist/personal";
import { ComparisonEmpty } from "@/friends/comparison-empty";
import { useCinemas } from "./provider";
import { myCinemasUnavailable } from "./my-cinemas";

/**
 * A list's empty state. My watchlist and My cinemas explain themselves instead of reading as
 * "no matches", and never fall back to every film or every cinema. A watchlist that needs
 * setup comes first; then My cinemas; then the watchlist's own recovery (nothing showing,
 * nothing matching the other filters).
 */
export function ListEmpty({ fallback }: { fallback: ReactElement }) {
  const state = useView();
  const store = useViewStore();
  const cinemas = useCinemas();
  const personal = usePersonal();
  const { catalogue } = useCatalogue();
  if (!catalogue) return fallback;
  if (watchlistUnavailable(state, personal)) return <WatchlistEmpty access={personal.watchlist} />;
  // Find a film together in Films home (plan 06C): loading, a list that went away, or nothing
  // in common with the other filters, each explained, never every film.
  if (personal.comparison && !myCinemasUnavailable(state, catalogue.meta))
    return <ComparisonEmpty comparison={personal.comparison} />;
  if (!myCinemasUnavailable(state, catalogue.meta))
    return state.watchlist && usable(personal.watchlist) ? (
      <WatchlistEmpty access={personal.watchlist} />
    ) : (
      fallback
    );
  if (!cinemas.hydrated || cinemas.loading) return <Notice title="Loading your cinemas…" />;
  const unlisted = !!state.filters.venue?.length;
  return (
    <Notice
      title={unlisted ? "Your cinemas aren’t listed now" : "No cinemas chosen"}
      body={
        unlisted
          ? "None of the cinemas you chose is in the current programme. They stay saved. Choose more in Filters, or turn My cinemas off."
          : "My cinemas is on, but no cinemas are chosen. Choose them in Filters, or turn My cinemas off."
      }
      action={{
        label: "Turn off My cinemas",
        onPress: () =>
          store.update({
            myCinemas: false,
            filters: { ...state.filters, venue: [] },
            excluded: { ...state.excluded, venue: [] },
            page: 1,
          }),
      }}
    />
  );
}
