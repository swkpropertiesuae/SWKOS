# SWK OS phone apps (Android, plus iPhone from the Home Screen)

| Phone | How staff get SWK | Where |
| :--- | :--- | :--- |
| Android | **SWK OS** app (Play Store or `/get-app`) and the **SWK Inside** messenger (`/get-inside`) | `mobile-native/`, `mobile-inside/` |
| iPhone / iPad | Safari → os.swk.properties → Share → **Add to Home Screen**. Same screens as Android, full screen, with notifications (iOS 16.4+) | the web app (`public/manifest.webmanifest`, `public/sw.js`) |

There is no native iPhone build any more: the iPhone app is the installed web app, so it is always
up to date and needs no App Store review. The steps are shown on `/get-app`, `/get-inside`, the
Mobile apps page and in a banner on Home when an iPhone opens SWK in Safari.

Google Play: SWK OS → [`mobile-native/LAUNCH.md`](../mobile-native/LAUNCH.md), SWK Inside →
[`mobile-inside/PLAY-STORE.md`](../mobile-inside/PLAY-STORE.md). Both apps link the public privacy
policy at `/privacy` (`public/privacy.html`), which Google Play requires.

Current versions: SWK OS 4.4.0 (build 65) and SWK Inside 1.2.6 (build 9), from `mobile-native/app.json` and
`mobile-inside/app.json`. Every change to an app raises its build number in three places together:
`src/shared/app-builds.ts`, the app's `app.json` and its workflow; `tests/app-update-status.ts` fails when
they differ. Nobody is asked to update: staff install a new build from `/get-app` or `/get-inside` when they are told to.
`MOBILE_FORCE_UPDATE=true` in `.env` makes older SWK OS builds update before they work again and reminds staff in SWK Inside.

The repository is private. `/get-app` and `/get-inside` download through the server, which reads the build with a
read-only `GITHUB_TOKEN`; nobody sees where the file comes from.

The rest of this page describes the older Capacitor wrapper in `mobile/` (Android only now). It is the same SWK
OS that runs at os.swk.properties: every screen, role and permission is identical to the website
because the app ships the website's own build (`dist/web`) and talks to the same server. What the
app adds is the part a browser cannot do on a phone. The newer Expo app in `mobile-native/` uses the
same package name and a higher version code, so it installs as an update over this one.

| Item | Value |
| :--- | :--- |
| App ID | `ae.swkproperties.os` |
| Version | 5.0.0 (Android versionCode 17) |
| Android | min Android 7 (API 24), target and compile Android 16 (API 36), as Google Play requires from 31 Aug 2026 |
| iPhone / iPad | not a native build: install from Safari with Add to Home Screen (iOS 16.4+ for notifications) |
| Server | `https://os.swk.properties` (set at build time with `SWK_API_BASE`) |

## What the app does that the website cannot

| Feature | Where |
| :--- | :--- |
| Secure sign-in kept in the Android Keystore, fingerprint / face / PIN lock after 45 s in the background or 10 min idle | `SwkSecurePlugin`, `src/web/lib/mobileBridge.ts` |
| Hardware device key (signs check-ins), screenshot and screen-recording protection | `SwkSecurePlugin`, `MainActivity` (FLAG_SECURE) |
| Office QR check-in with the camera, Field Duty live GPS in the background with a visible notification, mock-location detection | `SwkFieldLocationService`, `SwkSecurePlugin.getFix` |
| Incoming SIP calls on the lock screen, call audio kept alive while the phone is locked | `SwkIncomingCallService`, `SwkCallForegroundService` |
| Push notifications (Firebase) | `@capacitor/push-notifications` |
| **Android back button**: closes the open menu, sheet or dialog first, then goes back a screen; on Home, "Press back again to leave" then the app goes to the background | `src/web/lib/nativeShell.ts` |
| **Exports and PDFs** (Excel, CSV, statements, invoices): Android saves to *Downloads/SWK OS* and offers "Open with" | `SwkSecurePlugin.saveFile`, `nativeShell.ts` |
| **Print buttons** open the phone's print dialog (also offers Save as PDF) | `SwkSecurePlugin.printPage` |
| Links to other websites open in an in-app browser sheet; WhatsApp, phone and email links open those apps | `@capacitor/browser`, `nativeShell.ts` |
| Offline / back-online notice; saved changes sync when the connection returns | `@capacitor/network`, `nativeShell.ts` |
| Android 15/16 edge-to-edge: brand petrol status-bar strip, header and bottom dock clear the status and gesture bars | Capacitor `SystemBars`, `src/web/styles/native-app.css` |
| Bottom dock steps aside while the keyboard is open; light haptic on dock taps | `@capacitor/keyboard`, `@capacitor/haptics` |
| Branded splash (SWK emblem on petrol), adaptive and themed (Android 13) launcher icon | `res/values/styles.xml`, `mipmap-anydpi-v26` |

