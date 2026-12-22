> **NOT USED.** Production runs on AWS Lightsail ([DEPLOY-FREE.md](DEPLOY-FREE.md)). This is an alternative that was prepared but is not live. The repository is private, so Amplify needs its own access to it.

# Deploying SWK OS on AWS Amplify

SWK OS consists of two cooperating layers:
1. **Frontend SPA (`dist/web`)** — React 19 + Vite static bundle hosted on **AWS Amplify Hosting** (CloudFront CDN, automatic branch builds from `amplify.yml`, custom security headers, SPA rewrites).
2. **Backend API & Realtime Server (`dist/server/index.mjs` / `Dockerfile`)** — Fastify 5 API, PostgreSQL (`DATABASE_URL`), SSE live streams, scheduled reminders, and file uploads deployed on **AWS App Runner** or **Amazon ECS Fargate (behind an ALB)** paired with **Amazon RDS PostgreSQL** and **Amazon S3** (optional durable media store).

---

## 1. Architecture Overview

```text
Browser / Mobile Web
        │
        ▼
AWS Amplify Hosting (CloudFront)  ──► Static SPA (dist/web) via amplify.yml
        │
        ├─ Option A (Recommended): Amplify 200 reverse proxy (/api/* → https://api.os.swk.properties/api/*)
        │    • Same-origin HttpOnly cookies work without cross-site cookie issues
        │    • Zero CORS preflight overhead
        │
        └─ Option B (Direct API URL): Build frontend with VITE_API_BASE_URL=https://api.os.swk.properties
             • Backend allows Amplify origin automatically via AMPLIFY_APP_ID / CORS_ALLOWED_ORIGINS
        │
        ▼
AWS App Runner / ECS Fargate (Dockerfile)
        │
        ├── Amazon RDS PostgreSQL (DATABASE_URL + PG_CA_CERT)
        └── Amazon S3 (R2_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET)
```

---

## 2. Deploy the Backend API (AWS App Runner or ECS Fargate)

Build and push the root [`Dockerfile`](../Dockerfile) (which compiles both server and web assets on Node 22) to Amazon ECR, or connect the GitHub repository directly to **AWS App Runner**.

### Required Backend Environment Variables

| Variable | Example / Notes |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `PORT` | `8080` |
| `TRUST_PROXY` | `true` (enables AWS CloudFront `cloudfront-viewer-address` & ALB `X-Forwarded-For` client IP resolution) |
| `PUBLIC_URL` | `https://os.swk.properties` (your Amplify custom domain) |
| `AMPLIFY_APP_ID` | e.g. `d1a2b3c4d5e6f7` (automatically allows `https://*.<appId>.amplifyapp.com` in CORS) |
| `CORS_ALLOWED_ORIGINS` | `https://os.swk.properties,https://main.<appId>.amplifyapp.com` |
| `DATABASE_URL` | `postgresql://swkos:...@<rds-endpoint>:5432/swkos?sslmode=verify-full` |
| `PG_CA_CERT` | AWS RDS global bundle PEM (or path in container) |
| `REQUIRE_DATABASE_URL` | `true` |
| `COOKIE_SECRET` | 32+ byte random hex secret (`openssl rand -hex 32`) |
| `OWNER_EMAIL` / `OWNER_PASSWORD` | Initial executive owner login (rotated on first sign-in) |
| `DEMO_ENABLED` | `false` (for production) |

> **Health check path:** `GET /api/health` (liveness) and `GET /api/health/db` (DB readiness).

---

## 3. Deploy the Frontend on AWS Amplify Hosting

### Option A — AWS Amplify Console (Recommended)

1. Open **AWS Amplify Console** → **Create new app** → **GitHub** → select `swkpropertiesuae/SWKOS` and branch `main`.
2. Amplify auto-detects the root [`amplify.yml`](../amplify.yml), which:
   - Selects **Node 22**
   - Installs dependencies with `npm ci --ignore-scripts && npm rebuild esbuild` (fast SPA-only build skipping server C++ addons)
   - Runs `npm run build:web` and publishes `dist/web`
   - Applies strict security headers (`CSP`, `HSTS`, `X-Frame-Options`, `Permissions-Policy`) and immutable asset caching
3. Under **Hosting → Rewrites and redirects**, import [`deploy/amplify/custom-rules.json`](../deploy/amplify/custom-rules.json) and replace `https://api.os.swk.properties` with your live App Runner / ALB API domain.
   - *(Alternatively, if you prefer direct cross-origin requests instead of the `/api/*` rewrite, set Amplify environment variable `VITE_API_BASE_URL=https://api.os.swk.properties` and keep only the final SPA fallback rule.)*
4. Under **Hosting → Custom domains**, attach `os.swk.properties` (and optional `www` redirect).
5. Trigger a build and wait for **Verify** to turn green.

### Option B — AWS CLI (One-Time Provisioning)

```bash
# 1. Create the Amplify app connected to GitHub (requires a GitHub PAT or Amplify GitHub App)
aws amplify create-app \
  --name swk-os-web \
  --repository https://github.com/swkpropertiesuae/SWKOS \
  --platform WEB \
  --enable-branch-auto-build \
  --access-token "$GITHUB_TOKEN"

# Save the returned appId:
export AMPLIFY_APP_ID="<appId>"

# 2. Apply API proxy + SPA rewrite rules (update api.os.swk.properties in the JSON first)
aws amplify update-app \
  --app-id "$AMPLIFY_APP_ID" \
  --custom-rules file://deploy/amplify/custom-rules.json

# 3. Connect and deploy the main branch
aws amplify create-branch \
  --app-id "$AMPLIFY_APP_ID" \
  --branch-name main \
  --stage PRODUCTION \
  --enable-auto-build

aws amplify start-job \
  --app-id "$AMPLIFY_APP_ID" \
  --branch-name main \
  --job-type RELEASE
```

---

## 4. Local Parity Verification

Before pushing, verify the exact Amplify build command locally:

```bash
npm run build:web
ls -la dist/web
```

Confirm:
- `dist/web/index.html` and `dist/web/assets/*` build cleanly with zero TypeScript/Vite errors.
- `GET https://<amplify-domain>/api/health` returns `{ "ok": true }`.
- Deep-linking directly to `/sidebar`, `/home`, `/owner`, `/pipeline`, and `/chat` serves `index.html` with HTTP `200`.
- Mobile viewport (`360px`–`430px`): Home Notifications card is vivid and legible, Notification Bell popover stays inside the viewport, `/sidebar` sits cleanly between header and footer, and the bottom SIP dock never overlaps the mobile tab bar.
