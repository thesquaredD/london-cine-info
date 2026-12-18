# Product analytics

PostHog EU project **296412**, ingestion through the managed reverse proxy `https://works.london-cine.info`.
Browser and server events use this host; the PostHog UI remains `https://eu.posthog.com`.
The committed `phc_` key is the public ingestion token. No admin key is needed to collect events.

## Questions this answers

One dashboard, **London Cine — growth and friction**, covers weekly visitors, acquisition,
new/returning lifecycle, retention, meaningful feature use, discovery and account activation,
search/filter zero results, import health, API failures, and friends/shared discovery from PR 17.
Production events only; your own activity is included.

Visitors have a persistent random browser ID; successful sign-in links it to an opaque account ID.
Accounts count as new only after their first successful verification. Existing accounts are the
baseline, not backfilled signups. Same-person comparisons across browsers remain approximate.
Direct traffic includes bookmarks and unattributed sharing; it cannot prove word of mouth.
A booking event means an outbound click, not a purchase. Friend request and acceptance involve
different people, so the dashboard compares their counts rather than using a conversion funnel.

## Event contract

| Area           | Events                                                                                                                    | Useful properties                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Visits         | `$pageview`                                                                                                               | route, visit source/referrer domain/UTMs, landing route, device type                  |
| Discovery      | `search_performed`, `filters_changed`, `film_opened`, `booking_clicked`, `screening_details_clicked`, `film_view_changed` | settled query, result count, filter values, film/venue IDs, sold out, list or posters |
| Accounts       | `account_opened`, `sign_in_requested`, `sign_in_verified`, `signup_completed`, `account_deleted`                          | opaque actor; verified signups only once                                              |
| Own watchlist  | `watchlist_connected`, `watchlist_disconnected`, `watchlist_used`, `watchlist_import_requested/completed/failed`          | result/item count, first import, duration, manual/scheduled                           |
| Preferences    | `digest_preference_changed`, `friends_digest_preference_changed`, `app_username_saved`                                    | enabled/weekday or first setup; no usernames                                          |
| Friends        | `friend_request_sent/accepted/cancelled/declined`, `friend_removed`, `shared_watchlists_used`                             | selection counts, all-friends flag, any/all match, result count; no friend IDs        |
| Public imports | `public_watchlist_import_requested/completed/failed/cancelled`                                                            | item count, duration, controlled failure category                                     |
| Failures       | `api_request_failed`, `catalogue_load_failed`, `showtimes_load_failed`                                                    | allowlisted endpoint, status, controlled failure category                             |

Search/filter capture waits 600ms for a settled action and loaded results; background updates do
not create repeated search events. Import outcomes are emitted only after the authoritative D1
write succeeds, ignoring stale/replaced jobs. Analytics failures cannot block app operations.

Feedback is not an analytics event. The in-app form posts one PostHog `survey sent` response
directly to the capture endpoint (bypassing the SDK and its allowlist, which still drops any
SDK-originated survey event). Its payload is fixed in `feedbackEvent` in `packages/core/src/feedback.ts`;
see [feedback.md](feedback.md).

## Privacy and environment

Page-leave events measure visit duration and scroll depth. Web Vitals collect numeric LCP,
INP, CLS and FCP measurements, linked to sanitized page routes. The Web Vitals dependency is
bundled locally; attribution (DOM elements/resource URLs) and detailed metric objects are excluded.
No session replay, automatic click capture, heatmaps or exception collection.
No emails, app/Letterboxd usernames, friend identities, sign-in tokens, raw URLs or error messages.
Search text is deliberate, limited to 200 characters, with URLs, emails and common tokens redacted;
this is not a general personal-data detector. Properties pass a strict allowlist. URLs are rebuilt
from known routes, omitting queries and fragments. GeoIP collection is disabled.
Browser Do Not Track is respected. `/privacy#analytics` also provides an explicit browser opt-out,
persisted under `london-cine.analytics-disabled.v1`. An objection prevents SDK initialization on
subsequent loads, filters new manual/automatic browser events, and sets `X-Analytics-Enabled: 0`
on API requests so request-derived server analytics stops too. Changes propagate to other open
tabs. With blocked storage, the current tab still honours the choice for the visit and reports
that limitation. Opting back in restores capture without a synthetic opt-in event. Measurements
already queued can complete delivery; separately scheduled importer events are unaffected.
Account identity is retained in memory while disabled so an explicit opt-in links subsequent
measurements to the current account, rather than a stale login.
Scheduled job measurements are independent of browser choices and DNT.

