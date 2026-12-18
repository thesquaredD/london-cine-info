# Remaining phone-app implementation plans

Requirements agreed on 18 December 2026. Prepared against `origin/main` at `3401ef8`, after
the auditorium-label and account/session PRs (#86 and #87). These are execution plans, not
completed features. Reinspect current main before starting each slice.

Read `AGENTS.md`, `README.md`, `PLAN.md`, `docs/mobile.md` and `docs/mobile-app-plan.md` first.
This directory records the latest decisions for the remaining queue. Its dated requirements
override conflicting choices in the older mobile plan. Keep `docs/mobile.md` current as work
merges. Website behaviour and the existing account/email service remain the baseline.

## Agreed requirements

| Area         | Required behaviour                                                                                                                                                                                                           |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Letterboxd   | Saving a username starts its import. Stay on Profile. Keep the connected section minimal: last import, Refresh, See my watchlist; show progress/errors when relevant.                                                        |
| My cinemas   | Empty setup opens with an explanation and Choose cinemas. Order by distance when location is allowed, otherwise by borough. Save returns to Filters with My cinemas selected.                                                |
| My watchlist | See my watchlist opens Films and clears search and other filters. Mark watchlist films during browsing. Keep the shortcut visible before setup and route it to sign-in/Letterboxd setup.                                     |
| Calendar     | Agenda grouped by date. Upcoming by default and a separate Past view. Add to phone calendar is a separate action. After sign-in, readers tap Save again.                                                                     |
| Preferences  | Title display, rating order and Hide watchlist ratings. These three reset on app start. Weekly email preferences work in app Settings and on the website. Analytics starts off.                                              |
| Friends      | Saved Readograph friends plus ad hoc public Letterboxd comparisons. On everyone's list by default, On anyone's list available. You ticked by default, can be unticked. Results open Films with search/other filters cleared. |
| Release      | Android public release, after the full queue is complete. No developer accounts, EAS project or physical test devices are available yet. iOS release is later.                                                               |

## Approved designs

dio approved the screens on the [design canvas](https://claude.ai/artifact/7s9AWLXM8yA9EofancXkjY) on 18 December 2026. Each plan names
its boards. Where a board and a plan's wording differ, the board wins for layout and copy;
the plan still governs data, API, state and verification rules. The 01B, 04 and 05 boards
sketch layout: match the spacing, type and controls of the existing screens they extend,
as the canvas's first row of emulator screenshots shows. Plan 06 was redesigned on the canvas
and rewritten to match.

## Execution order and PR boundaries

Each row is one plan. Letters identify separately reviewable PR slices within that plan;
finish and validate a slice before starting its dependent slice. All feature PRs start from
fresh current `origin/main` in an isolated worktree. If a prerequisite is still under review,
wait for it rather than assembling one large stacked feature branch.

| Order | Plan                                                         | Suggested slices                                                                      | Dependencies                                |
| ----- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1     | [Letterboxd and authenticated data access](01-letterboxd.md) | 01A shared request boundary; 01B connection/import UI                                 | Merged #87                                  |
| 2     | [My cinemas](02-my-cinemas.md)                               | 02A guest/account persistence; 02B picker/filter integration                          | 01A; execute after 01                       |
| 3     | [Watchlist filters and markers](03-watchlist.md)             | One PR, split selectors/UI only if needed                                             | 01B, 02                                     |
| 4     | [Calendar](04-calendar.md)                                   | 04A saved agenda/actions; 04B native calendar and ICS                                 | 01A, 03 navigation contract                 |
| 5     | [Preferences and consent](05-preferences.md)                 | 05A display; 05B email settings; 05C analytics consent                                | 01, 03; full feature order after 04         |
| 6     | [Friends](06-friends.md)                                     | 06A relationships; 06B ad hoc lists/comparisons; 06C Films integration                | 01A, 03, 05                                 |
| 7     | [Android release](07-android-release.md)                     | 07A SDK/CI; 07B builds/assets/privacy; 07C device/store readiness; 07D launch receipt | Full queue; account setup can start earlier |

## Shared implementation contract

Use the existing four destinations: Films, Discover, Friends, Account. Discover keeps Browse,
Events and Radar as peers. Account keeps Profile, Calendar and Settings. Reuse the app's
native stacks, sheets, inputs, Text, tokens, list rows and selectors. New content belongs in
these destinations; no new My films tab or web page embedded as a substitute for native work.

01A establishes a bearer-request method on the session store that never returns the token.
Resource stores capture an authentication generation and resource generation before requests.
After sign-out, expiry, deletion or account replacement, cancel work and ignore late results.
Private account data stays in memory. Guest cinema choices and analytics consent have their
own explicit local persistence rules; display choices in plan 05 have session lifetime.

Films, Discover categories, their details and their Filters must agree on personal eligibility,
facet counts and screening constraints. A cross-destination command may change the Films home
store without changing a Discover store. Keep one store per existing scope. Plan 03 defines
that command and a shared eligibility adapter; plan 06 extends it for comparisons.

The shared `shortcutItems` currently hides unconfigured personal shortcuts. The mobile
requirements make setup actions visible. Add a mobile adapter/explicit mobile actions without
changing the website's shortcut rules. Keep expensive facet work lazy.

Implementation defaults where the interview did not specify a control:

- Personal filters work through the existing shared Filters/result pipeline; navigation from
  Profile or Friends targets Films home only.
- Clear search and filters on those navigation actions; retain sort, display settings and
  List/Posters. Reset page and scroll to the start. Regular shortcut toggles retain other
  filters, matching the current filter model.
- Changing a Letterboxd username replaces that account's previous imported watchlist, as the
  existing API does. Use a compact Change/Disconnect action; explain the replacement before
  committing it. Do not turn the minimal connected Profile section into a dashboard.
- Location sorting uses an already granted foreground permission. Offer an explicit optional
  location action when permission is absent. Do not prompt automatically at launch or persist
  coordinates. Fallback ordering is by borough.
- Ad hoc comparison lists last for the current app session and are removed on identity change;
  they never create a friendship or become a saved account preference.
- Existing single/all ICS exports remain in Calendar scope. App-saved screenings and copies
  added to a phone calendar have independent lifetimes.

## Required verification for every implementation PR

Run the repository commands from the feature checkout:

```sh
npm ci
npm run build-data -- --fixture
npm run typecheck
npm run lint
npm test
npm run build
npm run changelog:validate
cd mobile
npx expo-doctor
npx expo export --platform ios --output-dir dist/ios
npx expo export --platform android --output-dir dist/android
```

Run `npm run e2e` when core or website code changes. Add the relevant account/analytics suites
when their server/web boundaries change. Core remains free of DOM, Node and network globals.
Prefer a mobile adapter when the website's behaviour must stay different.

Capture Android emulator screenshots before and after every visual/interaction change, with
per-screen results in the PR. Include 1.6× text, keyboard, Back, scroll/safe areas and relevant
TalkBack checks. Use a local release build for performance measurements and native-build
differences. Follow `docs/mobile.md` for the emulator/release loop. List unavailable iOS and
physical-phone checks explicitly. Store evidence outside Git and leave Expo-generated files
clean. A claim needs observed evidence; an export only proves bundling.

Use isolated local Functions/D1 for account verification. `DEV_MAGIC_LINK=1` returns a code
without sending email; reload Metro after setting its development API override. Production
sign-in email, live Letterboxd imports and real friend mutations require controlled,
maintainer-authorised checks. Synthetic test fixtures are allowed; demonstration data in the
shipping app is not. Never include tokens, codes, contacts or raw private responses in a PR.

Every PR adds its own changelog fragment. Feature fragments are public but gated by the exact
`"feature": "mobile-app"` key, which stays false until public store availability is verified.
Infrastructure-only fragments are internal with a reviewable reason. Keep the sender
`hello@mail.london-cine.info`, analytics proxy `works.london-cine.info`, and the shared
`SITE_ORIGIN` constant.

expo-doctor currently flags 12 pinned dependencies behind the SDK 58 recommendations. Record
the baseline honestly in early PRs. Resolve it in the dedicated compatibility slice; do not
add ignore rules to obtain a green report. Recheck versions when executing that slice.

## Handoff to the executing agent

Start with plan 01A. At each slice: read this contract and its feature plan, inspect current
code, implement only the slice, run its acceptance tests and the shared checks, then open a
reviewable PR. Report working behaviour, evidence, remaining checks and any genuine blocker.
Advance the queue only after the prerequisite is integrated. This documentation change
records requirements and delivery steps; feature completion is tracked by the subsequent PRs.

The release plan identifies maintainer account/device actions. Prepare their concrete inputs
before requesting them; continue independent engineering while those actions are pending.
