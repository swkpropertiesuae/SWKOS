# Betterway OS (Android v4.6.0) — UI study and SWK parity

Source: `Betterway-Mortgages-Android-v4.6.0.apk` (Expo / React Native, Hermes bundle, package
`com.betterwaymortgages.os`). The bundle was decompiled and each screen's labels, buttons, routes
and API calls were read out. Betterway and SWK OS share one codebase family (same tabs, same
`siren-ui`, same `/api/v1/*` shape), so most screens already exist in SWK under the same route.

## Navigation

| Tab | Betterway | Opens |
| --- | --- | --- |
| Today (owner: **Command**) | `index` | Home, below |
| Pipeline | `pipeline` | Mortgage cases / Leads switch, search, stage filter, Convert to 12-stage case, Call lead |
| centre button | Scanner | QR check-in / scan |
| Tasks (owner: **Approvals**) | `tasks` / `approvals` | Open · To me · By me · Done · All, Mine / Whole team, Assign |
| Me (owner: **Team**) | `me` / `team` | Profile & tools / All Team · In Office · Critical Tasks |

## Home (Today)

Top bar: avatar → `/profile`, designation, “HQ · date”, bell with unread count → `/notifications`.
Then update banner, error banner, then:

**Desk shortcuts** (4 per row, red count badge, role based)

| Staff | Owner |
| --- | --- |
| Check in → `/check-in` (becomes **Close day** → `/day-close` after check-in, **Day closed** after) | Approvals (badge) → `/approvals` |
| Inside → chat & calls | Team → `/team` |
| Advisor desk → `/advisor-desk` | Advisor desk |
| Calculator → `/calculator` | Calculator |
| Academy → `/academy` | Academy |
| Field duty → `/field-duty` | Utilities → `/utilities` |
| Utilities → `/utilities` | Search → `/search` |
| Search → `/search` | |

**Staff “My day”** — each section is a title with one action on the right:

| Section · action | Card contents | Opens |
| --- | --- | --- |
| Tasks · Assign | Open / Overdue / Today / By me counts, first task rows, “All my tasks” | `/new-task`, `/tasks` |
| My cases · Open | Cases / Enquiries / Not at bank, then “File an enquiry — n open · n filed today” | `/my-cases`, `/new-lead` |
| Daily work · Log work | “n logged today” or “Nothing logged yet today”, Today’s plan x of y done | `/day-log` |
| Next-day plan · Plan | “n items planned” or “Nothing planned yet” + **Plan now**; missed items → **Needs reason** (“Add the reason”); leaders get “Team today: x done of y · plan n in” | `/day-plan`, `/team-day` |
| My team · Open | “Led by … / You lead · n of m positions” | `/my-team` |
| Follow-ups · Open | Overdue / Today / Later / No date | `/follow-ups` |
| Bank logins · Open | Live at banks / In all, badges per bank status | `/bank-logins` |

**Owner “Command”** — Needs you now (approvals waiting, critical/overdue tasks, in the field now),
Business today (Enquiries today, Expected DSA, Active cases, Team in office), Team (All), Coming up,
Notifications (View all), Office desk (Home board, Notes & alarms, Invoices, Commissions, Warnings).

## Other screens (what each button does)

| Screen | Buttons and options |
| --- | --- |
| Follow-ups | Mine / Team, search name·reference·phone; each card: **Call** (tel:), **WhatsApp** (wa.me), **Log follow-up** (How: Call…, Result *, What was discussed, Next follow-up + purpose → saved on the enquiry and counted in Daily work), History |
| Daily work | Today / Yesterday, plan items with **Log as done**; **Log work done** form (Section, contact phone, reference, Result, Notes); entries matching the plan mark it done; remove entry |
| Next-day plan | Plan ahead (next work day) / Check earlier plans; **Add to plan**; plan fixed once the day starts; missed items need a reason (**Save**) |
| Day close | Calls, Enquiries, Cases moved, What moved today *, Plan for tomorrow → **Submit & check out** or **Submit only** |
| Team day / My team | per person: Checked in (late / day off), Work logged, Plan done / still open / not done, Day closed; Team updates feed |
| Lead (Client Vault) | Vault Profile / Remarks & Log tabs, Update lead stage, **Call Vault Client** (PBX rings your phone first), **WhatsApp Client**, Save remark |
| Phone | dialler, recent calls (incoming/outgoing), PBX click-to-call |
| WhatsApp | client threads, message the client, team remark, PBX call |
| Staff detail | Assign task, Message colleague, open / completed counts, checked-in status |
| New enquiry | client, income & liabilities, property, co-applicant, **Next follow-up *** → File enquiry |

## SWK parity

Done in this change:

