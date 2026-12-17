import { useLocalSearchParams } from "expo-router";
import { discoveryCategory } from "@/discovery/categories";
import { FiltersRoute } from "@/filters/filters-route";

export default function CollectionFilters() {
  const { collection } = useLocalSearchParams<{ collection: string }>();
  const category = discoveryCategory(collection);
  return category ? <FiltersRoute kind={category.kind} /> : null;
}
