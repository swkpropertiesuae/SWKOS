# SWK Inside on Google Play: launch checklist

Everything Google Play asks for, in the order the Play Console asks for it. Ready-made text and
graphics are below and in `store/`. Package name: `ae.swkproperties.inside`.

> **Staff-only app?** If only SWK staff will ever install it, the quickest route is a **private app**
> (Play Console → *Publishing overview* → *Managed Google Play*, if the company uses Google Workspace
> or another device-management tool) or the **internal testing** track (up to 100 people by email,
> no public listing, review in minutes). The steps below also cover a normal public listing.

## 1. One-time setup

1. **Google Play developer account** for *SWK Properties LLC* (organisation account: needs the D-U-N-S
   number). Organisation accounts can publish to production straight away; new *personal* accounts
   must first run a closed test with 12 testers for 14 days.
2. **Upload key** (keep it safe: lose it and you must ask Google to reset it):

   ```bash
   keytool -genkeypair -v -keystore swk-inside-upload.jks -alias swk-inside -keyalg RSA -keysize 4096 -validity 10000
   ```

   Add these GitHub repository secrets: `INSIDE_ANDROID_KEYSTORE_BASE64` (`base64 -w0 swk-inside-upload.jks`),
   `INSIDE_ANDROID_KEYSTORE_PASSWORD`, `INSIDE_ANDROID_KEY_ALIAS` (`swk-inside`), `INSIDE_ANDROID_KEY_PASSWORD`.
   Never commit the `.jks` file. In Play Console, keep **Play App Signing** on (default).
3. **Firebase (optional, recommended).** SWK Inside keeps its own live connection and works without it.
   Firebase adds a second route for alerts when a phone maker's battery saver stops that connection.
   - Firebase console → add an Android app with package `ae.swkproperties.inside` → download
     `google-services.json` → GitHub secret `INSIDE_GOOGLE_SERVICES_JSON_BASE64` (`base64 -w0 google-services.json`).
   - Project settings → Service accounts → *Generate new private key* → put the whole JSON in the SWK OS
     server's environment variable `FCM_SERVICE_ACCOUNT_JSON` (a secret on the host, never in the repository).

## 2. Build the release

Push to `main` (or run *SWK Inside native app (Android)* from the Actions tab). The workflow produces
`SWK-Inside-Android-v<version>.aab` (upload this to Play) and `.apk` (for direct installs from
`/get-inside`). Version: `mobile-inside/app.json` → `version` and `android.versionCode` (raise the
versionCode by 1 for every upload).

## 3. Store listing (Grow → Store presence → Main store listing)

| Field | Text |
| :--- | :--- |
| App name | SWK Inside |
| Short description (80) | Team chat, calls and your leads for SWK Properties staff. Live, like a messenger. |
| Category | Business (or Communication) |
| Contact email | info@swkpropertiesuae.com |
| Phone | +971 56 433 0448 |
| Website | https://www.swkpropertiesuae.com |
| Privacy policy | https://os.swk.properties/privacy |

**Full description**

```
SWK Inside is the team messenger of SWK Properties LLC, Dubai. It is for SWK staff and signs in with your SWK OS work account.

• Team chat: one-to-one and group chats with photos, files, voice messages and replies. Messages arrive instantly, even when the app is closed.
• Team calls: voice and video calls with colleagues, one-to-one or as a group. Incoming calls ring full screen, also on the lock screen.
• Phone line: call clients from the company number, with your call history.
• Your leads: the leads assigned to you, with remarks, follow-ups and status, always in step with SWK OS.
• Sales Desk and Academy: today's work and short training, in your pocket.
• Quick replies from the notification, unread badges, and a clean light design that fits every screen.

Accounts are created by SWK Properties. If you work at SWK and need access, ask your manager.
```

**Graphics** (in `mobile-inside/store/`):

