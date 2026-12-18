# 05 — Display, email preferences and analytics consent

**Approved design (18 December 2026):** board _05 · Settings_ on the [design
canvas](https://claude.ai/artifact/7s9AWLXM8yA9EofancXkjY). One screen with three groups: Display (title choice, rating order with
up/down controls, Hide ratings in My watchlist, and one line saying these reset when the app
restarts), Weekly email (watchlist day, friends' plans) and Privacy (Share usage analytics,
off until turned on).

Execute after plan 04; reuse 01A and plan 03's personal eligibility. Read the
[shared contract](README.md). Keep display, email controls and analytics as separate PRs.

## Required result and lifetimes

Account → Settings offers title display, rating order and Hide watchlist ratings. These
three display settings reset to defaults on every new app process. They remain consistent
across screens/tabs during that process. Hide watchlist ratings applies while My watchlist
is selected. Weekly email preferences are editable through both native Settings and the
existing website, using the same backend values. Analytics starts off.

| State                                               | Lifetime/storage                                                              |
| --------------------------------------------------- | ----------------------------------------------------------------------------- |
| Title display, rating order, Hide watchlist ratings | In-memory app session; DEFAULT_DISPLAY on a new process                       |
| Existing List/Posters preference                    | Retain its current independently implemented storage behaviour                |
| Weekly email choices                                | Server account; reload after changes from the website                         |
| Analytics consent                                   | Explicit per-install choice in local storage, independent of display settings |
| Account token / guest cinemas                       | Existing SecureStore / plan 02 rules; display reset never clears them         |

## 05A — Display controls and consumers

1. Add an in-memory display store/provider above all tabs, initialised from a defensive copy
   of `DEFAULT_DISPLAY` in `packages/core/src/display.ts`. Use `displayTitle`, `moveRating`
   and `watchlistDisplay`; do not add another title fallback implementation or persistent
   storage for these three settings.
2. Replace the Settings placeholder with native controls: Title & original / Title only /
   Original title, rating ordering with accessible up/down controls, and a Hide watchlist
   ratings switch. Existing native tokens and scalable touch targets apply. Use clear control
   labels rather than long explanations or nested dialogs. Privacy and What's new open the
   real website pages through the existing `openLink` wrapper and SITE_ORIGIN.
3. Remove hard-coded DEFAULT_DISPLAY consumers in mobile lists/results/detail. Title sorting
   must use the displayed title. Apply the current rating order to expanded ratings and any
   row/default-source presentation that depends on order, retaining an explicitly selected
   rating sort's source. Preserve unknown-value sorting and collection grouping.
4. Hide watchlist ratings removes visual values and their accessibility text when the own
   filter is active, including list, poster accessibility labels and detail. Do not remove
   or overwrite ratings in catalogue data. Comparison-only results in plan 06 are not the
   own filter. Preserve the actual chosen sort unless a separately approved behaviour changes
   it; hiding displayed ratings must not silently change results.
5. A display revision invalidates relevant memoised sorting/count presentation. Check the
   shared morph overlay uses the same title/rating state so switching List/Posters does not
   briefly reveal hidden values or the wrong title. Preserve the established morph timings.

Tests: all title modes/fallbacks and sorting; valid rating permutation/up/down boundaries;
explicit rating sort versus reordered default; own-filter hide/unhide; accessibility labels;
tab/detail consistency; reset on new process while account/cinemas remain; existing stored
List/Posters unaffected. Capture Settings, list, detail and hidden-rating before/after.

## 05B — Shared account email settings

1. Add a separate email-settings form backed by authoritative account state. Watchlist email
   choice is Off or a weekday (the existing 0–6 value); submit only `{ digestWeekday }` to
   `PUT /api/me`. Do not send stale username or overwrite unrelated fields.
2. A watchlist digest needs a connected Letterboxd username. Show a setup route to Profile
   when missing. New accounts stay opted out; do not subscribe automatically after connecting
   Letterboxd. If a reader explicitly enables it without a previously chosen day, suggest
   Wednesday in the editable form, consistent with the website.
3. Include the existing friends-email choice through `PUT /api/friends/profile` with
   `{ friendsDigest }`, preserving the username. That endpoint requires a valid Readograph
   username; guide readers to Profile when absent. Keep the two email preferences independent.
   Reuse account fields/types from `packages/core/src/account.ts` and current server handlers.
4. Refresh server values on Settings focus/foreground. Maintain dirty values separately so
   a background read cannot overwrite an unsaved change. After a confirmed save reload and
   show success. Preserve input on validation/network failure. In the absence of server
   versioning, document the existing last-write behaviour; don't invent conflict guarantees.
5. Website and app use the same account. A change saved on the website appears on the next
   native refresh; a native change appears on the next website account read. A guest sees
   sign-in/setup guidance. Account switch/401 invalidates the form and its pending responses.

Use real isolated Functions/D1 to test Off/weekday changes from both clients, field isolation,
username prerequisites, failed save, dirty-state foreground reads, sign-out and late responses.
Do not send digests to verify a preference mutation. Controlled delivery is part of plan 07.
Screenshots cover Settings before/after, guest/setup, unsaved/error/saved and large text.

## 05C — Explicit analytics consent

1. Add a Settings switch with a plain description of usage analytics. Default off while local
   consent loads and when no valid choice exists. Persist the explicit choice independently
   of display state. If persistence fails, explain it and keep collection off until a choice
   can be reliably honoured. No first-launch blocking prompt is needed.
2. If adding `posthog-react-native`, choose an SDK-compatible version after inspecting its
   dependencies. Configure it explicitly: no automatic screen/action capture, replay, location,
   contact collection or other SDK defaults that bypass the app's consent/sanitisation gate.
   Use existing core event names, safe properties and POSTHOG_HOST; retain
   `works.london-cine.info`. Do not import the website's browser SDK into mobile.
3. Use one consent-aware capture/header boundary. The API client reads current consent for
   every request: `X-Analytics-Enabled: 0` until opted in, `1` only after explicit opt-in.
   Never put an email, username, watchlist contents, screening plans, location, raw URL,
   bearer token or sign-in code in analytics. Derive only the allowlisted properties already
   defined by `packages/core/src/analytics.ts`.
4. On opt-out stop new collection immediately and purge pending analytics work that could
   otherwise flush later. On sign-out/account change reset analytics identity. Preserve a
   current-install consent choice, but don't attach the previous account's identity to a new
   guest or account. Analytics failure cannot break browsing or account requests.
5. Update documentation/privacy facts for the native implementation. Changes to public web
   privacy copy belong in the narrowly scoped release/privacy PR and use the reading system.

Tests: no events/network capture or API opt-in header before consent/hydration; opt-in;
opt-out with queued work; restart; storage failure; account change/reset; rejected properties;
SDK unavailable; analytics service failure. Inspect actual network requests in an isolated
test harness and redact identifiers in evidence. Run relevant analytics suites for any shared
or server changes. No browser website consent behaviour is changed by this mobile work.

## Completion

Run the [shared checks](README.md#required-verification-for-every-implementation-pr) for each
slice. Feature fragments: `mobile-display-settings`, `mobile-email-settings`,
`mobile-analytics-consent`, all gated by `mobile-app`. Verify Android keyboard, Back, switch
accessibility and 1.6× text. List iOS, TalkBack/VoiceOver and physical-device results honestly.
