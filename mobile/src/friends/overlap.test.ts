import { describe, expect, it } from "vitest";
import type { Film } from "@readograph/core/data";
import type { WatchlistAccess } from "../watchlist/eligibility";
import { importDate, listFilmIds, sharedFilmIds, sharedLabel } from "./overlap";

const film = (id: string, slug: string | null, showing = true) =>
  ({
    id,
    ra: { lb: slug ? { url: `https://letterboxd.com/film/${slug}/` } : undefined },
    sc: showing ? [{}] : [],
  }) as unknown as Film;
const FILMS = [
  film("1", "harakiri"),
  film("2", "persona"),
  film("3", "come-and-see", false),
  film("4", null),
];
const ready = (ids: string[]): WatchlistAccess => ({
  status: "ready",
  films: new Set(ids),
  count: ids.length,
  showing: ids.length,
  imported: ids.length,
});

describe("friend overlap", () => {
  it("matches slugs to catalogue films (screenings are Films' own filter)", () => {
    const slugs = new Set(["harakiri", "come-and-see", "x"]);
    expect([...listFilmIds(FILMS, slugs)]).toEqual(["1", "3"]);
    expect(listFilmIds(FILMS, slugs)).toBe(listFilmIds(FILMS, slugs));
  });
  it("finds films on both lists", () => {
    const shared = sharedFilmIds(FILMS, ready(["1", "2", "3"]), {
      status: "ready",
      slugs: new Set(["harakiri", "come-and-see"]),
      fetchedAt: 1,
      stale: false,
    });
    expect(shared && [...shared]).toEqual(["1", "3"]);
  });
  it("is unavailable, never zero, while either list is unavailable", () => {
    const list = {
      status: "ready",
      slugs: new Set(["harakiri"]),
      fetchedAt: 1,
      stale: false,
    } as const;
    expect(sharedFilmIds(FILMS, { status: "needsConnection" }, list)).toBeNull();
    expect(sharedFilmIds(FILMS, ready(["1"]), { status: "loading" })).toBeNull();
    expect(sharedFilmIds(FILMS, ready(["1"]), { status: "failed", message: "x" })).toBeNull();
    expect(sharedFilmIds(FILMS, ready(["1"]), undefined)).toBeNull();
  });
  it("an imported empty list gives a real zero", () => {
    expect(
      sharedFilmIds(FILMS, ready(["1"]), {
        status: "ready",
        slugs: new Set(),
        fetchedAt: 1,
        stale: false,
      })?.size,
    ).toBe(0);
  });
  it("labels", () => {
    expect(sharedLabel(1)).toBe("1 film you both want to see");
    expect(sharedLabel(14)).toBe("14 films you both want to see");
    expect(importDate(Date.UTC(2026, 11, 18, 12) / 1000, new Date(Date.UTC(2026, 11, 19)))).toBe(
      "18 December",
    );
  });
});
