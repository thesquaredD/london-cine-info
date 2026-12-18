import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import type { Catalogue } from "@readograph/core/catalogue-loader";
import type { SourceRelease } from "@readograph/core/data";
import { buildEventIndex } from "@readograph/core/events";
import { buildDataset } from "../../../scripts/lib/transform";
import { loadBoroughs } from "../../../scripts/lib/boroughs";
import { myCinemasChanges } from "../cinemas/my-cinemas";
import { initialView } from "../films/view-store";
import { decadeCounts, eventResults, filmResults, optionCounts } from "./results";
import { homeFilms } from "../friends/overlap";

const now = new Date("2026-10-03T09:00:00Z");
let catalogue: Catalogue;
beforeAll(async () => {
  const fixture = JSON.parse(
    await readFile(new URL("../../../tests/fixtures/pipeline.json", import.meta.url), "utf8"),
  ) as {
    combined: unknown;
    matched: unknown;
    sources: { combined: SourceRelease; matched: SourceRelease };
  };
  const dataset = buildDataset(fixture.combined, fixture.matched, {
    now,
    sources: fixture.sources,
    boroughs: await loadBoroughs(),
  });
  catalogue = {
    films: dataset.films,
    meta: dataset.meta,
    events: buildEventIndex(dataset.films, dataset.showtimes),
  };
});

describe("My cinemas with no usable cinemas", () => {
  const states = () => {
    const base = initialView("/");
    return {
      none: { ...base, ...myCinemasChanges(base, []), myCinemas: true },
      unlisted: { ...base, ...myCinemasChanges(base, ["closed.example"]) },
      listed: { ...base, ...myCinemasChanges(base, [catalogue.meta.venues[0]!.id]) },
    };
  };
  it("shows no results and no option or decade counts, never all cinemas", () => {
    const { none, unlisted } = states();
    for (const state of [none, unlisted]) {
      expect(filmResults(catalogue, state, now)).toEqual([]);
      expect(eventResults(catalogue, state, now)).toEqual([]);
      expect(optionCounts("films", catalogue, state, now, "genre").size).toBe(0);
      expect(optionCounts("events", catalogue, state, now, "venue").size).toBe(0);
      expect(decadeCounts("films", catalogue, state, now).every((item) => item.count === 0)).toBe(
        true,
      );
    }
  });
  it("still counts normally when a chosen cinema is listed", () => {
    const { listed } = states();
    expect(optionCounts("films", catalogue, listed, now, "venue").size).toBeGreaterThan(0);
    expect(filmResults(catalogue, listed, now).length).toBeGreaterThan(0);
  });
});

describe("display choices in results (plan 05A)", () => {
  it("sorts titles by the title the reader sees, without changing which films match", () => {
    const state = { ...initialView("/"), sort: "title" as const, direction: "asc" as const };
    const both = filmResults(catalogue, state, now, undefined, "both");
    const original = filmResults(catalogue, state, now, undefined, "original");
    expect(new Set(original.map((film) => film.id))).toEqual(new Set(both.map((film) => film.id)));
    const shown = original.map((film) => film.o_ti || film.ti);
    expect(shown).toEqual(
      [...shown].sort(new Intl.Collator("en", { sensitivity: "base", numeric: true }).compare),
    );
  });
});

describe("Find a film together in Films (plan 06C)", () => {
  const base = () => initialView("/");
  const ids = () => new Set(catalogue.films.slice(0, 3).map((film) => film.id));
  const ready = (films: ReadonlySet<string>) =>
    ({ status: "ready", films, label: "With sam_reads" }) as const;
  const signedOut = { status: "needsSignIn" } as const;

  it("restricts results and counts to the comparison's films", () => {
    const films = ids();
    const results = filmResults(catalogue, base(), now, {
      watchlist: signedOut,
      comparison: ready(films),
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((film) => films.has(film.id))).toBe(true);
    const genres = optionCounts("films", catalogue, base(), now, "genre", {
      watchlist: signedOut,
      comparison: ready(films),
    });
    const all = optionCounts("films", catalogue, base(), now, "genre");
    expect([...genres.values()].reduce((a, b) => a + b, 0)).toBeLessThan(
      [...all.values()].reduce((a, b) => a + b, 0),
    );
  });

  it("a comparison that is loading or unavailable shows nothing, never every film", () => {
    for (const comparison of [
      { status: "loading", label: "With 2 people" } as const,
      { status: "unavailable", reason: "sam_reads: No longer your friend.", label: "x" } as const,
    ]) {
      const personal = { watchlist: signedOut, comparison };
      expect(filmResults(catalogue, base(), now, personal)).toEqual([]);
      expect(eventResults(catalogue, base(), now, personal)).toEqual([]);
      expect(optionCounts("films", catalogue, base(), now, "genre", personal).size).toBe(0);
    }
  });

  it("Friends' counts match the Films list they open", () => {
    const films = new Set(catalogue.films.map((film) => film.id));
    const opened = filmResults(catalogue, base(), now, {
      watchlist: signedOut,
      comparison: ready(films),
    });
    expect(homeFilms(catalogue, films, now).length).toBe(opened.length);
    expect(opened.length).toBeLessThanOrEqual(catalogue.films.length);
  });

  it("an empty comparison is an empty result, not every film", () => {
    const personal = { watchlist: signedOut, comparison: ready(new Set<string>()) };
    expect(filmResults(catalogue, base(), now, personal)).toEqual([]);
  });

  it("intersects with My watchlist when both are on", () => {
    const films = ids();
    const [first] = films;
    const own = new Set([first!]);
    const personal = {
      watchlist: { status: "ready", films: own, count: 1, showing: 1, imported: 1 } as const,
      comparison: ready(films),
    };
    const state = { ...base(), watchlist: true };
    const results = filmResults(catalogue, state, now, personal);
    expect(results.map((film) => film.id)).toEqual(
      filmResults(catalogue, base(), now, { watchlist: signedOut, comparison: ready(own) }).map(
        (film) => film.id,
      ),
    );
  });
});
