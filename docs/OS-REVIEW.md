# OS reviews

## 22 December 2026: security, leaks, dead ends, UAE rules and licences

**Scope.** Web system, server, both native Android apps, the older app wrapper, build workflows, public files and documents: about 204,000 lines in `src`, 923 server routes. Automated scans covered every file: secrets, personal data, route-to-screen matching, links, permissions, licences. The sign-in, session, device, attendance, Vault, calling, download, website and finance code was read by hand. Not every line was read by a person or by the reviewer, and no outside penetration test was done.

### Closed

| Finding | Fix |
| --- | --- |
| Temporary staff passwords followed a pattern that could be read in the public repository and in the web files | Pattern removed from the web files; published passwords are refused; affected accounts are closed at the next start until they get a new password |
| The staff list with e-mail addresses and phone numbers was inside the public web files | Roster and profiles moved to the server |
| Downloads, update notices and website screens named GitHub, the repository, commits and suppliers | The server fetches the app files with its own token. Public answers contain only version, date and size |
| `release.json`, `_headers`, a brand source file and source texts were public | Not served, or moved out of the public folder. Search engines are told not to index the system |
| The native sign-in skipped the device check and the two-step code; leaving out the device id got around a blocked phone | Same checks as on the web |
| Sessions could live for ever with daily use | 30 days at most |
| A phone could check in without the reception QR or the office network | Refused |
| Finance and brokerage figures ignored the own-records rule on some routes | Limited by `deal-scope.ts` |
| Vault calls through the masked bridge always ended with "link has expired" (dead feature) | Repaired. The person called now hears that the call is recorded |
| People who refused marketing could be called again from another list; no calling hours | One rule for Vault calls, messages, follow-ups and new calling lists: `src/server/domain/telemarketing.ts` |
| A page claimed that every campaign checks consent, which was not true | The check exists now and the text says exactly what is covered |
| Policies and notices named repealed laws (AML 2018, UAE Data Office) | Updated to the 2025 AML law and the 2026 authority; new policy PL-CALLS |
| Open-source notices did not go with the apps | **Legal** page with the software licence and all notices |
| Font files without a purpose, whose licence forbids passing them on | Removed |

### Open: only the Owner or Admin can do these

| # | What | Where |
| --- | --- | --- |
| 1 | Update the live server. Until then the old version, with the published password pattern, is still running | [Runbook](OPERATIONS-RUNBOOK.md) |
| 2 | Switch the repository to private and the container package `swkpropertiesos` too; add the deploy key and `GITHUB_TOKEN` | [Runbook](OPERATIONS-RUNBOOK.md) |
| 3 | Assess the leak of staff data as a breach. All 531 commits were scanned: no API key, token or private key was found, but handover PDFs with staff sign-in details were public from 05/11/2026 and are still in the history | [Register](legal/DATA-PROTECTION-REGISTER.md) |
| 4 | Settle the ownership points: Betterway, the developer of the first version, signatures | [Ownership](legal/COPYRIGHT-AND-OWNERSHIP.md) |
| 5 | Telemarketing approval, Do Not Call Registry checks, written answer on internet telephony, goAML, e-invoicing provider | [UAE rules](legal/UAE-COMPLIANCE.md) |
| 6 | Decide: two-step sign-in mandatory for everyone? Block screenshots in the SWK OS app? Both are possible, neither is on | Owner |
| 7 | Outside penetration test before calling the system "military grade". No software can promise zero leaks | Owner |

### Server functions without a screen

Every call that a screen makes has a server route, and no menu link leads nowhere. The reverse is not true: these routes work and check permissions, but no screen calls them by name. A generic record screen may still reach some. They are not a security hole. Decide for each group: build the screen or remove the route.

