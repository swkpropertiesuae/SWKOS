# SWK Inside — native messenger for the SWK team

SWK Inside is the Android messenger for everything a sales agent does on the phone, in a clean light
design. It is live with SWK OS: the same accounts, the same data, real-time. On iPhone, staff open
`/inside` in Safari and add it to the Home Screen (same screens, see `/get-inside`).

| Tab | What it does |
| --- | --- |
| **Chats** | Team chat (one-to-one and groups, replies, read ticks, typing) and the company WhatsApp Business inbox. Agents see only WhatsApp conversations of leads assigned to them. |
| **Calls** | **Team**: free voice and video calls to colleagues over the internet (1:1 and group, add people during a call), also from the call buttons at the top of every chat. **Phone line**: SWK Cloud PBX call history and a dial pad for client numbers (click-to-call: the PBX rings your phone first, then connects the number). |
| **Leads** | Leads assigned to you from the SWK Vault. Call, WhatsApp or SMS without ever seeing a masked number, and add remarks with an outcome, status and follow-up after every call. Owner, Admin and the Operations Manager also get an **Assign** view to give leads to agents masked or unmasked. |
| **Desk** | The Sales Desk: deal board on the 12-stage SWK pipeline, inventory, viewings, NOCs applied and new contacts for the day. Shown to the sales team and management. |
| **You** | Line status (no Cloud PBX balance is ever shown), **Instant alerts** (one-tap fixes for notifications, background running and full-screen calls), app lock with fingerprint / face, the SWK Real Estate Academy, sign out. |

## Live connection, like WhatsApp

- **App open**: one Server-Sent Events stream to `GET /api/inside/stream` (chat, calls, PBX,
  notifications and Inside events). It reconnects with back-off and screens fall back to polling.
- **App closed**: the native module `modules/swk-live` runs a foreground service that keeps the
  same stream open (with the small "SWK Inside is connected" notification). It shows:
  - chat messages, grouped per chat, with **Reply** and **Mark as read** buttons;
  - incoming team calls **full screen over the lock screen**, ringing with the phone's ringtone,
    with Answer / Decline (`IncomingCallActivity`), and missed-call notices;
  - leads and other SWK OS alerts.
  It restarts after a reboot or an app update, reconnects when the network changes, and keeps the
  microphone running during a call when you switch apps. No Firebase is needed for this.
- **Backup push**: when the build includes `google-services.json` and SWK OS has
  `FCM_SERVICE_ACCOUNT_JSON`, the phone also registers its Firebase token. The server skips that
  push while the phone's own connection is open, so nothing shows twice.
- The first time, the app asks (in plain words) to allow background running and full-screen calls.
  Both can be fixed later under **You → Instant alerts**.

## Develop

```bash
cd mobile-inside
npm ci
npx expo start
```

Checks (the same as CI):

```bash
npx tsc --noEmit && npm test && npx expo lint
```

Point the app at another server with `EXPO_PUBLIC_API_URL=https://your-host npx expo start`.

## Build

`.github/workflows/inside-native-build.yml` builds an Android APK + AAB.

Local build (JDK 17 and 21, Android SDK 36):

```bash
npx expo prebuild --platform android --clean
```

```bash
cd android && ./gradlew assembleRelease bundleRelease
```

Release signing for Android uses the repository secrets `INSIDE_ANDROID_KEYSTORE_BASE64`,
`INSIDE_ANDROID_KEYSTORE_PASSWORD`, `INSIDE_ANDROID_KEY_ALIAS` and `INSIDE_ANDROID_KEY_PASSWORD`
(main branch only). EAS profiles are in `eas.json` (`eas build -p android --profile production`).

Package: `ae.swkproperties.inside` · URL scheme: `swkinside://` (`chat/<id>`, `call/<id>`, `lead/<id>`, `leads`, `calls`, `desk`)

Play Console declarations: foreground service type *special use* (company messenger connection) and
*microphone* (active call), `USE_FULL_SCREEN_INTENT` → *calling*, and battery-optimisation exemption →
*messaging app that needs real-time delivery*. The full Google Play checklist (listing text, data safety
answers, graphics in `store/`, reviewer account) is in [PLAY-STORE.md](PLAY-STORE.md); the privacy
policy is served at `/privacy`.
