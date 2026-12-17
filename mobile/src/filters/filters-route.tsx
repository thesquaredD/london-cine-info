import { useEffect } from "react";
import { Platform } from "react-native";
import { router, type Href } from "expo-router";
import { useAndroidFilters } from "./android-filters";
import { FiltersSheet } from "./filters-sheet";
import type { ScopeKind } from "./results";
import { useListRoute } from "@/navigation/list-route";
import { useViewStore } from "@/films/view-context";

/** iOS keeps its native route; Android deep links open the same modal as the toolbar. */
export function FiltersRoute({ kind }: { kind: ScopeKind }) {
  const android = useAndroidFilters();
  const route = useListRoute();
  const store = useViewStore();
  useEffect(() => {
    if (!android) return;
    router.replace(route as Href);
    android.open(kind, undefined, store);
  }, [android, kind, route, store]);
  return Platform.OS === "ios" ? <FiltersSheet kind={kind} /> : null;
}
