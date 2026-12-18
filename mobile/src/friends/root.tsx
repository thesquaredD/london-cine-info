import { useCallback, type ReactNode } from "react";
import { router } from "expo-router";
import { useFilmsHomeStore } from "@/films/view-context";
import { filmsHomeReset } from "@/watchlist/eligibility";
import { FriendsProvider } from "./provider";
import {
  TogetherProvider,
  useRegisterShowComparison,
  useTogetherStore,
  type ShowComparison,
} from "./together";
import { TogetherSheet } from "./together-sheet";

/**
 * Friends' providers, above the tabs and the Android Filters modal so Films and its sheet read
 * the same friends, public lists and comparison: saved friendships (06A) and Find a film
 * together (06B).
 */
export function FriendsRoot({ children }: { children: ReactNode }) {
  return (
    <FriendsProvider>
      <TogetherProvider sheet={TogetherSheet}>
        <ShowComparisonCommand />
        {children}
      </TogetherProvider>
    </FriendsProvider>
  );
}

/**
 * Show N films and See all N films (plan 06C): the comparison goes into the session store,
 * then only the Films home store is reset (search and every other filter cleared, sort and
 * List/Posters kept, back at the first result) and the Films stack returns to its list.
 * Discover's stores are untouched.
 */
function ShowComparisonCommand() {
  const home = useFilmsHomeStore();
  const store = useTogetherStore();
  const handler = useCallback<ShowComparison>(
    (comparison) => {
      store.apply(comparison);
      home.reset(filmsHomeReset(home.getState(), {}));
      router.dismissTo("/films");
    },
    [home, store],
  );
  useRegisterShowComparison(handler);
  return null;
}
