# Launching SWK on Google Play (and on iPhone from the Home Screen)

The app talks to `https://os.swk.properties` (`app.json` → `extra.apiBaseUrl`), with the older addresses in `fallbackApiBaseUrls` as a backup. Make sure that domain serves the live OS (see `docs/DEPLOY-FREE.md`) before release. Calls run on your own
LiveKit server and ring like a normal phone call (the system call screen on Android).

iPhone: no store build. Staff open os.swk.properties in Safari → Share → **Add to Home Screen**, then tap
**Turn on notifications** (iOS 16.4+). The steps are on `/get-app`.

Do these in order. Steps 1–3 are one-time.

## 1. Call server (LiveKit Cloud or self-hosted)

**Fastest option (LiveKit Cloud, 2 min):**
1. Create a project at `https://cloud.livekit.io` → **Settings → Keys**.
2. Paste `LIVEKIT_URL` (`wss://…livekit.cloud`), `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` under **Admin → Integrations → LiveKit** in SWK OS (and click **Save & test connection**), OR add them to your server runtime secrets.

**Self-hosted option:** Needs a Linux server with a public IP (2 vCPU / 4 GB handles a few dozen people in calls) and Docker.

1. Point two DNS A records at the server, for example `calls.swkpropertiesuae.com` and `turn.swkpropertiesuae.com`.
2. Open ports: `80/tcp`, `443/tcp`, `7881/tcp`, `3478/udp`, `50000-60000/udp`.
3. Copy `deploy/livekit` to the server and run:
   ```bash
   chmod +x setup.sh
   ./setup.sh calls.swkpropertiesuae.com turn.swkpropertiesuae.com
   docker compose up -d
   ```
4. Put the three printed values (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) in **Admin → Integrations → LiveKit** or the OS's runtime secret (AWS Secrets Manager `swk-os/production`).

Without these, the app says "Calls are not set up" instead of connecting.

## 2. Native ring (VoIP push)

**Android (Firebase):**
1. Firebase console → add an Android app with package `ae.swkproperties.os` → download `google-services.json`.
2. Upload it to EAS as a **file** environment variable named `GOOGLE_SERVICES_JSON` (`eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment production`).
3. Firebase → Project settings → Service accounts → generate a private key. Put the whole JSON in the OS's production environment as `FCM_SERVICE_ACCOUNT_JSON`.
4. Upload the same service-account key to EAS for Expo push: `eas credentials` → Android → FCM V1.

With `FCM_SERVICE_ACCOUNT_JSON` set, SWK OS sends each Android phone a data push for every incoming call, which rings the
phone's own call screen even when the app is closed. Phones without it (older app version, or the keys above missing)
keep the in-app ringing screen and still get the high-priority call notification.

## 3. Store accounts

- Google Play: app with package `ae.swkproperties.os`. In the Play Console declaration for
  `USE_FULL_SCREEN_INTENT`, choose "calling" (the app shows incoming calls).
- Privacy policy URL: `https://os.swk.properties/privacy`; account deletion URL:
  `https://os.swk.properties/privacy#delete`. App access: give Google a test staff account with no real
  client data. Target audience 18+, no ads.
- Data safety: name, email, user IDs, messages, photos/files you send, audio (voice messages), device
  IDs and **precise location** are collected for app functionality and security, encrypted in transit,
  not shared or sold, deletion on request. Location: only at check-in, from a field sign-in to the
  check-out, during a field visit the person started, and the office-arrival reminder that runs on the phone.
- `ACCESS_BACKGROUND_LOCATION` is used for the office-arrival reminder (a geofence around the office that
  the phone checks itself; nothing is sent to SWK) and for live location on a field day, with a visible
  notice while it runs. It needs its own declaration with a
  short video of the reminder. If Google refuses it, remove it from `app.json` (`android.permissions`)
  and set `isAndroidBackgroundLocationEnabled` to `false`: check-in and field visits keep working, but
  the arrival reminder stops and live location may pause while the app is closed.
- Listing graphics: `store/icon-512.png` and `store/feature-graphic-1024x500.png`, plus 2–8 phone
  screenshots taken on a test account (see `mobile-inside/PLAY-STORE.md` for the full checklist).

## 4. Build and submit

```bash
cd mobile-native
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile production
npx eas-cli@latest submit --platform android --profile production
```

`--profile preview` gives an installable Android APK for testing first.

## Test before you submit (two real phones)

- 1:1 voice and video call, app open, app in background, app fully closed, phone locked.
- Decline from the lock screen; caller hangs up while it rings (the ring must stop).
- Group call from a desk, a "New call" with 3+ people, and "Add" during a 1:1 call.
- One phone on mobile data and one on office Wi-Fi (checks the TURN relay).
