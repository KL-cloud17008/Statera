# Athanor for Android

Source version **1.3.1** (`versionCode = 6`) uses the website’s cobalt hexagon
on light blue for the adaptive launcher icon and all three shortcuts. Android reads
the launcher icon from the installed APK. Update in place with the original
signing key to keep the existing pairing.

Version 1.3.0 distinguishes scheduled and restart
uploads from manual, setup and foreground syncs. The readiness card keeps
the last confirmed background total when a later check skips every date.
Earlier versions have no source label. The card starts tracking background
uploads after the upgrade. Step connection also links to Training and asks for
confirmation before disconnecting the phone.

The Android app and website share the same live workout logger. Tap **Edit last**
or any logged set under **Session exercises** to edit it and return to the
current entry. The rest timer continues while editing. Press **E** on a keyboard
outside an input field to edit the most recent set.

Version 1.2.0 added automatic background step sync
with a `BOOT_COMPLETED` / `MY_PACKAGE_REPLACED` receiver, foreground catch-up
when the last confirmation is at least 30 minutes old, and an **Auto-Sync Readiness Card** (Health Connect
permissions, Android battery optimization status, last saved day and steps,
skip/retry telemetry, and live `WorkManager` schedule state). It builds on 1.1.1
(`versionCode = 3`), which uses Google Android Browser Helper 2.7.4 and a Trusted
Web Activity for the production website. Training, Weight, Mobility, Steps and
Settings use the same server-rendered pages and existing account. Loading and saving
require an internet connection. Keep Chrome updated.

The package remains `app.athanor.steps` and must be signed with the existing
private key. Version code 6 installs over versions 1 through 5, retaining Health Connect
permissions, Keystore credentials, preferences and the existing WorkManager job.
Do not uninstall the previous companion as part of an upgrade.

The browser helper enables/disables `ManageDataLauncherActivity` during every
launcher startup. It must be registered even when the app does not expose a
separate storage-management screen. Leaving it out causes Android's package
manager to reject that component change. `LauncherActivityTest` validates the
merged manifest and runs the launcher lifecycle on Android API 28 and 35.

`MainActivity` launches the website; `StepConnectionActivity` owns the existing
Health Connect UI. Long-press shortcuts open Training, Weight or Step connection.
A user-clicked `intent://steps` link on `/steps/connect` opens that native screen;
its fallback is `/android`. No pairing codes or device tokens are put into links.

The website serves `/.well-known/assetlinks.json` publicly, with the release
certificate fingerprint. It must return JSON with no login redirect. It verifies
website ownership for the full-screen browser activity; failed verification
falls back to a browser tab with a visible address bar, not a TLS bypass.
Only the production origin is trusted. Exported launcher input is restricted to
ledger pages on that HTTPS origin; arbitrary origins, schemes and traversal are
rejected. There is no JavaScript bridge or native access to the website's login
cookies.

The public APK path stays `/downloads/athanor-steps.apk` for compatibility; the
install page downloads it as `athanor.apk`.

The native **Samsung Health → Health Connect → Athanor** connection is included.
Install at `https://stateraone.vercel.app/android`. Open `/steps/connect` to
create its one-time pairing code, then enter it in the native connection screen.
That connection reads Samsung Health aggregates only: no Google Fit API, email
credentials, Health Connect writes or other Health Connect data are used.

## Build

Use JDK 17, Gradle 8.11.1, Android SDK platform 36 and build tools 35.0.0.
Set `ANDROID_SDK_ROOT`, then run from this directory:

```sh
gradle --no-daemon assembleRelease testReleaseUnitTest lintRelease
```

The minified release build is initially unsigned. Version code 6 is already set
for this update. On Windows, set `JAVA_HOME` and `ANDROID_HOME`, then run the
following from `android-connector` after the build.

```powershell
.\Prepare-Release.ps1
```

