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
