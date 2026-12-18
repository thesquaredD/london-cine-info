import type { ReactElement } from "react";
import { useCatalogue } from "@/catalogue/provider";
import { useView, useViewStore } from "@/films/view-context";
import { Notice } from "@/ui/notice";
import { useCinemas } from "./provider";
import { myCinemasUnavailable } from "./my-cinemas";

/**
 * A list's empty state. My cinemas with no cinemas explains itself instead of reading as "no
 * matches", and never falls back to every cinema.
 */
export function ListEmpty({ fallback }: { fallback: ReactElement }) {
  const state = useView();
  const store = useViewStore();
  const cinemas = useCinemas();
  const { catalogue } = useCatalogue();
  if (!catalogue || !myCinemasUnavailable(state, catalogue.meta)) return fallback;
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
