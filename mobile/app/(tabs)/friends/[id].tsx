import { useState } from "react";
import { ViewScope } from "@/films/view-context";
import { createViewStore, initialView } from "@/films/view-store";
import FilmScreen from "../films/[id]";

/**
 * Film details opened from a friend's page, inside the Friends stack so Back returns to the
 * friend. Its own unfiltered view, so the Films list's filters never hide screenings.
 */
export default function FriendsFilmScreen() {
  const [store] = useState(() => createViewStore(initialView("/")));
  return (
    <ViewScope name="films" store={store}>
      <FilmScreen />
    </ViewScope>
  );
}
