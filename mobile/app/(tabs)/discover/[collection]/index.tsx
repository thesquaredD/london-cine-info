import { useLocalSearchParams } from "expo-router";
import { discoveryCategory } from "@/discovery/categories";
import EventsScreen from "@/discovery/events-screen";
import RadarScreen from "@/discovery/radar-screen";
import FilmsScreen from "@/films/films-screen";

export default function CollectionScreen() {
  const { collection } = useLocalSearchParams<{ collection: string }>();
  const category = discoveryCategory(collection);
  if (category?.kind === "events") return <EventsScreen />;
  if (category?.kind === "radar") return <RadarScreen />;
  return <FilmsScreen />;
}
