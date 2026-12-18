import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { letterboxdSlug } from "@readograph/core/account";
import type { ViewState } from "@readograph/core/catalogue";
import type { Catalogue } from "@readograph/core/catalogue-loader";
import type { Film, SourceRelease } from "@readograph/core/data";
import { eventFacetCounts } from "@readograph/core/event-view";
import { buildEventIndex } from "@readograph/core/events";
import { buildDataset } from "../../../scripts/lib/transform";
import { loadBoroughs } from "../../../scripts/lib/boroughs";
import { mobileShortcuts } from "../cinemas/my-cinemas";
import { createViewStore, initialView } from "../films/view-store";
import {
  decadeCounts,
  eventResults,
  filmResults,
  optionCounts,
  radarIndex,
  radarResults,
  resultCount,
} from "../filters/results";
import { applySeeMyWatchlist } from "./command";
import {
  currentSnapshot,
  filmSlugIndex,
  filmsHomeReset,
  NO_PERSONAL,
  usable,
  watchlistAccess,
  watchlistFilter,
  watchlistSetup,
  watchlistShortcut,
  type Personal,
  type WatchlistAccess,
} from "./eligibility";
import type { WatchlistSnapshot, WatchlistState } from "./store";

const now = new Date("2026-10-03T09:00:00Z");
let catalogue: Catalogue;
let linked: Film[];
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
  linked = catalogue.films.filter((film) => letterboxdSlug(film.ra.lb?.url) && film.sc.length);
});

const slugOf = (film: Film) => letterboxdSlug(film.ra.lb?.url)!;
const ready = (slugs: string[], extra: Partial<WatchlistSnapshot> = {}): WatchlistSnapshot =>
  ({
    status: "ready",
    username: "reader",
    slugs: new Set(slugs),
    fetchedAt: 1_700_000_000,
    count: slugs.length,
    updating: false,
    stale: false,
    ...extra,
  }) as WatchlistSnapshot;
const personal = (access: WatchlistAccess): Personal => ({ watchlist: access });
const on = (state: Partial<ViewState> = {}): ViewState => ({
  ...initialView("/"),
  ...state,
  watchlist: true,
});

function film(id: string, url: string | undefined): Film {
  return { id, ti: id, ra: { lb: url ? { url } : undefined }, sc: [1] } as unknown as Film;
}

describe("matching films to the imported list", () => {
  it("matches exact Letterboxd slugs only, never titles, other hosts or broken URLs", () => {
    const films = [
      film("a", "https://letterboxd.com/film/persona/"),
      film("b", "https://www.letterboxd.com/film/persona"),
      film("c", "https://letterboxd.com/film/persona-1966/"),
      film("d", "https://boxd.it/persona"),
      film("e", "not a url"),
      film("f", undefined),
      film("persona", "https://letterboxd.com/film/something-else/"),
    ];
    expect(filmSlugIndex(films).get("persona")).toEqual(["a", "b"]);
    const access = watchlistAccess(films, ready(["persona"]));
    expect(usable(access) && [...access.films]).toEqual(["a", "b"]);
  });

  it("keeps an empty import usable but never treats a missing list as data", () => {
    const empty = watchlistAccess(catalogue.films, ready([]));
    expect(empty.status).toBe("ready");
    expect(usable(empty) && empty.films.size).toBe(0);
    expect(filmResults(catalogue, on(), now, personal(empty))).toEqual([]);
    const missing: [WatchlistSnapshot, WatchlistAccess["status"]][] = [
      [{ status: "signedOut" }, "needsSignIn"],
      [{ status: "loading" }, "loading"],
      [{ status: "disconnected" }, "needsConnection"],
      [{ status: "notImported", username: "reader", updating: true }, "needsImport"],
      [{ status: "error", username: "reader", message: "Failed." }, "failed"],
    ];
    for (const [snapshot, status] of missing) {
      const access = watchlistAccess(catalogue.films, snapshot);
      expect(access.status).toBe(status);
      const p = personal(access);
      expect(watchlistFilter(on(), p)).toBe("unavailable");
      // A selected filter that cannot work shows nothing, never every film.
      expect(filmResults(catalogue, on(), now, p)).toEqual([]);
      expect(eventResults(catalogue, on(), now, p)).toEqual([]);
      expect(radarResults(catalogue, radarIndex(catalogue, now), on(), now, p)).toEqual([]);
      expect(optionCounts("films", catalogue, on(), now, "venue", p).size).toBe(0);
      expect(decadeCounts("films", catalogue, on(), now, p).every((d) => d.count === 0)).toBe(true);
      // With the filter off, nothing personal applies.
      expect(filmResults(catalogue, initialView("/"), now, p).length).toBe(
        filmResults(catalogue, initialView("/"), now).length,
      );
    }
  });

  it("uses the last good list while an import runs or the server marks it stale", () => {
    const slugs = linked.slice(0, 3).map(slugOf);
    for (const extra of [{ updating: true }, { stale: true }]) {
      const access = watchlistAccess(catalogue.films, ready(slugs, extra));
      expect(access.status).toBe("stale");
      expect(usable(access)).toBe(true);
      expect(filmResults(catalogue, on(), now, personal(access)).length).toBeGreaterThan(0);
    }
  });

  it("recounts after an import or a username change without a ViewState change", () => {
    const state = on();
    const first = personal(watchlistAccess(catalogue.films, ready([slugOf(linked[0]!)])));
    const second = personal(
      watchlistAccess(
        catalogue.films,
        ready(linked.slice(0, 4).map(slugOf), { username: "someone-else" }),
      ),
    );
    const one = filmResults(catalogue, state, now, first).length;
    expect(resultCount("films", catalogue, state, now, first)).toBe(one);
    const four = resultCount("films", catalogue, state, now, second);
    expect(four).toBeGreaterThan(one);
    expect(four).toBe(filmResults(catalogue, state, now, second).length);
    // Signing out drops the previous reader's matches at once.
    const signedOut = personal(watchlistAccess(catalogue.films, { status: "signedOut" }));
    expect(resultCount("films", catalogue, state, now, signedOut)).toBe(0);
  });
});

