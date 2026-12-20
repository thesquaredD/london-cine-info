# Google Play listing (draft)

Draft text, form answers and graphics for the Readograph Android app's Google Play listing,
for the maintainer to approve. Nothing here has been entered in Play Console or submitted.
Every Data safety answer cites the code it rests on; recheck them before each release that
changes what the app sends.

**In short**

- Store text: name, short and full descriptions, with character counts (section 1).
- Data safety: email, account IDs, Letterboxd, friends, saved screenings and server-side
  import records are collected; location never leaves the phone; analytics are optional and off
  by default (section 3).
- Content rating, audience, ads and reviewer access (sections 4 to 6).
- Disagreements between code, privacy page and Play's questions are listed, not hidden
  (section 7). The release checklist marks every step that needs the maintainer (section 9).

**On this page**

1. [Store listing text](#1-store-listing-text)
2. [Store settings and links](#2-store-settings-and-links)
3. [Data safety](#3-data-safety)
4. [Content rating (IARC)](#4-content-rating-iarc)
5. [Target audience and ads](#5-target-audience-and-ads)
6. [App access for reviewers](#6-app-access-for-reviewers)
7. [Disagreements and open questions](#7-disagreements-and-open-questions)
8. [Graphics](#8-graphics)
9. [Release checklist](#9-release-checklist)

## 1. Store listing text

| Field             | Limit | Draft                                                                   | Characters |
| ----------------- | ----- | ----------------------------------------------------------------------- | ---------- |
| App name          | 30    | Readograph                                                              | 10         |
| Short description | 80    | London cinema listings: find a film, a screening and a cinema near you. | 71         |

Alternative short description: "London cinema listings. Find what's on, filter it your way and
book." (68 characters).

Full description (limit 4,000; this draft is 1,957 characters). The bullets are plain
"•" characters, which Play shows as written:

```text
Readograph lists screenings at cinemas across London, from chains to independent cinemas and one-off venues. You can browse everything without an account.

FILMS
• Every film in the listings, as a list or as posters.
• Search by film or director, and sort the list.
• Each film shows its director, year, running time, certificate, genres and, where available, ratings from Letterboxd, IMDb, Metacritic and Rotten Tomatoes.
• See its screenings by day and open the cinema's booking page.
• Open its trailer, Letterboxd and IMDb pages, or share it.

FILTERS
• Today, tomorrow, the weekend, the week or the evening.
• Choose days, times, cinemas, independent cinemas only, boroughs or membership schemes.
• Narrow by genre, format, language, decade or accessibility.
• Hide sold-out screenings, or show only films under 2 hours.

NEAR ME AND MY CINEMAS
• Find the cinemas within 1 to 10 miles of you. Your location is used on the phone only. It is never stored or sent anywhere.
• Pick your cinemas once and filter the listings by them.

DISCOVER
• New releases, classics, retrospectives by director and a release calendar.
• Cinema events: Q&As and introductions, live scores, double bills, talks and more.
• Radar: films with few screenings left, and screenings in 35mm, 70mm and IMAX.

WITH AN ACCOUNT
Sign in with a code sent to your email. Then you can:
• Connect your Letterboxd username to import your public watchlist, mark those films in the listings and filter by them.
• Save screenings to your Calendar, add them to your phone's calendar or share them as a calendar file.
• Add friends and find films you all want to see, or compare public Letterboxd watchlists.
• Get a weekly email of screenings from your watchlist or of films in common with friends.
• Keep My cinemas the same on the app and the website.
You can delete your account in the app at any time.

PRIVACY
Usage analytics are off unless you turn them on in Settings. There are no ads.
```

Where each claim comes from:

| Claim                                                                     | Evidence                                                                                                                     |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| List or posters, search, sort                                             | `mobile/src/films/films-screen.tsx`; screenshots 01 and 02                                                                   |
| Director, year, running time, certificate, genres, four ratings           | `mobile/app/(tabs)/films/[id].tsx:132-166`, `mobile/src/films/present.ts:87`; `RatingKey` in `packages/core/src/data.ts:15`  |
| Screenings by day, Book link, trailer, Letterboxd, IMDb, Share            | `mobile/app/(tabs)/films/[id].tsx:56-58,195-198`; screenshot 03                                                              |
| Filter groups and the two Only show switches                              | `mobile/src/filters/filters-sheet.tsx:400-408`; `docs/mobile.md`, "Discovery"; screenshot 04                                 |
| Near me, 1 to 10 miles, location on the phone only                        | `mobile/src/nearby/near-me-panel.tsx:66-106`; screenshot 05                                                                  |
| Discover categories, events, Radar sections                               | `mobile/src/discovery/radar-screen.tsx:38,130`; screenshots 06 and 07                                                        |
| Email code sign-in, Letterboxd, Calendar, friends, weekly email, deletion | Sections "Sign-in and profile" to "Comparisons in Films" in `docs/mobile.md`; `mobile/src/settings/email-section.tsx:95-116` |
| Analytics off by default, no ads                                          | `mobile/src/analytics/consent.ts:64-71`; no ad SDK in `mobile/package.json`                                                  |

The description deliberately avoids: a count of cinemas or films (both change daily), the word
"every" about cinemas, prices, iOS availability, notifications and the data source's name. Add
"Listings come from Clusterflick." at the end if the maintainer wants the credit in the store.

## 2. Store settings and links

| Field                | Draft                                                                                           | Source                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| App or game          | App                                                                                             |                                                                                       |
| Free or paid         | Free                                                                                            | No billing library in `mobile/package.json`                                           |
| Category             | Entertainment (Events is the only other close fit)                                              | Film listings, like other cinema apps                                                 |
| Tags                 | Pick from Play's list: cinema, movies, showtimes, if offered                                    |                                                                                       |
| Contact email        | diogo.seabra.diogo@gmail.com, or `[CONTACT EMAIL]` if the maintainer prefers a separate address | `CONTACT_EMAIL` in `packages/core/src/feedback.ts:4`, already published on `/privacy` |
| Website              | https://readograph.com                                                                          | `SITE_ORIGIN` in `packages/core/src/site.ts:6-7`                                      |
| Privacy policy URL   | https://readograph.com/privacy                                                                  | Same domain; the page has a "Phone app" section (`src/components/privacy.tsx:364`)    |
| Account deletion URL | https://readograph.com/account#delete                                                           | Public signed-out "Delete your account" section (PR #111); see section 7, item 1      |
| Package              | `com.readograph.app`                                                                            | `mobile/app.json`                                                                     |
| App icon (512×512)   | `mobile/assets/store/play-icon-512.png`                                                         | Generated by `mobile/scripts/render-icons.mjs`                                        |

Play shows the contact email publicly on the listing. The address above is the one the website
already publishes; the maintainer may prefer a separate one.

## 3. Data safety

The answers below follow the order of Play Console's Data safety form. "Collected" in Play's
sense means sent off the phone to the developer or a service provider. Data handled only on the
phone (location, search text, display choices, guest cinemas before sign-in) is not collected.

### Overview questions

| Question                                                              | Answer                                                                             | Evidence                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Does your app collect or share any of the required user data types?   | Yes                                                                                | Account API calls listed below                                                                                                                                                                                                                                     |
| Is all of the user data collected by your app encrypted in transit?   | Yes                                                                                | Account API, catalogue and analytics all use HTTPS: `SITE_ORIGIN` (`packages/core/src/site.ts:7`), `POSTHOG_HOST` (`packages/core/src/analytics.ts:5`); the account client refuses redirects (`mobile/src/session/api.ts:46`)                                      |
| Which account creation methods does your app support?                 | Username and other authentication (email and one-time code); no password, no OAuth | `mobile/src/session/store.ts:208-219` (`/api/auth/request`, `/api/auth/verify-code`)                                                                                                                                                                               |
| Do you provide a way for users to request that their data is deleted? | Yes                                                                                | In the app: Account → Profile → Delete account (`mobile/src/account/profile.tsx:115-131`, `DELETE /api/me` in `mobile/src/session/store.ts:259-266`). On the web: the deletion URL in section 2                                                                    |
| Is any data shared with third parties?                                | No                                                                                 | Hosting (Cloudflare), email delivery (Resend) and analytics (PostHog EU) are service providers acting for the developer, which Play does not count as sharing. Friend requests and friends' access to a watchlist are started by the user, which Play also exempts |

Data retained after deletion, to state in the deletion section if Play asks: analytics events
already sent and provider delivery records are not removed automatically (privacy page,
"How long information stays"); they can be erased on request.

### Data types

Play asks, for each type: collected or shared, processed ephemerally, required or optional, and
purposes. Shared is "No" for every type below.

| Play data type                                        | Collected                                | Ephemeral | Required or optional                                  | Purposes                              | What and evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------- | ---------------------------------------- | --------- | ----------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Personal info → Email address                         | Yes                                      | No        | Optional (only to sign in; browsing needs no account) | App functionality, Account management | Sent to request and verify the sign-in code: `mobile/src/session/store.ts:208-219`. The server also uses it for weekly emails the user chooses: `mobile/src/settings/email-store.ts:276-281`                                                                                                                                                                                                                                                                                      |
| Personal info → User IDs                              | Yes                                      | No        | Optional                                              | App functionality, Account management | Account ID returned by `/api/me` (`mobile/src/session/store.ts:72`); Readograph username (`/api/friends/profile`, `mobile/src/session/store.ts:239-246`); Letterboxd username (`PUT /api/me`, `mobile/src/watchlist/store.ts:430`); guest My cinemas identifier sent once on the first signed-in sync (`mobile/src/cinemas/store.ts:166-170`, created in `mobile/src/cinemas/provider.tsx:25-36`)                                                                                 |
| App activity → Other user-generated content           | Yes                                      | No        | Optional                                              | App functionality                     | Imported public Letterboxd watchlist, read back with `/api/watchlist` (`mobile/src/watchlist/store.ts:291`) and refreshed with `/api/watchlist/refresh` (`:359`)                                                                                                                                                                                                                                                                                                                  |
| App activity → Other actions                          | Yes                                      | No        | Optional                                              | App functionality                     | Saved screenings (`/api/calendar`, `mobile/src/calendar/store.ts:97,159,195`); My cinemas for an account (`/api/cinemas`, `mobile/src/cinemas/store.ts:166-170,220`); friend requests and friendships (`/api/friends`, `mobile/src/friends/store.ts:384-405`); weekly email choices (`mobile/src/settings/email-store.ts:276-292`)                                                                                                                                                |
| App activity → App interactions                       | Yes                                      | No        | Optional (off until the user turns it on)             | Analytics                             | Four events: `film_opened`, `film_view_changed`, `booking_clicked`, `screening_details_clicked` (`mobile/app/(tabs)/films/[id].tsx:94,281`, `mobile/src/films/films-screen.tsx:141`, `mobile/src/discovery/events-screen.tsx:212`). Nothing is queued or sent without a saved opt-in (`mobile/src/analytics/client.ts:68-71,148-150`; default off in `mobile/src/analytics/consent.ts:64-71`). Properties are core's allowlist minus the watchlist flags (`client.ts:52,151-157`) |
| Device or other IDs                                   | Yes (recommended, see section 7, item 4) | No        | Optional (only with analytics on)                     | Analytics                             | A random `distinct_id` sent with each analytics event (`mobile/src/analytics/client.ts:57,113`), held in memory and replaced on app start, sign-in, sign-out and opt-out (`:84-87,142-144,169-174`). Not the Android ID or advertising ID                                                                                                                                                                                                                                         |
| App info and performance → Other app performance data | Yes                                      | No        | Optional (only with a connected Letterboxd username)  | Analytics                             | The website's scheduled importer records each watchlist import's outcome (item count, duration, manual or scheduled, failure kind) under `account:<id>`, whatever the app's analytics choice: `scripts/refresh-watchlists.ts:60-65,80-85`. Request-time server events follow the app's `X-Analytics-Enabled: 0` and are not recorded: `functions/api/[[path]].ts:158-162`, `mobile/src/analytics/account-header.ts:13-18`                                                         |

Not collected, with the reason:

| Play data type                                                   | Why not collected                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Location → Approximate (Precise is never requested)              | `ACCESS_FINE_LOCATION` is blocked in `mobile/app.json` (PR #112). Read once in the foreground after the user taps Use my location, used on the phone to sort cinemas by distance, never sent: `mobile/src/nearby/near-me-panel.tsx:66-106`, `mobile/src/cinemas/picker-panel.tsx:118-163`. Analytics disables GeoIP and sends `$ip: null` (`mobile/src/analytics/client.ts:117-118`) |
| Personal info → Name, address, phone, other                      | Never asked for                                                                                                                                                                                                                                                                                                                                                                      |
| Financial info, Health, Messages, Photos, Audio, Files, Contacts | No such feature; calendar export opens the system's own add-event screen or share sheet with no calendar permission (`mobile/src/calendar/device.ts:22,40`; `READ_CALENDAR` and `WRITE_CALENDAR` blocked in `mobile/app.json`)                                                                                                                                                       |
| App activity → In-app search history                             | Search runs on the phone; the app's analytics events carry no `query` (call sites above)                                                                                                                                                                                                                                                                                             |
| App activity → Installed apps, Web browsing                      | Never read                                                                                                                                                                                                                                                                                                                                                                           |
| App info and performance → Crash logs, Diagnostics               | No crash reporter: `mobile/package.json` has no Sentry, Bugsnag, Crashlytics or Firebase; analytics failures are swallowed and never reported (`mobile/src/analytics/client.ts:124-125`)                                                                                                                                                                                             |

Public Letterboxd watchlists compared in Find a film together belong to other people, are read
by username without identifying the user (`mobile/src/friends/together.tsx:84`,
`mobile/src/friends/together-store.ts:5-12`) and are held in memory only; they are not the
user's data and need no Data safety entry.

### Security practices

| Statement                            | Answer                                |
| ------------------------------------ | ------------------------------------- |
| Data is encrypted in transit         | Yes (above)                           |
| You can request that data be deleted | Yes (above)                           |
| Committed to Play Families Policy    | Not applicable (not a children's app) |
| Independent security review          | No                                    |

## 4. Content rating (IARC)

| Question                                                         | Answer                                                                                       | Reason                                                                                                                                                                         |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Category                                                         | Reference, News or Educational (or "All other app types" if that is what the Console offers) | A listings guide: it shows film facts and screening times, not the films                                                                                                       |
| Violence, fear, sexuality, nudity, language, drugs, crude humour | No                                                                                           | The app shows film titles, directors, certificates, ratings and posters. It has no synopses or stills. Posters come from the films' publicity (TMDB) and are shown small       |
| Gambling or simulated gambling                                   | No                                                                                           | None                                                                                                                                                                           |
| Users can interact or exchange content                           | Yes, limited                                                                                 | Users find each other by Readograph username, send friend requests and see a friend's username and imported watchlist. There is no chat, messaging, posting or image upload    |
| Shares the user's current location with other users              | No                                                                                           | Location never leaves the phone (section 3)                                                                                                                                    |
| Digital purchases                                                | No                                                                                           | No billing; booking links open the cinema's own website                                                                                                                        |
| Unrestricted internet access                                     | No                                                                                           | Links open specific pages (a cinema's booking page, a trailer, Letterboxd, IMDb) in the system's in-app browser tab (`mobile/src/ui/open-link.ts:5-11`); see section 7, item 6 |

Expected result: the lowest rating in most regions, possibly with an "Users interact" notice.

## 5. Target audience and ads

| Question                          | Answer                         | Reason                                                                             |
| --------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------- |
| Target age groups                 | 18 and over (or 16–17 and 18+) | Cinema listings include 18-certificate films; the app is not designed for children |
| Appeals to children               | No                             | No child-directed design or content                                                |
| Contains ads                      | No                             | No ad SDK in `mobile/package.json`; no ad views in `mobile/src`                    |
| Uses advertising ID               | No                             | No ads or Google Play services library; declare "No" in the Advertising ID section |
| News app                          | No                             |                                                                                    |
| Government app, financial, health | No                             |                                                                                    |

## 6. App access for reviewers

Choose "All or some functionality is restricted" and give these instructions:

| Works without an account                              | Needs an account                                       |
| ----------------------------------------------------- | ------------------------------------------------------ |
| Films, film pages, booking links, Share               | Account → Profile (username, sign-out, Delete account) |
| Filters, Near me, My cinemas (kept on the phone)      | Letterboxd connection and watchlist markers            |
| Discover: Browse, Events, Radar                       | Account → Calendar (saved screenings)                  |
| Find a film together with public Letterboxd usernames | Friends and requests; weekly email settings            |
| Account → Settings (display and analytics choices)    |                                                        |

Sign-in sends a six-digit code by email, so reviewers need a mailbox the maintainer controls.

- **Maintainer:** create a dedicated review account with an address you can read, give it a
  Readograph username, connect a public Letterboxd username and add one friend (a second test
  account). Do not put its address or any code in this public repository.
- Reviewer instructions to paste in Play Console: "Open Account → Profile, enter
  [REVIEW EMAIL], tap Send code. Email us at [CONTACT EMAIL] or [contact route] and we will send
  the code; codes expire after 15 minutes." The maintainer must decide how to deliver codes on
  request, because a code cannot be fixed in advance.

## 7. Disagreements and open questions

1. **Deletion URL, signed out. Resolved (PR #111, 20 December 2026).**
   `https://readograph.com/account#delete` now shows a signed-out "Delete your account" section:
   how to delete on the web and in the app, what deletion removes, what is kept (analytics
   already sent, provider delivery records, backups) and a contact email for readers who cannot
   sign in. Signing in from there returns to the delete control.
2. **Analytics properties. Privacy page resolved (PR #111); Settings wording still open.**
   The privacy page now lists every property the app sends (`view`, `sold_out`,
   `booking_fallback`, `device_type`, `environment`, app version, timestamp; see
   `mobile/src/analytics/client.ts:107-121,151-156`). Settings still calls the events
   "anonymous"; they carry a random ID, so "not linked to you or your account" is more exact.
3. **Server-side import records.** Watchlist import outcomes are recorded under the account
   ID whatever the app's analytics choice (`scripts/refresh-watchlists.ts:60,80`). The privacy
   page says so ("Account requests"), but the Settings text ("never sends your … watchlist")
   could suggest otherwise. The Data safety answer above declares them.
4. **Device or other IDs.** The analytics `distinct_id` is random, lives only in memory and is
   replaced on every app start. Play's definition targets identifiers tied to a device or app
   instance; this one is per session, so declaring it is the cautious choice, not a requirement
   we are sure of. Same for the guest My cinemas identifier, counted here under User IDs.
5. **Hosting logs and request limits.** The website's privacy page says the host receives IP
   addresses and that request limits use hashed keys from IP, email or account. Play does not
   list IP address as a data type and the app derives no location from it, so no entry is made.
   Revisit if Play's guidance changes.
6. **In-app browser.** Booking and rating links open in a Custom Tab where the user could
   navigate elsewhere. "Unrestricted internet access: No" assumes Play judges the links, not the
   browser tab; answer "Yes" if in doubt (it raises no rating in most regions).
7. **Precise location permission. Resolved (PR #112, 20 December 2026).**
   `ACCESS_FINE_LOCATION` is blocked in `mobile/app.json`, so the Android dialog offers
   approximate location only; iOS starts on approximate (`isIosReducedAccuracyByDefault`).
8. **Third-party names and artwork in screenshots.** The screenshots show film posters and
   chain names (Odeon, Cineworld, Vue). Store policy allows real content shown as the app
   displays it, but a reviewer may question it; the Discover and Filters screenshots carry the
   least third-party artwork.
9. **Not verified:** the exact current wording of Play Console's questions (no Console access);
   the IARC category names; whether Play accepts the new signed-out deletion section.

## 8. Graphics

All generated files stay outside Git, in `~/.claude/screenshots/readograph-store/` on the
development Mac. Screenshots come from a local release build (`npx expo run:android --variant
release` equivalent: prebuild, then `./gradlew :app:assembleRelease`) on the `lci_filters`
emulator, Android 14, at its native 1080×2400 (ratio 2.22:1, see the note below), with the live
catalogue of 20 December 2026, signed out, Android demo mode for a clean status bar (6:30, full
battery and Wi-Fi, no notifications).

| File                     | Shows                                                                                                                         |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `01-films-list.png`      | Films as a list: 1,292 films sorted by Letterboxd rating, posters, original titles, next date and cinema                      |
| `02-films-posters.png`   | The same list as a three-column poster grid                                                                                   |
| `03-film-detail.png`     | Stop Making Sense: poster, facts, four ratings, Trailer/Letterboxd/IMDb/Share, screenings with Book, Save and Add to calendar |
| `04-filters.png`         | The Filters sheet with Weekend chosen (121 films), quick filters, When and Where groups, Show 121 films                       |
| `05-near-me.png`         | Near me in central London: 58 cinemas within 2 miles, nearest first, Show films at 58 cinemas                                 |
| `06-discover.png`        | Discover → Browse: New releases, Classics, Retrospectives, Release calendar with counts                                       |
| `07-discover-events.png` | Discover → Events: All events, Q&As & intros, Live scores, Double bills, Talks (spare; Play takes 2–8)                        |
| `feature-graphic.png`    | Draft feature graphic, 1024×500, awaiting approval                                                                            |
| `play-upload/0*.png`     | The seven screenshots padded to 1200×2400 for upload (see below)                                                              |

Play's phone screenshot rule allows 320–3840 px per side with the long side at most twice the
short side. The emulator's 1080×2400 is 2.22:1, so the native files cannot be uploaded as they
are. `play-upload/` beside them holds each one padded to 1200×2400 (exactly 2:1) with the app
background `#171310` at the sides (`sips --padToHeightWidth 2400 1200 --padColor 171310`). The
red header then stops 60 px short of each edge; if that looks wrong, crop instead (for example
to 1080×2160) or take the shots on a 1080×2160 emulator profile. The status bar's Wi-Fi icon
shows a small "!" because demo mode drew it without the "connected" flag; retake with
`-e fully true` if that matters.

Near me on the emulator: `adb emu geo fix` alone delivers no position to `getCurrentPositionAsync`.
Mock test providers do:

```sh
adb shell appops set com.android.shell android:mock_location allow
for p in fused gps network; do
  adb shell cmd location providers add-test-provider $p
  adb shell cmd location providers set-test-provider-enabled $p true
done
# then, while the app is "Finding your location", repeat for a few seconds:
adb shell cmd location providers set-test-provider-location fused --location 51.5074,-0.1278 --accuracy 20
```

The emulator's default DNS failed on 20 December (the app showed "Showing saved listings");
starting it with `-dns-server 1.1.1.1,8.8.8.8` fixed it.

**Feature graphic (draft).** Masthead red `#8b2434`, a board-paper strip (`#fffdf5`) between
brass double rules (`#c3a771`) holding the wordmark (`mobile/assets/images/wordmark.png`,
723×93, at its own size, centred), and "London cinema listings" in `#fff7eb` League Spartan
Regular below. Render it with:

```sh
node mobile/scripts/render-feature-graphic.mjs ~/.claude/screenshots/readograph-store/feature-graphic.png
```

**Icon.** `mobile/assets/store/play-icon-512.png` (512×512, opaque), from
`mobile/scripts/render-icons.mjs`.

## 9. Release checklist

Steps marked **[Maintainer]** need the maintainer's own accounts, money, identity or devices;
no agent may do them. Follow `docs/mobile-implementation/07-android-release.md` where it says
more.

1. **[Maintainer]** Create a Google Play developer account (personal), pay the one-time fee and
   complete identity checks. Account created and fee paid on 20 December 2026 (developer name
   "Diogo Seabra Diogo"); identity and phone verification still to finish, including verification through the Play Console app on a physical
   Android 10+ phone.
2. **[Maintainer]** Deletion page and privacy analytics list done (PR #111). Still to decide:
   the Settings "anonymous" wording (section 7, item 2) and the import-records wording (item 3).
3. **[Maintainer]** Create the app in Play Console: name Readograph, default language English
   (United Kingdom), App, Free. Package `com.readograph.app` is fixed by the first upload.
4. **[Maintainer]** Sign in to Expo and run `npx eas-cli@latest init` in `mobile/`; commit the
   `extra.eas.projectId` and `owner` it writes to `app.json` (an agent can open that PR once
   the values exist).
5. **[Maintainer]** First cloud build: `npx eas-cli@latest build --platform android --profile
production`. Let EAS generate and keep the upload key (`credentialsSource: remote`), and
   enrol in Play App Signing when Play asks. `production` builds a signed AAB and EAS raises
   the `versionCode` (`mobile/eas.json`). A `preview` APK first is optional for a phone check.
6. **[Maintainer]** Fill in the Console forms from this document: store listing (section 1),
   graphics (section 8, cropped), privacy policy and deletion URLs, Data safety (section 3),
   content rating (section 4), target audience and ads (section 5), app access (section 6).
7. **[Maintainer]** Upload the AAB to internal testing and install it from Play on a physical
   phone.
8. **[Maintainer]** Create a closed test and get at least 12 testers opted in for 14
   consecutive days (the rule for new personal accounts). Collect their feedback.
9. **[Maintainer]** On a physical phone, from the Play-installed build: cold start and offline
   start, Films and Discover, all Filters, Near me (allow and deny), sign-in with a real email
   code, sign-out, Delete account, Letterboxd import, Save and Add to calendar, friends,
   Settings analytics off and on, Android Back on Android 13–15, 1.6× text and TalkBack
   (`docs/mobile.md`, "Device checks", and 07C in the release plan).
10. **[Maintainer]** Apply for production access with accurate answers about the closed test.
11. **[Maintainer]** Release to production once approved, then confirm the public listing and
    install it from the store.
12. Then an agent opens the launch PR: `mobile-app` set to `true` in
    `changelog/features.json` in the same change as an Android-only availability note, with the
    Play URL, version and `versionCode` recorded in `docs/mobile.md`. Merge only after the
    store listing is public.
