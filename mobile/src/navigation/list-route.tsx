import { createContext, useContext } from "react";

/** The current list's route, shared by film links and its iOS Filters sheet. */
export const ListRouteContext = createContext("/films");
export const useListRoute = () => useContext(ListRouteContext);
