import { describe, expect, it } from "vitest";
import type { DataMeta } from "@readograph/core/data";
import type { ShortcutItem } from "@readograph/core/shortcuts";
import { createViewStore, initialView } from "../films/view-store";
import {
  chosenLabel,
  milesText,
  mobileShortcuts,
  myCinemasChanges,
  myCinemasSummary,
  myCinemasUnavailable,
  usableCinemaCount,
  pickerSections,
  pickerVenues,
  saveLabel,
  syncMyCinemas,
  toggleChoice,
} from "./my-cinemas";

const venue = (id: string, name: string, borough: string, lat: number, lon: number) => ({
  id,
  name,
  borough,
  lat,
  lon,
  address: "",
  url: "",
  group: null,
  memberships: [],
});
const meta = {
  boroughs: [
    { id: "hackney", name: "Hackney", region: "inner" },
    { id: "camden", name: "Camden", region: "inner" },
    { id: "city", name: "City of London", region: "inner" },
  ],
  venues: [
    venue("rio", "Rio Cinema", "hackney", 51.5486, -0.0752),
    venue("hackney-ph", "Hackney Picturehouse", "hackney", 51.5452, -0.0553),
    venue("barbican", "Barbican Cinema", "city", 51.5202, -0.0938),
    venue("everyman-hampstead", "Everyman Hampstead", "camden", 51.5567, -0.1781),
    venue("nowhere", "Pop-up Screen", "camden", 0, 0),
    venue("mystery", "Mystery Hall", "unknown-borough", 51.5, -0.1),
  ],
} as unknown as Pick<DataMeta, "venues" | "boroughs">;
// Dalston Junction.
const dalston = { lat: 51.5462, lon: -0.0753 };
const ids = (sections: ReturnType<typeof pickerSections>) =>
  sections.flatMap((section) => section.venues.map((item) => item.id));

describe("My cinemas picker ordering", () => {
  it("groups by borough without a position, Other cinemas last, names sorted", () => {
    const sections = pickerSections(pickerVenues(meta, null), "borough", "");
    expect(sections.map((section) => section.title)).toEqual([
      "Camden",
      "City of London",
      "Hackney",
      "Other cinemas",
    ]);
    expect(sections[2].venues.map((item) => item.id)).toEqual(["hackney-ph", "rio"]);
    expect(ids(pickerSections(pickerVenues(meta, null), "distance", ""))).toEqual(ids(sections));
  });
  it("orders by straight-line distance with unlocated cinemas last under their boroughs", () => {
    const sections = pickerSections(pickerVenues(meta, dalston), "distance", "");
    expect(sections[0].title).toBeNull();
    expect(sections[0].venues.map((item) => item.id)).toEqual([
      "rio",
      "hackney-ph",
      "barbican",
      "mystery",
      "everyman-hampstead",
    ]);
    expect(sections.slice(1).map((section) => [section.title, section.venues[0].id])).toEqual([
      ["Camden", "nowhere"],
    ]);
  });
  it("never changes membership between orders, with or without search", () => {
    const venues = pickerVenues(meta, dalston);
    for (const search of ["", "hackney", "CINÉMA"]) {
      expect(ids(pickerSections(venues, "distance", search)).sort()).toEqual(
        ids(pickerSections(venues, "borough", search)).sort(),
      );
    }
  });
  it("searches cinema and borough names, ignoring case and accents, in the current order", () => {
    const venues = pickerVenues(meta, dalston);
    expect(ids(pickerSections(venues, "distance", "hackney"))).toEqual(["rio", "hackney-ph"]);
    expect(ids(pickerSections(venues, "borough", "BARBICÁN"))).toEqual(["barbican"]);
    expect(pickerSections(venues, "borough", "zzz")).toEqual([]);
  });
  it("breaks distance ties by name then ID", () => {
    const twins = {
      boroughs: meta.boroughs,
      venues: [
        venue("b", "Same", "hackney", 51.55, -0.07),
        venue("a", "Same", "hackney", 51.55, -0.07),
        venue("c", "Alpha", "hackney", 51.55, -0.07),
      ],
    } as unknown as Pick<DataMeta, "venues" | "boroughs">;
    expect(ids(pickerSections(pickerVenues(twins, dalston), "distance", ""))).toEqual([
      "c",
      "a",
      "b",
    ]);
  });
  it("labels distances, saves and unknown saved cinemas", () => {
    expect(milesText(0.43)).toBe("0.4 miles");
    expect(milesText(1.02)).toBe("1.0 mile");
    expect(milesText(12.4)).toBe("12 miles");
    expect(saveLabel(2)).toBe("Save 2 cinemas");
    expect(saveLabel(1)).toBe("Save 1 cinema");
    expect(saveLabel(0)).toBe("Save no cinemas");
    expect(chosenLabel(meta, "rio")).toBe("Rio Cinema");
    expect(chosenLabel(meta, "closed.venue")).toBe("Cinema not listed now");
    expect(toggleChoice(["a", "b"], "a")).toEqual(["b"]);
    expect(toggleChoice(["b"], "a")).toEqual(["b", "a"]);
  });
});

