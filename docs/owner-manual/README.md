# SWK OS: The Owner's Book

A screen-by-screen working manual for SWK OS (web and phone app), prepared for Mr. Shabib Siraj, Owner & Managing Director, SWK Properties L.L.C, by Shameem Harfath S M, Founder, Product Builder & Strategist, DigitalBurj.

**Read it:** [SWK-OS-Owners-Book.pdf](SWK-OS-Owners-Book.pdf) (A4, 105 pages).

| Part | Contents |
| :--- | :--- |
| 1 | Signing in, the screen frame, Quick Add, search, notifications, All apps |
| 2 | Owner Home, Decisions, delete requests, withdrawals, Owner workspace, Team today, dashboard, Market Pulse, DLD Import, reports |
| 3 | Deals board, company records, portals and listings, clients and the CRM vault, Mortgage Desk, sales and leasing paperwork |
| 4 | Accounts and the 50/50 formula, documents, compliance |
| 5 | Team, attendance and reception QR, HR, field visits, Inside, Work, Phone |
| 6 | Website & Social, AI assistant, tools |
| 7 | Settings, roles, connections, backups, audit, profile and two-step verification |
| 8 | The Android and iPhone app |
| 9 | Planning: daily, weekly, monthly, quarterly rhythm and measurable targets |
| 10 | Cross-check lists: money, data and people, compliance, system and security |
| Appendices | Who can do what, screen finder, UAE terms, notes on this edition |

This is the first edition of 30 November 2026 and is not updated for each release. Changed since then: staff see only their own leads and deals; Samarth, Meenakshi, Umar and Sanket have left, Rahaba Azeez (HR), Asif Khan and Rex joined; landlord and developer letters are in Building NOCs (/nocs); the phone apps are native (version 4.3.1); Vault calls work only from 09:00 to 18:00. Current facts: [README](../../README.md) and [ACCESS-AND-PASSWORDS.md](../ACCESS-AND-PASSWORDS.md).

Screenshots (`img/d`, `img/m`, `img/x`) were taken from a local build of this repository signed in as the Owner, with fictional sample data. The reception QR code is blurred.

## Rebuild

From this folder, after `npm ci` at the repository root:

```bash
cd build && NODE_PATH=../../../node_modules python3 build.py
```

Needs Python 3, Chromium (`CHROME_PATH`, default `/opt/pw-browsers/chromium`) and Poppler (`pdftotext`, `pdfinfo`). Content is in `build/content1.py` … `content4.py`; layout in `build/book.css`.
