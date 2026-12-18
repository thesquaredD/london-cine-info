import { router } from "expo-router";
import type { WatchlistSetup } from "./eligibility";

/**
 * Opens what a watchlist setup action needs: the sign-in modal for a guest, or Account →
 * Profile, whose Letterboxd section is at the top, for a signed-in reader. Cancelling either
 * returns to where the reader was. Callers inside the Filters sheet close it first
 * (`FiltersSheet`'s handoff), so no sheet is ever stacked on another.
 */
export function openWatchlistSetup(setup: WatchlistSetup) {
  if (setup === "sign-in") router.push("/sign-in");
  else
    router.navigate({
      pathname: "/account",
      params: { section: "profile", at: String(Date.now()) },
    });
}
