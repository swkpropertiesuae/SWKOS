# Data protection register

**Version 1.0 · 22/12/2026 · Kept by the Admin.** SWK Properties LLC is the controller. This file is the record of processing that UAE Federal Decree-Law No. 45 of 2021 (PDPL) expects a controller to keep, with the retention schedule and the breach plan. Update it when a new service or kind of data is added.

The Executive Regulations of the PDPL were reported as not yet issued in December 2026. They will set the notification deadline, the penalties and the details for transfers abroad. Companies then get six months to comply (Article 29). Work as if the duties already apply: the law itself has been in force since 02/01/2022.

## 1. People responsible

| Role | Person |
| --- | --- |
| Controller | SWK Properties LLC, represented by the Owner |
| Data protection contact | **To be appointed by the Owner** |
| System administrator | Admin |
| AML compliance officer | **To be confirmed by the Owner** |

## 2. What is processed

| Activity | People | Data | Reason | Who sees it | Kept for |
| --- | --- | --- | --- | --- | --- |
| Enquiries and leads | Prospects | Name, phone, e-mail, budget, wishes, remarks, marketing consent | Request of the person; consent for marketing | The advisor's own leads; the Manager for their departments; Owner and Admin all | 24 months after the last contact, unless they become a client. Opt-outs: as long as the number is in use |
| Deals, contracts, leases | Clients | Identity, contact, property, price, contract documents | Contract; UAE law | Same rule, plus Accounts for payments | At least 5 years from the most recent event |
| KYC and AML | Clients, beneficial owners | Passport, Emirates ID, source of funds, screening, goAML log | Legal duty | Compliance officer, Owner, Admin | At least 5 years from the most recent event |
| Invoices, payments, commission, payroll | Clients, staff | Amounts, bank details, tax number | Contract; tax law | Accounts, Owner, Admin; each person their own | At least 7 years after the tax period |
| Property Vault | Property owners | Name, phone, unit | Legitimate marketing use only where the source allows it; opt-out honoured | Numbers are encrypted and hidden from staff; Owner and Admin only | Until opt-out or 24 months without contact |
| Marketing calls | Prospects | Number, time, result, recording if enabled | Telemarketing rules | The caller, Owner, Admin | At least 2 years |
| AI receptionist | Callers | Transcript, summary | Answering the call; the caller is told | Owner, Admin, assigned advisor | Transcript 90 days (automatic), summary with the lead |
| Attendance | Staff | Time, office network, phone code | Employment contract, labour rules | Owner, Admin, Manager, HR | 5 years |
| Field days and visits | Staff | GPS points from a field sign-in to the check-out, and while a visit is running | Safety, proof of the field sign-in and of viewings | Owner, Admin, Manager | 90 days (automatic) |
| HR file | Staff | Identity, visa, salary, leave, warnings | Employment law | HR, Owner, Admin | Employment plus 5 years |
| Team chat and calls | Staff | Messages, files, call times | Team communication | People in the chat; Owner and Admin only for a complaint, an investigation or a legal request | Employment plus 12 months |
| Security log | All users | Sign-ins, IP address, device, changes | Protection of accounts and evidence | Owner, Admin | 5 years |

"Automatic" means that the system deletes it. **Every other period must be applied by the Admin**: once a year, review and delete what has passed its period, and note it in section 6.

## 3. Companies that process data for SWK

Each needs a signed data processing agreement or the provider's standard one. Form for companies without their own: [DATA-PROCESSING-AGREEMENT.md](DATA-PROCESSING-AGREEMENT.md).

| Company | What it does | Where | Agreement on file |
| --- | --- | --- | --- |
| Amazon Web Services | Server | Stockholm, Sweden | ☐ |
| Supabase | Database | Stockholm, Sweden | ☐ |
| Cloudflare | Secure connection, off-site copies | Worldwide network | ☐ |
| GitHub | Source code and app files, no client data | United States | ☐ |
| Google (Firebase) | App notifications, without message content where the preview is hidden | United States / EU | ☐ |
| Meta (WhatsApp Business) | Messages to clients | United States / EU | ☐ |
| E-mail provider of the company mailboxes | Company e-mail | Check with the provider | ☐ |
| Phone line provider (cloud telephone system) | Company calls, SMS, recordings | Check with the provider | ☐ |
| Call service for team calls | Live audio and video, not stored | Region chosen in the settings | ☐ |
| Voice platform of the AI receptionist, when enabled | Speech to text and back | Check with the provider | ☐ |
| AI providers that the Owner has enabled | Drafts, summaries. Phone numbers, IDs, bank details and e-mail addresses are hidden first | Mostly United States | ☐ |
| OpenStreetMap | Map pictures for field visits; receives the area viewed and the IP address | Europe | Not needed |

**Transfer abroad (PDPL Articles 22 and 23).** The UAE has not published its list of countries with adequate protection. Until then SWK relies on the contract with the client, consent, and written agreements with each provider. A lawyer must confirm this, and whether the regulator's approval is needed.

## 4. Requests from people

1. A person may ask to see, correct, delete, restrict, move or object to the use of their data, or withdraw consent. Take the request in any form.
2. Check the person's identity. Note the request in section 6 on the same day.
3. The Admin collects the data in SWK OS: Client file, Leads, Documents, Messages, Calls, Vault.
4. Answer in writing within 30 days. Records that the law requires (AML, tax, DLD) are kept. Explain that.
5. For marketing: set **Marketing consent** to *Opted out* at once. SWK OS then refuses Vault calls, follow-up messages and calling-list entries for that number.

## 5. Breach plan

A breach is any loss, theft, wrong delivery, or access by a person who had no right to the data.

| When | Who | What |
| --- | --- | --- |
| At once | Everyone | Tell the Admin and the Owner. Do not delete anything |
| First hour | Admin | Stop it: sign out the user's sessions (Admin, Users), remove the phone, change passwords and keys, block the account. Keep the logs |
| First day | Owner, Admin, data protection contact | Write down what happened, which data, how many people, the risk and the measures. Call the lawyer |
| Without delay | Owner | Notify the UAE data protection authority when the breach threatens privacy, confidentiality or security, and the people concerned when they are at risk (PDPL Article 9). SWK's own target is 72 hours, until the Regulations set a deadline |
| Crime suspected | Owner | Report to Dubai Police (eCrime) |
| Within two weeks | Owner, Admin | Review the cause, fix it, train staff, complete section 6 |

**Entry already due:** until this version, the code repository was public and contained staff names, work e-mail addresses, phone numbers and the pattern of temporary passwords. Its history also holds handover PDFs with staff sign-in details (folder `public/handover`, 05/11/2026 to 19/11/2026). Assess it as a breach with the lawyer, and record the result below.

## 6. Log

| Date | Type (request, breach, deletion, training) | Description | Decision and measures | Closed on |
| --- | --- | --- | --- | --- |
| 22/12/2026 | Breach, to be assessed | Staff contact data and temporary password pattern readable in the public repository and web files | Removed from the files that visitors receive; published passwords are refused at the next start; make the repository and container package private | |
