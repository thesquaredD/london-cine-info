# 03 — Watchlist filters and markers

**Approved design (18 December 2026):** board _03 · Watchlist markers_ on the [design
canvas](https://claude.ai/artifact/7s9AWLXM8yA9EofancXkjY). The marker is a small brass ribbon on the poster's top corner, in List and
Posters. An active My watchlist filter is an ordinary removable chip in the Films chip row,
with Clear all, as for Today.

Depends on plans 01 and 02. Read the [shared contract](README.md). Complete the Profile
See my watchlist action as part of this PR.

## Required result

See my watchlist opens Films home, clears search and other filters, selects My watchlist and
starts at the first result. Matching films carry a small accessible watchlist marker during
ordinary Films browsing. My watchlist remains visible in Filters before connection and leads
to sign-in or Letterboxd setup. There is no separate watchlist destination.

## Current code and important gaps

- `mobile/src/filters/results.ts` owns film/event/Radar results, result counts, facet counts and
  decade counts. It currently receives no account eligibility and hard-codes DEFAULT_DISPLAY.
- `mobile/src/films/{films-screen,film-row,poster-cell,chips,view-context,view-store}.ts*`
  implement the home/category stores, row/grid display and filter chips.
- `mobile/src/discovery/{events-screen,radar-screen}.tsx` and the shared film detail route
  must agree with the list's effective constraints.
- `packages/core/src/account.ts` exports `letterboxdSlug`. Match by valid Letterboxd slug
  only, never title, year or fuzzy search.
- `ViewState.watchlist` exists but `selectFilms`/`filterFilms` do not load or apply a user
  watchlist. Merely setting that boolean does not filter films.
- `shortcutItems` hides unconfigured personal shortcuts; adapt mobile behaviour without
  altering website behaviour. The current result cache ignores watchlist/display revisions.

## Implementation

1. Add a tested mobile eligibility adapter taking catalogue, scoped ViewState and plan 01's
   watchlist snapshot. Expose at least ready, needs-sign-in, needs-connection, needs-import,
   loading, failed-without-data and usable-stale states. An empty successfully imported list
   is valid data. An unavailable list must never silently turn a selected filter into All.
2. Map valid film Letterboxd URLs to slugs once per catalogue. With My watchlist active,
   restrict eligible film IDs before the shared core selectors/counts. Apply the same
   eligibility to event occurrences too: core `matchingEvents` has a fallback for events
   without a film in its supplied film array, which could otherwise let excluded events back
   in. Keep Radar's global scarcity/format qualification based on the full catalogue, then
   restrict eligible entries without recomputing global scarcity from the personal subset.
3. Thread that eligibility through visible results, Filters heading/footer count, opened
   facet counts, decades, empty recovery and detail membership. Keep date/venue/accessibility
   matching on the same screening. Retain the lazy-facet performance contract.
4. Extend count/cache identities to include the personal-data revision and scoped state;
   plan 05 also supplies a display revision where ordering matters. A new import must update
   results/counts even when catalogue and ViewState objects have not changed. Do not mutate
   the downloaded catalogue, bitsets or shared metadata to mark watched films.
5. Render a small marker in the shared film row and poster treatment, with an accessible
   watchlist label. Markers follow the reader's own list, regardless of whether an own-list
   or later Friends comparison filter is active. Refresh/switch-account updates them without
   leaking the previous reader's list. No new sort default or row tap behaviour is required.
6. Make My watchlist a mobile setup-aware action. Signed out → close Filters, open sign-in;
   signed in/unconnected → close Filters, open Account/Profile's Letterboxd section. Avoid
   nested sheets. Cancel returns cleanly. Selecting a configured shortcut toggles it while
   retaining other filters; missing setup stays a setup state rather than an empty search.
7. Add an explicit Films-home navigation command accessible outside a ViewScope. Reuse the
   existing `ViewStoresProvider` home store rather than creating another one. For See my
   watchlist: clear search, positive/excluded facets, years/decades, day/time ranges, director,
   independent/availability/runtime/personal comparison constraints; set own-watchlist on,
   My cinemas off, page 1, path `/`. Preserve sort/direction/explicit-sort, display and
   List/Posters. Navigate to `/films`, reset scroll and leave all Discover stores untouched.
8. Removing My watchlist's chip and Reset all restore the normal catalogue; they do not
   disconnect Letterboxd. Sign-out invalidates private matches/markers and shows setup for a
   still-selected private filter until it is cleared. Provide explicit recovery for zero
   current screenings, stale results and unavailable imports; don't conflate these states.

## Tests and device acceptance

Test exact slug matching, invalid/missing URLs, imported-empty vs unavailable, stale usable
data, username/account changes and import completion without a ViewState change. Assert list,
facet, decade, Events and Radar counts agree under a combination of date, venue, exclusions
and personal eligibility. Test the Events missing-film fallback and Radar global-count rule.

Test the navigation command with a populated search, cinema/date/year exclusions and an
independently filtered Discover category: only Films home resets, own-watchlist is selected,
sort/display/view mode survive. Test shortcut toggles versus navigation reset separately.
Prepare that command so plan 06 can supply a comparison predicate without duplicating reset
logic; do not implement Friends early in this PR.

Android before/after: ordinary rows/grid with markers, configured Filters, sign-in/setup
handoff, own-watchlist results, zero matches, import error/stale state and restored normal
results. Verify keyboard/Back/focus restoration and 1.6× text. Exercise actual local import
snapshots through plan 01's harness. Run the [shared checks](README.md#required-verification-for-every-implementation-pr).
Public fragment `mobile-watchlist-filters`, gated by `mobile-app`.
