# Legal documents

Prepared from how the system works on 22/12/2026. **They are drafts for review by a UAE lawyer.** UAE mainland courts work in Arabic: have the documents that people sign translated by a licensed legal translator.

| Document | For | Status |
| --- | --- | --- |
| [LICENSE](../../LICENSE) | Everyone who gets the source code | In force |
| [Software Licence](../../src/server/legal/SOFTWARE-LICENCE.md) | Users of SWK OS and SWK Inside. In the system: **Legal** | Issued, version 1.0 |
| [Copyright and ownership](COPYRIGHT-AND-OWNERSHIP.md) | Owner. Includes the assignment and confidentiality form | **Three open points (Betterway, first developer, signatures)** |
| [Betterway licence form](BETTERWAY-LICENCE-FORM.md) | Owner | **Not signed** |
| [Third-party licences](THIRD-PARTY-LICENCES.md) and [notices](../../src/server/legal/OPEN-SOURCE-NOTICES.txt) | Owner, IT | Generated 22/12/2026 |
| [UAE rules and SWK OS](UAE-COMPLIANCE.md) | Owner, Manager, compliance officer | Working list |
| [Data protection register](DATA-PROTECTION-REGISTER.md) | Admin. Processing record, retention, breach plan, log | **Contact person missing** |
| [Data processing agreement](DATA-PROCESSING-AGREEMENT.md) | Providers | Form |
| [Client privacy notice](CLIENT-PRIVACY-NOTICE.md) | Clients | Draft 1.1 |
| [Staff privacy and IT policy](STAFF-PRIVACY-AND-IT-POLICY.md) | Staff, with signature page | Draft 1.2: live location now runs from the field sign-in to the check-out |
| [Privacy policy of the apps](../../public/privacy.html) | App users, public at `/privacy` | In force |
| Company policies (AML, data protection, retention, advertising, marketing calls and others) | Staff. In the system: **Document Studio, Policies** | Templates to complete and sign |
| Confidentiality and non-solicitation agreement (`HR-NDA`), client consent (`CP-CONSENT`) | Staff, clients. **Document Studio** | Templates |

After a change of dependencies, run `npm ci` in the root, `mobile`, `mobile-native` and `mobile-inside`, then:

```bash
node tools/legal/licence-report.mjs --notices=src/server/legal/OPEN-SOURCE-NOTICES.txt "SWK OS (server and web app)=package-lock.json" "SWK OS app (native)=mobile-native/package-lock.json" "SWK Inside app (native)=mobile-inside/package-lock.json" "SWK OS app (web wrapper)=mobile/package-lock.json" > /tmp/licences.md && mv /tmp/licences.md docs/legal/THIRD-PARTY-LICENCES.md
```