describe("My cinemas and the list's filters", () => {
  it("applies saved IDs, clears cinema exclusions and keeps unrelated choices", () => {
    const store = createViewStore(initialView("/"));
    store.update({
      search: "vertigo",
      filters: { day: ["today"], venue: ["barbican"] },
      excluded: { venue: ["rio"] },
    });
    store.update(myCinemasChanges(store.getState(), ["rio", "castle"]));
    const state = store.getState();
    expect(state.myCinemas).toBe(true);
    expect(state.filters.venue).toEqual(["rio", "castle"]);
    expect(state.excluded.venue).toEqual([]);
    expect(state.filters.day).toEqual(["today"]);
    expect(state.search).toBe("vertigo");
  });
  it("saving no cinemas turns My cinemas off rather than meaning all cinemas", () => {
    const store = createViewStore(initialView("/"));
    store.update(myCinemasChanges(store.getState(), ["rio"]));
    store.update(myCinemasChanges(store.getState(), []));
    expect(store.getState().myCinemas).toBe(false);
    expect(store.getState().filters.venue).toEqual([]);
  });
  it("a manual cinema choice turns My cinemas off", () => {
    const store = createViewStore(initialView("/"));
    store.update(myCinemasChanges(store.getState(), ["rio"]));
    store.update({ filters: { ...store.getState().filters, venue: ["barbican"] } });
    expect(store.getState().myCinemas).toBe(false);
  });
  it("syncs an active list to the saved set and leaves inactive lists alone", () => {
    const active = createViewStore(initialView("/"));
    active.update(myCinemasChanges(active.getState(), ["rio"]));
    const inactive = createViewStore(initialView("/events"));
    expect(syncMyCinemas(inactive.getState(), ["rio", "barbican"])).toBeNull();
    expect(syncMyCinemas(active.getState(), ["rio"])).toBeNull();
    active.update(syncMyCinemas(active.getState(), ["rio", "barbican"])!);
    expect(active.getState()).toMatchObject({
      myCinemas: true,
      filters: { venue: ["rio", "barbican"] },
    });
    active.update(syncMyCinemas(active.getState(), [])!);
    expect(myCinemasUnavailable(active.getState(), meta)).toBe(true);
  });
  it("keeps My cinemas visible before setup, where it opens setup instead of toggling", () => {
    const items: ShortcutItem[] = [
      { id: "today", label: "Today", group: "when", active: false, changes: {} },
      { id: "nearby", label: "Near me", group: "personal" },
    ];
    const adapted = mobileShortcuts(items, false);
    expect(adapted.map((item) => item.id)).toEqual(["today", "cinemas", "nearby"]);
    expect(adapted[1].changes).toBeUndefined();
    expect(mobileShortcuts(items, true)[1].disabled).toBe(true);
    const configured: ShortcutItem[] = [
      { id: "cinemas", label: "My cinemas", group: "personal", active: true, changes: {} },
    ];
    expect(mobileShortcuts(configured, false)).toBe(configured);
  });
  it("treats a set of cinemas missing from today's programme as unavailable, keeping the IDs", () => {
    const store = createViewStore(initialView("/"));
    store.update(myCinemasChanges(store.getState(), ["closed.example", "gone.example"]));
    const state = store.getState();
    expect(usableCinemaCount(state, meta)).toBe(0);
    expect(myCinemasUnavailable(state, meta)).toBe(true);
    expect(state.filters.venue).toEqual(["closed.example", "gone.example"]);
    expect(myCinemasSummary(state, meta)).toBe("My cinemas · none listed now");
    store.update(myCinemasChanges(state, ["closed.example", "rio"]));
    expect(myCinemasUnavailable(store.getState(), meta)).toBe(false);
    expect(myCinemasSummary(store.getState(), meta)).toBe("My cinemas · 1 cinema");
    store.update(myCinemasChanges(store.getState(), []));
    expect(myCinemasUnavailable(store.getState(), meta)).toBe(false);
    expect(myCinemasSummary({ ...store.getState(), myCinemas: true }, meta)).toBe(
      "My cinemas · none chosen",
    );
  });
});
