import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { ViewState } from "@readograph/core/catalogue";
import type { DisplayState } from "@readograph/core/display";
import { initialDisplay, viewDisplay } from "./display";

/**
 * The display choices for this app process, above every tab, so Films, Discover, details and
 * the List ⇄ Posters morph all read the same state. The state starts from a copy of
 * `DEFAULT_DISPLAY` and is never written to storage: a new process starts from the defaults,
 * while the session token, guest cinemas and the stored List/Posters choice keep their own
 * persistence.
 */
type DisplayContext = {
  display: DisplayState;
  setDisplay: (update: (display: DisplayState) => DisplayState) => void;
};

const Context = createContext<DisplayContext | null>(null);

export function DisplayProvider({ children }: { children: ReactNode }) {
  const [display, setState] = useState(initialDisplay);
  const value = useMemo<DisplayContext>(() => ({ display, setDisplay: setState }), [display]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useDisplay(): DisplayContext {
  const value = useContext(Context);
  if (!value) throw new Error("useDisplay must be used inside DisplayProvider.");
  return value;
}

/**
 * The display for one view: Hide ratings in My watchlist applies only while that view's own
 * My watchlist filter is on. The object is stable while neither input changes, so memoised
 * lists only recompute after a real display change.
 */
export function useViewDisplay(state: Pick<ViewState, "path" | "watchlist">): DisplayState {
  const { display } = useDisplay();
  return useMemo(() => viewDisplay(display, state), [display, state]);
}
