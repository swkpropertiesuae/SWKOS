# Security

* Passwords: scrypt; repeated failed sign-ins lock the account and are limited per network address; optional TOTP 2-step verification on the web and in both apps; forced change of initial passwords; published passwords are refused; in production the well-known default passwords are never used (a random one-time password is generated when none is configured).
* WhatsApp webhooks are accepted only with a valid `X-Hub-Signature-256`; set the app secret under Integrations. Webhook secrets and tracking tokens are redacted from request logs.
* Limited administrators cannot grant rights they do not hold or modify full administrators.
* Sessions: httpOnly, SameSite cookies, sliding expiry with a hard limit of 30 days, CSRF header on every cookie-authenticated mutation; API keys are hashed.
* Secrets saved in Integrations are encrypted with AES-256-GCM (`APP_SECRET`).
* Every create/update/delete/login is audit-logged; permissions are enforced on the server per module and action.
* The demo workspace is a separate database with all outbound connections disabled.
* Nothing about the staff list, passwords, source code, repository or suppliers reaches a signed-out visitor: `tests/client-leak.ts` checks every public file, the app downloads and the sign-in on each build.
* The app files come through the server. Visitors never see the repository; the server reads it with a read-only `GITHUB_TOKEN`.
* Personal data, breach plan and processors: [docs/legal/DATA-PROTECTION-REGISTER.md](docs/legal/DATA-PROTECTION-REGISTER.md).
* Report vulnerabilities privately to info@swkpropertiesuae.com; do not open public issues for them.
