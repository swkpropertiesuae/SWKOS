# SWK OS: native Android app

The SWK OS app for staff and management: React Native with Expo SDK 58 and Expo Router. It uses the same server, accounts, roles and records as the web system. Package `ae.swkproperties.os`, version in `app.json`.

iPhone users install SWK OS from Safari with **Add to Home Screen** (steps on `/get-app`). There is no native iPhone build.

## Screens

| Tab | What it shows |
| --- | --- |
| Home | Sky blue header, search, round quick buttons, then today: approvals and team for management; own day, check-in, tasks and clients for staff |
| Pipeline | Leads and deals: staff see only their own, the Manager the departments they manage, the Owner and Admin all |
| Approvals / Tasks | Management decides requests; staff work through their tasks |
| Team / Inbox / Me | People and attendance; messages; profile, tools and settings |

Other screens (`src/app/(app)/`): new enquiries with chat, what each team member did, create a team, business cards and company files, button guide, office check-in, field visit with SOS, field report, daily report, day log and day plan, follow-ups, my numbers to call, calling lists, sheets, expenses, commission statement, Sales Desk, invoices, notes, warnings, documents, letters, scan to PDF, calculators, UAE property search, translator, QR and digital card, Academy, Social Media Studio, notifications. **Me, Legal** opens the software licence, the privacy policy and the open-source notices.

## Security

- Sign-in: `POST /api/v1/auth/login` with the header `X-SWK-Client: native`. The app sends its device id; the server registers the phone and refuses a blocked one. When two-step verification is on, the app asks for the code.
- The session token is kept in the Android Keystore and sent as `Authorization: Bearer`. A session lasts 30 days at most.
- The app talks only to the addresses in `app.json` (`extra.apiBaseUrl`, `fallbackApiBaseUrls`). A user cannot change the server.
- Fingerprint or face unlock is checked by the phone. SWK never receives it.
- Location is used only for check-in, a field visit that the person started, and the arrival reminder, which stays on the phone.

## Develop

```bash
cd mobile-native && npm ci
```

```bash
npx expo run:android
```

Use another server with `EXPO_PUBLIC_API_URL=https://staging.example.com` at build time. Checks, the same as in CI:

```bash
npx tsc --noEmit && npm test && npx expo lint
```

## Build and release

`.github/workflows/mobile-android.yml` checks the app and builds the signed APK and AAB. A merge to `main` publishes them for `/get-app`; the server fetches the file from the private repository, so users never see where it comes from. Signing uses the secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`.

Raise the build number in three places together: `src/shared/app-builds.ts`, `mobile-native/app.json` and the workflow. `tests/app-update-status.ts` fails when they differ.

`android/` is generated and not committed: change native settings in `app.json` or `plugins/`. Google Play steps: [LAUNCH.md](LAUNCH.md).
