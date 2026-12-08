# LiveKit Setup for Real Voice & Video Calls (Mobile & Web)

SWK OS uses **LiveKit** (WebRTC SFU + TURN relay) for real-time 1:1 and group HD voice/video calls inside **Inside Chat** across Web browsers, iOS, and Android.

You have two ways to connect LiveKit:

---

## Option A — LiveKit Cloud (Fastest, 2 minutes)

1. Sign up at [cloud.livekit.io](https://cloud.livekit.io) and create a project (choose the closest region to UAE, e.g. Middle East / Europe).
2. Open **Settings → Keys** and copy:
   - **WebSocket URL** (e.g. `wss://swk-os-xxxx.livekit.cloud`)
   - **API Key** (e.g. `APIxxxxxxxxxxxx`)
   - **API Secret**
3. In SWK OS, go to **Admin → Integrations → LiveKit – Real Voice & Video Calls** (or `/admin/integrations?open=livekit`), paste the 3 values, and click **Save & test connection**.
   - Alternatively, set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in your production environment / AWS Secrets Manager (environment variables take precedence over DB settings).

---

## Option B — Self-Hosted LiveKit + Embedded TURN on a Linux VPS

Requirements: Linux server with a public IPv4 (2 vCPU / 4 GB RAM handles dozens of concurrent calls) and Docker Compose.

1. Create two DNS `A` records pointing to the server IP:
   - `calls.swkpropertiesuae.com`
   - `turn.swkpropertiesuae.com`
2. Open firewall ports:
   - `80/tcp`, `443/tcp` (ACME TLS + LiveKit WSS + TURN/TLS)
   - `7881/tcp` (WebRTC ICE over TCP fallback)
   - `3478/udp` (STUN / TURN UDP)
   - `50000-60000/udp` (WebRTC media)
3. Copy this `deploy/livekit/` directory to the server and run:
   ```bash
   chmod +x setup.sh
   ./setup.sh calls.swkpropertiesuae.com turn.swkpropertiesuae.com
   docker compose up -d
   ```
4. Copy the printed `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` into **Admin → Integrations → LiveKit** (or your production environment variables) and click **Save & test connection**.