describe("the session's current identity", () => {
  const held: WatchlistState = {
    phase: "completed",
    userId: "one",
    authGeneration: 1,
    username: "reader",
    sync: null,
    stale: false,
    list: { key: "reader", slugs: ["persona"], fetchedAt: 1, count: 1 },
    busy: "",
    checking: false,
    error: "",
    dispatchFailed: false,
    retryAt: null,
  };
  it("never uses a list the store still holds for a previous identity", () => {
    expect(currentSnapshot(held, { userId: "one", authGeneration: 1 }).status).toBe("ready");
    // Sign-out, before the provider's effect has reset the store.
    expect(currentSnapshot(held, { userId: null, authGeneration: 2 })).toEqual({
      status: "signedOut",
    });
    // Another account, or the same account signed in again.
    expect(currentSnapshot(held, { userId: "two", authGeneration: 2 })).toEqual({
      status: "loading",
    });
    expect(currentSnapshot(held, { userId: "one", authGeneration: 2 })).toEqual({
      status: "loading",
    });
    const access = watchlistAccess(
      [film("p", "https://letterboxd.com/film/persona/")],
      currentSnapshot(held, { userId: "two", authGeneration: 2 }),
    );
    expect(usable(access)).toBe(false);
  });
});

describe("one eligibility for the list, its counts, Events and Radar", () => {
  it("agrees under date, venue, exclusion and watchlist constraints together", () => {
    const access = watchlistAccess(catalogue.films, ready(linked.map(slugOf)));
    const p = personal(access);
    const ids = usable(access) ? access.films : new Set<string>();
    const all = filmResults(catalogue, on(), now, p);
    expect(all.length).toBeGreaterThan(1);
    expect(all.every((item) => ids.has(item.id))).toBe(true);
    // A combination: the first day, excluding one genre, at one venue.
    const day = [...optionCounts("films", catalogue, on(), now, "day", p)].find(
      ([id, count]) => /^\d{4}-/.test(id) && count > 1,
    )![0];
    // A genre some eligible films lack, so the exclusion removes some but not all of them.
    const genre = all
      .flatMap((item) => item.ge)
      .find((id) => all.some((item) => !item.ge.includes(id)));
    const base = on({
      filters: { day: [day] },
      excluded: genre ? { genre: [genre] } : {},
    });
    const venues = optionCounts("films", catalogue, base, now, "venue", p);
    expect(venues.size).toBeGreaterThan(0);
    for (const [venue, count] of venues) {
      const withVenue = { ...base, filters: { ...base.filters, venue: [venue] } };
      expect(filmResults(catalogue, withVenue, now, p).length).toBe(count);
    }
    // Decades count the same films the list shows.
    const listed = filmResults(catalogue, base, now, p);
    const decadeTotal = decadeCounts("films", catalogue, base, now, p).reduce(
      (sum, item) => sum + item.count,
      0,
    );
    expect(decadeTotal).toBe(listed.filter((item) => item.ye).length);
    // Events: only eligible films, and their venue counts match the list.
    const events = eventResults(catalogue, base, now, p);
    expect(events.every((event) => ids.has(event.filmId))).toBe(true);
    const eventVenues = optionCounts("events", catalogue, base, now, "venue", p);
    for (const [venue, count] of eventVenues) {
      const withVenue = { ...base, filters: { ...base.filters, venue: [venue] } };
      expect(eventResults(catalogue, withVenue, now, p).length).toBe(count);
    }
  });

  it("keeps events of films outside the supplied films out (core's missing-film fallback)", () => {
    const access = watchlistAccess(catalogue.films, ready(linked.map(slugOf)));
    const orphan = { ...catalogue.events[0]!, id: "orphan", filmId: "not-in-catalogue" };
    const withOrphan = { ...catalogue, events: [...catalogue.events, orphan] };
    // Without the watchlist the website's fallback lists it.
    expect(
      eventResults(withOrphan, initialView("/events"), now).some((event) => event.id === "orphan"),
    ).toBe(true);
    const state = { ...initialView("/events"), watchlist: true };
    expect(
      eventResults(withOrphan, state, now, personal(access)).some((e) => e.id === "orphan"),
    ).toBe(false);
    // Core's counts would list it if handed the unrestricted events with the restricted films
    // and the flag off; the adapter never does that.
    const counts = optionCounts("events", withOrphan, state, now, "venue", personal(access));
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    const direct = eventFacetCounts(
      withOrphan.events.filter((event) => usable(access) && access.films.has(event.filmId)),
      withOrphan.films,
      withOrphan.meta,
      state,
      now,
      ["venue"],
    ).venue;
    expect(total).toBe([...direct.values()].reduce((sum, count) => sum + count, 0));
  });

  it("restricts Radar after qualifying films against the whole catalogue", () => {
    const entries = radarIndex(catalogue, now);
    const state = { ...initialView("/radar"), radarSection: "limited" as const };
    const everything = radarResults(catalogue, entries, state, now);
    expect(everything.length).toBeGreaterThan(0);
    const pick = everything.slice(0, 2);
    const access = watchlistAccess(
      catalogue.films,
      ready(pick.map((item) => letterboxdSlug(item.ra.lb?.url)).filter(Boolean) as string[]),
    );
    const ids = usable(access) ? access.films : new Set<string>();
    const mine = radarResults(catalogue, entries, { ...state, watchlist: true }, now, {
      watchlist: access,
    });
    expect(mine.map((item) => item.id)).toEqual(
      everything.filter((item) => ids.has(item.id)).map((item) => item.id),
    );
  });
});