| Asset | File |
| :--- | :--- |
| App icon 512 × 512 | `store/icon-512.png` |
| Feature graphic 1024 × 500 | `store/feature-graphic-1024x500.png` |
| Phone screenshots (2–8, 1080 × 1920 or similar) | Take them on a phone signed in to a test account: Chats, an open chat, an incoming call, Calls, Leads, You. Use test data, never real client names or numbers. |

## 4. App content (Policy → App content)

| Section | Answer |
| :--- | :--- |
| Privacy policy | https://os.swk.properties/privacy |
| Ads | No ads |
| App access | *All or some functionality is restricted* → give Google a reviewer account: create a staff user in SWK OS (e.g. `play-review@swk.properties`, role *Staff*), with no real client data, and paste the email and password. |
| Content rating | Questionnaire, category *Communication*: no violence, no sexual content, no gambling. *Users can interact / exchange content*: **Yes** (staff chat, not public). |
| Target audience | 18 and over only |
| News app | No |
| Government app | No |
| Financial features | None |
| Health | None |
| Data safety | See section 5 |
| Account deletion | URL: https://os.swk.properties/privacy#delete |

## 5. Data safety form

Data is **encrypted in transit**: Yes. Users can **request deletion**: Yes (link above). Data is **not
sold** and **not shared** for advertising. "Shared" below is **No** for every type: service providers
that process data for SWK do not count as sharing.

| Data type | Collected | Optional? | Purpose |
| :--- | :--- | :--- | :--- |
| Name, email address | Yes | Required | Account management, App functionality |
| User IDs | Yes | Required | Account management |
| Phone number (clients' numbers in leads) | Yes | Required | App functionality |
| Messages (in-app messages) | Yes | Required | App functionality |
| Photos and videos, files and docs (only those you send) | Yes | Optional | App functionality |
| Audio (voice messages; call audio is live only, not stored) | Yes | Optional | App functionality |
| Contacts (from the phone) | No | | |
| Location | No (SWK Inside never asks for location) | | |
| App interactions, crash logs | No | | |
| Device or other IDs (device code, notification token) | Yes | Required | App functionality, Fraud prevention and security |

## 6. Permission declarations

Play Console asks about these after the first upload. Suggested answers:

| Permission | Declaration |
| :--- | :--- |
| `FOREGROUND_SERVICE_SPECIAL_USE` | *Real-time company messenger connection.* SWK Inside keeps one connection to the company server so team messages and incoming calls arrive instantly while the app is closed; a visible "connected" notification is shown the whole time, and signing out stops the service. Firebase alone is not used because staff phones (Xiaomi, Huawei, Oppo, Samsung power saving) delay or drop it, and missed calls cost client deals. |
| `FOREGROUND_SERVICE_MICROPHONE` | Keeps the microphone working during an active voice or video call when the user switches to another app. Only while a call is in progress. |
| `USE_FULL_SCREEN_INTENT` | *Calling app*: shows incoming team calls full screen (also on the lock screen), like the phone app. |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | *Messaging app with real-time delivery that cannot use FCM high priority alone* (see above). The app asks once, explains why, and works without it. If Google refuses this, delete it from `android.permissions` in `app.json`: the app then opens the phone's battery list instead, where staff pick SWK Inside → *Unrestricted*. |
| `RECORD_AUDIO`, `CAMERA` | Voice and video calls, voice messages. Asked the first time they are needed. |
| `RECEIVE_BOOT_COMPLETED` | Reconnects after the phone restarts so messages keep arriving. |

Google may ask for a short screen recording of the foreground service: record a message and a call
arriving while the app is closed, and the "connected" notification.

## 7. Release

1. *Testing → Internal testing* → create release → upload the `.aab` → add testers (staff emails) →
   roll out. Check on 2–3 different phones: sign in, messages and calls with the app closed, the
   phone locked, after a restart, on Wi-Fi and on mobile data.
2. *Production* → create release from the same build → roll out (start at 20 %, then 100 %).

## 8. Before every update

```bash
cd mobile-inside && npx tsc --noEmit && npm test && npx expo lint
```

Raise `android.versionCode` in `app.json`, push to `main`, upload the new `.aab`.