- Home rebuilt in the Betterway layout: same shortcut set and order (Advisor desk → **Sales desk**,
  Bank logins → **Live deals** by deal stage), the same staff sections and actions, and the owner
  Command sections. Follow-ups log inline (Call · WhatsApp · Log follow-up).
- New **Staff workflow** table at the bottom of Home: one row per staff member — Calls, Answered,
  Enquiries, Worked, Viewings, Offers, Closed, Lost, Conv. %, Overdue follow-ups — for Today /
  7 days / This month, with a total row. Owners and managers see the whole team, others their own
  row. Tap a row for the staff page. Endpoint: `GET /api/v1/team/workflow?range=today|week|month`.
- **Follow-ups** screen (`/follow-ups`, opened from Home's Follow-ups · Open): Mine / Team (team for
  owners and managers), search by name, reference or phone, Overdue / Today / Later / No date
  buckets with counts, cards with Call, WhatsApp, Log follow-up (How, Result *, What was discussed,
  Next follow-up) and History. The same Log follow-up sheet is used on Home.
  Endpoint: `GET /api/v1/follow-ups?scope=mine|team`; logging uses `POST /api/v1/followups/log`.
- **Daily work** screen (`/day-log`, opened from Home's Daily work · Log work): Today / Yesterday,
  counts by section, what the system already recorded, the day's plan items with **Log as done**,
  a **Log work done** form (Section, contact phone, client or reference, Result, Notes) and the
  entry list with Remove entry. Entries go into the day's daily-report draft and move its section
  counters, so the Daily report form, plan-vs-actual and the boss audit stay in step. A plan item is
  done when it was logged from the plan or an entry has the same type and phone or client. Past days
  and submitted reports are read-only. Endpoints: `GET /api/v1/daily-work?date=`,
  `POST /api/v1/daily-work`, `DELETE /api/v1/daily-work/:id`.
- **Next-day plan** screen (`/day-plan`, opened from Home's Next-day plan): plan the next work day
  item by item (Section, contact phone, client or reference, Notes → Add to plan; Remove from plan),
  check Today's and Yesterday's plans (Done / Due today / Not done), and a red card listing
  yesterday's items that were not done, each with **Why was it not done?** → Save. Tomorrow's items
  are saved in today's daily-report draft (`nextDayPlan`), the same place the Daily report form
  writes, and move the planned section counts. Reasons are saved beside the plan. Managers open a
  staff member's plan read-only from the staff page. Only the next day can be planned (Betterway
  lets you plan several days ahead). Endpoints: `GET /api/v1/day-plan?date=&userId=`,
  `POST /api/v1/day-plan`, `DELETE /api/v1/day-plan/:id`, `POST /api/v1/day-plan/:id/reason`.
- **Team day** screen (`/team-day`, opened from Home's Team today; managers only): Today / Yesterday,
  tiles for Checked in (with late and day off), Work logged, Plan done, Plan still open / not done,
  Everyone / Only gaps, and a card per staff member: attendance (in / out, late), work logged,
  daily close, plan x of y done, and each open item with the reason given or "No reason given yet".
  Tap a card to read that person's Daily work (read-only). Endpoint: `GET /api/v1/team-day?date=`;
  `GET /api/v1/daily-work` now also takes `userId` for managers.
- **My team** screen (`/my-team`, opened from Home's My team): the team comes from the employee
  record's **Reports to** — if people report to you, you lead them; otherwise your team is your line
  manager and everyone reporting to them. Today / Yesterday, the same day tiles as Team day, one card
  per person (Team leader and You tags), and **Team updates** (what the team logged, client name and
  result only). The leader can open each member's Daily work; teammates cannot, and do not see
  clients' phone numbers. "You are not in a team yet" when nobody reports to you and you report to no
  one. Betterway's positions and vacancies are not ported (SWK has no positions).
  Endpoint: `GET /api/v1/my-team?date=`.
- **My cases** screen (`/my-cases`, opened from Home's My cases): Case files / Enquiries switch with
  counts, search (client, reference, community, source or phone), **+ Enquiry**. Case files are your
  deals (reference, opened date, value, deal type, community, stage badge: open / closed / lost);
  enquiries use the Follow-ups card (Call, WhatsApp, Log follow-up, History), closed ones included.
  Staff see only their own; owners and independents see everyone's. Betterway's mortgage-only parts
  (bank logins, missing documents, case file checklist) are not ported, and cards open no detail
  screen (SWK mobile has none yet). Endpoint: `GET /api/v1/my-cases`.

Not yet ported (Betterway screens with no SWK equivalent): the Phone dialler and WhatsApp lines screens, and the
mortgage-only screens (bank logins, case file checklist, advisor desk, 12-stage advance).
