# 02 — My cinemas

**Approved design (18 December 2026):** boards _02B · My cinemas empty_ and _02B · Choose
cinemas_ on the [design canvas](https://claude.ai/artifact/7s9AWLXM8yA9EofancXkjY). Both are panels inside the existing Filters bottom
sheet, with its Back control, heading, live count and footer. Chosen cinemas show as
removable chips above search; **Nearest first** heads the list with a **Sort by borough**
switch; the footer reads Cancel / Save N cinemas.

Execute after plan 01; use its authenticated request boundary and the [shared contract](README.md).
Deliver persistence separately from picker/filter integration if the combined diff becomes large.

## Required result

My cinemas is available to guests and signed-in readers. With no saved choices, tapping it
shows a short explanation and Choose cinemas. The picker orders by closeness when foreground
location is allowed, otherwise by borough. Search stays directly above its results. Saving
returns to the originating Filters screen with My cinemas selected; the reader then uses its
normal Show results action. Keep date, search and other unrelated filters.

Use the existing cinema-management behaviour: Edit cinemas is available while My cinemas is
selected. The empty setup action is available when choices are missing. Use the existing
Filters navigation rather than adding a permanent editing action to main navigation.

## Code and API

- `src/lib/cinemas.ts`: reference for stable guest identity, one-time merge, pending saves,
  account changes and 409 recovery. Port the rules; do not import its Preact/browser hooks.
- `src/components/my-cinemas.tsx`: chooser and unknown/stored cinema handling reference.
- `mobile/src/filters/{filters-sheet,android-filters,facet-section}.tsx`: drill-in panels,
  sheet ownership and Back bridge. `mobile/src/films/view-store.ts`: manual venue edits turn
  My cinemas off unless the update explicitly retains it.
- `mobile/src/nearby/{near-me,near-me-panel}.ts*`, `packages/core/src/distance.ts`: existing
  foreground-location flow and `distanceMiles`. Distance is straight-line miles, not journey time.
- `GET /api/cinemas` → `{ venues: string[], version: number }`.
- `POST /api/cinemas { browserId, venues }`: unions guest choices into the account once per
  stable browserId/account receipt, atomically; returns the authoritative preferences/version.
- `PUT /api/cinemas { venues, version }`: versioned replacement; 409 means reload before saving.
  IDs/limits are validated in `functions/api/[[path]].ts`; use the existing contract.

## 02A — Guest and account state

1. Add a pure cinemas store with injected storage/API and a provider. Persist guest
   `{ browserId, venues }` in AsyncStorage under the existing `london-cine.cinemas.v1` key.
   Generate and persist a UUID once using an SDK-supported API; never generate a new merge
   identity on every launch. Validate/de-duplicate loaded IDs and arrays.
2. On sign-in, perform the POST merge with the stable guest snapshot, including an empty
   snapshot so the merge receipt is established. Preserve that identity before requesting a
   merge. If storage fails, explain that persistence is unavailable and avoid generating a
   new merge identity that would reapply old removals across restarts.
3. Thereafter the account list is authoritative. Guest choices remain separate on sign-out;
   do not write account cinemas into guest storage. Clear account snapshots on identity
   change and protect every asynchronous operation with the authentication generation.
4. Track acknowledged version, provisional picker draft, pending save and conflict separately.
   A successful PUT replaces the acknowledged set/version. A failed PUT preserves the draft.
   On 409 offer an explicit reload/discard/review path; never retry with a new version and
   overwrite another device automatically. Foreground reads must not discard an unsaved draft.
5. Keep IDs absent from today's catalogue in stored preferences so a temporary programme gap
   does not delete them. Display them as unavailable saved choices where necessary. Only
   covered/current venues can produce results; never treat an empty effective set as All.

Tests: guest restart and storage failure; first union; repeated sign-in after account removal;
same guest identity with two accounts; sign-out restores guest choices; failed-save retry;
409 and reload; duplicate/unknown IDs; late reads/writes after account replacement.

## 02B — Picker, location and filter integration

1. Add a picker panel inside the existing Filters sheet flow. Opening Choose/Edit replaces
   the current sheet content; it does not stack a second modal. Back/Cancel returns without
   committing the picker draft. Selected choices remain visible/removable above search even
   when search hides their result rows. Keep 48 dp targets and native accessible selection.
2. Query permission first. With an existing grant, obtain one foreground position at balanced
   accuracy and sort all located cinemas by `distanceMiles`, with stable name/ID tie-breaks.
   Missing/invalid cinema coordinates go last under borough groups. A location read failure
   falls back to borough ordering with an unobtrusive retry action. It must not empty results.
3. Without a grant, use borough grouping immediately. Offer an explicit optional Use my
   location action; only it may request permission. Permanent refusal offers device Settings.
   No background location, radius filter, coordinate persistence, analytics location payload or
   automatic system prompt. Search filters the currently ordered list without moving search
   away from the matching rows.
4. Save the draft, await success, then apply `{ myCinemas: true }` with concrete venue IDs and
   clear contradictory venue exclusions. Keep unrelated choices. Return to Filters, update
   its summary/live count, and leave the sheet open. If saving fails, keep the picker/draft
   available for retry instead of announcing success and closing it.
5. Keep My cinemas visible through a mobile shortcut adapter; an empty selection routes to
   setup. While active, account/guest preference changes update effective venue constraints
   immediately. Zero usable favourites produce a setup/unavailable state, never all venues.
6. Manual cinema selections turn My cinemas off through `impliedChanges`. Selecting All
   cinemas hides Edit cinemas. Confirm the same originating store is used in Android's modal
   and iOS's sheet, including Discover categories; never mutate the Films home store by
   accident when editing a Discover filter.

## Acceptance and evidence

Use real isolated Functions/D1 for merges, version conflicts and second-device removal.
Use controlled emulator permission/location settings for ordering; record which coordinates
were simulated and restore device settings afterwards. Test granted, denied, permanent
denial, unavailable coordinates, slow/error location and navigation away during location work.
Assert distance order does not change membership and borough fallback stays searchable.

Record before/after: Filters root, empty explanation, borough picker, distance-ordered picker,
saved selected state and Edit visibility, plus 409/retry and large-text/keyboard views. Test
Back from picker → Filters → list, safe areas, account switch and current-count consistency.
Run all [shared checks](README.md#required-verification-for-every-implementation-pr).
Use internal fragment `mobile-cinemas-store` for 02A and gated public
`mobile-my-cinemas` for 02B. Do not enable `mobile-app`.
