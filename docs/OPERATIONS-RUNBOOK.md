# Operations runbook

For the person who runs the live server. Architecture and first-time setup: [DEPLOY-FREE.md](DEPLOY-FREE.md). All commands run over SSH on the Lightsail instance. Use `--env-file ../../.env` on every `docker compose` command.

## Update to the latest version (use the folder you cloned; on the current server it is `~/swkpropertiesOS`)

```bash
cd ~/swkpropertiesOS && git checkout main && git pull
cd deploy/free && docker compose --env-file ../../.env up -d --build
docker compose --env-file ../../.env logs --tail 40 swkos
```

Wait for `SWK OS listening`. Then hard-refresh the browser (Ctrl+Shift+R). Merging to GitHub does not change the live server; only these commands do.

## Private repository: do this before or right after the switch

Making the GitHub repository private stops two things on the server until it has its own read-only access: `git pull`, and the app downloads at `/get-app` and `/get-inside`.

1. **Deploy key for `git pull`.** On the server:

   ```bash
   ssh-keygen -t ed25519 -N "" -f ~/.ssh/swkos_deploy && cat ~/.ssh/swkos_deploy.pub
   ```

   GitHub, repository SWKOS, Settings, Deploy keys, Add deploy key: paste the line and leave "Allow write access" off. Then:

   ```bash
   printf 'Host github.com\n  IdentityFile ~/.ssh/swkos_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config && chmod 600 ~/.ssh/config
   ```

   ```bash
   cd ~/swkpropertiesOS && git remote set-url origin git@github.com:swkpropertiesuae/SWKOS.git && git fetch
   ```

2. **Token for the app downloads.** GitHub, your profile, Settings, Developer settings, Fine-grained tokens: only the repository SWKOS, permission *Contents: Read-only*, with an expiry date you note in the calendar. Put it in `.env` with the hidden prompt, then recreate the container:

   ```bash
   read -rsp "Token: " T; echo; sed -i '/^GITHUB_TOKEN=/d' ../../.env; echo "GITHUB_TOKEN=$T" >> ../../.env; unset T
   ```

   Visitors never see GitHub: the server fetches the file and hands it out itself.
3. **Switch the repository to private:** GitHub, SWKOS, Settings, General, Danger Zone, Change visibility.
4. **Container package.** It has its own visibility. GitHub, your profile, Packages, `swkpropertiesos`, Package settings, Danger Zone: delete it, or change it to private. The live server does not use it, and new images are only built when someone starts *Build Oracle Image* by hand. A private package uses the same storage allowance as build files.
5. Check: `/get-app` downloads the Android app in a private browser window, and `git pull` works on the server.
6. Private repositories have a monthly limit of free GitHub Actions minutes and of storage for build files. The checks and the app builds use them: look at Settings, Billing. App releases do not need that storage. Test builds and screenshots are kept for 3 days.

## First start after the December 2026 security update

- Passwords that were ever published are refused. Staff who still have a temporary one are signed out and cannot sign in with it: give each a new one under Admin, Users, or let them use *Forgot password*.
- `OWNER_PASSWORD`, `ADMIN_SWK_PASSWORD` and `MANAGER_PASSWORD` in `.env` become valid again for those three accounts if they still had a published password.
- Sessions end after 30 days, also when they are used daily. Phones register themselves at the next sign-in.
- Vault calls are refused outside 09:00-18:00 (setting `marketing_call_hours`).

## Check health and logs

```bash
docker compose --env-file ../../.env ps
docker compose --env-file ../../.env logs -f swkos
```

`swkos` should show `Up ... (healthy)`. Repeated `/api/health` lines in the log are the container's own health check.

## Change an environment value

Edit `.env`, then recreate the container (a plain `restart` does not re-read `.env`):

```bash
docker compose --env-file ../../.env up -d --force-recreate swkos
```

## Reset a forgotten Owner or Admin password

The Admin cannot change the Owner account, so each has its own secret. Enter the new password with a hidden prompt so it never appears on screen or in history. Use letters, digits and `@` only.

```bash
read -rsp "New admin password: " P; echo; sed -i '/^ADMIN_SWK_PASSWORD=/d' ../../.env; echo "ADMIN_SWK_PASSWORD=$P" >> ../../.env; unset P
read -rsp "New owner password: " P; echo; sed -i '/^OWNER_PASSWORD=/d' ../../.env; echo "OWNER_PASSWORD=$P" >> ../../.env; unset P
docker compose --env-file ../../.env up -d --force-recreate swkos
```

Each value is applied once. Applying it signs that user out. To reset again, set a different value. Afterwards set a personal password in the app.

## Backups

- Nightly backup to the AWS bucket or Cloudflare R2: configured under Settings, Integrations. Test a restore from time to time.
- Daily archive of the data volume: written to `BACKUP_DIR` and kept for 14 days.
- Restore an archive: `docker run -v swkos-data:/data -v $PWD/backups:/b alpine tar xzf /b/swkos-DATE.tgz -C /data`.

## Rules for the Cloudflare workflow

The GitHub workflow "Deploy to Cloudflare" is disabled on purpose. Do not enable it: it would take `os.swk.properties` away from this server.

## Releasing code (for developers)

Work happens on a branch, a pull request runs CI (typecheck, build, browser tests, all API suites on SQLite and Postgres), and merging to `main` also triggers the image build. Merge only when CI is green. Then update the server as above.
