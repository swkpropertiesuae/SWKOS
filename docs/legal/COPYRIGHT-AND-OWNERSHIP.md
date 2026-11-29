# Copyright and ownership of SWK OS — free protection

> Practical guide, not legal advice. Confirm with a UAE IP lawyer before relying on it in a dispute.

## 1. Copyright is automatic and free

Under **UAE Federal Decree-Law No. 38 of 2021 on Copyright and Neighbouring Rights**, computer programs are protected works, and protection exists from the moment the work is created. **Registration is not required.** Registering with the UAE Ministry of Economy is optional and paid; it only makes ownership easier to prove.

The UAE is a member of the **Berne Convention**, so the same protection applies automatically in about 180 countries.

What protects SWK in practice is being able to **prove** two things: that SWK owns the work, and when it existed. The free steps below do that.

## 2. Free steps — done

| Step | Status |
| --- | --- |
| Copyright notice and "all rights reserved" licence in the repository (`LICENSE`) | Done |
| `package.json` marked `"license": "UNLICENSED"`, `"private": true`, `"author": "SWK Properties LLC"`, so npm and tools treat it as proprietary | Done |
| Full list of third-party licences, showing nothing forces SWK to publish its code (`docs/legal/THIRD-PARTY-LICENCES.md`) | Done |
| Dated history of every change (git commits on GitHub) — free evidence of when each part was created | Already in place |

## 3. Free steps — for the Owner to do

1. **Make the GitHub repositories private (most important).** Today both `swkpropertiesuae/SWKOS` and `swkpropertiesuae/swkpropertiesuae.com` are **public**: anyone can read and copy the full source code, internal documents and staff roster. Copyright still applies, but copying is hard to detect and stop once code is public. Private repositories are free on GitHub. *GitHub → each repository → Settings → General → Danger Zone → Change visibility → Private.* Deployments (Cloudflare, Vercel, AWS) keep working with private repositories; GitHub Actions minutes on private repositories are limited on the free plan, so check the Actions usage page after the switch.
2. **Signed IP assignment from everyone who wrote code or designs** (staff, freelancers, designers), using the template in section 5. Without it, a contractor could claim to own what they wrote.
3. **Free dated proof (optional, strong):** once a quarter, create a tagged release on GitHub (*Releases → Draft a new release*, tag e.g. `v2026.11`). For independent proof, take the SHA-256 hash of the release archive and timestamp it free at **opentimestamps.org**; keep the `.ots` proof file with the company records.
4. **Confidentiality clause** in every employment contract and the signed Staff Privacy and IT Policy (`docs/legal/STAFF-PRIVACY-AND-IT-POLICY.md`), which forbids copying client data and company systems.
5. **Trademark the SWK name and logo** when budget allows (UAE Ministry of Economy; this one is not free). Until then, use the logo consistently on the website and documents; unregistered marks still have some protection against passing off.

## 4. About AI-assisted code

Much of SWK OS was written with AI coding assistants under SWK's direction. Copyright law in the UAE and elsewhere protects human creative choices (what to build, how it is arranged, the selection and review of the code); protection for purely machine-generated text is unsettled. In practice SWK's strongest protection for the software is the combination of **keeping the code private** (confidential business information), **contracts** (sections 3.2 and 3.4) and the dated history.

## 5. IP assignment — template

> **Intellectual Property Assignment**
>
> This assignment is made on ______________ between **SWK Properties LLC**, 25th Floor, Al Saqr Building, Sheikh Zayed Road, Dubai, UAE ("SWK") and ______________________________ (passport / Emirates ID no. ______________) ("the Contributor").
>
> 1. The Contributor has created, or will create, software code, designs, documents, templates, images or other material for SWK, including for SWK OS and the website swkpropertiesuae.com ("the Work").
> 2. The Contributor assigns to SWK, with full title and worldwide, all present and future copyright and other intellectual property rights in the Work, from the moment each part is created. Where the law does not allow an assignment of future rights, the Contributor will sign any further document SWK reasonably asks for.
> 3. The Contributor waives, to the extent the law allows, any right to be named as author of the Work and agrees not to object to SWK changing it.
> 4. The Contributor will keep the Work, SWK's source code and SWK's business and client information confidential, during and after the engagement, and will not reuse them for anyone else.
> 5. The Contributor confirms the Work is their own, or uses only material they are allowed to use, and that they have not included code under a licence that would require SWK to publish its own code.
> 6. The Contributor has been paid, or will be paid under their contract, in full for the Work. No further payment is due for this assignment.
> 7. This assignment is governed by the laws of the Emirate of Dubai and the federal laws of the UAE.
>
> For SWK Properties LLC: ______________________ (Shabib Siraj, Owner & Managing Director) Date: __________
>
> Contributor: ______________________ Date: __________
