# Copyright and ownership of SWK OS and SWK Inside

**Version 2.0 · 22/12/2026.** Practical guide and signing forms, not legal advice. A UAE intellectual property lawyer must confirm it before SWK relies on it in a dispute, a sale or an investment.

## 1. Position in short

| Question | Answer |
| --- | --- |
| Who claims the software? | SWK Properties LLC. Its statement: the in-house IT team built it for the company. The records show an outside developer for the first version (section 2a). |
| What protects it? | Copyright, automatically, under UAE Federal Decree-Law No. 38 of 2021 (computer programs and databases: Article 2). Registration is optional (Article 4). Protection of the company's economic rights in a collective work lasts 50 years (Article 20). |
| Why does the company own staff work? | Article 28(2): the economic rights in a work that an employee creates for the employer's business, on instruction or with the employer's tools and information, belong to the employer. Article 28(1): a work made for another person belongs to that person. Both apply "unless otherwise agreed upon in writing". |
| Does open source take ownership away? | No. No component requires SWK to publish its code. See [THIRD-PARTY-LICENCES.md](THIRD-PARTY-LICENCES.md). |
| Is the claim complete today? | **Not yet.** Three gaps are open: parts taken from Betterway OS (section 2), the outside developer of the first version (section 2a), and the signed assignments (section 3). |

## 2. Open point: parts taken from Betterway OS

This must be settled before SWK states that it owns 100% of the software.

The repository itself records that some parts come from **Betterway OS**, the software of **Betterway Mortgages**:

- `docs/betterway-ui-study.md` says that version 4.6.0 of the Betterway Mortgages Android app was decompiled, that its screens, routes and API calls were read out, and that "Betterway and SWK OS share one codebase family".
- The change history has entries "ported from Betterway OS" for the partner portal, the access matrix, Document Studio and QR desk sign-in (20/12/2026), and "Betterway mobile screens and staff workflow" (22/12/2026).
- Comments in the code name Betterway OS as the source or the model for the day log, day plan, follow-ups, my team, team day, QR sign-in, partner portal, document preview, header, home cards and attendance rules.

Only the owner of Betterway OS can allow that use (Articles 7 and 9). Nothing in this repository shows a permission.

| If | Then |
| --- | --- |
| The same people own both companies | They are still two legal persons. Sign the form in [BETTERWAY-LICENCE-FORM.md](BETTERWAY-LICENCE-FORM.md) and keep it with the company records. This closes the point. |
| Somebody else owns Betterway OS | Stop reusing it, take legal advice at once, and get written permission or rebuild the listed parts independently. |

Do not delete the study note, the comments or the history to solve this. They are evidence, and removing them would make the position worse.

## 2a. Open point: the first version came from Shameem Harfath S M (DigitalBurj)

SWK's statement is that its in-house IT team built the software. The project's own records say something else about the first version:

- A "Certificate of Complete Software Delivery & Ownership Transfer" of 05/11/2026 names **Shameem Harfath S M** as "Principal Software Architect & Lead Full-Stack Engineer" and SWK Properties LLC as client and receiver (240 files, 39,599 lines of code). It is in the change history: commit `c9c3a5a`, `public/handover/04_Software_Handover_Certificate_And_SignOff.pdf`.
- The Owner's Book of 30/11/2026 (`docs/owner-manual/`) names the same person, Founder of **DigitalBurj**, as author and as "the person who designed the workflow".

The certificate helps SWK: the developer confirms delivery of the complete source code and acceptance for SWK. It is not enough by itself. The copy in the history is not signed by SWK, and it does not name the rights, the purpose, the duration and the place, which Article 9 requires for a transfer.

What closes the gap:

1. Find the contract, the invoices and the signed certificate, and keep them together.
2. Get section 5 signed by Shameem Harfath S M **and** by DigitalBurj, with "SWK OS as delivered on 05/11/2026, and all later work" in Schedule 1.
3. If this person was an employee of SWK, keep the employment contract as well. Article 28(2) then supports SWK's statement.
4. Ask the same person about Betterway OS (section 2). If they built both systems, the reused parts may belong to Betterway Mortgages, even if one person wrote them.

Until then, say "SWK OS is the company's own system" and not "built only by our in-house team" in contracts, tenders or registrations. A wrong statement can be used against SWK, because the records above were public.

