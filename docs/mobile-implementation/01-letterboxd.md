# 01 — Letterboxd connection and import

**Approved design (18 December 2026):** boards _01B · Connect_, _01B · Importing_ and _01B ·
Import failed_ on the [design canvas](https://claude.ai/artifact/7s9AWLXM8yA9EofancXkjY). The connected section shows the username, a
quiet **Change or disconnect** text action beside the Letterboxd heading, an inline status
panel while importing or after a failure, the last import date, then Refresh and See my
watchlist side by side. Spacing and controls follow the existing Profile screen.

Depends on merged #87. Read the [shared contract](README.md). Deliver 01A before 01B.

## Required result

Account → Profile accepts a public Letterboxd username. Saving it persists the username and
starts an import. The reader stays on Profile. The connected section shows the username,
last successful import, Refresh and See my watchlist, plus current progress/errors when
needed. See my watchlist becomes functional with plan 03; keep it visibly unavailable with a
short explanation until that dependent PR lands, rather than navigating to unfiltered Films.
Do not add total-watchlist or currently-screening statistic cards.

## Current code and API

- `mobile/src/session/{api,store,provider}.ts*`: secure token, account reads and mutations.
  The token is private; resource stores currently have no authenticated request method.
- `mobile/src/account/{profile,controls}.tsx`: existing profile form and feedback controls.
- `src/lib/account.ts`, `src/components/account.tsx`: website import lifecycle and recovery
  reference, not React Native components to import.
- `packages/core/src/account.ts`: Account, Watchlist, SyncStatus, safe import messages and
  `letterboxdSlug`. Sync timestamps are seconds; screening timestamps elsewhere are ms.
- `PUT /api/me { username }`: saves/clears the Letterboxd username. A changed username clears
  the previous imported list and sync state. Send only the fields being changed.
- `POST /api/watchlist/refresh {}`: returns 202 when queued; 409 if pending/settings changed,
  429 on cooldown, 503 for dispatch/service failure. It does not return imported films.
- `GET /api/me` and `GET /api/watchlist`: authoritative account/list and sync state. The list
  response includes username, slugs, fetchedAt, count, stale and sync.

## 01A — Authenticated resource request boundary

1. Add a typed request method on the session store and expose it through the provider. Keep
   raw tokens private. Use the current client, 20-second timeout, omitted cookies and current
   Origin rules. Add cancellation support if needed; retain the existing API call signature
   for callers already implemented by #87.
2. Track an authentication generation that changes whenever a session is installed/cleared.
   Capture the session/generation per request. A late response from a revoked session must
   neither populate a resource nor clear a newer session, including a new session for the
   same user. Expire the current session centrally on current-generation 401 responses.
3. Let resource stores observe identity/generation and invalidate data and in-flight work.
   Keep read/polling state separate from the existing profile/auth mutation busy state.
   Avoid serialising all resource reads behind a slow request or duplicating SecureStore.
4. Preserve #87's storage-failure, logout, deletion and offline recovery behaviour. Supply a
   dynamic analytics-header getter with default `0` for later plan 05; consent remains off.

Tests: read and write with bearer auth; current-session 401 clears storage; old-session 401
after sign-out/re-sign-in does not clear the new session; late success cannot repopulate data;
cancelled work stays silent; network failure keeps the token; no token exposed in snapshots,
logs or callbacks. Include same-user/new-session and account-A/account-B cases.

Scope: session boundary and tests only. Internal changelog fragment. No UI redesign.

## 01B — Connection store and Profile UI

1. Add `mobile/src/watchlist/` with a pure store plus provider/hook using 01A. Key snapshots by
   authentication generation and normalised Letterboxd username. Validate responses before
   committing them. Compare account/list username and fetchedAt; retry a mismatch once, then
   show a recoverable changed-data notice. Do not mix lists from different usernames.
2. Model disconnected, not imported, submitting, queued, importing, completed and failed
   separately. Store the last good list in memory during same-username refresh/failure.
   A valid empty imported list differs from an import that never succeeded.
3. Saving a username is a two-step operation: PUT, then POST refresh. If PUT succeeds and
   dispatch fails, show that the connection is saved and offer Refresh. Do not roll the
   username back, report success as an import, or submit a second PUT just to retry dispatch.
4. Poll status only while queued/importing, at the website's bounded 15-second cadence while
   foregrounded. Stop on terminal state, unmount/background and identity change. Refresh on
   foreground. Use the server's stalled-job result and safe error text; no fabricated ETA.
   Honour Retry-After/sync retryAt. A response without retry timing still gets clear manual
   retry guidance; do not invent a cooldown countdown.
5. Add the minimal connected section using current Account controls. Preserve entered values
   on save failure. Refresh preserves the last successful-import time until a new success.
   Disable conflicting actions during submission. A compact secondary Change/Disconnect
   action explains that changing/disconnecting replaces/removes this imported list.
6. Export a ready/error/loading watchlist snapshot for plan 03 and an intent for See my
   watchlist. Keep navigation through the shared command from plan 03, not a new results page.

## Acceptance and evidence

Use the actual local Functions/D1 API for saving usernames and queuing. Local DEV mode queues
but does not execute a GitHub import: advance isolated test database sync rows/items with a
documented test harness, or use controlled response fault injection for lifecycle cases.
Do not claim the background production importer ran merely because a local POST returned 202.

Cover first connection → queued → importing → completed; empty success; failed first import;
failure with last-good data; queued-never-started; 429; dispatch failure after successful PUT;
changing username mid-read; logout/re-sign-in; background/foreground; malformed response.
No stale reply may restore a disconnected list or another user's data. Verify cooldown retry
does not double-submit and closing Profile stops unnecessary polling.

Android screenshots: existing Profile before; username entry/keyboard; minimal connected
section; queued/importing; failure/retry; successful last-import display, including large text.
Run the [shared checks](README.md#required-verification-for-every-implementation-pr).
Feature fragment: `mobile-letterboxd`, public, gated by `mobile-app`. Update docs to name
which lifecycle and real-inbox/live-import checks remain pending.
