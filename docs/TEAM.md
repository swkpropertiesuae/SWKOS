# Teams: who leads whom, and what each person did

## Create a team

**My team, Create a team** (`/my-team`, also in the app). Open to the Owner, Admin and HR.

1. Choose the team leader. The people already in that team are ticked.
2. Tick everybody who works under the leader. Next to a name you see the leader the person has now.
3. Save. Everybody whose leader changed is told.

A person has one leader. Anyone taken out of a team goes back to the Operations Manager. The Owner, Admin and the Operations Manager are never put under a leader.

## What a leader sees

**My team** shows today for each person: check-in and check-out, calls, follow-ups due, open leads, numbers still to call and when they were last active. Click a person to see everything they did, line by line and newest first, for today, yesterday, 7 days or this month:

- sign-ins, with the device
- attendance and site visits
- calls and their results, follow-ups
- leads and numbers they were given
- daily work and the daily report, with a link to the plan for tomorrow
- everything they added, changed or deleted

| Who | Sees |
| --- | --- |
| Owner, Admin | Everybody |
| HR | Everybody's work, with client names and phone numbers hidden |
| Operations Manager and team leaders | The people under them |
| Staff | Only themselves |

## Report to the Owner

1. On a person's page, tick the lines that prove what happened, then press **Report to Owner**.
2. Choose the reason and write what happened. The ticked lines are copied from the system's own record, so nobody can change them.
3. The Owner and Admin are told at once. They can ask the person for an explanation, or close the report. Only the Owner can issue a warning; it goes into the warning register.
4. The leader is told what was decided. The person sees only the Owner's question, never who reported them.

## Calling lists

Uploaded sheets are open to the Owner, HR and Admin only. A team leader sees the numbers given to their own people, with the results. Staff see only the numbers given to them.

Code: `src/server/routes/team.ts`, `src/web/pages/swk/MyTeamPage.tsx`, `mobile-native/src/app/(app)/team-person/[id].tsx`. Tests: `tests/team-activity.ts`, `tests/my-team.ts`, `tests/staff-sheets.ts`.