This checks the existing signed APK, checksum, website association, package,
versions and health permissions. It aligns the unsigned candidate in a fresh
directory below `app/build/outputs/apk/release`. To sign, make the original
keystore path and password available to the signing process through
`ATHANOR_SIGNING_KEY` and `ATHANOR_SIGNING_PASSWORD`, then run
`.\Prepare-Release.ps1 -Sign`. Keep the key outside the repo and the password
out of shell history and logs. The script checks the certificate for alias
`athanor` before signing and verifies the resulting signature and alignment.
It never modifies public files, installs the APK or deploys the site.

Keep the verified signed 1.3.0 download in place until these checks pass.
Only promote the verified `athanor-steps.apk` and `athanor-steps.apk.sha256`
from the same signed candidate directory to `public/downloads`. Change the
version label in `src/app/android/page.tsx` at the same time. The website
computes the displayed SHA-256 from the actual APK at build time. Re-run web
tests, type checking, lint and the local build. Compare the served APK, page
and checksum against the verified candidate, then repeat after an authorized
deployment. Keep signing material and build directories out of Git.

## Samsung upgrade check

1. Note the existing pairing, a previous workout and a manually corrected daily
   total. Install the verified APK over the existing app using **Update**.
   If Android refuses the update, stop. Never uninstall or clear app data.
2. Open **Step connection**. Confirm the pairing and account time zone are intact
   without creating a new code. If the device key is temporarily unavailable,
   unlock the phone and retry. Check step and background read permissions.
3. Use **Sync now**, then compare an unedited day with Samsung Health. Verify
   the manual entry and previous workout are unchanged. Confirm one hourly
   worker is scheduled. Check Samsung's Sleeping apps lists separately.
4. For a completed day in the last seven days since pairing, verify the
   Samsung Health entry in Health Connect. Pick a date without a manual
   Athanor entry. Run **Sync now** twice and check one matching daily total.
5. Check a later upload with the app closed, then after reboot and after a
   local midnight. Check **Last background upload** for **Scheduled** with
   a time during the night. Verify that opening the app and using **Sync now**
   preserve this row. A skipped background check does not count as a saved total.

## Behavior and operational limits

- Uses Health Connect's `StepsRecord.COUNT_TOTAL` aggregation, filtered to
  `com.sec.android.app.shealth`. Missing data is skipped, not fabricated as zero.
- Requests read steps and, when available, background reading. WorkManager runs
  approximately hourly on a connected network; Android battery restrictions and
  Health Connect/Samsung publication delays can defer uploads. A manual sync is
  available in the app.
- Boot and upgrade events enqueue one network-constrained recovery job. Unavailable
  device keys leave the encrypted pairing untouched. HTTP 401 and 409 pause
  automatic uploads until a successful manual retry or explicit reconnection.
- Daily boundaries use the account time zone. A mismatch with the phone requires
  explicit confirmation; changing the account time zone requires re-pairing.
- Starts on pairing day and catches up at most seven calendar days. It does not
  migrate old Leap Fitness backups. Manual entries/corrections take priority.
- The 60-bit random code expires after ten minutes and is single-use. Pairing
  exchanges it for a 256-bit steps-only device token, encrypted by Android
  Keystore. Server storage contains only hashes. Disconnect revokes that token.
- HTTPS origin is fixed to production. No arbitrary upload destination, telemetry,
  certificate bypass or token logging. App backup is disabled.
- Android 9+ is supported, subject to Health Connect and background-read feature
  availability. Actual Samsung device installation/permissions must be verified
  on the phone; automated unit tests do not replace that check.

## Server storage

The additive migration in `prisma/migrations/20261106_step_sync` creates two
RLS-protected tables with no public access policies. Authenticated pairing setup
can provision those same tables for existing deployments that do not run Prisma
migrations automatically. Public device endpoints never provision schema.
Prisma's server database role must own the tables or otherwise have the required
server-only access. No existing user records are rewritten.

Pairing and all step edits lock the existing user row. Uploaded totals replace
the previous aggregate for that day. Provenance prevents an upload from undoing
a manual correction, including deletion. Clearing or restoring account data
revokes the device before replacing data.
