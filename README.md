# Readograph

London cinema listings at [readograph.com](https://readograph.com), powered by Clusterflick, using Vite,
TypeScript and Preact. [PLAN.md](PLAN.md) records the implementation and source limits.

Requires Node 24 or later.

```sh
npm ci
npm run build-data -- --fixture
npm run dev
```

The fixture build is deterministic and needs no network access. To use the live
feed instead:

```sh
npm run build-data
npm run build
```

`GH_TOKEN` is optional locally and increases the GitHub API rate limit. The script
uses the latest public releases of `clusterflick/data-combined` and
`clusterflick/data-matched`. Downloads are cached in `.cache/clusterflick`; an
asset's release tag, ID, modification time and size determine cache reuse.
`--now <ISO timestamp>` can fix the time for investigation or replay.

Verification:

```sh
npm run build-data -- --fixture
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run e2e
```

## Phone apps

The iPhone and Android app lives in `mobile/` (Expo, an npm workspace) and shares its
catalogue, filter and sharing logic with the website through `packages/core`. It reads
`/catalogue.json` from the website, so its listings update with every website deploy and need
no app update. It is not released yet. Setup, the loading rules and the device checks:
[docs/mobile.md](docs/mobile.md).

## Data output

Generated files are excluded from git:

- `public/data/films.<hash>.json`: film metadata, ratings, facet bitsets and compact
  screening tuples. Each tuple keeps day, local minute, venue, format, accessibility
  availability and event status together, so filters can match a single screening.
  The seventh field is the event flag; the tenth contains occurrence event groups.
- `public/data/meta.<hash>.json`: venues, boroughs, memberships, facet dictionaries
  and counts, build time, upstream release tags and diagnostics. Facet counts refer
  to distinct films, not the number of screenings.
- `public/data/showtimes.<hash>/<movieId>.json`: showtimes grouped by London date,
  with booking URLs, format and accessibility flags, plus actor/overview details.
  UTC timestamps remain available even when DST repeats a local hour.
- `public/data/events.<hash>.json`: a chronological occurrence index with London dates,
  occasion labels, event groups, booking links, sold-out status and film references.
  Events loads this index with the catalogue; film details remain lazy.
- `src/generated/manifest.json`: URLs of the current film, metadata, event and showtime
  assets. The UI imports this manifest at build time; generate data before typechecking.

The shared contract is in `packages/core/src/data.ts` (schema version 2). Rebuild data before
building the UI: version 1 assets lack the event index. The repository’s existing
`build-data` producer generates it for both fixtures and live releases; the Deploy
workflow already runs this producer before Vite, so no external producer or separate
deployment migration is required.

Film facet bitsets are base64, least significant bit first; option order comes from `meta.facets`. Screening
format/accessibility masks use those same dictionaries. Formats without upstream
metadata are marked `standard` (unspecified), rather than inferred as digital/2D.

Validation and reference checks complete before publication. Output is staged and
replaces the previous generated set only on success. Every data URL is versioned,
so Cloudflare can cache it as immutable. A failed Actions build does not deploy.

Known source limits:

- `releaseDate` is TMDB's original release date, not a verified UK release date.
  New/classic/upcoming flags use that date; the UI describes this limitation.
  Films with a future year but no date appear under Calendar's date-unknown group.
- Invalid booking URLs fall back to the validated showing-details URL and carry
  `bookingFallback: true`. The UI labels those links as screening details. The affected movie/showing IDs are in diagnostics.
- Membership mapping is venue eligibility, not a guarantee of coverage for a
  specific format or special event.

## Sources and licences

Screenings and movie metadata come from Clusterflick's public combined release;
ratings come from its matched release. These build artifacts have no explicit
licence and are used under the personal, non-commercial posture recorded in the
plan. Per-venue transformed data is the documented CC BY 4.0 fallback, not a source
currently used by this pipeline. The public UI's attribution must reflect that
distinction. Rating URLs retain links to their original providers.

Borough boundaries and their OGL attribution are documented in
[`src/data/README.md`](src/data/README.md). The synthetic fixture has no upstream
movie descriptions or rating data.

`public/tmdb-logo.svg` is TMDB's approved blue/green long logo, downloaded from
its [branding page](https://www.themoviedb.org/about/logos-attribution). About
includes the required non-endorsement notice; the logo retains its original colours.

## Deployment

CI runs typecheck, lint, tests and a fixture-backed build for pull requests and
`main`. The production workflow repeats checks, builds live data, then uses
Wrangler Direct Upload. It runs on pushes to `main`, manually, and at 06:45 and
11:45 UTC daily. `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are repository
secrets. After uploading, the workflow verifies production serves the built revision and its
changelog, and keeps a deployment receipt — see [docs/changelog.md](docs/changelog.md). Every PR
adds a changelog fragment (`AGENTS.md`). Local preview deployments use:

```sh
npx wrangler pages deploy dist --project-name london-cine-info --branch codex-core-ui
```

## Core UI

The table sorts all seven columns, shows 200 films per page, and loads a film's
showtimes only when expanded. Search matches titles, original titles and directors;
original language and director filters are encoded in the URL. Only one film opens
at a time. Screening groups use London dates and include format, accessibility,
sold-out and booking-detail badges.

Filters sit above the table: Search, When, Cinema, Genre, Year and More filters on desktop.
Below 800px, Search fills a row and When, Cinema and Filters open a full-width bottom
sheet. The table shows Title and Director at phone widths; expanding a film reveals
its ratings and year. Desktop retains all seven separately sortable columns. The theme follows the system with an override
for this visit. Guest favourite cinemas use browser local storage; signed-in accounts use a necessary session cookie and synchronise cinema favourites through D1. Theme and Display settings last for this visit.

All page links currently select their dataset flags. Retrospectives are grouped alphabetically by director, with sorting inside each
group and continued headings across page boundaries. Co-directed films appear in
each qualifying director’s group. Calendar groups release dates earliest first,
with unknown dates last; column sorts apply inside each group and headings repeat
across page boundaries. Events shows a London-date agenda of qualifying special occurrences, with immediate
booking and calendar actions and film details on demand. Event-type, date and cinema
filters match the same occurrence; totals and picker counts describe events. Formats
alone and unrelated venue activities do not qualify. Radar separates Limited opportunity,
On film (35mm / 70mm) and IMAX; section headers show matching film counts and preserve
collapsed sections locally. Each expanded section retains its complete paginated list.

Display offers Title & original, Title only and Original title (falling back to
the title when missing). Title sorting follows the displayed title. Rating columns
can be dragged or moved with accessible arrow buttons; expanded ratings follow
the same order. These choices survive navigation and reset on reload.
Browser tests use the synthetic fixture, at
1200px and 390px, covering pagination, sort, filters, navigation, lazy loading,
retries, filter sheet keyboard behavior, theme and overflow.

## Filters

All filters are available in More filters (Filters on mobile). Each picker supports multiple choices;
cinemas are grouped by borough and boroughs by inner/outer London. Long lists can
be searched. Day offers Today, Tomorrow, This weekend, Next 7 days, Later and exact
dates. Time offers bands and a custom start-time range, including overnight ranges.
A separate checkbox hides sold-out screenings.

Selections match **any** value within a filter and **all** selected filters together.
Screening filters must match the same screening: a film cannot borrow a day from
one cinema and an accessibility flag from another. The expanded programme applies
the same selections. Counts show distinct films matching the other filters, ignoring
choices within the picker being counted; zero-result options remain available so they can also be excluded. Chips above the table remove individual choices; Clear all resets
the complete selection, including custom sorting. The chip row appears only when
there is something to clear and reserves no empty space after reset.
Query parameters preserve filters in shared links.

In the filter sheet, a sticky Show results button closes the sheet. Cinema and When
shortcuts open directly to their category. Escape closes choosers and sheets without
clearing search text, and sheets return focus to their trigger. A currently expanded film stays
open when changing filters if it still matches. No preference is persisted.

Filter options toggle selected/unselected with a click or Space. The explicit
Exclude options toggle switches new choices to exclusions; clicking an existing
selection or exclusion clears it.
Excluded options show a minus checkbox and NOT label; chips use the same label.
Positive choices still match any value; every excluded value is rejected. Screening
exclusions apply to individual screenings, so a film can remain when it has another
matching screening. Exclusions are shared using repeated `not_<filter>` parameters.
Today and Tomorrow buttons above the table replace day selections/exclusions and
keep all other filters; clicking the active shortcut clears the day filter.

Picker Clear buttons remain in place and are disabled when empty. Summaries keep
a single line and counts have reserved space, and helper text does
not appear/disappear on selection. Active chips use a reserved horizontal strip
that can scroll, keeping the table toolbar height stable. The geometry regression
checks every picker through select/deselect at desktop and phone widths,
including long cinema labels and overnight time ranges.

Desktop dropdown lists retain their height when a search has few or no matches.
Filter sheets use a single scrolling surface, so long option lists do not require
nested scrolling.

Page navigation stays in a desktop sidebar and a separate Pages drawer on phones. Film filters remain in the results toolbar and mobile filter sheet.

For local development with accounts, run `npm run dev:accounts` after a build and local
migrations, then start Vite with `ACCOUNTS_API_URL=http://localhost:4174 npm run dev`.

Accounts, friends and Letterboxd watchlists: see [ACCOUNT_SETUP.md](ACCOUNT_SETUP.md) for platform setup, verification and activation. Friends live on `/friends`, with public watchlist comparison above saved friends and waiting requests.

## Dates, favourite cinemas and Radar

The When picker offers a keyboard-accessible month calendar for separate dates,
with explicit exclusions. Arrow keys move by day/week, Home/End move within the
week, and Page Up/Down change month. Faded dates have no matching listed screenings;
listing coverage can be incomplete. All relative dates use London time. This week
means today through six days from today; Next week means the seven days after
that (days seven through thirteen). Next 7 days remains a rolling window in the picker.

Quick filters include Today, Tomorrow, Tonight, This weekend, This week, Next week,
My watchlist, My cinemas and Under 2 hours. Tonight uses today from 18:00, excluding
starts that have passed; leaving it clears its supplied time range. The runtime
limit is strictly below 120 minutes and excludes unknown runtimes. Empty searches
can offer adjustments with the resulting distinct-film count, keeping unrelated
choices intact.

Manage my cinemas uses a searchable chooser grouped by borough. Guest choices
stay in this browser. On sign-in, guest choices merge into the account once per
browser/account; subsequent account removals remain removed. Signed-in choices
sync across devices; concurrent saves require reloading rather than overwriting
another device's edit. Guest and account choices stay separate on sign-out. Shared
My cinemas links contain concrete venue IDs. Cinema setup does not itself apply a
results filter unless My cinemas is already active. Manage my cinemas is part of
Account. An unconfigured My cinemas filter shows Set up my cinemas; it never
falls back to all cinemas. Account deletion cascades through cinema preferences and merge receipts.

`/radar` has Limited opportunity (one to three distinct future screenings across
all covered cinemas) and Special formats (explicit 35mm, 70mm, IMAX or IMAX 70mm).
Global counts include sold-out screenings and remain independent of local filters.
Special-format filters and expanded programmes match the same qualifying screening.
Generic IMAX metadata does not distinguish digital versus film. Counts describe
this snapshot, with freshness and listing-horizon context; they do not promise a
last chance. Time-sensitive results update every 15 seconds and on returning to
the page, including across London midnight.

Migration `0005_cinema_favourites.sql` is applied automatically by the production
deploy workflow. Apply it to the isolated preview database before account testing
on a hosted preview. The film tuple includes a compact UTC offset relative to
`meta.screeningEpoch`, plus an optional index into `meta.screens`, preserving exact
starts and repeated DST hours without fetching every show's detail file.

Replay the fixture-based recorded verification from the feature checkout:

```sh
npm run build-data -- --fixture
npm run build
npm run e2e -- tests/e2e/discovery.spec.ts --workers=2
npm run e2e:accounts -- tests/auth/cinemas.spec.ts
```

`tests/e2e/discovery.spec.ts` records desktop/390px calendar, quick-filter,
empty-result, guest-favourite, Radar and midnight-expiry flows. It saves screenshots
under `~/.Codex/london-cine-info/discovery/verification/` locally (ignored browser
output on CI). `tests/auth/cinemas.spec.ts` records real local Functions/D1 account
sync and failure recovery without sending email or scraping Letterboxd. Interactive
production verification remains pending, respecting PLAN §11.5.

On phones, quick filters are collapsed into one button opening a bottom sheet.
Selected dates invert their colours; excluded dates use strikethrough rather than
a minus before the day number. The existing `/calendar` page is labelled Release
calendar to distinguish it from the new personal calendar.

Each expanded screening has **Add to calendar**. Anyone can download that
screening as `.ics`. Signed-in users can save screenings to `/my-calendar`, remove
them, and export an individual screening or the whole saved list. Saved details
are snapshots; exports do not subscribe to changes or book tickets. Start times
are exact UTC instants displayed in London time; ends are runtime estimates and
are omitted when runtime is unknown. Migration `0006_saved_screenings.sql` stores
account-specific plans and removes them with account deletion. Deploy applies it
automatically; an isolated preview needs its pending migrations first.

Replay calendar account verification with
`npm run e2e:accounts -- tests/auth/calendar.spec.ts` after the fixture build.
The code/flow UX review and remaining decisions are in [docs/UX_REVIEW.md](docs/UX_REVIEW.md).

Account preferences live on the **Account** page (`/account`), with separate
Profile and Emails forms. Sign in and Sign out sit at the bottom of the sidebar,
above About & sources. Display preferences live
on the **Settings** page (`/settings`), with a film-row preview.
The Privacy page documents the site’s data practices and includes a browser analytics switch.
The cinema chooser keeps selected cinemas at the top with individual remove
buttons, independent of its search, and aligns native checkboxes with their labels.

Phone bottom sheets, the sidebar and expanded films have short CSS entrance
animations (110–140 ms). Only transform/opacity animate; movie contents fade
without position or size interpolation. Closing and navigation are immediate,
and reduced-motion preferences disable animations.

Year filters use the film's original release year. Select multiple decades, expand
a decade to choose individual years, or combine decades with years elsewhere. A
partial decade has a mixed checkbox; selecting it fills the decade. Removing one
year from a selected decade retains the other nine. Complete selections are
compacted into decade values in shared URLs (`decade=1990&year=2001`). Films with
unknown years remain when Year is unrestricted. A single Year chip opens the
picker for editing or clears the selection. Expansion changes only the picker,
and counts reflect the other filters while ignoring the current Year choices.

On phones, Sort opens a compact sheet for title, director, year, runtime and the
four rating sources, with ascending/descending order. A chosen year, runtime or
rating replaces Director beside Title; filters alone never change the columns.
Sorting by Title keeps Director. Reset sort restores the page's default order
and Director column. An explicitly chosen default rating is retained in the URL
so its mobile column survives sharing and reload. Unknown runtimes sort last.
Desktop columns stay unchanged. Events keeps its chronological agenda; Release
calendar sorts films within each date group.

## Independent cinemas

Independent cinemas is an additional screening filter (`?independent=1`): it intersects with
date, cinema, membership and other choices on the same showing. `packages/core/src/data/independent-cinemas.ts`
keeps reviewed venue IDs and source links, including independent commercial and charitable
cinemas. Unknown venues are excluded, not inferred independent from missing chain metadata. This
is a maintained selection, not a complete ownership register; review and add venue IDs with a
source when coverage changes. It does not alter My cinemas or saved preferences.

## Film and screening links

Share film copies a clean `/film/<id>/<title>/` link, independent of the sender’s filters,
watchlists and page. The film ID is the identity; the title slug is descriptive. Any slug, or
none, opens the film, and the address is then rewritten to the current title’s slug. Old
`?film=` links still open the film.

- **Link previews.** Each build emits a small HTML page per film (`scripts/lib/film-pages.ts`)
  with its programme, title, description, canonical URL and `og:url` (on `SITE_URL`, default the
  production host in `packages/core/src/analytics.ts`) and, for an absolute https poster, `og:image`
  with alt text. Portrait posters use the small `summary` card. Films that have left the
  catalogue get a scoped 404 page; the app explains “This film is no longer listed” when it
  loads. Older title slugs for a known film still recover in the app. `/film/*` is
  served `no-cache`; `npm run deployment:verify` checks one film page’s `og:title`.
- **File count.** Film pages count towards Pages’ 20,000-file limit with the showtime files;
  `scripts/lib/output.ts` refuses a dataset that would exceed it.
- **Catalogue page.** A named link opens the catalogue page that holds the film.
- **Screenings.** Every screening, including Events, has a Share icon after its other actions.
  The `screening` value reads `<venue>~<UTC start, 20261025T0130Z>~<screen>`, independent of
  booking URLs and row position. The link opens the programme page holding that screening,
  labelled, tinted and focused. If the screen changed, the same cinema and start still match
  when unique; a showing moved by up to an hour on the same day matches when unique, labelled
  “time changed”. A screening that has gone, or that filters hide, gets a notice instead.
- **Clipboard.** When copying is refused, the link appears selected in a field across the
  screening (or film) with Done; a later copy that works clears it.

Verification: `npm run e2e -- tests/e2e/film-sharing.spec.ts`. That spec also checks, from
320 to 1280px, that screening rows are no taller than the same page with Share removed;
`screening-layout.spec.ts` checks the venue keeps at least half the row.

## Search and AI discovery

The production build emits readable HTML for the public catalogue sections, film programmes
and About & sources. These pages use the same dataset, category rules and prose styles as
the app. Film pages include exact screening times, venue names, booking links and the
programme's update time. Everyone receives the same HTML; the interactive app replaces it
when JavaScript starts. Account features still require JavaScript.

- `/sitemap.xml` lists the public catalogue sections, About and every current film. Its
  timestamps come from the programme snapshot, not an invented publication date. Filter,
  screening-share and account URLs are excluded.
- `/robots.txt` points to the sitemap and allows public crawling, including the assets
  needed to render pages; `/api/` is excluded. Personal/account pages use `noindex, follow`
  in their HTML so crawlers can read the directive. This is not access control.
- Titles, descriptions, canonical URLs and social previews share one definition between
  generated HTML and in-app navigation. Query variants canonicalize to their base page;
  named film pages retain their film canonical. `SITE_URL` sets the origin for both builds
  and the client, defaulting to `https://london-cine.info`.
- JSON-LD identifies the website, page and film, with supplied directors, runtime and
  original release date where known. It does not invent reviews, ticket prices or live
  availability. About reuses the app component with upstream releases and source limits.

No `llms.txt` or special AI-only content is required. These changes make existing content
accessible; they do not guarantee indexing, rankings or citations. After deployment, submit
the sitemap in Google Search Console and Bing Webmaster Tools and inspect representative
URLs. Check hosting-level bot controls separately if a crawler cannot reach the site.

Verification: `npm test -- scripts/lib/seo.test.ts`, `npm run build` and
`npm run e2e -- tests/e2e/seo.spec.ts tests/e2e/film-sharing.spec.ts`. Browser verification
requires the handoff described in PLAN §11.5. Unknown/expired film URLs use a scoped
`film/404.html` with `noindex` on Cloudflare Pages. This keeps the app bootable for known
films with older or mistyped slugs, without changing the root SPA fallback. Vite preview
does not emulate Pages' scoped 404 routing; verify the response status with Pages locally.
Every build checks the emitted HTML, sitemap, structured data and hosting file limits.
Deployment verification also checks the served robots file, sitemap and film programme.
