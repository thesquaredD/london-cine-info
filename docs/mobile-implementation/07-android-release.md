# 07 — Android public release

The agreed first release is Android, publicly available through Google Play, with the entire
remaining feature queue complete. iOS release follows later. No developer accounts, Expo/EAS
project or physical test devices are currently available. Treat those as explicit delivery
dependencies, not as tests an emulator or export has already satisfied.

Use the [shared contract](README.md). Keep release engineering in small PRs and keep the
`mobile-app` flag false until actual public store availability is verified.

## Prerequisites that can start during feature implementation

| Owner           | Action                                                                                     | Concrete handoff/output                                                                       |
| --------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Maintainer      | Create the appropriate Google Play developer account; complete payment and identity checks | Account verified, package access available; no ID/payment data committed or pasted into plans |
| Maintainer      | Create/select an Expo account and an EAS project owned by the maintainer                   | Confirmed owner/project and credentials handled through supported secret storage              |
| Maintainer      | Arrange access to a real Android device and test participants                              | Physical-device verification and real-app test evidence; emulator checks remain separate      |
| Executing agent | Prepare build profiles, listing draft, privacy/deletion paths and test runbook             | Reviewable files and exact account/device steps before requesting their execution             |

As checked on 18 December 2026, Play registration has a US$25 one-time fee. A new personal
account needs a closed test with at least 12 opted-in testers for 14 continuous days before
applying for production access. It also needs verification through the Play Console app on
a non-rooted physical Android device running Android 10 or later. Confirm the applicable
account type and current Console requirements when executing; do not promise that identity
or production-access approval will finish on a particular date. The public-launch goal
includes these required pre-production steps, without adding a discretionary beta programme.
[Registration](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en),
[testing](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en),
[device verification](https://support.google.com/googleplay/android-developer/answer/14316361?hl=en).

## 07A — SDK compatibility and mobile CI

1. Inventory actual installed versions and reproduce the current expo-doctor warning. Resolve
   the SDK 58 dependency alignment in a dedicated PR using Expo's supported installer/version
   checks. Select compatible pinned versions at execution time; do not freeze today's list
   of 12 outdated recommendations into the plan or jump a major SDK without a separate need.
   Keep React/RN/worklets/Reanimated/Gesture Handler compatible across the workspace.
2. Require expo-doctor to pass without new exclusions masking mismatches. Run all shared
   checks and platform exports. React override/workspace changes also exercise the website's
   tests/build/e2e, even when the visual change is mobile-only.
3. Reverify native tabs, root sign-in modal, filters and native modules on the Android emulator
   in Expo Go and a local release build. Check the Android 13–15 Back bridge: facet → Filters
   root → Films → home and reopening. Recheck list/poster morph, fonts, secure sessions,
   location and calendar because dependency changes can affect their native contracts.
   Measure tap-to-first-layout only if making a speed claim, in a release build.
4. Add mobile CI checks for relevant `mobile/**`, `packages/core/**`, workspace dependency and
   native config changes. Reuse existing checks where possible: mobile/core typecheck,
   lint/unit tests, expo-doctor and both platform exports. Keep cloud builds manual through
   workflow_dispatch with EXPO_TOKEN; never consume a cloud-build quota on every PR.
   Do not weaken the existing full CI, changelog policy or deployment checks.

Internal fragment `mobile-sdk-ci`. Record exact versions and both Expo Go/release observations.

## 07B — Build, listing, privacy and deletion readiness

1. Add `mobile/eas.json` profiles for development, preview and production. Android preview is
   an installable APK; production is a signed AAB for Play. Use the existing final identifier
   `com.readograph.app`, name Readograph and scheme readograph. Configure app-version runtime
   policy and Android version-code increments. Do not add EAS Update/OTA release behaviour.
2. Add expo-dev-client if needed for the development profile. Link the maintainer-owned EAS
   project only once its actual ID exists; do not commit placeholder ownership IDs or another
   developer's project. Keep signing keys, service-account files and tokens out of Git.
   Signing-key custody and recovery belong to the maintainer; use supported EAS/Play signing.
   A cloud build can only proceed once ownership/authentication is available.
   [EAS setup](https://docs.expo.dev/build/setup/),
   [Android production builds](https://docs.expo.dev/tutorial/eas/android-production-build/).
3. Produce Android icon/adaptive icon/splash assets from existing Readograph assets, with
   previews and licensed font handling unchanged. Prepare phone screenshots from the real
   complete app, feature graphic, short/full descriptions and support details. Use the full
   agreed feature scope; don't advertise unimplemented iOS availability or live notifications.
4. Audit the generated Android manifest/permissions and current Play target-API requirements
   against the actual build. Location stays foreground/optional; native calendar uses only
   permissions required by the chosen system editor. Remove inherited unnecessary permissions
   where safe. Document SecureStore backup exclusions and verify release restart/reinstall/
   backup expectations. Never infer native configuration success from Expo Go alone.
5. Update the app-related privacy facts on the existing website and app links in a narrowly
   scoped documentation/privacy PR: account/email, secure token storage, guest cinemas,
   temporary public comparisons, foreground location handling, saved screenings and explicit
   analytics consent. The Data safety form must match the actual code/SDK network behaviour.
   Keep the verified email sender and analytics proxy. Use the shared reading-system rules
   for changed web text and run its checklist, relevant web tests and deployment verification.
6. Verify the existing website account-deletion pathway can be reached through a functional,
   clearly labelled public URL for Play's deletion field. If `/account` already meets this,
   use it; otherwise make a small, reviewable web copy/navigation improvement, preserving
   email verification and the existing delete API. In-app deletion remains in Profile.
   Google requires both in-app deletion and a relevant web deletion resource for apps that
   create accounts. [Account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en).
7. Prepare the Play listing, content rating, app access/reviewer instructions and Data safety
   answers as reviewable drafts. Controlled sign-in instructions must work without sharing
   production credentials in this public repository. Complete owner-required declarations
   with the maintainer; do not invent legal identity or a production test mailbox.

Use an internal fragment for engineering-only assets/runbooks; public privacy changes get a
plain factual fragment with the proper visibility/gating for what is actually deployed.

## 07C — Full-queue device and store readiness

Only start external test distribution after plans 01–06 are integrated. Keep a release
checklist with build ID, app version/versionCode, commit SHA, Android model/OS, test date and
evidence location. Mark each result observed/pass/fail/pending, never inferred from exports.

Test a signed release build on the emulator and physical Android device(s):

- Cold launch, cached offline launch, fresh catalogue fetch, returning after 30 minutes,
  missing-file retry and incompatible-schema notice. Production manifest/files remain valid.
- Films/Discover scopes, search/sort, all Filters, location denial/grant, My cinemas setup,
  distance/fallback ordering, account reconciliation and second-device conflict.
- Code sign-in, controlled email delivery/autofill, invalid/expired code, session restart,
  offline profile retry, sign-out and deletion, including token cleanup.
- Real Letterboxd connection/import, safe failure/stale/cooldown states and See my watchlist
  reset; markers and screening/count consistency.
- Save/remove screening, Upcoming/Past, signed-out second-tap Save, native calendar cancellation
  and success, individual/all ICS import in a real calendar app and non-London device timezone.
- Display reset on process restart; email preferences shared with website; analytics off before
  consent, opt-in and immediate opt-out; no prohibited data in observed requests.
- Friend request lifecycle, revocation, ad hoc multi-page comparisons, Everyone/Anyone/Mine,
  reset into Films and comparison removal. Use controlled disposable accounts and permission
  to contact those accounts. No arbitrary production users or repeated scrape load.
- Android Back/predictive Back, native tabs/stacks, keyboard, rotation policy, safe areas,
  1.6× text, TalkBack focus/labels/background isolation, reduced motion, scrolling and morph.

Fix release-blocking failures. If Expo Go is suspected, reproduce there and prove the
difference with a local release build before attributing it to Expo Go. No physical device is
available today: acquiring access and recording these results is a genuine release dependency.
Keep iOS builds exportable and document iOS Keychain/autofill/calendar/VoiceOver/runtime work
as deferred checks for a later iOS release; do not claim them or submit to Apple in this slice.

For a new personal Play account, run the required closed test with the complete feature
build, maintain the required tester participation, collect genuine usability/stability
feedback and apply for production access with accurate answers. A 14-day timer alone does
not prove production readiness or guarantee approval. Use the actual Console eligibility as
the completion condition. Optional internal testing may help diagnose a build but is not the
agreed launch destination.

## 07D — Public launch and receipt

1. Complete all technical checks, full-queue physical evidence, owner/account requirements,
   Play production access and listing/data declarations. Prepare the exact signed AAB, build
   revision, screenshots and release notes for the maintainer's release action. Recheck the
   policy/target API links at that time. A build upload or accepted submission is not a launch.
2. Publish through the maintainer-owned Play project using the release channel/actions
   explicitly authorised for that submission. Verify actual public listing availability,
   install/update and API/catalogue compatibility from the store-installed app.
3. Record the public Play URL, store version/versionCode, build SHA, test evidence, rollout
   status and known limitations in `docs/mobile.md`. Then make a separate launch PR setting
   the exact `mobile-app` flag true and adding a factual Android-only availability note/link.
   Audit the earlier gated notes for accuracy because that flag releases them together.
   No note may announce an iOS store release at this Android launch.
4. After merge, wait for the website Deploy verification receipt and inspect the published
   changelog/app link. Preserve the existing catalogue schema/backward compatibility rules.
   Keep a recovery plan for halting a bad Play rollout and restoring the website's app link;
   store binaries, server/data deployments and changelog publication have separate lifecycles.

Complete only when the Play release is publicly verified and its website announcement has
passed deployment verification. Until then keep a precise blocker/status receipt rather
than marking store release done.