## 3. What the Owner must do

| # | Step | Why |
| --- | --- | --- |
| 1 | Settle sections 2 and 2a | Without them the ownership claim is open to challenge |
| 2 | Get section 5 signed by every person who wrote code, text or designs, employees included | Article 9: a transfer is valid only in writing and must name the right, the purpose, the duration and the place |
| 3 | Make both GitHub repositories **private**, and also the container package `swkpropertiesos` | Changing a repository does not change its package. See [OPERATIONS-RUNBOOK.md](../OPERATIONS-RUNBOOK.md) |
| 4 | Keep the change history. Once a quarter, create a tagged release and store its SHA-256 hash with a dated proof (for example opentimestamps.org) | Shows what existed and when |
| 5 | Optional: register the copyright with the UAE Ministry of Economy and Tourism, and register the SWK name and logo as trademarks | Easier proof; stronger brand protection |
| 6 | Keep a source note for each photo and video | Developer pictures may be used only to market that developer's projects |

Everything in this repository was public until it became private. Copyright continues, but copies may exist, so treat every password and token that was ever in it as known to others.

## 4. AI-assisted code

Much of the code was written with AI coding assistants under SWK's direction. UAE law protects human creative work: what to build, how it is arranged, and the selection and review of the result. Protection of text that a machine alone produced is unsettled. SWK's position therefore rests on three things together: the human work, confidentiality (private code and signed agreements), and the dated history. Do not describe the software as written without AI tools.

## 5. Form: intellectual property assignment and confidentiality

> **Intellectual Property Assignment and Confidentiality Agreement**
>
> Date: ____ /____ /________
>
> Between **SWK Properties LLC**, 25th Floor, Al Saqr Business Tower, Sheikh Zayed Road, Dubai, UAE, DET licence 1511391 ("SWK"), and ______________________________, passport or Emirates ID no. ______________ (the "Contributor"), role: ______________________.
>
> 1. **Work.** The Contributor created for SWK the works listed in Schedule 1 (the "Work"): software code, database designs, interfaces, documents, templates, images and other material for SWK OS, SWK Inside and swkpropertiesuae.com.
> 2. **Assignment.** The Contributor assigns to SWK all economic rights in the Work under Federal Decree-Law No. 38 of 2021 and the laws of every other country. The rights are: reproduction, storage, publication, making available, broadcasting, translation, modification, adaptation, rental, licensing and sale, in every form and medium, for every purpose, worldwide, and for the full term of protection.
> 3. **Work made for SWK.** Work that the Contributor creates for SWK during the engagement is made for SWK's benefit and on its instruction, so its economic rights belong to SWK under Article 28. Because Article 15 does not allow a general disposal of future works, the Contributor signs an updated Schedule 1 every six months and at the end of the engagement.
> 4. **Moral rights.** Moral rights cannot be transferred (Article 5). As far as the law allows, the Contributor agrees that SWK decides the first publication, may publish the Work without naming the Contributor, and may modify it.
> 5. **Origin.** The Contributor states that the Work is their own, or uses only material that they were allowed to use, and has listed in Schedule 2 every part taken from another person, company, employer or open-source project, with its licence.
> 6. **Confidentiality.** The Contributor keeps the source code, passwords, client data and business information of SWK confidential during and after the engagement, does not reuse them, and returns or deletes every copy at the end.
> 7. **Consideration.** The payment for this assignment is: ☐ included in the salary or fee already agreed ☐ AED ______________.
> 8. **Law.** The laws of the Emirate of Dubai and the federal laws of the UAE apply. The Dubai Courts have jurisdiction. If an Arabic text is signed, it prevails.
>
> Schedule 1, the Work: _______________________________________________
>
> Schedule 2, material from others and its licence: _______________________________________________
>
> For SWK Properties LLC: ______________________ (Owner & Managing Director) Date: ____ /____ /________
>
> Contributor: ______________________ Date: ____ /____ /________

## 6. Licences that SWK gives

- **Users** (staff, advisors, partners, portal clients): [Software Licence](../../src/server/legal/SOFTWARE-LICENCE.md), shown in the system under **Legal**.
- **Another company** that wants to use or buy the software: only under a separate signed agreement. Settle section 2 first and send the open-source notices with the software.
