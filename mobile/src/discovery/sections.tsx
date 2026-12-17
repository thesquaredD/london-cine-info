import { router } from "expo-router";
import { useListRoute } from "@/navigation/list-route";
import { SectionTabs } from "@/ui/section-tabs";
import { discoveryCategory, DISCOVERY_SECTIONS } from "./categories";

/** Category results keep their parent section selected and return to its overview. */
export function DiscoverySections() {
  const route = useListRoute();
  const category = discoveryCategory(route.split("/").at(-1));
  if (!category) return null;
  return (
    <SectionTabs
      label="Discover sections"
      options={DISCOVERY_SECTIONS}
      value={category.section}
      onChange={(section) => router.dismissTo({ pathname: "/discover", params: { section } })}
    />
  );
}
