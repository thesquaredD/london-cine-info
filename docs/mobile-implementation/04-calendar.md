# 04 — Saved screenings and Calendar

**Approved design (18 December 2026):** boards _04 · Save / Add to calendar_ and _04 ·
Calendar agenda_ on the [design canvas](https://claude.ai/artifact/7s9AWLXM8yA9EofancXkjY). Book stays the red action. Under each
screening, **Save** (Saved when saved) and **Add to calendar** are two equal outline buttons.
Calendar uses an Upcoming / Past segmented control, the film-detail day headings, a row
per saved screening with a ⋯ menu, and an Export all saved screenings (.ics) action.

Use plan 01A's request boundary and plan 03's navigation/store contract. Execute after 03.
Read the [shared contract](README.md). Deliver saved screenings before native export work.

## Required result

Account → Calendar shows an agenda grouped by London date, with Upcoming selected by default
and a separate Past view. Save to Readograph and Add to phone calendar are distinct actions.
Saving represents a plan to attend, not a booking. Signed-out Save opens sign-in; after
returning, the reader must tap Save again. Do not queue an automatic save after authentication.

## Existing contracts

- `packages/core/src/calendar.ts`: `CalendarInput`, `CalendarScreening`, `screeningKey` and
  `validCalendarInput`. Identity includes film ID, venue ID, exact UTC start and raw screen.
- `packages/core/src/ical.ts`: `calendarFile`; retain its escaping, line folding, stable IDs,
  exact times and omitted unknown end. Never implement a second ICS formatter in mobile.
- `src/lib/calendar.ts` and `src/components/screening-calendar.tsx`: website snapshot,
  mutation, past/upcoming and error-handling reference.
- `GET /api/calendar` → `{ screenings }`, ordered by start/id.
- `POST /api/calendar { screening: CalendarInput }` → `{ screening }`; duplicate-safe upsert,
  account-scoped, maximum 1,000 saved screenings.
- `DELETE /api/calendar { id }` → `{ ok: true }`.
- `GET /api/calendar/export[?id=...]` exists and returns calendar text, not JSON. The current
  mobile account client is JSON-only. Build exports locally with core after validating saved
  snapshots, or deliberately add a typed text request; do not pass ICS through JSON parsing.

## 04A — Account store, Save actions and agenda

1. Add a pure calendar store/provider using 01A, scoped to authentication generation.
   Validate payloads and IDs before publishing them. Keep account snapshots only in memory.
   Refresh on foreground/Calendar focus; preserve last good data on temporary read failure.
   An account change clears data immediately, including if a mutation response arrives late.
2. Create a single screening-to-CalendarInput builder used by film details and Events.
   Preserve raw screen identity; use the existing auditorium-label formatter only for display.
   Include real film/cinema names, address, booking URL, formats and notes from the catalogue.
   Use the exact UTC start, not a parsed London display string. Estimate end only from a known
   positive runtime. Unknown runtime remains null, and long programmes must still satisfy the
   API validator rather than sending an invented or invalid end.
3. Add shared Save/Saved/Remove controls to actual screening actions. Cover Films details and
   Discover details/Events occurrences, using the same builder and key. Prevent duplicate
   taps; update memory after confirmed server success. Failed saves/removals preserve prior
   state and expose retry. An existing saved snapshot remains usable after a film leaves the
   current catalogue. The Save control must not trigger the booking link or the film row.
4. Signed-out Save closes an action sheet before opening the root sign-in modal. Retain the
   originating detail/list route and current filters. On sign-in/cancel, return there. Never
   POST a retained screening automatically; the reader taps Save again. Recheck whether the
   screening is still upcoming before enabling a new save.
5. Replace only Account's Calendar placeholder. Use SectionTabs/segmented controls for
   Upcoming/Past, a virtualised agenda and London-date headings. Upcoming uses `start > now`,
   sorted ascending; Past uses `start <= now`, most recent first. Update the partition on time
   and foreground changes. A screening at the current instant moves into Past once.
6. Show title, London date/time, cinema and meaningful screen label. Offer removal and booking
   access, and film navigation when the film still exists. A missing current film gets a
   factual notice while its saved snapshot/export remain available. Keep the guest, loading,
   genuinely-empty, failed-read and stale-data states distinct. Deletion removes a saved plan;
   it does not cancel a booking.

Tests: duplicate identities and differing screens; DST repeated hour, London midnight and
device timezone; known/unknown runtime; validator cap; chronological grouping/expiry;
concurrent read/save/remove; API rejection and retry; account changes while saving; successful
account deletion clears the store. Use real isolated Functions/D1 for save/remove/upsert/cap.

## 04B — Native calendar and ICS sharing

1. Install SDK-compatible `expo-calendar` and `expo-sharing`; use the existing file-system
   package for temporary exports. Inspect the installed SDK 58 types and current docs before
   choosing the native event-editor API. Prefer the system-provided create-event UI; it lets
   the reader choose the destination and confirm/cancel. Request only permissions that this
   chosen API actually needs. No calendar reads, background access or reminder access is part
   of this feature. [Expo Calendar](https://docs.expo.dev/versions/latest/sdk/calendar/).
2. Add to phone calendar is a separate explicit action on a screening/saved item. It does not
   save to Readograph or require a Readograph account. Save to Readograph does not open the
   phone calendar. Present the native editor after closing the preceding app sheet.
3. Pre-fill title, venue/address, booking/details and exact start. Pass a known estimated end
   with clear wording; preserve unknown end where the SDK supports it. If a native editor
   needs the reader to supply an end, explain that the end is unknown and let the reader
   choose it; never write a fabricated end into the Readograph snapshot. Preserve London
   timing when the device timezone differs. Distinguish native cancellation from success;
   avoid promising an event was saved when the platform only confirms opening its editor.
4. Offer single-screening and all-saved `.ics` share actions using `calendarFile`. Use saved
   IDs or the same screening-key digest for unsaved events. Export all means all saved
   screenings, including Past, and label that scope. Guest single-screening export works.
   Write a temporary UTF-8 file outside Git, check share availability, handle cancellation,
   and clean up files after the sharing operation has safely finished.
5. State that saved details are snapshots, not subscriptions. Removing a Readograph plan,
   signing out or deleting the account does not remove independently created phone-calendar
   events. No automatic duplicate deletion, reminders, live programme syncing or booking
   status is included.

Tests: ICS exact start, null end, escape/fold, duplicate UID consistency and empty export;
unavailable sharing app; file failure; native editor cancel/failure/success; no unintended
Readograph mutation when using a device export. Use emulator calendar apps for the native
path and record installation/setup if its image has no calendar handler.

## Evidence and completion

Capture before/after for screening actions, guest sign-in return, saved state, Upcoming/Past
agenda, removal error/retry, native editor, native cancellation and ICS share sheet. Include
large text, Android Back and keyboard/safe areas. No speed claim from Expo Go. Record iOS
event-editor/calendar-permission checks separately; they remain unavailable on this Mac.

Run the [shared checks](README.md#required-verification-for-every-implementation-pr).
Use gated public fragments `mobile-saved-screenings` and `mobile-calendar-export`; maintain
the mobile-app flag as false. Document which calendar import apps/devices were actually used.