### Download size

The launch films, slide decks, brochures and payment plans under `public/media/launches` (about
70 MB) and the print-size brand masters are **not** packed into the app. `mobile/scripts/sync-web.mjs`
lists them in `REMOTE_ASSETS` and the app streams or opens them from the live server when someone
taps them. The release APK is about 39 MB instead of about 136 MB. Photos shown on screens stay in
the app so catalogue pages open instantly.

## Building

Prerequisites: Node 22, JDK 21, Android SDK platform 36 and build-tools 36.

```bash
npm ci && npm run build
```

```bash
cd mobile && npm ci
```

```bash
npm run android:debug        # debug APK, app/build/outputs/apk/debug
```

```bash
npm run android:release      # release APK + Play bundle (AAB), needs the signing variables below
```

Release signing comes only from environment variables (never committed): `SWK_KEYSTORE_FILE`,
`SWK_KEYSTORE_PASSWORD`, `SWK_KEY_ALIAS`, `SWK_KEY_PASSWORD`. In GitHub Actions they are the
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
secrets; add `GOOGLE_SERVICES_JSON_BASE64` to switch on Android push. The **SWK OS Mobile Builds**
workflow builds the APK and the AAB on every change to `mobile/` or the web
app, and refuses a release APK that is debuggable or does not target API 36.

## Testing

`tests/mobile-app-ui.mjs` runs the real server and drives the built app at phone size with a
Capacitor Android bridge, checking the back button, file saving, printing, links, safe areas,
streamed media, the offline notice and the keyboard. It runs in CI with the other browser suites.

```bash
npm run build && node tests/mobile-app-ui.mjs
```

Before each store release, also check on one real Android phone: sign in, lock and unlock with
fingerprint, QR check-in, export a list to Excel, print a deal file, start and
end Field Duty, and receive a push notification.

## Store submission checklist

**Google Play** (Play Console, app `ae.swkproperties.os`)

- Start *SWK OS Mobile Builds* by hand on `main` (GitHub, Actions, Run workflow) and upload
  `SWK-OS-PlayStore.aab` from its artifact, signed with the upload key. The file is kept for 3 days.
- *Foreground service* declaration: `location` (Field Duty: live location while an agent is on a
  viewing; the agent starts and ends it, a notification is shown throughout) and `microphone`
  (keeps call audio running for an active SIP call). Attach a short screen recording of each.
- *Location permissions*: foreground only; the app does not request background location.
- *Data safety*: name, email, phone, precise location, photos, audio (calls), user IDs, device
  IDs; collected for app functionality, encrypted in transit, not shared, not sold; users can ask
  for deletion (see `docs/legal/CLIENT-PRIVACY-NOTICE.md`).
- Distribution: internal staff app, so publish to a *closed testing* or *private (managed Google
  Play)* track for the company, unless the client portal should be public.
- App access for review: give Google a reviewer account (demo workspace) in *App content → App access*.

**iPhone** needs no store submission: staff add SWK to the Home Screen from Safari. Check once per
release on a real iPhone that sign-in, notifications (after tapping *Turn on notifications*) and the
launch screen look right.

## Updating

- Web changes reach the app on the next app build (`npm run build`, then the mobile workflow).
- Bump `versionCode` / `versionName` in `mobile/android/app/build.gradle` for every store upload.
- Web changes reach iPhones instantly (the Home Screen app is the website).
- Certificate pins for os.swk.properties (`mobile/android/pins.json`) expire on 30 Jun 2027.
  Refresh them before then or the app stops connecting.
