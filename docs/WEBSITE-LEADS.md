# Enquiries from outside: website, live chat, portals and partners

Every message from outside the company lands in one list: **Leads & Clients, New enquiries** (`/enquiries`), on the web and in the SWK OS app.

| Where it comes from | How it arrives |
| --- | --- |
| Website forms (swkpropertiesuae.com) | The website sends the form to `POST /api/public/lead/<secret>` |
| Live chat on the website | The visitor writes on the website, the team answers in SWK OS or the app |
| Property portals, WhatsApp, ads | The same lead address, or a lead added with that source |
| Partners | A message in the partner portal |
| Clients | A message in the client portal |

## What happens

1. The enquiry is saved with its lead. A phone number or e-mail that already has an open lead is added to that lead, so there are no duplicates.
2. The Owner, Admin, the Operations Manager and IT are told at once. A box opens in the middle of the screen, on the web and in the app, with **Answer** and **Later**. The person the enquiry was given to is told as well.
3. If nobody answers within **one hour**, all of them are told again, and then every hour between 09:00 and 21:00 Dubai time until somebody answers.
4. An answer to a live chat, a partner or a client reaches them in the same place, within seconds. For the other sources, answer by e-mail from the same page, or by phone or WhatsApp and then choose how under **I answered by**. That stops the reminder.

Staff see only the enquiries given to them. On the public website the Owner is shown as "SWK Properties", never by name.

## Set it up

1. In SWK OS open **Settings, Website, WhatsApp & email, Website and portal lead intake** (`/admin/integrations?open=leads`), press **Generate URL** and copy the whole address: `https://os.swk.properties/api/public/lead/<secret>`. It is shown once. A new address stops the old one, so update every portal or form that used it.
2. In Cloudflare, open the website's Worker, Settings, Variables and Secrets. Save the whole address as `LEAD_WEBHOOK_URL`, type **Secret**. A plain text value is removed by the next deploy.
3. Send a test form and a test chat from the website. Both appear in New enquiries.

Live chat uses the same address, so there is nothing more to set. If SWK OS cannot be reached, the website shows the visitor the WhatsApp number.

## What a website lead contains

- Name, phone and e-mail from the form.
- The message, the property (title, reference, community), the **viewing the visitor asked for** (date, time, in person or video), the answers to the questions, the preferred contact and the page it came from.
- The website's own number of the enquiry, so a repeated delivery is ignored.

## Notes

- Treat the secret like a password. If it leaks, set a new one in both places.
- The viewing request is a note on the lead. The agent confirms the time with the client.
- Code: `src/server/domain/enquiries.ts`, `src/server/routes/enquiries.ts`; website repository `swkpropertiesuae/swkpropertiesuae.com`, `src/app/api/chat/route.ts`. Test: `tests/enquiries.ts`.
