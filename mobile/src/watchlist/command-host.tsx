import { useCallback } from "react";
import { router } from "expo-router";
import { useFilmsHomeStore } from "@/films/view-context";
import { applySeeMyWatchlist } from "./command";
import { useRegisterSeeMyWatchlist } from "./provider";
import type { SeeMyWatchlistIntent } from "./store";

/** Registers the shared Films command that Profile's See my watchlist button runs. */
export function SeeMyWatchlistCommand() {
  const home = useFilmsHomeStore();
  const handler = useCallback(
    (intent: SeeMyWatchlistIntent) => {
      if (intent.type !== "see-my-watchlist") return;
      applySeeMyWatchlist(home);
      // Films' own stack back at its list, even if a film was open there (navigate would push
      // a second list on top of it).
      router.dismissTo("/films");
    },
    [home],
  );
  useRegisterSeeMyWatchlist(handler);
  return null;
}