describe("the MY WATCHLIST quick filter", () => {
  const items = () =>
    mobileShortcuts([{ id: "nearby", label: "Near me", group: "personal" }], false);
  const readyAccess = (): WatchlistAccess => watchlistAccess(catalogue.films, ready(["persona"]));

  it("stays visible before setup and hands off instead of selecting", () => {
    const signedOut = watchlistShortcut(items(), initialView("/"), { status: "needsSignIn" });
    expect(signedOut.map((item) => item.id)).toEqual(["watchlist", "cinemas", "nearby"]);
    expect(signedOut[0]!.changes).toBeUndefined();
    expect(watchlistSetup({ status: "needsSignIn" })).toBe("sign-in");
    expect(watchlistSetup({ status: "needsConnection" })).toBe("profile");
    expect(watchlistSetup({ status: "failed", message: "x" })).toBe("profile");
    expect(watchlistSetup({ status: "loading" })).toBeNull();
    const loading = watchlistShortcut(items(), initialView("/"), { status: "loading" });
    expect(loading[0]!.disabled).toBe(true);
  });

  it("toggles only itself when usable, and always turns off when on", () => {
    const state = { ...initialView("/"), search: "kurosawa", filters: { day: ["today"] } };
    const item = watchlistShortcut(items(), state, readyAccess())[0]!;
    expect(item.changes).toEqual({ watchlist: true, page: 1 });
    const off = watchlistShortcut(
      items(),
      { ...state, watchlist: true },
      {
        status: "needsSignIn",
      },
    )[0]!;
    expect(off.active).toBe(true);
    expect(off.changes).toEqual({ watchlist: false, page: 1 });
    const store = createViewStore(state);
    store.update(item.changes!);
    expect(store.getState()).toMatchObject({
      watchlist: true,
      search: "kurosawa",
      filters: { day: ["today"] },
    });
  });
});

describe("See my watchlist", () => {
  it("resets Films home only, keeping sort and starting at the first result", () => {
    const films = createViewStore(initialView("/"));
    films.update({
      search: "bergman",
      filters: { venue: ["rio"], day: ["today"] },
      excluded: { genre: ["horror"] },
      years: [1966],
      decades: [1950],
      from: "18:00",
      to: "22:00",
      director: "someone",
      independent: true,
      available: true,
      short: true,
      myCinemas: true,
      page: 3,
    });
    films.sortBy("year");
    const sorted = films.getState();
    const category = createViewStore(initialView("/new"));
    category.update({ search: "varda", filters: { venue: ["bfi"] } });
    const categoryBefore = category.getState();
    const scrolled = vi.fn();
    films.onReset(scrolled);

    applySeeMyWatchlist(films);
    const after = films.getState();
    expect(after).toMatchObject({
      path: "/",
      search: "",
      filters: {},
      excluded: {},
      years: [],
      decades: [],
      from: "",
      to: "",
      director: "",
      independent: false,
      available: false,
      short: false,
      myCinemas: false,
      tonight: false,
      watchlist: true,
      page: 1,
      sort: sorted.sort,
      direction: sorted.direction,
      sortExplicit: sorted.sortExplicit,
    });
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(category.getState()).toBe(categoryBefore);
  });

  it("lets a later comparison select its own constraint through the same reset", () => {
    const state = { ...initialView("/"), search: "x", watchlist: true };
    expect(filmsHomeReset(state, {})).toMatchObject({ search: "", watchlist: false });
    expect(NO_PERSONAL.watchlist.status).toBe("needsSignIn");
  });
});
