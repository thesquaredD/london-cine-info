import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import type { Catalogue } from "@readograph/core/catalogue-loader";
import type { SourceRelease } from "@readograph/core/data";
import { clearFilters } from "@readograph/core/filters";
import { buildEventIndex } from "@readograph/core/events";
import { buildDataset } from "../../../scripts/lib/transform";
import { loadBoroughs } from "../../../scripts/lib/boroughs";
import { createViewStore } from "../films/view-store";
import { eventResults, filmResults, radarIndex, radarResults } from "../filters/results";
import {
  categoryState,
  categorySummary,
  DISCOVERY_CATEGORIES,
  discoveryCategory,
} from "./categories";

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

describe("Discover categories", () => {
  it("uses only matching films for every overview cover and matches the results count", () => {
    for (const category of DISCOVERY_CATEGORIES) {
      const state = categoryState(category);
      const summary = categorySummary(catalogue, category, now);
      const results =
        category.kind === "events"
          ? eventResults(catalogue, state, now)
          : category.kind === "radar"
            ? radarResults(catalogue, radarIndex(catalogue, now), state, now)
            : filmResults(catalogue, state, now);
      expect(summary.count, category.id).toBe(results.length);
      if (summary.cover) {
        const ids =
          category.kind === "events"
            ? eventResults(catalogue, state, now).map((event) => event.filmId)
            : (results as Catalogue["films"]).map((film) => film.id);
        expect(ids, category.id).toContain(summary.cover.id);
      } else expect(results, category.id).toHaveLength(0);
    }
  });

  it.each(["events-score", "on-film", "classics"])(
    "keeps %s selected after resetting its filters",
    (id) => {
      const category = discoveryCategory(id)!;
      const fixed = { path: category.path, ...category.fixed };
      const store = createViewStore(categoryState(category), fixed);
      store.update({ filters: { venue: ["unavailable-cinema"] }, search: "no results" });
      store.update(clearFilters(store.getState().path));
      expect(store.getState()).toMatchObject({ ...fixed, search: "", filters: {} });
      const result =
        category.kind === "events"
          ? eventResults(catalogue, store.getState(), now)
          : category.kind === "radar"
            ? radarResults(catalogue, radarIndex(catalogue, now), store.getState(), now)
            : filmResults(catalogue, store.getState(), now);
      expect(result.length).toBe(categorySummary(catalogue, category, now).count);
    },
  );
});