Collection is enabled only on the canonical production host and production watchlist importer.
Cloudflare preview disables `POSTHOG_ENABLED`; local browsers are disabled unless the explicit
`VITE_ANALYTICS_TEST=1` test override is set. Test events always use `environment=test`.
No calendar-specific instrumentation was added.

### Phone app (unreleased)

The phone app is opt-in, unlike the website: Account → Settings → Share usage analytics is off
until the reader turns it on, and stays off while the stored choice loads, when nothing valid is
stored and when the phone cannot read or save it. The choice is stored per install in
AsyncStorage (`readograph.analytics-consent.v1`) and is independent of the account and of the
display settings. An unconfirmed opt-out counts as off on the next start. Account requests
always send `X-Analytics-Enabled: 0`, whatever the choice, so the server records no
account-linked events (`account:<user id>`) for app requests. This is pending the maintainer's
decision; `mobile/src/analytics/account-header.ts` is the one place to change, and the app's
Settings text and the privacy page must then say those events are tied to the account. No
analytics SDK is installed:
`mobile/src/analytics/client.ts` sends `film_opened`, `film_view_changed`, `booking_clicked`
and `screening_details_clicked` to `POSTHOG_HOST/capture/` with core's allowlisted properties,
`device_type: "mobile"`, `$lib: "readograph-app"`, GeoIP disabled and no person profile. The
distinct ID is random, kept in memory only and replaced on every sign-in, sign-out, account
change, app start and opt-out. Turning analytics off drops queued events and cancels a delivery
in progress. Development bundles send nothing unless `EXPO_PUBLIC_ANALYTICS_URL` names a local
test endpoint (`environment=test`). The public privacy page is updated in the release/privacy
pull request of plan 07.

## Dashboard setup

Preview the complete definition without authentication:

```sh
npm run analytics:dashboard -- --print
```

Create/update the one dashboard with a locally supplied `POSTHOG_PERSONAL_API_KEY` environment
variable, scoped to dashboard and insight read/write. Never commit it or put it into Vite variables.

```sh
npm run analytics:dashboard
```

The script reuses its dashboard by name and insights within that dashboard by name, so rerunning
updates definitions without creating duplicates. This setup needs authenticated PostHog access;
the public ingestion token cannot manage dashboards. Queries must be verified in PostHog after
setup. They remain empty until production deployment; retention takes subsequent weeks to mature.
API reference: https://posthog.com/docs/api/dashboards and https://posthog.com/docs/api/insights.

## Verification and rollout

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run e2e:analytics
npm run e2e:accounts
```

Analytics browser checks run desktop and 390px mobile with synthetic fixtures and intercepted
PostHog requests, recording videos under `~/.Codex/london-cine-info/analytics/verification`.
They verify event counts, zero results, stable visitor IDs, secret stripping, no replay and layout.
CI uses test-results instead. No test events are sent to the live project by these checks.
The account suite covers sign-in and social workflows; unit integration tests additionally verify
one signup despite repeated sign-ins and preserved attribution on server events.

Deployment must apply `0008_analytics_signup.sql` before the API is promoted (the deployment
workflow applies migrations). After deployment, check Live events for a pageview, search, verified
sign-in, successful watchlist import and shared watchlist use, then confirm all dashboard queries
render and exclude `environment=test`. Set `POSTHOG_ENABLED=false` to stop server/import tracking;
remove/disable browser initialization to stop browser tracking.

`account_opened` fires when the Account page (`/account`) is viewed, including direct loads and browser history navigation. The event name is unchanged.
