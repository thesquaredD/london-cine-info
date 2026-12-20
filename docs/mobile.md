# The Readograph phone app

The app lives in `mobile/`, an npm workspace next to the website. It is an Expo SDK 58 app
(React Native 0.88, the new architecture, Reanimated 4) with Expo Router. Its catalogue, filter,
sort and sharing logic comes from `@readograph/core` (`packages/core`), the same code the website
runs. The plan is `docs/mobile-app-plan.md`; this file describes what is built.

Status (17 December 2026): PRs 1–5 of the plan are merged (#70–#74), plus the SDK 58 upgrade
(#75), first layout/speed fixes (#76) and all six phone-polish fixes (#78–#83). The approved
navigation uses Films, Discover, Friends and Account. Discover contains Browse, Events and
Radar, with category overviews and independently filtered results. Account → Calendar lists
saved screenings (plan 04A) and Account → Settings has the display choices (plan 05A); Friends
lists saved friendships and requests (plan 06A).
Profile supports email-code sign-in, secure sessions, Readograph username editing, sign-out
and account deletion.
The app is unreleased. Physical-phone checks remain open, including all iOS runtime checks.

## Next work

The six findings from the maintainer’s 11 November Android phone pass are implemented in the
phone polish pull requests. Add new maintainer reports here in priority order, with one pull
request per item unless two are trivially small. Each pull request removes its completed item.
The physical-phone checks under “Device checks” remain open, including all iOS checks.

The requirements interview of 18 December 2026 is recorded in the
[implementation plans](mobile-implementation/README.md), with API contracts, PR slices,
acceptance criteria and device evidence for each item. Execute those plans in this order:

1. Letterboxd connection, import status and manual refresh using the existing API. Done in
   01A and 01B (see "Letterboxd connection" below).
2. My cinemas: guest storage, one-time account merge and versioned saves. Done in 02A and
   02B (see "My cinemas" below); iOS runtime and physical-phone checks remain.
3. Watchlist filters and markers in Films, including real import/error states. Done in plan 03
   (see "My watchlist" below); iOS runtime, TalkBack/VoiceOver and a real Letterboxd import
   remain.
4. Account → Calendar: save/remove screenings, phone calendar and ICS export. Done in 04A
   and 04B (see "Saved screenings" and "Phone calendar and .ics" below); iOS runtime checks
   and a check of the pre-filled Android editor with a signed-in calendar app remain.
5. Display preferences, weekly email settings and analytics consent (off by default). Display
   choices, weekly email settings and analytics consent are done in 05A–05C (see "Display
   settings", "Weekly email settings" and "Analytics consent" below). The public privacy page
   still describes only the website's analytics; update it in plan 07's privacy pull request.
6. Friends: requests, comparisons and shared watchlist filters using the real APIs. Saved
   friendships (06A), Find a film together with public lists (06B) and the result as a Films
   chip (06C) are done (see "Friends", "Find a film together" and "Comparisons in Films"
   below). Remaining: the iOS and TalkBack/VoiceOver checks listed there, and a real public
   Letterboxd list on a phone.

Then PR 7 prepares the full-feature Android public release. Its first slice, 07A (SDK
compatibility and mobile CI), is done (see "SDK compatibility and mobile CI" below). 07B's
build configuration is done (see "Build profiles and Android permissions" below): EAS
profiles, the permission audit, the target API check, backup behaviour and the account
deletion URL finding. Still open in 07B, in this order:

1. A decision on the website deletion page (signed-out visitors to `/account#delete` see a
   sign-in form and nothing about deletion; see the finding below), then the small web
   change if wanted.
2. Link the maintainer's EAS project (`eas init`), then a first preview build.
3. Store screenshots and listing text. The icon, adaptive icon, splash and Play Store icon are
   done (see "App icon and splash" below). Drafts of the listing text, screenshots and feature
   graphic await the maintainer's approval in [Google Play listing](play-store-listing.md).
4. The privacy page update is done (#107). The Data safety answers, content rating and reviewer
   instructions are drafted in [Google Play listing](play-store-listing.md), with the
   disagreements still to settle in its section 7.

Developer accounts, an EAS
project and physical test devices are not available yet; the
[release plan](mobile-implementation/07-android-release.md) records those prerequisites and
the required Google Play test/verification steps. iOS store release follows later.
The domain migration is deployed at
`readograph.com`; the email sender remains `hello@mail.london-cine.info` and the analytics
proxy remains `works.london-cine.info`. Keep `mobile-app` disabled until store release.

## Setup

```sh
npm install                # at the repository root; installs the website and the app
cd mobile
npx expo start             # Metro, for a development build or Expo Go
npx expo-doctor            # dependency and config checks
npx expo export --platform ios --output-dir dist/ios          # bundling smoke test
npx expo export --platform android --output-dir dist/android
```

The Mobile compatibility workflow (`.github/workflows/mobile.yml`, job `compatibility`) runs
expo-doctor and both platform exports for mobile, core, workspace dependency and workflow
changes. Existing CI retains typecheck, lint, tests and website checks. Cloud builds are not run
automatically. See "SDK compatibility and mobile CI (plan 07A)" below.

The root `npm run typecheck` includes `tsc -p mobile`, `npm run lint` lints `mobile/`, and
`npm test` runs the app's Vitest suites (`mobile/src/**/*.test.ts`). `ios/` and `android/` are
generated by continuous native generation and are not committed.

The root `package.json` pins `react` and `react-dom` to the version React Native 0.88 needs
(`overrides`, 19.3.0): without it npm hoists a newer React for a `*` peer range and the app would
load two copies. The website uses Preact and installs no React of its own.

Pinned versions (`mobile/package.json`):

| Package                        | Version |
| ------------------------------ | ------- |
| expo                           | 58.1.4  |
| expo-router                    | 58.1.1  |
| react-native                   | 0.88.2  |
| react, react-dom               | 19.3.0  |
| react-native-reanimated        | 4.7.1   |
| react-native-worklets          | 0.13.3  |
| react-native-screens           | 4.31.0  |
| react-native-safe-area-context | 5.11.1  |
| @shopify/flash-list            | 2.3.2   |

To move to a later SDK, run `npx expo install expo@^<n>` and `npx expo install --fix` in
`mobile/`, set the two `overrides` to the React version the new React Native needs, and run
`npm install` at the root. If `npm ls react-native` then shows two copies, the lockfile kept the
old tree: remove the app's packages from it and resolve them again.

## SDK compatibility and mobile CI (plan 07A)

The SDK 58 alignment and the Mobile compatibility workflow landed in #91. A recheck on
18 December 2026, after plans 01–06 had added `expo-calendar`, `expo-crypto`, `expo-sharing`
and `@gorhom/bottom-sheet`, found nothing to change:

- `npx expo install --check` in `mobile/`: "Dependencies are up to date".
- `npx expo-doctor`: 20/20 checks passed, with no exclusions in `mobile/package.json`.
- `npm ls react react-native`: one copy of each (React 19.3.0, React Native 0.88.2).
- `npx expo config --type introspect --json`: Android permissions were coarse and fine
  location, `INTERNET` and the two storage permissions (fine location has since been blocked;
  see "Approximate location only" below); `READ_CALENDAR` and
  `WRITE_CALENDAR` stay blocked.

Installed versions at that check, besides the table above: Gesture Handler 3.3.0,
`@gorhom/bottom-sheet` 5.2.14, `expo-calendar` 58.0.8, `expo-location` 58.0.24,
`expo-secure-store` 58.0.4, `expo-font` 58.0.12 and `expo-image` 58.0.19. No dependency
changed, so no new emulator pass was needed; #91 recorded the Expo Go and release-build
observations for its upgrade.

The `compatibility` job runs on pull requests and pushes to `main` that touch `mobile/**`
(including `app.json`, `eas.json` and config plugins), `packages/core/**`, the root
`package.json` or `package-lock.json`, or the workflow itself, and on manual dispatch. It runs
`npm ci` with the npm cache, `npx expo-doctor` and both platform exports, in about a minute and a
half, with a 20-minute limit. Mobile and core typecheck, lint and unit tests stay in the `check`
job of `ci.yml`, which runs on every pull request. `main` has no required checks, so skipping
the path-filtered job cannot block an unrelated pull request. If `compatibility` is ever made a
required check, drop the `paths` filter or add an always-running summary job first.

## Build profiles and Android permissions (plan 07B)

### EAS profiles

`mobile/eas.json` has three build profiles. No EAS project is linked: `app.json` has no
`extra.eas.projectId` and no `owner`, so no cloud build can run until the maintainer links one.

| Profile       | Android output                                       | Use                                        |
| ------------- | ---------------------------------------------------- | ------------------------------------------ |
| `development` | Debug APK (`gradleCommand: ":app:assembleDebug"`)    | Loads JavaScript from Metro; internal only |
| `preview`     | Release APK (`buildType: "apk"`)                     | Install directly on a test phone           |
| `production`  | Signed AAB (`buildType: "app-bundle"`), store upload | Google Play                                |

- `cli.appVersionSource` is `remote` and `production` has `autoIncrement: true`: EAS stores
  the Android `versionCode` and raises it on every production build, so no build can reuse a
  code Play has already seen. `version` in `app.json` (now 0.1.0) stays the readable
  `versionName`; change it by hand for a release.
- `runtimeVersion` uses the `appVersion` policy. The app has no `expo-updates` and no update
  URL, so nothing is delivered over the air; the policy only fixes what a future update would
  have to match.
- The development profile is a plain debug build, not a development client. It needs no
  `expo-dev-client`: a debug build has React Native's own developer menu and loads the bundle
  from Metro (`adb reverse tcp:8081 tcp:8081` on a USB phone, or the developer menu's bundler
  address). Add `expo-dev-client` and `developmentClient: true` later only if a QR-code
  launcher is wanted. iOS has `buildConfiguration: "Debug"` for a simulator build.
- Signing: let EAS generate and keep the upload key (`credentialsSource: remote`, the default)
  and enrol in Play App Signing. Keystores, `google-services.json`, service-account keys and
  tokens stay out of Git (`mobile/.gitignore` already ignores `*.jks`, `*.p8`, `*.p12`, `*.key`
  and `*.pem`).

To link the project later, in `mobile/` and signed in to the maintainer's Expo account:
`npx eas-cli@latest init` (writes `extra.eas.projectId` and `owner` into `app.json`; commit
that), then `npx eas-cli@latest build --platform android --profile preview`.

### Android permissions

Checked on 19 December 2026 against the generated native project
(`npx expo prebuild --platform android`), the merged release manifest
(`android/app/build/intermediates/merged_manifest/release/…`), the manifest merger report and
`aapt2 dump badging` of the release APK.

| Permission                                                 | Source                                                                  | Result  | Why                                                                                          |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------- |
| ACCESS_COARSE_LOCATION                                     | `expo-location` plugin and library manifest                             | Kept    | Near me and My cinemas ordering; asked for only when the reader taps Use my location         |
| ACCESS_FINE_LOCATION                                       | `expo-location` plugin and library manifest                             | Blocked | Both reads use balanced accuracy, which approximate location serves (20 December 2026)       |
| INTERNET                                                   | Prebuild template, `expo-file-system`, `expo-image`                     | Kept    | Catalogue, account API                                                                       |
| ACCESS_NETWORK_STATE                                       | `expo-image` (Glide) library manifest                                   | Kept    | Normal permission; Glide restarts failed image loads when the network returns                |
| DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION                   | `androidx.core`                                                         | Kept    | Signature permission private to the app                                                      |
| READ_EXTERNAL_STORAGE, WRITE_EXTERNAL_STORAGE (max SDK 32) | Prebuild template, `expo-file-system` plugin and manifest, `expo-image` | Blocked | The app writes only to its own cache (`Paths.cache`), which needs no permission              |
| SYSTEM_ALERT_WINDOW                                        | Prebuild template ("optional permissions")                              | Blocked | Used only by React Native's debug overlay; debug builds still get it from the debug manifest |
| VIBRATE                                                    | Prebuild template ("optional permissions")                              | Blocked | No code vibrates or uses haptics                                                             |
| USE_BIOMETRIC, USE_FINGERPRINT                             | `androidx.biometric` through `expo-secure-store`                        | Blocked | The session is stored without `requireAuthentication`                                        |
| READ_CALENDAR, WRITE_CALENDAR                              | `expo-calendar`                                                         | Blocked | Already blocked in 04B; the system add-event screen needs no permission                      |

The release APK now requests only coarse location, INTERNET, ACCESS_NETWORK_STATE
and the androidx signature permission. ACCESS_BACKGROUND_LOCATION, FOREGROUND_SERVICE and
FOREGROUND_SERVICE_LOCATION are absent: `expo-location` adds them only with
`isAndroidBackgroundLocationEnabled` or `isAndroidForegroundServiceEnabled`, which the app does
not set. Its library manifest also declares two location services with
`foregroundServiceType="location"`; `plugins/without-location-services.cjs` removes both from
the merged manifest (`tools:node="remove"`), so Play Console has no foreground-service type to
ask about. Remove the plugin if the app ever needs background location. The
permission dialog offers While using the app, Only this time and Don't allow, with no "all the
time" choice.

#### Approximate location only

Checked on 20 December 2026. `android.permission.ACCESS_FINE_LOCATION` is in
`android.blockedPermissions`, so prebuild writes it into the main manifest with
`tools:node="remove"`, and the manifest merger drops both the `expo-location` plugin's entry and
the one in its library manifest. The merged release manifest
(`processReleaseMainManifest`) lists ACCESS_COARSE_LOCATION, INTERNET, ACCESS_NETWORK_STATE and
the androidx signature permission; before the block it also listed ACCESS_FINE_LOCATION.

- The Android dialog offers only approximate location: no Precise/Approximate choice.
- `requestForegroundPermissionsAsync` and `getForegroundPermissionsAsync` report `granted` when
  only coarse location is allowed (`expo-location` takes the status from
  ACCESS_COARSE_LOCATION; `android.accuracy` is `"coarse"`).
- Near me and Choose cinemas call `getCurrentPositionAsync` with `Accuracy.Balanced`, which maps
  to the fused provider's balanced-power priority and works with coarse permission. Neither
  asks for `Accuracy.High` or above, and the app never calls `getLastKnownPositionAsync`.
- iOS: the `expo-location` plugin option `isIosReducedAccuracyByDefault` sets
  `NSLocationDefaultAccuracyReduced`, so the iOS prompt starts on approximate location. The
  reader can still allow precise location in Settings; the app works either way.
- Play Data safety: approximate location only, used on the phone and never sent.

Checked in a local release build on the Android 14 emulator after blocking: posters load,
Share .ics file writes the file and opens the system share sheet with
`readograph-screening.ics`, and the location dialog appears. A debug build of the same native
configuration (the release build always talks to `readograph.com`) signed in against a local
API, stored the session in SecureStore and restored it after a force stop. The emulator
delivered no location fix to any provider (`dumpsys location` showed no last location), so
the Near me result list was not seen; no location permission changed.

### Target API

SDK 58 builds with `compileSdkVersion` 37, `targetSdkVersion` 36 and `minSdkVersion` 24
(React Native 0.88's defaults, confirmed in the merged manifest). Google Play requires new
apps and updates to target Android 16 (API 36) from 31 August 2026
([Target API level requirements](https://developer.android.com/google/play/requirements/target-sdk),
read 19 December 2026), so no override is needed. Recheck before each store release.

### Backup and reinstall

`expo-secure-store`'s config plugin sets `android:allowBackup="true"` with its own rules
(`android:fullBackupContent` for Android 11 and earlier, `android:dataExtractionRules` for
Android 12 and later). Both rules include only shared preferences and exclude the
`SecureStore` preferences file, in cloud backup and in device-to-device transfer. Because
they name only shared preferences, AsyncStorage (guest cinemas, display choices, analytics
consent), files and the cache are not backed up either.

Checked on the emulator with the local backup transport (`bmgr backupnow`): the backup held
three preference files (`expo.modules.permissions.asked`, `WebViewChromiumPrefs` and
`expo.modules.kotlin.PersistentDataManager`), not `SecureStore.xml` or the AsyncStorage
database. After uninstalling and reinstalling, Android restored that backup and the app
opened signed out with no error. So a reinstall or a new phone always signs the reader out;
they sign in again with an email code. The old session is not revoked on the server and lapses
at its normal expiry. Guest cinemas and other local choices are also gone after a reinstall.

### Account deletion URL for Google Play

The website's deletion path is `https://readograph.com/account#delete`, which the privacy page
already links. Signed in, it shows the Delete account section with its confirmation and the
existing `DELETE /api/me`. Signed out, the same URL shows the heading "Sign in", the email
form and "With an account"; nothing on it mentions deletion, and after the email link the
reader lands on `/watchlist`, not back on Delete account. Google asks for a web resource that
clearly explains how to request deletion, so a small web change is recommended before the
Play listing: a short signed-out "Delete your account" section on `/account` (sign in with
the account's email, then Delete account at the bottom; or ask by email), keeping the
existing email verification and delete API. The maintainer decides; this PR does not change
the website.

### App icon and splash

The icon is the approved empty readograph panel: a warm opal face (a vertical gradient from
`#fffdf6` to `#f4e9cf`), six dark tracks (`#5b5046`, 1.6% of the height, tops at 12%, 27.2%,
42.4%, 57.6%, 72.8% and 88%) each with a 1% light lip (`#e4dac6`) under it, and two faint
panel joints (`#e2d8c4`, 1% wide) at one and two thirds of the width, behind the tracks. Nothing
else: no letters, frame or shadow. The master is square; the platforms apply their own masks.

Everything is generated by one script from that description. Change the design in the script,
not in the files it writes, then run it from the repository root:

```sh
node mobile/scripts/render-icons.mjs   # needs Playwright's Chromium (npx playwright install chromium)
```

| File                                         | Used for                                                   |
| -------------------------------------------- | ---------------------------------------------------------- |
| `mobile/assets/icon/readograph-panel.svg`    | The master SVG (written by the script, for reference)      |
| `mobile/assets/icon/icon.png`                | `expo.icon`: iOS and legacy Android, 1024×1024, opaque     |
| `mobile/assets/icon/adaptive-background.png` | Android adaptive icon background layer                     |
| `mobile/assets/icon/adaptive-foreground.png` | Android adaptive icon foreground layer, fully transparent  |
| `mobile/assets/icon/adaptive-monochrome.png` | Android 13+ themed icon: the six tracks only               |
| `mobile/assets/icon/splash.png`              | `expo-splash-screen` image                                 |
| `mobile/assets/store/play-icon-512.png`      | Google Play listing icon, 512×512, opaque (upload by hand) |
| `public/favicon.svg`                         | The website's tab icon and web manifest icon, rounded      |

How the Android adaptive icon is set up: the panel is a full-bleed pattern, so it is the
**background** layer and the foreground is an empty transparent image (Expo requires a
foreground; without one it would draw `expo.icon` on top). Expo renders both layers at 108 dp,
and launchers show at most the central 72 dp through their mask. The background image therefore
places the approved square on those central 72 dp and continues the pattern into the outer
18 dp (the face colours and the joints run on; the tracks run to the edges), so every mask shape
shows the same six tracks and the joints at thirds as the approved design, and parallax
effects never show an empty edge. The monochrome layer uses the same placement.

The splash uses the `expo-splash-screen` config plugin: background `#171310` (`colors.bg`) and
the panel with app-icon corners (radius 22%) at `imageWidth` 150. On Android 12+ the system
draws the splash icon on a 288 dp canvas and, without an icon background, masks it to a circle of
192 dp; a 150 dp rounded square fits inside that circle, so nothing is cropped and the splash
looks the same as on iOS, which shows the image as it is. The app keeps the splash up until
League Spartan has loaded (`app/_layout.tsx` returns nothing until then) and Expo Router hides it
when the first screen renders.

Expo Go shows its own icon and splash; check these in a build (`npx expo prebuild --platform
android --no-install`, then the release build under "The emulator loop"). The generated
`android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml` lists the background, foreground
and monochrome layers.

## Running it on a phone

The development Mac has an Android SDK and an emulator but no Xcode, so Android can be run
locally and iOS cannot. Three ways to run the app:

1. **Expo Go from the App Store or Google Play.** The store Expo Go supports SDK 58 only, which
   is the SDK this app uses. Run `npx expo start` in `mobile/` (add `--port 8083` if another
   program holds 8081) and scan the QR code with the phone on the same network. Expo Go runs a
   development bundle, so it is slower than a build and is not a fair measure of performance.
   Differences from a build:
   - Config plugins do not run there, so `app/_layout.tsx` also loads League Spartan with
     `useFonts`; in a build the fonts are already embedded and the call resolves at once.
   - Android Filters uses `@gorhom/bottom-sheet` in Expo Go and builds. Gesture Handler is
     pinned to SDK 58's 3.3.0 across the workspace: a newer transitive copy calls native APIs
     that Expo Go 58.0.5 does not contain.
   - The app's own icon, name and Android package are Expo Go's.
2. **The Android emulator on the development Mac**, with Expo Go or a local release build (below).
3. **A development or preview build through EAS**, once the maintainer has linked an EAS
   project (see "Build profiles and Android permissions" below). A build embeds League Spartan through the `expo-font` config
   plugin and the native modules listed in `mobile/package.json`.

### The emulator loop

Use this for every visual claim about the app. The AVD `lci_filters` is a 1080×2400 Android 14
image with Expo Go 58.0.5 installed.

```sh
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export PATH=$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH
export JAVA_HOME=/opt/homebrew/opt/openjdk@17
adb devices                                   # is the emulator booted?
emulator -avd lci_filters -no-snapshot-save -no-audio &   # if it is not

# Expo Go: Metro from your own checkout, on a port nobody else uses (8081 is often taken)
cd mobile && npx expo start --port 8084
adb shell am start -a android.intent.action.VIEW -d exp://10.0.2.2:8084

# Screenshots (adb exec-out screencap returns empty files on this emulator)
adb shell screencap -p /sdcard/s.png && adb pull /sdcard/s.png shot.png && sips -Z 900 shot.png

# Taps, in device pixels (1080×2400)
adb shell input tap 973 496                   # the Filters button on the Films screen
adb shell input keyevent 4                    # Android back
```

- Expo Go opens its developer menu on first launch; close it with its X. Its floating Tools
  button sits over the header's right edge in every screenshot.
- `adb shell uiautomator dump` hangs while animations run; use it only on a still screen.
- Keep screenshots and recordings outside the repository.

**A local release build** is the fair measure of performance:

```sh
cd mobile && npx expo run:android --variant release --no-bundler
git checkout mobile/package.json                # prebuild rewrites the android and ios scripts
# after a JavaScript change, rebuild and reinstall (a minute or two):
cd mobile/android && ./gradlew :app:assembleRelease -q &&
  adb install -r app/build/outputs/apk/release/app-release.apk
adb shell am start -n com.readograph.app/.MainActivity
```

`mobile/android/` is generated by prebuild and is gitignored. The first build downloads the NDK
and build tools and takes about eight minutes.

**Measuring.** The emulator's GPU is emulated: even the system Settings app scrolls with a
median frame time of about 77 ms there, so `dumpsys gfxinfo` frame times on the emulator do not
predict a phone. Time JavaScript work instead (a timestamp on the tap and another in the target
screen's first layout effect, read from `adb logcat`), and check scrolling on a real phone.

Starting Expo must leave the working tree clean. Expo CLI maintains `include` in
`mobile/tsconfig.json`; the committed list is the one SDK 58 writes (no `expo-env.d.ts`, because
typed routes are off).

## Sign-in and profile (PR 6, first slice)

- Account → Profile opens a native sign-in modal: email, then the six-digit code from the
  existing sign-in email. Resend uses the same email; changing email returns to the first step.
  Wrong/expired codes, rate limits and connection failures keep the form available for retry.
- `src/session/api.ts` uses `SITE_ORIGIN`, a 20-second timeout, no cookies and a bearer token
  for authenticated requests. Public sign-in writes include Origin. `X-Analytics-Enabled` is
  always `0` for now (plan 05C, "Analytics consent" below).
- `src/session/provider.tsx` stores only the raw session token in `expo-secure-store`, under
  `london-cine.session.v1`. iOS uses `WHEN_UNLOCKED_THIS_DEVICE_ONLY`; Android uses SecureStore's
  encrypted storage and its backup exclusion config plugin. Email/profile data is held in
  memory, not AsyncStorage. No biometric prompt is required.
- Launch restores the token and fetches `/api/me`; returning to the foreground checks the
  account again. A 401 or `{ user: null }` removes the stored token and asks for sign-in again.
  Connection failures retain the token and any loaded profile. Account → Profile offers retry.
  The server renews valid sessions when `/api/me` is read; no stale local expiry overrides it.
- Profile saves the Readograph username with `/api/friends/profile`; it does not change the
  Letterboxd username or email preferences. Failed saves retain the entered text. Sign-out
  revokes the session before removing it locally. Delete account uses a native confirmation
  and the existing cascading delete API. Failed mutations remain retryable.

For an isolated local account check, build the website fixture, apply migrations to a fresh
local D1 directory and run `wrangler pages dev` with `--binding DEV_MAGIC_LINK=1` (see the
website's account setup). No email is sent in this mode. Use `adb reverse tcp:4174 tcp:4174`
and start Metro with `EXPO_PUBLIC_ACCOUNT_API_URL=http://127.0.0.1:4174`. The override is read
only in development; release builds always use `SITE_ORIGIN`. Reload the app after changing
Metro's environment. Read the code from the local development auth response with an inspection
proxy, then enter it in the app. Do not log codes or tokens in the app or publish them with
screenshots.

Android 14 emulator checks use real local Functions/D1 accounts: code sign-in, profile save,
secure restoration after process restart, offline save/retry, sign-out, session expiry,
native deletion confirmation/cancel/completion and 1.6× system text. Screenshots are kept
outside Git. iOS Keychain persistence, one-time-code
autofill, modal dismissal, VoiceOver and physical-phone checks remain open. Bundling an iOS
export does not verify these runtime behaviours.

## Letterboxd connection (plan 01B)

- `src/watchlist/store.ts` is a pure store keyed by authentication generation and normalised
  Letterboxd username. It reads `/api/me` and `/api/watchlist` together, validates both and
  retries once when their username or `fetchedAt` disagree, then shows a recoverable notice.
  Lifecycle phases: signed out, loading, disconnected, not imported, submitting, queued,
  importing, completed and failed. The last good list stays in memory through a same-username
  refresh or failure; a valid empty import is ready, not "never imported".
- Save and import is `PUT /api/me` then `POST /api/watchlist/refresh`. If the PUT succeeds and
  the POST fails, Profile says the username is saved and offers Refresh, which repeats only the
  POST. Retry times come only from `Retry-After` or the server's `sync.retryAt`.
- `src/watchlist/provider.tsx` binds requests to the session generation (01A). Status is read
  on sign-in, on return to the foreground and when Profile gains focus. Polling runs every 15
  seconds only while an import is queued or running, Profile is focused and the app is in the
  foreground.
- `useWatchlistSnapshot()` gives plan 03 a signed-out/loading/disconnected/not-imported/ready/
  error snapshot. See my watchlist runs the Films command plan 03 registers with
  `useRegisterSeeMyWatchlist`; it is disabled only while no list has been imported.

Checked on the Android 14 emulator against local Functions/D1 (Expo Go): save and queue, the
cooldown 429 after a saved username change, Refresh, change and disconnect, polling start/stop
on focus and background, and 1.6× text. Local development queues but never runs an import, so
importing, completed and failed states were driven by editing the isolated local
`watchlist_sync`/`watchlist_items` rows; dispatch 503 after a saved username, malformed
responses, username/list mismatch and account changes are covered by fault injection in
`store.test.ts`. Still pending: a real Letterboxd import through the production importer, iOS
runtime and VoiceOver checks, TalkBack, and physical-phone checks.

## My cinemas (plan 02)

- `src/cinemas/store.ts` (02A) is the persistence state machine; its snapshot now also carries
  `acknowledged`, the last saved set without any draft, which is all the filters ever read.
  `src/cinemas/provider.tsx` binds it to AsyncStorage (`london-cine.cinemas.v1`), an
  `expo-crypto` UUID for the stable guest merge identity, the session's authentication
  generation and foreground reads. A snapshot from a previous identity is shown as loading.
- The quick filter MY CINEMAS is always visible (`mobileShortcuts` in
  `src/cinemas/my-cinemas.ts`; the website's `shortcutItems` rules are unchanged). With nothing
  saved it opens the explanation panel (board "02B · My cinemas empty"); with cinemas saved it
  toggles as on the website. While it is on, the Filters root shows "My cinemas · N cinemas"
  with Edit cinemas (Choose cinemas when none are left); clearing or choosing cinemas by hand
  turns it off through `impliedChanges`, which hides Edit.
- Choose cinemas (`src/cinemas/picker-panel.tsx`, board "02B · Choose cinemas") replaces the
  Filters sheet's content; no second modal. The draft lives in the panel: chosen cinemas are
  removable chips above search, Back (including Android Back), Cancel and Close discard it.
  Save awaits the guest write or the versioned account PUT, then applies
  `myCinemasChanges` to the originating store (Films or that Discover category only) and
  returns to the Filters root with the sheet open. Saving no cinemas turns My cinemas off.
  A failed save keeps the panel and draft with a neutral notice; Save retries. A 409 opens the
  choice sheet (`src/ui/choice-sheet.tsx`): Use saved choices, or Review my choices, which loads
  the latest saved list, names it, and keeps the draft for an explicit Save.
- Ordering (`pickerSections`): with an existing foreground grant, one position at balanced
  accuracy and straight-line `distanceMiles`, ties by name then ID; cinemas without usable
  coordinates follow under their boroughs. Without a grant the list is by borough at once, with
  Use my location as the only action that may show the system prompt; refused for good it offers
  Location settings, and a failed or slow read (15 seconds) falls back to boroughs with Try
  location again. The position is held in the panel's memory only. Search filters by cinema or
  borough name in the current order.
- `MyCinemasSync` (`src/cinemas/sync.tsx`) updates every store with My cinemas on when the saved
  set changes (another device on foreground, sign-in merge, sign-out back to guest choices).
  `myCinemasUnavailable` makes the results and facet counts empty when My cinemas is on and no
  chosen cinema is in today's programme (none chosen, or only unlisted IDs, which stay saved),
  and the lists explain it with Turn off My cinemas: no cinemas never means all cinemas.
- The picker saves against the account version it opened with (`commitPicker`), so a newer set
  from another device that arrives by a foreground reload produces the 409 sheet instead of
  being overwritten. A sign-in, sign-out or expiry while it is open returns to the Filters root.
  A save still running when the sheet is closed applies to the list that opened it.

Checked on the Android 14 emulator in Expo Go against local Functions/D1, as a guest and signed
in: setup explanation, borough and distance order (simulated position −0.0753, 51.5462, Dalston),
Use my location → denied once → denied for good → Location settings, location failure fallback,
search with chips kept, Save/Cancel/Back, guest-to-account merge, second-device change on
foreground, 409 → Review → Save, offline save → retry, a Discover category saved without
changing Films, the empty-set state, sign-out, and 1.6× text. The emulator has no network
location provider, so a balanced-accuracy read only resolves once Google Play services holds a
recent GPS fix; the same is true of Near me. Still pending: iOS runtime (ActionSheetIOS conflict
sheet, formSheet layout, permission prompt), VoiceOver and TalkBack passes, physical phones,
and release-build timings of the picker.

## My watchlist (plan 03)

- `src/watchlist/eligibility.ts` is the pure adapter. `watchlistAccess` reads 01B's snapshot
  against the catalogue: ready, stale (the last good list while an import runs, or a list the
  server marks stale), needs sign-in, loading, needs connection, needs import and failed.
  Films match by their Letterboxd URL's slug only (`letterboxdSlug`), indexed once per
  catalogue. An empty successful import is ready with no films; every other state makes a
  selected My watchlist show setup, never every film.
- `src/watchlist/personal.tsx`'s `usePersonal()` returns a `Personal` object whose identity is
  the personal-data revision. `filters/results.ts` takes it in every list, count, option-count
  and decade function and in its cache key, so a finished import recounts with the same
  ViewState. With My watchlist on, films and event occurrences are restricted to eligible film
  IDs before core's selectors (restricting events first keeps core's missing-film fallback
  out). Radar's entries are qualified on the whole catalogue and only then restricted.
  `currentSnapshot` reads the store only for the session's current user and authentication
  generation, so the render before the provider hands over a new identity never shows the
  previous reader's list; an unchanged list keeps its object across status reads, so polling
  does not recount.
- Markers: `WatchlistRibbon` (`src/watchlist/marker.tsx`, board "03 · Watchlist markers") is a
  brass ribbon on the poster's top corner in List, Posters, Radar and Events rows, and the
  detail page says "On your watchlist". It follows the reader's own list whether or not the
  filter is on, and its accessible text is part of the row's label. Signing out removes it.
- Filters: MY WATCHLIST is always shown (`watchlistShortcut`, before My cinemas; the website's
  `shortcutItems` is unchanged). With a usable list it toggles; while on it always toggles off;
  otherwise it closes the sheet and then opens sign-in (guest) or Account → Profile (signed in),
  once the sheet has fully closed, so sheets never stack. While it is on, the root shows
  "My watchlist · N films showing" or its setup state with Sign in / Open Account.
- Lists explain an unusable or empty result (`src/watchlist/list-states.tsx`): sign in, connect,
  importing, not imported, import failed, an empty list, nothing on the list showing now, and
  nothing matching the other filters (Show all my watchlist films). Each offers Turn off My
  watchlist; none disconnects Letterboxd. A banner says when the list is the last import.
- See my watchlist (`src/watchlist/command.ts`, `command-host.tsx`) resets only the Films home
  store through `filmsHomeReset` (search and every other filter cleared, sort and List/Posters
  kept, page 1, path `/`), returns the Films stack to its list (`router.dismissTo("/films")`)
  and scrolls it to the top (`ViewStore.reset`/`useScrollToTopOnReset`, also used by Events and
  Radar for the recovery actions). Plan 06 passes its comparison
  constraint to the same reset.

Checked on the Android 14 emulator in Expo Go against local Functions/D1 with list rows edited
in `watchlist_items`/`watchlist_sync` (local development never runs an import): markers in List
and Posters, the Filters shortcut and counts, results, zero matches, importing with the last
list, an import completing without a ViewState change, failed with no list, an empty import,
nothing showing, not connected, signed out with the filter still on, the setup handoffs and
Cancel, See my watchlist from an open film detail, a Discover category filtered on its own, and
1.6× text. Still pending: iOS runtime (the formSheet closing before a setup handoff, See my watchlist),
TalkBack/VoiceOver reading of the ribbon label, physical phones and a real Letterboxd import.

## Saved screenings (plan 04A)

- `src/calendar/store.ts` is the pure account store: `GET/POST/DELETE /api/calendar` through the
  01A request boundary, bound to the authentication generation. Data stays in memory. Payloads
  and IDs are validated with core's `validCalendarInput` plus a 64-hex ID; a malformed read
  keeps the last good list. Every mutation is per screening key (`screeningKey`) with its own
  pending state, so a second tap is ignored; memory changes only after the service confirms.
  A read that overlaps a confirmed save or removal is discarded and repeated. Failures are
  kept per key with the action to retry; an account change (sign-out, expiry, deletion or a new
  generation for the same user) clears everything at once and ignores late responses.
- `src/calendar/provider.tsx` reads on sign-in, on returning to the foreground and when
  Calendar gains focus. `useCalendar()` shows a snapshot from a previous identity as not loaded.
- `src/calendar/input.ts` is the only screening-to-`CalendarInput` builder (film details and
  Events): exact UTC start, raw screen (identity), real cinema name and address, booking link,
  formats and notes. The end is estimated only from a known positive runtime up to the
  service's 24-hour limit; otherwise it stays null. A row the validator would reject makes no
  input and Save is disabled.
- `ScreeningActions` (`src/calendar/screening-actions.tsx`, board "04 · Save / Add to
  calendar") puts Save / Saved under each screening in film details and Events. Signed out, Save
  opens the sign-in modal and nothing is queued: back on the screen, the reader taps Save again.
  Saved removes the plan. A started screening cannot be saved. Errors stay under the button.
- Account → Calendar (`src/calendar/calendar-screen.tsx`, board "04 · Calendar agenda"):
  an Upcoming / Past track (`start > now` ascending; `start <= now` most recent first), London
  date headings (`src/calendar/agenda.ts`; the year only when it is not this year), and a row
  per saved screening with a ⋯ choice sheet: Open booking page, Film details (only while the
  film is listed; it opens in the Account stack, `app/(tabs)/account/[id].tsx`, with its own
  unfiltered view) and Remove from saved screenings. A film no longer listed says so; its
  saved snapshot stays. Guest, loading, empty, failed read (Try again) and stale data (neutral
  banner with Try again) are separate states. The partition moves on every minute, on
  foreground and exactly when the next screening starts.

Checked on the Android 14 emulator in Expo Go against local Functions/D1: guest Save → sign-in
→ back on the film without a save → Save → Saved; Events Save; agenda Upcoming and Past with
seeded rows (a film no longer listed, two screens at one cinema, a 00:30 screening); the ⋯
sheet; Film details and Android Back to the agenda; removal offline → error → Try again;
stale-data banner → Try again; failed first read → Try again; empty; guest; 1.6× text. The
1,000-screening cap, duplicate-safe upsert and removal freeing a slot were checked by running
the store against the real local service. Still pending: iOS runtime (ActionSheetIOS menu,
sign-in sheet return), TalkBack/VoiceOver, physical phones.

## Phone calendar and .ics (plan 04B)

The app asks for no calendar permission. `expo-calendar` adds READ_CALENDAR, WRITE_CALENDAR and
the iOS calendar usage strings through its config plugin by default, so `app.json` configures the
plugin with `calendarPermission: false` and lists both Android permissions in
`android.blockedPermissions`. Check with `npx expo config --type introspect` after changing
either.

- Add to calendar sits next to Save under every screening (film details and Events) and in
  the agenda's ⋯ sheet. It needs no account and never touches saved screenings; Save never
  opens the phone calendar. Its action sheet (`src/calendar/export-menu.tsx`) offers Add to
  phone calendar or Share .ics file; the choice runs only after the sheet has gone.
- Add to phone calendar uses `createEventInCalendarAsync` from `expo-calendar/legacy`: the
  system's own add-event screen, where the reader picks the calendar and confirms. On Android
  it is an ACTION_INSERT intent and on iOS 17+ EKEventEditViewController; neither needs a
  calendar permission, so the app requests none, has no calendar config plugin and never reads
  calendars or reminders. iOS 16 would need full calendar access for the same screen, so there
  the app says so and offers the `.ics` file. The event is pre-filled with the title, cinema and
  address, exact UTC start (time zone Europe/London), the estimated end when the runtime is
  known, and notes with formats, screen, notes, the booking link and how the end was worked out.
  With no runtime the end is left to the calendar app, and the notes and the result say it is
  unknown. Android only reports that its calendar app was opened, so the app says exactly that;
  iOS reports saved or cancelled.
- Share .ics file and the agenda's Export all saved screenings (.ics) build the file with
  core's `calendarFile` (`src/calendar/export.ts`). Saved screenings keep their IDs; an unsaved
  one gets the SHA-256 of `screeningKey`, the ID the service would give it, so its UID stays the
  same if it is saved later. Export all includes Upcoming and Past and says so. The file is
  written as UTF-8 to `cache/calendar-export/` and shared with `expo-sharing` (text/calendar,
  UTI com.apple.ical.ics); earlier files are removed before the next export, never while a
  share may still be reading one. The share sheet does not report a choice, so nothing is
  claimed afterwards. Copies are snapshots: removing a saved screening, signing out or deleting
  the account leaves phone-calendar events and shared files alone, and the agenda says so.

Checked on the Android 14 emulator in Expo Go: the action sheet, Back closing it, Add to
phone calendar opening Google Calendar (from film details and from the agenda) and the
returned message with a known and an unknown end, Share .ics file and Export all opening the
system share sheet with `readograph-screening.ics` / `readograph-saved-screenings.ics`,
cancelling the share with no message and no saved-screening change, and 1.6× text. The
emulator's Google Calendar asks for a Google account before showing its editor, so the
pre-filled editor itself was not seen; installing an account-free calendar app (Etar) was not
possible in this session. The `.ics` contents, UID stability, folding, unknown end and editor
outcomes are covered by `export.test.ts`. Still pending: the Android editor with a signed-in
calendar app, an `.ics` import into a calendar app, iOS 17+ EKEventEditViewController
(saved/cancelled), iOS 16 fallback, the iOS share sheet, and physical phones.

## Display settings (plan 05A)

- `src/display/display.ts` holds the pure rules and `src/display/provider.tsx` the state, above
  every tab. The state starts from a copy of core's `DEFAULT_DISPLAY` and is never written to
  storage, so a new app process starts from the defaults; the session token, guest cinemas and
  the stored List/Posters choice keep their own persistence.
- Account → Settings (`src/settings/`, board "05 · Settings") offers Title and original title /
  Title only / Original title, the rating order with up and down buttons (disabled at the ends,
  announced to screen readers), Hide ratings in My watchlist, and links to the website's Privacy
  and What's new pages.
- Films, Radar, Events, film details and the List ⇄ Posters morph read the same state. Title
  sorting and its tie-breaks use the displayed title. A list row shows the first rating in the
  reader's order, or the rating an explicitly chosen rating sort uses. With Hide ratings on and
  the view's own My watchlist filter selected, rows, their accessibility labels and the detail
  screen show no rating; the chosen sort and the catalogue data are unchanged.

Checked on the Android 14 emulator in Expo Go against local Functions/D1 with seeded
`watchlist_items`: each title mode in Films, Radar and details, a reordered rating in rows and
details, Hide ratings with My watchlist on and off (list, row labels from `uiautomator`, details,
List ⇄ Posters frames), defaults after the app reloaded with the reader still signed in, the
Privacy link, and 1.6× text. Still pending: TalkBack/VoiceOver reading of the radio group and
the move announcements, iOS runtime and physical phones.

## Weekly email settings (plan 05B)

- `src/settings/email-store.ts` is the pure store and `src/settings/email-provider.tsx` binds it
  to the session's authentication generation above the tabs (so an unsaved choice survives a
  visit to Profile). It reads `GET /api/me` on sign-in, on Settings focus and on returning to the
  foreground. Unsaved choices are kept apart from the server values: a read never replaces them,
  and a choice that matches the server again stops being unsaved.
- Settings → Weekly email: Watchlist screenings (Off or a weekday, chosen in an action sheet
  that marks Wednesday as suggested while the email is off) and Films in common with friends.
  Save sends `{ digestWeekday }` to `PUT /api/me`, then `{ friendsDigest }` to
  `PUT /api/friends/profile`, each only when it changed, then reads the account again and says
  "saved" only for values the service kept. If it kept something else (the server turns the
  email off when the Letterboxd username was removed elsewhere), a neutral line explains why. A
  failed save keeps what was not yet confirmed and says why; Discard returns to the server's
  values. Without a Readograph username the friends switch shows off and cannot be changed.
- The watchlist email needs a saved Letterboxd username and the friends option a Readograph
  username; without them the control is disabled and "Set up in Profile" opens Profile. New
  accounts stay off; connecting Letterboxd does not turn the email on. Guests see Sign in.
- The website edits the same fields. There is no server versioning: the last save from either
  client wins, and the other shows it on its next read.

Checked on the Android 14 emulator in Expo Go against local Functions/D1: choosing and saving a
day (only `PUT /api/me` in the wrangler log; the Letterboxd username kept), the friends option
after setting a Readograph username (only `PUT /api/friends/profile`), a change made through
the API as the website does appearing after returning to the foreground, an unsaved choice
surviving such a read, Discard, a failed save with the API unreachable and its retry, the
setup rows, the guest state after sign-out and 1.6× text. No digest was sent. Store tests cover
late responses after an account change, a read overlapping a save and malformed responses.
Still pending: iOS (ActionSheetIOS, switch), TalkBack/VoiceOver and physical phones.

## Analytics consent (plan 05C)

- `src/analytics/consent.ts`: the per-install choice in AsyncStorage
  (`readograph.analytics-consent.v1`, `{"v":1,"enabled":…}`). Off while it loads, with nothing
  valid stored, and when the phone cannot read or save it (Settings says so). Turning it off
  applies at once; turning it on applies only after the choice is saved. A slow first read
  cannot override a newer choice. Display settings and sign-out never change it.
- The stored choice fails safe. Turning it off first writes a marker
  (`readograph.analytics-consent.off-pending.v1`), then "off" (or removes the record); while the
  marker exists, every start treats the choice as off and retries the cleanup. A failed opt-in
  rewrites or removes the record, so an "on" the reader never saw cannot apply after a restart.
  Only when nothing at all can be stored does Settings say the choice may come back on restart.
- **Account requests always send `X-Analytics-Enabled: 0`, whatever the choice** (pending the
  maintainer's decision). With `1`, the server records its own events (sign-in, watchlist, email
  and account changes, deletion) under `account:<user id>`, which the Settings text ("anonymous")
  does not cover. `src/analytics/account-header.ts` is the single place to change if server-side
  events should follow the choice later; the Settings description and the privacy page must then
  say that those events are tied to the account.
- `src/analytics/client.ts` is the only capture boundary; there is no analytics SDK, so no
  automatic screen or touch capture, replay, location or device data. Events (`film_opened`,
  `film_view_changed`, `booking_clicked`, `screening_details_clicked`) are checked against
  core's event list and reduced to core's allowlisted properties, then sent to
  `POSTHOG_HOST/capture/` a few seconds later. The distinct ID is random, held in memory only
  and replaced on sign-in, sign-out, account change, app start and opt-out; opt-out also drops
  queued events and cancels any request in flight. Each request has its own 10-second timeout,
  so one slow request never drops the rest of a batch. Failures are ignored. Development bundles
  send nothing unless `EXPO_PUBLIC_ANALYTICS_URL` points at a local test endpoint.
- Settings → Privacy: Share usage analytics, with a plain description of what is and is not
  sent. Details: `docs/analytics.md`, "Phone app".

Checked on the Android 14 emulator in Expo Go with a local logging proxy in front of the
account API and a local capture stub (IDs hashed in the log): as a guest and after signing in,
with analytics off, no event was sent and every account request carried
`X-Analytics-Enabled: 0`; after opting in, requests carried `1` (since changed to always `0`,
covered by `analytics.test.ts`) and opening a film and switching
to Posters each sent one event with only allowlisted properties; after an app restart the choice
held; a film opened less than five seconds before opting out was never sent; sign-out started a
new ID with `signed_in: false`; 1.6× text. Storage failures, malformed stored values, the SDK-free
fallbacks and service failures are covered by `analytics.test.ts`. No production event was sent.
Still pending: iOS, TalkBack/VoiceOver, physical phones, and a release build sending to the
production proxy (not done, to keep test events out of production data).

## Friends (plan 06A)

- `src/friends/store.ts` is the pure store and `src/friends/provider.tsx` binds it to the
  session's authentication generation above the tabs. It reads `GET /api/friends` on sign-in,
  when a Friends screen gains focus and on returning to the foreground while one is focused;
  it never polls. Responses go through core's `readFriends`/`readFriendLists`/
  `readFriendMutation`. A failed refresh keeps the last good data for the same account with a
  banner and Try again. Everything is in memory; a sign-out, account switch or new
  authentication generation clears it and discards late replies.
- Friends' lists come only from `POST /api/friends/watchlists`, for accepted friends with an
  import, at most 20 per request, and only again when that friend's import time changes. A
  response that does not answer for exactly the friends asked for, or a 409, marks those lists
  failed (never empty) and offers Reload friends. An imported empty list is a real empty list.
- Screens (boards "06 · Friends" to "06 · No friends yet"): the friends list, with "N films you
  both want to see" (`src/friends/overlap.ts`: the reader's and the friend's lists, matched by
  slug, films with a screening listed only; hidden while either list is unavailable), "Hasn't
  connected Letterboxd yet" or "Hasn't imported a watchlist yet"; a Friend requests row with
  the received count; Friend requests (Received with Accept/Decline, Sent with Cancel); Add
  friend (Readograph username only, the reader's own username with Share through the system
  share sheet, plain text); a friend's page (last import, the first three shared films as
  film rows that open the film inside the Friends stack, and Remove friend). Decline and
  Remove ask first with the shared action sheet. A guest sees Sign in; a reader without a
  Readograph username is sent to Profile before Add friend or Share.
- Mutations are serialised. Duplicates, the reader's own username and an existing request in
  either direction are explained without a request; the server's 404/409/429 messages are
  shown (a rate limit also says when to try again), the entered username is kept on failure,
  and a 404/409 reads the list again. Success messages are neutral and clear when the screen
  loses focus.

Checked on the Android 14 emulator in Expo Go against local Functions/D1 with seven local
accounts: guest, signed in without a Readograph username (and its Open Profile handoff), no
friends with pending requests, received and sent groups, accept, decline (action sheet),
cancel, an unknown username, a duplicate, a sent request, the share sheet, friends with and
without imported watchlists, the friend page and a film opened from it with Back, a failed
removal with the API stopped and its retry, the last-good banner and Try again, and 1.6×
text. Store tests cover list batching, revocation during a read, malformed responses,
serialised mutations and late replies after an account change. Still pending: iOS (action
sheet, share sheet, header button), TalkBack/VoiceOver and physical phones.

## Find a film together (plan 06B)

- `src/friends/comparison.ts` is the pure selector. Sources have explicit keys: `you`,
  `f:<friend ID>` and `t:<Letterboxd username>`. On everyone's list is the intersection of the
  ticked lists, On anyone's list the union; the reader's own list is one source like any
  other. Nothing ticked, a list still loading and an unusable list are their own results,
  never every film and never an empty success. Duplicate keys count once; at most 20 lists.
- `src/friends/together-store.ts` keeps the ticks, the mode and public lists in memory for the
  app session (Films and back keeps them; restarting the app, signing in or out or changing
  account clears them). Public lists are read only through `POST /api/watchlists/public`, page
  by page, without the reader's session; every page must match the first page's count and
  page total and add new films, and the total must match the count. A Retry-After of up to
  15 seconds is waited out with a cancellable timer (four retries at most); a longer one fails
  with the time to try again. Cancel and a failed re-read keep an earlier good copy and never
  publish part of a list. Nothing is saved, no friend request is sent and `/api/me` is never
  touched.
- `src/friends/together-sheet.tsx` (board "06 · Find a film together"): the iOS page sheet or
  an Android bottom sheet over a dimmed backdrop. Who's coming has You (ticked by default when
  the reader's list is usable; otherwise disabled with the reason), each accepted friend
  (disabled with the reason when there is no usable import), public lists with progress,
  Cancel, Retry and Remove, and "+ Add someone by Letterboxd username". On everyone's list /
  On anyone's list is a radio group; the heading counts films with a screening listed. Reset
  restores the default ticks and mode and keeps public lists unticked. Opened from the Friends
  footer, the no-friends and guest states (Compare Letterboxd watchlists) and a friend's
  Compare with more friends (that friend ticked). A friend who is removed is unticked.

Checked on the Android 14 emulator in Expo Go against local Functions/D1, with public lists
served from rows inserted into the local `public_watchlist_pages` cache (no Letterboxd
requests): Everyone and Anyone with You on and off, an added public list, an empty public
list giving 0 films, a list whose pages change (failed, Retry, Remove), nothing ticked,
Reset, a friend without an import disabled, Compare with more friends, a guest comparing a
public list, the lists cleared by restarting the app and by signing in, the keyboard and
1.6× text. Store tests cover pagination, page/count changes, duplicates, malformed replies,
429 waits and limits, cancellation, upstream failure, the 20-list limit with You, and
account changes. Still pending: iOS (page sheet, keyboard), TalkBack/VoiceOver for the
checkbox and radio roles, reading a real public Letterboxd list, and physical phones.

## Comparisons in Films (plan 06C)

- **Show N films** in the sheet and **See all N films** on a friend's page put the
  comparison (its source keys, mode and the names shown) in the session store
  (`together-store.ts` `apply`), reset only the Films home store with `filmsHomeReset`
  (search and every other filter cleared, sort and List/Posters kept, first result) and call
  `router.dismissTo("/films")`. Discover's stores are untouched.
- `usePersonal()` carries the comparison only when the screen's ViewScope is the Films home
  store, as `Personal.comparison` (`ready` with catalogue film IDs, `loading`, or
  `unavailable` with the reason). `filters/results.ts` restricts films, events, facet and
  decade counts through `personalFilter`, before the core selectors, so the Filters count and
  the list agree; with My watchlist on as well, the two are intersected. A comparison that
  cannot be used gives no films and `ListEmpty` explains it (`friends/comparison-empty.tsx`:
  Change who's coming, Remove the comparison), never every film. Friends' counts, the friend page
  and the sheet's count use `homeFilms`, the same selectors, so they match the list opened.
- The chip ("With sam_reads", "With 3 people") comes first in the chip row; tapping it
  reopens the sheet with that comparison ticked, its × and Clear all remove it, and it adds
  one to the Filters button's count. Reset all in Filters and See my watchlist remove it too.
  Removing it returns the list to its first film. Own watchlist markers and the hide-ratings
  choice are unchanged. Signing in or out or changing account clears it with the rest of the
  session state; nothing about it is saved.

Checked on the Android 14 emulator in Expo Go: Show 4 films with You + sam_reads (chip,
badge, 4 films), the chip reopening the sheet with the same ticks, three people On anyone's
list (8 films) with the Filters sheet showing the same count and My watchlist intersecting
(6), Reset all clearing it, a friend's See all, a friend removed by them afterwards
(explained, with Change who's coming and Remove the comparison), Discover unaffected, the chip's ×
returning to the top, sign-out clearing it, and a guest's public list in Films at 1.6× text.
Still pending: iOS, screen readers for the split chip (label and × as two buttons), phones.
Follow-ups from review: the chip does not yet say when a list in the comparison is an older
copy (a failed re-read or an old import; the sheet says so), and every `usePersonal()` caller
subscribes to the whole Find a film together store, so public-list progress re-renders
screens that show no comparison (a cost, not a wrong result).

## Catalogue loading (plan section B)

`mobile/src/catalogue/` implements the loading rules; the pure part is tested under Vitest.

| File           | Role                                                                             |
| -------------- | -------------------------------------------------------------------------------- |
| `loader.ts`    | Fetches `${SITE_ORIGIN}/catalogue.json` and the files it names; rules 2, 4 and 5 |
| `cache.ts`     | One JSON file per generation; reads the newest that passes the checks            |
| `files.ts`     | The cache folder on the device (`expo-file-system`, the app's cache directory)   |
| `store.ts`     | What screens read; rule 1 at launch, rule 3 on returning to the foreground       |
| `provider.tsx` | Wires the store to React and to `AppState`                                       |

- A missing data file is any 404, any `text/html` response and any body that is not JSON.
  Cloudflare Pages serves the site in SPA mode, so a missing `/data/*` file returns 200 with the
  index page. The loader then reads the manifest once more and retries.
- The cache is written as a new file per `generatedAt`, then older files are deleted. An
  interrupted write leaves a file that fails to parse, and the previous one is used.
- `ACCEPTED_SCHEMAS` in `loader.ts` lists the schema versions the app reads. After a breaking
  bump of `DATA_SCHEMA_VERSION`, keep the previous version there for 30 days (`AGENTS.md`).
- A newer schema keeps the cached catalogue on screen with a banner asking for an app update.

## Navigation

- `app/(tabs)/_layout.tsx` renders four tabs: Films, Discover, Friends, Account.
  Each tab folder has its own native stack, so the film detail is pushed inside its tab.
- Films and `discover/[collection]` share `src/navigation/list-stack.tsx`: the list, film
  detail (`[id].tsx`) and Filters sheet (`filters.tsx`). Discover's index has Browse, Events
  and Radar peer tabs. Each category gets its own session `ViewState` store through
  `ViewScope` (`src/films/view-context.tsx`), shared by its list, detail and sheet. Android's
  modal receives the originating store. Category path/type constraints survive Reset all;
  unrelated categories and Films retain their own choices. Film detail and filters use the
  current list route (`src/navigation/list-route.tsx`) so Back stays inside the category.
- `src/discovery/categories.ts` defines the categories and computes overview counts/covers
  with the same core selectors as results. Covers only come from matching films. Collection
  results reuse `src/films/films-screen.tsx`, `src/discovery/events-screen.tsx` and
  `src/discovery/radar-screen.tsx`; Release calendar and Retrospectives retain their grouping.
- Friends has its own stack (plan 06, "Friends" below). Account exposes Profile, Calendar and Settings directly
  below its title. Profile uses real accounts; Calendar and Settings remain placeholders.
  The removed My films tab does not ship demonstration account data.
- **Tabs fallback.** Native tabs are stable since SDK 58 and are imported from
  `expo-router/native-tabs` (the `unstable-native-tabs` path is deprecated). The fallback is
  kept until the device checks pass: set `USE_NATIVE_TABS = false` in
  `mobile/src/navigation/tabs.ts` and the same route files render in Expo Router's JavaScript
  `Tabs`, with the same labels and symbols. Nothing else changes. Once native tabs pass on both
  platforms, the switch and `javascript-tabs.tsx` can be removed.
- Headers are the native stack's, in the masthead red, with the wordmark as the Films title,
  centred on iOS and at the left edge on Android as mock-up 1 draws them.
- **Links that wrap a pressable.** `<Link asChild>` renders Radix's `Slot`, which merges the
  link's props into its child and merges `style` as an object spread. A `Pressable` function
  style (`style={({ pressed }) => …}`) spreads to nothing, so the child loses every layout
  style, and Expo Router rejects an array style there in development. Make the child
  `LinkPressable` (`src/ui/link-pressable.tsx`), which takes one style object and a
  `pressedStyle`.
- The launch URL `/` belongs to no tab, so `app/index.tsx` redirects it to `/films`.
  Expo Router 58 changes the default on iOS 26 and later to a transparent header with the
  content drawn underneath and the system's fonts. `app/_layout.tsx` calls
  `enableLegacyHeaderAppearance()` to keep the opaque red header of the approved design. Expo
  marks that function deprecated and plans to remove it, so the header needs a redesign for the
  system appearance before a later SDK; Android headers are unaffected.

## Text and touch sizes

`src/ui/tokens.ts` owns the phone scale: body 18 pt/sp, floor 14 pt/sp, and larger title
steps. `Text` and `SheetTextInput` explicitly allow system font scaling with the shared 1.6×
maximum. Native navigation bars retain their platform defaults. Touch targets use a 48-point/dp
minimum on both platforms. Controls and text rows grow or wrap rather than using fixed text
heights; active-filter badges grow with their text. Check both ordinary and enlarged system
text when changing these shared components.

## Discovery (PR 5)

- **Filters sheet.** iOS keeps the native `formSheet` route with one tall detent, a grabber
  and 12-point corners. Android uses `AndroidFiltersProvider` above the native tabs: a
  transparent native modal window containing a `BottomSheetModal` with one 92% snap point, 45% black backdrop, pan down to close and keyboard
  resize handling. The toolbar opens the modal directly; the route forwards Android deep
  links to it. `SheetScrollView` and `SheetTextInput` select the library's gesture/keyboard-aware
  controls inside that modal and ordinary React Native controls in the iOS sheet. The modal
  wraps its content in the selected tab's `ViewScope`, so counts and filters stay scoped.
  The native window isolates TalkBack from the background and measures its own safe areas. Its
  Back callback goes from a facet to the group list, then dismisses the modal. All exits use the same
  dismissal and restore accessibility focus after the list is made accessible again.
- **Screening dates.** Day offers Today, Tomorrow, Weekend and Week above a Monday-first
  month calendar. Only dates with matching listings can be newly selected; existing choices
  can always be cleared. Exact dates support multiple choices and exclusions, using the
  website’s IDs and selection rules. Counts still come from each tab’s screening matcher.
- The sheet owns no state. Every change writes straight to the tab's store, so the list behind
  updates live. Top to bottom: the quick filters from core's `shortcutItems` in capitals (MY
  WATCHLIST waits for plan 03; MY CINEMAS is always shown through the mobile adapter, see
  "My cinemas"; NEAR ME opens Near me), search,
  When (day, time), Where (cinema with the independent toggle, borough, membership), What
  (genre, format, language, year by decade, accessibility), Only show (sold out, under two
  hours), and a footer bar with Reset all and Show N films. A row opens its options in a dedicated
  view with a back control; only that facet mounts. Back (including Android native back) returns
  to the group list before closing Filters. The live count and footer stay visible.
- **Keeping the sheet fast.** Counting the options of all nine facets takes about 2.6 seconds in
  a release build, so a facet builds and counts its options only while it is open
  (core's `facetCounts` and `eventFacetCounts` take an optional list of facets), the Year row counts its decades when it
  opens, and the heading's count reuses the list's last result (`src/filters/results.ts`). Do not
  compute counts for closed rows when the sheet mounts.
- Differences from the website's sheet: the year row offers decades only, the time row has no
  From and Until fields (no time picker dependency; a time range set elsewhere still shows and
  clears as a chip), and the day row is a list rather than the website's calendar.
- **Active-filter chips** (`src/films/chips.ts`) list one chip per choice and end with Clear
  all, which keeps the search text and the sort. The Filters button's badge uses the website's
  count.
- **Near me** runs inside the sheet: foreground permission (explained before the system
  prompt), one position at balanced accuracy, the cinemas within 1 to 10 miles through core's
  `nearbyVenues` (which tests each distance with `withinRadius`). Refused for good, it explains
  and offers Settings. Applying it sets a temporary cinema filter, as on the website.
- **List ⇄ Posters.** The choice is stored in AsyncStorage as `london-cine.film-view.v1`
  ("list" or "posters") and offered only where core's `supportsPosters` is true. The morph is a
  FLIP overlay (`src/films/use-morph.ts`, maths in `morph.ts`): it reads the visible cells from
  FlashList's own layouts (`getLayout`) instead of a native `measure`. It mounts the overlay at
  the start rectangles and waits for its native layout event. One shared opacity swaps cells
  and overlay in the same UI frame before React switches `numColumns` (FlashList 2 swaps its
  layout manager without remounting). It restores the anchor film's offset, then flies every
  visible poster from one shared progress value with the plan's timings. Catalogue controls
  wait during the morph, but List/Posters stays available for a second tap to reverse it; poster
  taps wait until it settles. Each overlay mount has an ID so
  late layout events cannot release another morph, and unmount cancels a pending handoff.
- FlashList 2's grid gives the shorter cells of each row a `minHeight`, and its linear layout
  keeps that value after `numColumns` goes back to 1, which left 187-point rows after Posters →
  List. `src/films/grid-heights.ts` clears it before every switch to the list; remove it once
  FlashList resets `minHeight` itself (still present in 2.3.3).
- **Switches**, one constant each in `src/ui/motion.ts`:
  - `MORPH_STYLE = "flip"`. Set `"crossFade"` for the plan's fallback, a 160 ms fade with the
    scroll anchor kept. Reduced motion always uses a 120 ms fade.
  - `IOS_POSTER_TRANSITION = "zoom"`: Expo Router's `Link.AppleZoom` and
    `Link.AppleZoomTarget` (iOS 18 and later; earlier iOS gets the push by itself, because the
    component falls back to a plain wrapper). `"push"` turns it off.
  - `ANDROID_POSTER_TRANSITION = "fade"`: the container transform needs Reanimated's
    shared-element transitions, which 4.7.1 still keeps behind the experimental static flag
    `ENABLE_SHARED_ELEMENT_TRANSITIONS` (default false), and Expo Router 58 adds no Android
    equivalent of the zoom. Android therefore uses the plan's fallback: the
    standard push with the detail poster fading in over 160 ms. `"push"` turns the fade off.
- **Events** groups by London date with the website's two views and event types; **Radar**
  shows one section at a time (few screenings soon, 35mm and 70mm, IMAX) with the website's line
  explaining why each film is listed. The Release calendar and Retrospectives keep the
  website's group headings in the list and the grid.

### Android Back bridge

`plugins/with-android-back.cjs` keeps predictive Back enabled on Android 13–15. React Native
0.88 registers its AndroidX dispatcher bridge only on Android 16 and newer; on the older
versions, the system otherwise bypasses `BackHandler` and leaves the app. The config plugin
registers the same bridge for API 33–35 and disables it around an unhandled default exit to
avoid recursion. Remove it when React Native covers those API levels. Verify the group → root
→ Films → home sequence and reopening the app whenever upgrading React Native.

## Theme and motion

- `mobile/src/ui/tokens.ts` transcribes the website's dark Picturehouse colours and the
  `--text-1` to `--text-9` scale (13 to 42 points, body 16). Screens use no other colours or
  font sizes. The app is dark only (`userInterfaceStyle: "dark"`); a light set would be a second
  palette in the same file.
- `mobile/src/ui/motion.ts` holds the easing (`Easing.bezier(0.2, 0.8, 0.2, 1)`) and the
  transition switches; the durations live in `motion-values.ts` so the morph maths can be
  unit-tested without React Native.
- **Fonts.** League Spartan (SIL Open Font License) is embedded from the upstream TTFs
  (`mobile/assets/fonts/SOURCE.txt`). Clash Display is not embedded: Fontshare's licence, as
  recorded in `public/fonts/fontshare/SOURCE.txt`, covers self-hosting on the website and not
  redistributing the font files, and an app binary and this public repository would both
  redistribute them. The wordmark is therefore `mobile/assets/images/wordmark.png`, a 3×
  screenshot of the website's masthead at 390 points (rendered with Playwright from
  `npm run preview` with fixture data). Re-render it the same way if the masthead changes.

## Device checks

Every check below needs a real phone. On the Android emulator (November 2026) native tabs,
native stacks, League Spartan, the wordmark and the release-build Filters sheet looked right;
that does not replace the phone checks, and iOS has not been run at all. PR 0's spike (plan
section "PR 0") could not run on this machine, so its eight items are folded in here.

1. Core on Hermes: accent folding in search, numeric title sorting and Europe/London dates match
   the Vitest results on iPhone and Android.
2. Native tabs and native stacks on both platforms; otherwise switch to the JavaScript tabs.
3. FlashList scrolls about 1,500 films without dropped frames on a mid-range Android phone;
   the films file downloads in under three seconds on mobile data.
4. An EAS preview build installs on dio's phone.
5. League Spartan renders on both platforms; the wordmark image is sharp in the header.
6. The Filters drawer's eight checks (PR 5).
7. The List ⇄ Posters morph (PR 5).
8. The iOS zoom transition and the Android poster fade that stands in for the container
   transform (PR 5).

PR 4's and PR 5's own device checks are listed in their pull requests.
