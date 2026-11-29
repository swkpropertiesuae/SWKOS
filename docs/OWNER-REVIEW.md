# Owner review: workflow, ease of use and owner focus (29 November 2026)

The OS was run from a fresh database and used as the Owner (Shabib Siraj), on desktop (1440×900) and on a phone (iPhone 13 size), across the launcher, Executive Dashboard, Shabib's Workspace, Command Center, Pipeline, Delete Bin, Withdrawals, Master Log, Reports, My Work and Settings. Brand and company details were compared with the company website repository (`swkpropertiesuae/swkpropertiesuae.com`).

## Fixed in this change

| Area | Problem | Fix |
| --- | --- | --- |
| Owner approvals | Three different counts of "waiting for the Owner". The Executive Dashboard ignored Master Log changes and admin decisions. Shabib's Workspace ignored withdrawals and admin decisions, and counted Manager approval requests (which are not the Owner's decision) with a status that never matches. The morning brief used a third definition. With one Master Log change waiting, the Dashboard showed **0**. | One definition in `src/server/domain/owner-approvals.ts`, used by the Dashboard, the Workspace and the morning brief. Both cards are now titled "Waiting for your decision" and list each queue in plain words ("1 delete request · 1 Master Log change"). Covered by a new check in `tests/shabib-workspace.ts`. |
| Owner landing page | After sign-in the Owner lands on a grid of 17 apps with no sign of what needs a decision. | The launcher's pulse panel now shows "N waiting for your decision" (or "You are all caught up"), linking to the page that holds the first waiting item. Owner only. |
| Logo | The OS logo for light backgrounds had pale gold "PROPERTIES" lettering that is hard to read on white. The website version has dark lettering and twice the resolution. | Logos, crest, social preview image, skyline and the eight community photos re-synced from the website. Logo paths now come from `src/web/lib/brand.ts`, with a new cache key so browsers stop showing the old images. |
| Brand sync tool | `npm run brand:sync` asked the website for files it no longer has (`swk-emblem.svg` and others), so it failed. The README pointed to a `brand.ts` that did not exist. | The sync tool now maps the website's current files, and the README describes the real files and when to use each. |
| Opening hours | Documents, Studio templates and the sign-in page said "Sun–Thu 9:00 AM – 7:00 PM". The website and the attendance rules say Mon–Fri 10–7, Sat 10–4, Sunday closed. | Corrected in `src/shared/corporate-footer.ts`. |
| Company details | The OS had no record of the website's Sales desk (+971 55 155 4680), UK desk (+44 7704 302019) or social profiles. | Added as `SWK_DESKS` and `SWK_SOCIALS` in `src/shared/corporate-footer.ts`, ready to use on documents and pages. |

## Recommendations (not changed here)

These need a decision from the Owner because they change how people work.

1. **One Owner home instead of four.** Shabib's Workspace (11 screens), Command Center (5), Executive Dashboard (3) and Master Log (8) all present overlapping "owner overview" content. For example, the 12-stage pipeline counters appear on both the Dashboard and the Command Center. Suggest making Shabib's Workspace the single Owner home, with the launcher as a menu rather than a landing page.
2. **One approvals inbox.** Owner decisions are spread over five pages: seals on the Dashboard, withdrawals on Withdrawals, Master Log changes on Master Log, and delete requests plus Manager admin decisions on the Delete Bin. Admin decisions are not delete requests, so few people would look for them under "Delete Bin". A single "Decisions" page, with approve and reject on each row, would remove most of the Owner's clicking.
3. **Plain labels.** Many headings read as internal code names: "Immediate Cash Rush", "Gold-Rush Weighted Cash", "Forensic Visits", "Pin-to-Pin Closings", "Privacy Fast Track", "Zero-leak private command", "Tier 1 · Supreme Owner Command". Staff and new hires have to learn what each means. Suggest names that say what the screen holds ("Urgent cash to collect", "Expected commission", "Site visits", "Deal closing files").
4. **Phone layout for the Owner.** On a phone the greeting, quick-start tile, search and filter chips fill the first screen. The decision line and live numbers start below the fold. Suggest putting the decision line first for the Owner on mobile.
5. **Notifications on a fresh install.** The bell shows 6 unread notifications on an empty workspace, which teaches people to ignore it. Review which system notices are sent at start-up.
6. **Use the shared company details everywhere.** Phone numbers and the address are typed out in many places (the general number appears 58 times in source). Moving them to the constants in `corporate-footer.ts` means a future number change is a single edit.

## Verification

- TypeScript type check and the web and API production builds pass.
- The full suite runner (`bash tests/run-all.sh`, 39 suites) passes.
- `tests/shabib-workspace.ts` passes, including the new check that the Workspace and Dashboard report identical Owner decision counts.
- With one delete request, one admin decision and one Master Log change waiting, the launcher, Dashboard and Workspace all show "3", with the same breakdown (checked in the browser).
- All routes listed above loaded without browser errors, and none scroll sideways on a phone.
- WhatsApp delivery of the morning brief was not exercised (no WhatsApp connection in the test environment).