| Area | Routes |
| --- | --- |
| Leases | `/api/leases/:id/` activate, register-ejari, renew, terminate, handovers, inspections, maintenance, rent-receipts, rent-schedules, service-charges |
| Mandates and offers | mandates: activate, complete, pause, withdraw, events, portal, portal-links. Offers: accept, counter, reject, submit, withdraw. `listing-mandates/:id/approve-price` |
| Sales contracts and escrow | contracts: sign, submit_dld, dld_approve, title_deed, complete, cancel. Escrow: open, deposit, release, close |
| Viewings | confirm, complete, cancel, reschedule, dispute-attendance, virtual-link |
| Deal files | duplicate, events, kpi, generate-invoices, bill-from-costs, bulk-mail, bulk-proforma |
| AML and compliance | aml/overview, aml/scan-cash, compliance/parties/:id/screen, compliance-cases/:id/assign and resolve-appeal, kyc/:partyId and checklist, competency/matrix, agent-authorisations/:id/expire-cover, qa-reviews/:id/resolve-challenge |
| Commission | clawback, update-iban, verify-iban |
| HR | hr-lifecycle/:id/separate, hr/payroll/generate, hr/attendance/clock, attendance/live |
| Growth and leads | growth: leaderboard, match, payment-schedule. Leads: claim, reassign-protected, sla-sweep. message-drafts/:id/send |
| Other | search per entity, swk-ops (a2a-match, area-companion, dld-sync, briefings, portals, targets/summary), dlp/check-export, enterprise/modules, dashboard/pulse, finance/bank/summary, einvoice/readiness, daily/report and status, properties and units media and bulk-status, esign/:id/send, share-links/:id, push/test |

The most useful to build first: lease renewal, Ejari registration, KYC checklist and the cash scan, because UAE rules depend on them.

### Known limits

- Build tools of the mobile apps (Expo, Capacitor command line) have reported vulnerabilities. They run only on the build machine and are not part of the apps.
- The browser security policy allows connections to any `https` address, because staff can connect their own services.
- Documents were checked against the code: file paths, routes and addresses. Text without such a reference was read only in the documents that describe security, access, operations, apps and law. `docs/superpowers/` holds dated design plans and stays as history.

## 11 October 2026: documents, settings, dashboard

This review combined code inspection of document generation, settings, dashboard access and financial statements with the repository's cross-module acceptance runner and browser checks.

### Changes and confirmed defects fixed

| Area | Result |
| --- | --- |
| Documents | Recipient appears before the title. Every print layout includes a system-generated notice independently of custom footer text. Invoices explicitly require no signature. |
| Company seal | Original PNG/JPEG upload, administrator-controlled default, and per-document choice for print, downloaded PDF and emailed PDF. No company seal is fabricated; upload the original stamp in Company settings → Document text. |
| PDF readiness | Server export waits for record/related data, fonts and decoded images. Failed records cannot become printable error sheets. Each document in a multi-job print has its own letterhead. |
| Letterhead/VAT | Metadata now includes VAT-registration status, Arabic company name, information email, trade licence and licensing authority used by print layouts. |
| Settings | Stable field components preserve focus/caret during typing. SMTP testing stops when saving fails and reports connection errors. Image upload is validated; audit entries describe image changes without duplicating base64 image payloads. |
| Printing permissions | A limited party lookup returns only recipient details linked to a readable invoice, quotation or job. Finance/operations/portal users no longer need unrelated CRM permission to render those documents. |
| Statements | Customer portal users cannot read/export other companies' statements. Dates are validated; reversed ranges are rejected. Requested print/PDF dates are preserved, and deleted parties are excluded. |
| Dashboard | Neutral backgrounds, fewer duplicate figures, all alerts accessible, and expandable workflow/AI/report details. Financial results require finance view access. Job shortcuts match the displayed counts; report alerts require report permission. |
| Mobile/accessibility | Print preview scrolls within its container at A4 width. Dashboard tables retain readable references and contained scrolling. Error messages have alert semantics; tested light/dark contrast and keyboard controls are retained. Frontend AI permissions agree with server restrictions. |

### Verification

- TypeScript type checking and web/API builds passed.
- All 23 default SQLite acceptance suites passed. The smoke suite passed 147 checks, integrations 84, handover 51 and compliance 65. The entity sweep completed 822 requests with zero server errors. Other suites cover authentication, email, calendars, approvals, work queues, durable workflow restart, knowledge/competency, AI controls, and PDF generation.
- The dashboard browser suite passed desktop/mobile/dark contrast, layout, navigation, carousel controls, sidebar keyboard/motion behavior, email drafts and vendor-service forms.
- The calendar browser suite passed persisted scheduling, four views, filters, mobile access and contrast/layout.
- `npm run test:documents` passed 30 checks, including original raster upload, recipient ordering, notices, seal overrides, mobile containment, delayed loading, metadata, date ranges, error handling and inspection of actual PDF text and embedded seal images. It is also included in the browser CI step.

The checks use isolated fresh data and fictional demo workspaces. Live email delivery, WhatsApp, payment/provider services and PostgreSQL were not exercised in this review. These results cover the existing automated workflows and inspected areas; they do not establish that every possible workflow is free of defects. Changes are in the checkout and have not been deployed.
