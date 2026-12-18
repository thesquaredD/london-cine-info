import { useCallback, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import type { Href } from "expo-router";
import { directorLabel } from "@readograph/core/filters";
import { useCatalogue } from "@/catalogue/provider";
import { activeFilterCount, clearAllChanges, filterChips } from "@/films/chips";
import { FilterChips, FiltersButton } from "@/films/discovery-bar";
import { SearchField } from "@/films/search-field";
import { useView, useViewStore, type ViewScopeName } from "@/films/view-context";
import { space } from "@/ui/tokens";
import { useListRoute } from "@/navigation/list-route";
import { useClearComparison, useEditComparison } from "@/friends/together";
import { usePersonal } from "@/watchlist/personal";

/**
 * The search field with the icon-only Filters button beside it, and the active-filter chips
 * under them, for a list tab. The button opens that tab's Filters sheet route.
 */
export function SearchAndFilters({ scope }: { scope: ViewScopeName }) {
  const { catalogue } = useCatalogue();
  const store = useViewStore();
  const state = useView();
  const route = useListRoute();
  const chips = useMemo(
    () =>
      catalogue ? filterChips(state, catalogue.meta, directorLabel(state, catalogue.films)) : [],
    [catalogue, state],
  );
  const setSearch = useCallback((search: string) => store.setSearch(search), [store]);
  // Find a film together's result in Films home (plan 06C): a plain chip first. Its × clears
  // it, tapping its label reopens the sheet with the comparison ticked, Clear all clears it too.
  const { comparison } = usePersonal();
  const clearComparison = useClearComparison();
  const editComparison = useEditComparison();
  return (
    <>
      <View style={styles.row}>
        <SearchField value={state.search} onChange={setSearch} />
        <FiltersButton
          scope={scope}
          count={activeFilterCount(state) + (comparison ? 1 : 0)}
          href={`${route}/filters` as Href}
        />
      </View>
      <FilterChips
        chips={chips}
        lead={
          comparison
            ? { label: comparison.label, onEdit: editComparison, onRemove: clearComparison }
            : undefined
        }
        onApply={store.update}
        onClearAll={() => {
          // Only Films home shows the comparison; Clear all elsewhere must not remove it.
          if (comparison) clearComparison();
          if (chips.length) store.update(clearAllChanges(state));
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.s, paddingHorizontal: space.l, paddingTop: space.m },
});
