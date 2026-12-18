import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_DISPLAY } from "@readograph/core/display";
import type { Film, RatingKey } from "@readograph/core/data";
import { initialView } from "../films/view-store";
import {
  initialDisplay,
  listRating,
  setHideWatchlistRatings,
  setTitleMode,
  stepRating,
  titleLines,
  viewDisplay,
} from "./display";

const film = (overrides: Partial<Film> = {}) =>
  ({
    id: "f",
    ti: "The Mirror",
    o_ti: "Zerkalo",
    ra: { lb: { value: 4.3 }, im: { value: 8 }, mc: null, rt: { value: 92 } },
    ...overrides,
  }) as unknown as Film;

describe("session display state", () => {
  it("starts every process from a fresh copy of DEFAULT_DISPLAY", () => {
    const first = initialDisplay();
    expect(first).toEqual({ ...DEFAULT_DISPLAY, hideWatchlistRatings: false });
    first.ratingOrder.reverse();
    first.titleMode = "original";
    expect(DEFAULT_DISPLAY.ratingOrder).toEqual(["lb", "im", "mc", "rt"]);
    expect(initialDisplay()).toEqual({ ...DEFAULT_DISPLAY, hideWatchlistRatings: false });
  });

  it("keeps display choices out of every storage the app persists with", () => {
    // Display choices reset on a new process: nothing in display/ or the Display section may
    // reach AsyncStorage, SecureStore or the stored List/Posters choice.
    const folder = new URL("./", import.meta.url);
    const sources = [
      ...readdirSync(folder)
        .filter((name) => !name.endsWith(".test.ts"))
        .map((name) => readFileSync(new URL(name, folder), "utf8")),
      readFileSync(new URL("../settings/display-section.tsx", import.meta.url), "utf8"),
    ];
    for (const source of sources)
      expect(source).not.toMatch(/async-storage|secure-store|saveFilmView|FILM_VIEW_STORAGE/);
  });

  it("returns the same object when a choice does not change", () => {
    const display = initialDisplay();
    expect(setTitleMode(display, "both")).toBe(display);
    expect(setHideWatchlistRatings(display, false)).toBe(display);
    expect(setTitleMode(display, "title").titleMode).toBe("title");
    expect(setHideWatchlistRatings(display, true).hideWatchlistRatings).toBe(true);
  });
});

describe("rating order", () => {
  it("moves a rating up and down within the order", () => {
    const display = initialDisplay();
    expect(stepRating(display, "im", -1).ratingOrder).toEqual(["im", "lb", "mc", "rt"]);
    expect(stepRating(display, "im", 1).ratingOrder).toEqual(["lb", "mc", "im", "rt"]);
    expect(stepRating(stepRating(display, "lb", 1), "lb", 1).ratingOrder).toEqual([
      "im",
      "mc",
      "lb",
      "rt",
    ]);
  });

  it("ignores moves past either end and unknown keys, keeping a valid permutation", () => {
    const display = initialDisplay();
    expect(stepRating(display, "lb", -1)).toBe(display);
    expect(stepRating(display, "rt", 1)).toBe(display);
    expect(stepRating(display, "xx" as RatingKey, 1)).toBe(display);
    let current = display;
    for (const [key, step] of [
      ["rt", -1],
      ["rt", -1],
      ["lb", 1],
      ["mc", -1],
      ["mc", -1],
    ] as const)
      current = stepRating(current, key, step);
    expect([...current.ratingOrder].sort()).toEqual(["im", "lb", "mc", "rt"]);
  });
});

describe("titles", () => {
  it("prints each title mode with its fallbacks", () => {
    expect(titleLines(film(), "both")).toEqual({ title: "The Mirror", original: "Zerkalo" });
    expect(titleLines(film(), "title")).toEqual({ title: "The Mirror", original: null });
    expect(titleLines(film(), "original")).toEqual({ title: "Zerkalo", original: null });
    // No original title, or the same one: the title alone in every mode.
    for (const mode of ["both", "title", "original"] as const) {
      expect(titleLines(film({ o_ti: undefined }), mode)).toEqual({
        title: "The Mirror",
        original: null,
      });
      expect(titleLines(film({ o_ti: "The Mirror" }), mode)).toEqual({
        title: "The Mirror",
        original: null,
      });
    }
  });
});

describe("list rating", () => {
  const view = initialView("/");
  it("shows the first rating in the reader's order by default", () => {
    expect(listRating(film(), view, ["lb", "im", "mc", "rt"])).toEqual({
      short: "LB",
      value: "4.3",
    });
    expect(listRating(film(), view, ["rt", "lb", "im", "mc"])).toEqual({
      short: "RT",
      value: "92",
    });
    expect(listRating(film(), view, ["mc", "lb", "im", "rt"])).toEqual({
      short: "MC",
      value: "–",
    });
  });

  it("keeps an explicitly chosen rating sort's own source", () => {
    const byImdb = { ...view, sort: "im" as const };
    expect(listRating(film(), byImdb, ["rt", "lb", "im", "mc"])).toEqual({
      short: "IMDb",
      value: "8",
    });
    // A non-rating sort (title) falls back to the order.
    const byTitle = { ...view, sort: "title" as const, direction: "asc" as const };
    expect(listRating(film(), byTitle, ["im", "lb", "mc", "rt"])?.short).toBe("IMDb");
  });

  it("shows nothing while ratings are hidden", () => {
    expect(listRating(film(), { ...view, sort: "im" }, [])).toBeNull();
  });
});

describe("Hide ratings in My watchlist", () => {
  const hiding = setHideWatchlistRatings(initialDisplay(), true);
  it("empties the rating order only while the own My watchlist filter is on", () => {
    const view = initialView("/");
    expect(viewDisplay(hiding, view)).toBe(hiding);
    expect(viewDisplay(hiding, { ...view, watchlist: true }).ratingOrder).toEqual([]);
    expect(viewDisplay(initialDisplay(), { ...view, watchlist: true }).ratingOrder).toHaveLength(4);
    // Turning the filter off shows the ratings again in the reader's order.
    const reordered = stepRating(hiding, "rt", -1);
    expect(viewDisplay(reordered, { ...view, watchlist: false }).ratingOrder).toEqual([
      "lb",
      "im",
      "rt",
      "mc",
    ]);
  });

  it("never changes the stored choices or the chosen sort", () => {
    const view = { ...initialView("/"), watchlist: true, sort: "im" as const };
    const effective = viewDisplay(hiding, view);
    expect(hiding.ratingOrder).toHaveLength(4);
    expect(effective.titleMode).toBe(hiding.titleMode);
    expect(view.sort).toBe("im");
  });
});
