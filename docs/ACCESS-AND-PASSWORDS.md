# Accounts, roles and passwords

## Accounts

The company roster is in `src/server/staff-access.ts` (server only). Owner and Admin have full access; the Manager (Haseeb) has broad operational access; Rahaba is HR; Rex is Independent; everyone else is Staff (attendance and general work). Staff use `@swk.properties` or `@swk.rent` addresses; the old `@swk.properties` address of the `@swk.rent` staff keeps working as an alias.

## Who can do what

| Action | Owner | Admin | Manager | Staff |
|---|:-:|:-:|:-:|:-:|
| Change the Owner account | Yes | No | No | No |
| Choose or change the office Wi-Fi (Check-ins page, app, Settings) | Yes | Yes | No | No |
| Approve field sign-ins and new phones, see the check-in photos | Yes | Yes | Yes, not their own | No |
| See the reception code screen and print the QR | Yes | Yes | Yes | No |
| See leads, enquiries, deals and pipeline | All | All | Their departments | Only their own |
| Create teams (leader and members) | Yes | Yes | No (HR: yes) | No |
| See what a person did (My team) | All | All | Their team | Only themselves |
| Decide on a report about a person | Yes, and issue warnings | Yes, no warnings | Sends reports | No |
| Answer new enquiries | Yes | Yes | Yes | Only those given to them (IT: all) |
| Open uploaded calling sheets | Yes | Yes | Only their team's numbers | Only their own numbers |
| Open the CRM Vault and dispatch leads | Yes | Yes | Yes | No (masked queue only) |
| Open employee records | Yes | Yes | Yes | No |
| Employee "Access & usage" tab, handover custody, release to Manager | Yes | Yes | No | No |
| Approve deletions and withdrawals | Final approver | Yes | Reviews | No |

HR sees everybody's activity in My team, with client names and phone numbers hidden, and can open the uploaded calling sheets. Details: [TEAM.md](TEAM.md).

The reception QR is visible only to `shabib@`, `admin@` and `haseeb@swk.properties`. This list is fixed in code (`QR_VIEWER_EMAILS`); nobody can widen it from the screen.

## Passwords

- **Owner, Admin and Manager:** set by `OWNER_PASSWORD`, `ADMIN_SWK_PASSWORD` (or `ADMIN_PASSWORD`), and `MANAGER_PASSWORD` in `.env` on the server. If not set at first start in production, a random password is generated and printed once in the log. These accounts never use a name-based pattern on fresh installs.
- **Staff:** in production each new staff account gets a random temporary password, which the Admin or Owner hands over privately. Staff **must choose their own password at first sign-in**; until they do, they cannot check in. (Predictable pattern passwords are disabled in production; development and test servers only.)
- A new value of `OWNER_PASSWORD`, `ADMIN_SWK_PASSWORD`, or `MANAGER_PASSWORD` is applied once at the next start, unlocks the account, and signs that user out. Later restarts leave personal passwords alone. Steps: [OPERATIONS-RUNBOOK.md](OPERATIONS-RUNBOOK.md).
- Staff who lose their password use *Forgot password*, or are reset by the Admin or Owner in Administration, Users.
- Passwords that were ever published (name-based patterns) are refused in production. Accounts that still had one were closed at the first start after 22/12/2026.
- A session ends after 30 days at the latest, also when it is used every day.

## Rules

- Never paste passwords, tokens or keys into chat, tickets or the repository. Use the hidden prompt in the runbook.
- Use strong, unique passwords for Owner and Admin and keep them in a password manager. Turn on the authenticator (TOTP) for both.
- Sign-in attempts are rate limited and accounts lock after repeated failures.
- The phone apps register each phone at sign-in. Admin, Users shows them; a blocked phone is refused. The apps also ask for the authenticator code when it is on.
