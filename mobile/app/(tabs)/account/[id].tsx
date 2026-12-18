import { useState } from "react";
import { ViewScope } from "@/films/view-context";
import { createViewStore, initialView } from "@/films/view-store";
import FilmScreen from "../films/[id]";

/**
 * Film details opened from Account → Calendar, inside the Account stack so Back returns to the
 * agenda. It uses its own unfiltered view, so the Films list's filters never hide screenings.
 */
export default function AccountFilmScreen() {
  const [store] = useState(() => createViewStore(initialView("/")));
  return (
    <ViewScope name="films" store={store}>
      <FilmScreen />
    </ViewScope>
  );
}
