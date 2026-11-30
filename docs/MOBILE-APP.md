# SWK OS phone apps (Android and iOS)

The Android and iOS apps are the same SWK OS that runs at os.swk.properties, packaged with
Capacitor 8. Every screen, role and permission is identical to the website because the app ships
the website's own build (`dist/web`) and talks to the same server. What the app adds is the part a
browser cannot do on a phone.

| Item | Value |
| :--- | :--- |
| App ID (both stores) | `ae.swkproperties.os` |
| Version | 5.0.0 (Android versionCode 17, iOS build 9) |
| Android | min Android 7 (API 24), target and compile Android 16 (API 36), as Google Play requires from 31 Aug 2026 |
| iOS | iOS 15 or later, iPhone and iPad |
| Server | `https://os.swk.properties` (set at build time with `SWK_API_BASE`) |

## What the app does that the website cannot

| Feature | Where |
| :--- | :--- |
| Secure sign-in kept in the Android Keystore / iOS Keychain, Face ID / fingerprint / PIN lock after 45 s in the background or 10 min idle | `SwkSecurePlugin`, `src/web/lib/mobileBridge.ts` |
| Hardware device key (signs check-ins), screenshot and screen-recording protection | `SwkSecurePlugin`, `MainActivity` (FLAG_SECURE), `AppDelegate` |
| Office QR check-in with the camera, Field Duty live GPS in the background with a visible notification, mock-location detection | `SwkFieldLocationService`, `SwkSecurePlugin.getFix` |
| Incoming SIP calls on the lock screen (CallKit on iPhone), call audio kept alive while the phone is locked | `SwkCallPushBridge`, `SwkIncomingCallService`, `SwkCallForegroundService` |
| Push notifications (Firebase on Android, APNs on iPhone) | `@capacitor/push-notifications` |
| **Android back button**: closes the open menu, sheet or dialog first, then goes back a screen; on Home, "Press back again to leave" then the app goes to the background | `src/web/lib/nativeShell.ts` |
| **Exports and PDFs** (Excel, CSV, statements, invoices): Android saves to *Downloads/SWK OS* and offers "Open with"; iPhone opens the share sheet (Save to Files, AirDrop, Print, Mail) | `SwkSecurePlugin.saveFile`, `nativeShell.ts` |
| **Print buttons** open the phone's print dialog (also offers Save as PDF) | `SwkSecurePlugin.printPage` |
| Links to other websites open in an in-app browser sheet; WhatsApp, phone and email links open those apps | `@capacitor/browser`, `nativeShell.ts` |
| Offline / back-online notice; saved changes sync when the connection returns | `@capacitor/network`, `nativeShell.ts` |
| Android 15/16 edge-to-edge: brand petrol status-bar strip, header and bottom dock clear the status and gesture bars | Capacitor `SystemBars`, `src/web/styles/native-app.css` |
| Bottom dock steps aside while the keyboard is open; light haptic on dock taps | `@capacitor/keyboard`, `@capacitor/haptics` |
| Branded splash (SWK emblem on petrol), adaptive and themed (Android 13) launcher icon | `res/values/styles.xml`, `mipmap-anydpi-v26`, `LaunchScreen.storyboard` |

### Download size

The launch films, slide decks, brochures and payment plans under `public/media/launches` (about
70 MB) and the print-size brand masters are **not** packed into the app. `mobile/scripts/sync-web.mjs`
lists them in `REMOTE_ASSETS` and the app streams or opens them from the live server when someone
taps them. The release APK is about 39 MB instead of about 136 MB. Photos shown on screens stay in
the app so catalogue pages open instantly.

## Building

Prerequisites: Node 22, JDK 21, Android SDK platform 36 and build-tools 36 (Android), Xcode 16 and
CocoaPods (iOS, on a Mac).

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

```bash
npm run ios:sync && cd ios/App && pod install && open App.xcworkspace
```

Release signing comes only from environment variables (never committed): `SWK_KEYSTORE_FILE`,
`SWK_KEYSTORE_PASSWORD`, `SWK_KEY_ALIAS`, `SWK_KEY_PASSWORD`. In GitHub Actions they are the
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
secrets; add `GOOGLE_SERVICES_JSON_BASE64` to switch on Android push. The **SWK OS Mobile Builds**
workflow builds the APK, the AAB and an unsigned iOS release on every change to `mobile/` or the web
app, and refuses a release APK that is debuggable or does not target API 36.

## Testing

`tests/mobile-app-ui.mjs` runs the real server and drives the built app at phone size with a
Capacitor Android bridge, checking the back button, file saving, printing, links, safe areas,
streamed media, the offline notice and the keyboard. It runs in CI with the other browser suites.

```bash
npm run build && node tests/mobile-app-ui.mjs
```

Before each store release, also check on one real Android phone and one iPhone: sign in, lock and
unlock with fingerprint / Face ID, QR check-in, export a list to Excel, print a deal file, start and
end Field Duty, and receive a push notification.

## Store submission checklist

**Google Play** (Play Console, app `ae.swkproperties.os`)

- Upload `SWK-OS-PlayStore.aab` from the workflow artifact, signed with the upload key.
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

**Apple App Store** (App Store Connect)

- `PrivacyInfo.xcprivacy` declares the same data types (no tracking). Answer the App Privacy
  questions the same way.
- Background modes in use and why: `voip` (CallKit incoming calls), `audio` (active call), `location`
  (Field Duty while active), `remote-notification` (push).
- `ITSAppUsesNonExemptEncryption` is `false` (standard HTTPS only), so no export compliance prompt.
- Provide a reviewer sign-in in *App Review Information*; staff-only apps can also go out through
  Apple Business Manager (Custom App) instead of the public store.

## Updating

- Web changes reach the app on the next app build (`npm run build`, then the mobile workflow).
- Bump `versionCode` / `versionName` in `mobile/android/app/build.gradle` and `MARKETING_VERSION` /
  `CURRENT_PROJECT_VERSION` in the Xcode project for every store upload.
- Certificate pins for os.swk.properties (`mobile/android/pins.json`, and `NSPinnedDomains` in
  `Info.plist`) expire on 30 Jun 2027. Refresh both before then or the app stops connecting.
