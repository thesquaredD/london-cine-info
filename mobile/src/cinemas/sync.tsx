import { useEffect } from "react";
import { useAllViewStores } from "@/films/view-context";
import { syncMyCinemas } from "./my-cinemas";
import { useCinemas } from "./provider";

/**
 * While My cinemas is on in a list (Films or a Discover category), a change to the saved set
 * (another device, sign-in, sign-out) updates that list's cinema constraint at once. Each store
 * is updated on its own; no other list's filters change. Nothing happens while the set loads.
 */
export function MyCinemasSync() {
  const cinemas = useCinemas();
  const all = useAllViewStores();
  const ready = cinemas.hydrated && !cinemas.loading;
  const key = cinemas.acknowledged.join("\n");
  useEffect(() => {
    if (!ready) return;
    const venues = key ? key.split("\n") : [];
    for (const store of all()) {
      const changes = syncMyCinemas(store.getState(), venues);
      if (changes) store.update(changes);
    }
  }, [ready, key, all]);
  return null;
}
