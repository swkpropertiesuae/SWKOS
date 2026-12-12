# SWK Inside — native messenger for the SWK team

SWK Inside is the standalone Android and iOS app for everything a sales agent does on the phone.
It is live with SWK OS: the same accounts, the same data, real-time.

| Tab | What it does |
| --- | --- |
| **Chats** | Team chat (one-to-one and groups, replies, read ticks, typing) and the company WhatsApp Business inbox. Agents see only WhatsApp conversations of leads assigned to them. |
| **Calls** | SWK Cloud PBX call history and a dial pad. Calls are click-to-call: the PBX rings your phone first, then connects the number. |
| **Leads** | Leads assigned to you from the SWK Vault. Call, WhatsApp or SMS without ever seeing a masked number, and add remarks with an outcome, status and follow-up after every call. Owner, Admin and the Operations Manager also get an **Assign** view to give leads to agents masked or unmasked. |
| **Desk** | The Sales Desk: deal board on the 12-stage SWK pipeline, inventory, viewings, NOCs applied and new contacts for the day. Shown to the sales team and management. |
| **You** | Line status (no Cloud PBX balance is ever shown), app lock with Face ID / fingerprint, the SWK Real Estate Academy, sign out. |

## Live connection

The app keeps one Server-Sent Events stream open to `GET /api/inside/stream`, which multiplexes
chat, PBX, notification and Inside events. If the stream drops it reconnects with back-off, and
screens fall back to polling. Push notifications (Expo) open the right chat or lead when tapped.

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

`.github/workflows/inside-native-build.yml` builds an Android APK + AAB and an unsigned iOS IPA.
Release signing for Android uses the repository secrets `INSIDE_ANDROID_KEYSTORE_BASE64`,
`INSIDE_ANDROID_KEYSTORE_PASSWORD`, `INSIDE_ANDROID_KEY_ALIAS` and `INSIDE_ANDROID_KEY_PASSWORD`
(main branch only). EAS profiles are in `eas.json` (`eas build -p all --profile production`).

Bundle ID / package: `ae.swkproperties.inside` · URL scheme: `swkinside://`
