# Launching SWK on the App Store and Google Play

The app talks to `https://os.swkpropertiesuae.com` (`app.json` → `extra.apiBaseUrl`), with the older addresses in `fallbackApiBaseUrls` as a backup. Make sure that domain serves the live OS (see `docs/AWS_CLOUDFLARE_DEPLOYMENT.md`) before release. Calls run on your own
LiveKit server and ring like a normal phone call (CallKit on iPhone, the system call screen on Android).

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

**iPhone (Apple Developer account):**
1. Certificates, Identifiers & Profiles → Keys → create a key with **Apple Push Notifications service (APNs)**. Download the `.p8`.
2. In the OS's production environment, add: `APNS_KEY_P8` (the whole .p8 file contents), `APNS_KEY_ID`, `APNS_TEAM_ID`,
   `APNS_BUNDLE_ID=ae.swkproperties.os`. Add `APNS_SANDBOX=1` only while testing internal/dev builds signed for development.

**Android (Firebase):**
1. Firebase console → add an Android app with package `ae.swkproperties.os` → download `google-services.json`.
2. Upload it to EAS as a **file** environment variable named `GOOGLE_SERVICES_JSON` (`eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment production`).
3. Firebase → Project settings → Service accounts → generate a private key. Put the whole JSON in the OS's production environment as `FCM_SERVICE_ACCOUNT_JSON`.
4. Upload the same service-account key to EAS for Expo push: `eas credentials` → Android → FCM V1.

Phones without the native ring (older app version, or the keys above missing) still get the high-priority call notification.

## 3. Store accounts

- Apple: App Store Connect app with bundle id `ae.swkproperties.os`. App Review: mention that VoIP push is used
  only to ring incoming SWK staff calls (CallKit), and give a reviewer login.
- Google Play: app with package `ae.swkproperties.os`. In the Play Console declaration for
  `USE_FULL_SCREEN_INTENT`, choose "calling" (the app shows incoming calls).

## 4. Build and submit

```bash
cd mobile-native
npx eas-cli@latest login
npx eas-cli@latest build --platform all --profile production
npx eas-cli@latest submit --platform all --profile production
```

`--profile preview` gives an installable Android APK and an internal iOS build for testing first.

## Test before you submit (two real phones)

- 1:1 voice and video call, app open, app in background, app fully closed, phone locked.
- Decline from the lock screen; caller hangs up while it rings (the ring must stop).
- Group call from a desk, a "New call" with 3+ people, and "Add" during a 1:1 call.
- One phone on mobile data and one on office Wi-Fi (checks the TURN relay).
