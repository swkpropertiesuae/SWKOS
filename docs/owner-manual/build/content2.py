from blocks import *

D = 'img/d/'; X = 'img/x/'; M = 'img/m/'

def part2b():
    o = chapter(9, 'The Owner workspace', 'Your private office inside SWK OS. Only you can open it. Four dark tiles at the top show cash to collect, expected commission, items waiting for you and total invoiced including VAT. Ten tools sit underneath as tabs.', 2)
    o += screen('Owner workspace: overview', '/shabibs-corner', D + 'corner.jpg',
        'The header has three buttons you will use often: **Download All Data (Excel)** for a full company workbook, **Daily Backups** and **Portals & matching**. The first tab, Team & Daily To-Do, lists every staff member with job role, attendance, to-dos, done today and site visits, for the workday you choose.',
        how=['Pick the **Workday** at the right to see any past day.', 'Click a staff member to filter the to-do list to that person.', 'Use the tabs to move between the ten tools.'],
        check=['Compare "Checked in" with "Tasks done today". Someone checked in with nothing done by 3 PM needs a conversation.', 'Download the full Excel at month end and keep it in your own secure storage.'])
    o += pair(
        mini('Verified site visits', '/shabibs-corner?tab=forensic-visits', D + 'corner-visits.jpg', 'Every viewing and site visit with GPS location, time and photos, plus who verified it. Filter by type, verification state and outcome. **Log New Forensic Visit** records one manually.', ['A visit without GPS or photo is a claim, not a proof.']),
        mini('Projects & brochures', '/shabibs-corner?tab=catalog-studio', D + 'corner-catalog.jpg', 'Add communities, developers, projects and units with full specification, then design brochures with your colours and template. The brochure preview updates as you type.', ['Check the developer name and handover date against the developer\'s own sales pack before publishing.']))
    o += pair(
        mini('Legal forms', '/shabibs-corner?tab=legal-forms', D + 'corner-legal.jpg', 'Fill-in forms for A2A (agent to agent), LOI, tenancy contract, Ejari pack, seller listing agreement (Form A), sale MOU (Form F) and NOC. Export to Word, JPEG or PDF.', ['These are drafts. The official RERA/DLD forms and signatures still apply.']),
        mini('Deal closing files', '/shabibs-corner?tab=closings', D + 'corner-closings.jpg', 'Step-by-step closing files for each track: Off-plan, Secondary, Handover, Leasing and Property Management. **New Closing Dossier** starts one; each step is ticked with evidence.', ['A deal is not "closed" until every step in its file is ticked.']))
    o += pair(
        mini('Commissions & expenses', '/shabibs-corner?tab=commissions', D + 'corner-comm.jpg', 'Commission received, paid out and pending, agent expenses and the net balance, with statements in PDF, Word or JPEG.', ['Net balance must equal received minus paid out minus expenses.']),
        mini('Private deals', '/shabibs-corner?tab=fast-track', D + 'corner-fast.jpg', 'Urgent and VIP deals that only you can see, with their own private invoices and private documents.', ['Private does not mean outside the rules: payment channels and VAT still apply.']))
    o += pair(
        mini('Bulk upload', '/shabibs-corner?tab=bulk-ai', D + 'corner-bulk.jpg', 'Paste a CSV or a WhatsApp export and turn it into leads or private deals in one go. You review the parsed rows before anything is saved.', ['Check phone numbers and duplicates in the preview before you confirm.']),
        mini('Combined accounts', '/shabibs-corner?tab=ledger', D + 'corner-ledger.jpg', 'Your consolidated view: the standard company ledger, the private-deal ledger and the combined total with VAT, for executive profit and loss and the FTA VAT return.', ['The combined VAT figure is what your accountant needs for the VAT 201 return.']))
    o += box('tip', "Shameem's note", 'Team to-dos and Verified site visits are the two tabs that tell you whether the day was real work. Make it a habit to open them at 6 PM, before the end-of-day reports arrive.')

    o += chapter(10, 'Team today: the operations room', 'Team today is what the Operations Manager watches all day. You visit it to see the same picture he sees.', 2)
    o += screen('Team today', '/command-center', D + 'command.jpg',
        'Live status: staff checked in (for example 0/16), staff on field visits, deals by stage across all twelve stages, your tasks, team tasks, the mortgage and valuation queue, attendance and CRM summaries.',
        check=['Deals stuck in the same stage for more than two weeks: ask the advisor for the next step and its date.', '"On field visits" must match Field visits › Team on the map (Chapter 22).'])
    o += pair(
        mini('Operations records', '/enterprise/master-os', D + 'opsrec.jpg', 'The Company Operations Centre: active modules, sales pipeline, collected revenue, approved listings, NOCs, pending approvals and open compliance cases, with tabs for daily reports, permits, NOCs, sales & transfers, commission payouts, visas & agent cards, WhatsApp & field visits, compliance and staff handover.', ['Pending approvals here should be cleared by the Manager before they reach you.']),
        mini('Manager approvals', '/e/universal_approvals', D + 'mgrapprovals.jpg', 'Two-person approval requests waiting for a Manager: discounts, pricing changes, payments and special cases. Each shows type, department, risk level and approval mode.', ['High-risk items should show "Four-Eyes Required". The person who asked can never approve their own request.']))
    o += screen('Company calendar', '/calendar', D + 'calendar.jpg',
        'Every dated item from every module in one calendar: viewings, deal closing dates, Ejari and lease expiries, PDC cheque dates, permit expiries, leave, tasks and RERA deadlines. Switch between Month, Week, Day and Agenda. Overdue, due today and due soon labels are shown, and **Schedule activity** adds a meeting, call, visit or task.',
        how=['Choose **Month** for the big picture, **Agenda** for the next 30 days.', 'Tick **Assigned to me** to see only your own items.', 'Use the activity-group filter (sales, finance, leases, people, compliance).'],
        check=['Each Monday, read the Agenda for overdue items and assign each one by name.'])

    o += chapter(11, 'Dashboard, Market Pulse, DLD Import and Reports', 'Numbers for decisions: money, pipeline, the Dubai market, and any report you need to send to a bank, a partner or your accountant.', 2)
    o += screen('Business dashboard', '/dashboard', D + 'dashboard.jpg',
        'Cash in bank (and what is owed to us and what we owe), month-to-date revenue and receipts, active pipeline volume with weighted value, and the "Waiting for your decision" count. Below: deals by stage, the Owner sign-off panel for company seal and signature requests, revenue by division and seasonality.',
        how=['Use the header buttons: **Shabib\'s Corner**, **Company records**, **Owner Morning Brief**, **10:30 Attendance** and **CRM Vault**.', 'Swipe the stage cards to see all twelve stages.', 'Press **Open deals board** to act on a stage.'],
        check=['Weighted pipeline is an estimate. Plan cash on collected money, not on pipeline.', 'Seal and signature requests: the company seal is applied only after your approval.'])
    o += screen('Market Pulse', '/market', D + 'market.jpg',
        'Area prices per square foot, rents and gross yields for 276 Dubai and Abu Dhabi areas, quarterly volume and the off-plan share, with stock-style tickers per community. Buttons: **Import DLD file**, **All 276 Communities** and the **Deal & Mortgage Toolkit**.',
        check=['Area prices, rents and yields are SWK reference figures; the page says so. For a valuation or a client report, use the DLD transactions you imported.', 'When a client asks "is this price fair?", open the community and compare with the last imported transactions.'],
        tip='Market Pulse is also the field companion. An advisor on a site visit can show the client the community ticker, landmarks, nearby projects and the long-term outlook on the phone.')
    o += screen('DLD Import', '/dld-import', D + 'dld.jpg',
        'Brings real registered transactions into SWK OS from the official Dubai Land Department open-data download. The importer recognises the DLD and Dubai Pulse column names, converts square metres to square feet, maps DLD area names (for example "Marsa Dubai" to Dubai Marina), skips transactions already imported, and explains every rejected row.',
        how=['On dubailand.gov.ae open **Open Data › Transactions** (or Rents), pick the date range and download CSV or Excel.', 'In SWK OS open **Dashboard › DLD Import**.', 'Drop the file in **Upload and check**. Pick any column it does not recognise.', 'Confirm. The file appears in **Import history**.', 'If a file was wrong, the Owner, Admin or Manager can undo that import.'],
        check=['Import every week so Market Pulse stays current.', 'Read the rejected-row list: many rejections usually mean the wrong file type (Rents instead of Transactions).'])
    o += screen('Reports', '/reports', D + 'reports.jpg',
        'Ready reports grouped by Operations (deal register, profitability, customer profitability, open deals ageing, unbilled revenue), Sales (by branch, customer, salesperson, monthly trend, quotation conversion, lost opportunities, CRM pipeline) and Finance. Pick one, set the dates and filters, then export to CSV or print / save as PDF.',
        check=['"Unbilled revenue charges" should be close to zero at month end. Anything left is commission earned but not invoiced.', '"Lost opportunities by reason" tells you why deals die. Read it monthly.'])
    return o


def part3():
    o = part(3, 'Running sales and leasing', 'How a deal moves from the first enquiry to handover and the 50/50 commission, across the three SWK departments: Off-Plan, Secondary and Leasing.', 'dubai-marina.jpg', 'Chapters 12 – 17')
    o += chapter(12, 'The Deals board', 'Every deal, by stage, from listing to handover. This is where you see the whole sales machine on one screen.', 3)
    o += screen('Deals board', '/pipeline', D + 'pipeline.jpg',
        'Top numbers: active pipeline value, expected commission (weighted by stage), full expected commission, open CRM leads and verified inventory. Then twelve stage counters (Inventory, Marketing, Lead Qualify, Viewing GPS, Offer/A2A, Form F/SPA, Mortgage, Dev NOC, DLD Transfer, Handover, Commission, Client Care) and the board itself.',
        how=['Filter by department: **All**, **Off-Plan**, **Secondary**, **Leasing**.', 'Drag a deal card to the next column when that step is done, or change the stage from the card.', 'Switch to **Table** for a sortable list.', '**New Deal File** starts a deal; **Private deals** and **Mortgage Desk** are one click away.'],
        check=['Every card must show an advisor and a value.', 'A card cannot honestly move to Form F/SPA without a signed contract record (Chapter 17).'],
        marks=[(30, 30, 1), (50, 46, 2), (60, 55, 3), (93, 55, 4), (50, 75, 5), (96, 17, 6)],
        leg=[('1', 'Pipeline and commission numbers.'), ('2', 'Twelve stage counters.'), ('3', 'Department filter.'), ('4', 'Board / Table switch.'), ('5', 'The board: one column per stage.'), ('6', 'New Deal File.')])
    o += screen('The same board as a table', '/pipeline', X + 'x-pipeline-table.jpg',
        'Table view lists deal number, deal and client, stage, advisor, value and estimated commission. It is the fastest way to review the pipeline with a manager in a meeting.')
    o += box('tip', 'The three departments, step by step', [
        '**Off-Plan:** developer inventory and launches → promote → leads → calls and meetings → site visit / show apartment → EOI, booking, SPA and Oqood (or the mandatory non-conversion reason) → payment into developer escrow → handover and 50/50 commission.',
        '**Secondary:** seller mandate (Form A) or A2A inventory → Bayut / Dubizzle promotion → leads → qualification → viewings → buyer finance status (cash, mortgaged, pre-approved), Form F (MOU), developer NOC, DLD trustee transfer → legal payment → title deed and commission after any A2A share.',
        '**Leasing:** landlord mandate or A2A search → portal promotion → tenant leads → viewings → tenancy contract, Ejari and PDC cheques → rent and deposit collection → key handover and commission settlement.'])
    o += chapter(13, 'Company records', 'The core lists every other screen depends on: communities, developers, branches, departments, projects, units and payment plans. Changes to these lists need your approval.', 3)
    o += screen('Company records', '/master-log', D + 'masterlog.jpg',
        'Cards for each core list (Dubai communities & districts, master developers, office branches & geofence, departments, currencies & FX, VAT and tax codes, chart of accounts, payment terms and more), each with its record count. The office record shows the Wi-Fi and location used for check-in.',
        how=['Open a card to see the list.', 'To change a core record, press **Propose Master Change**. The change goes to Decisions for your approval.'],
        check=['Approve master changes only when you know why. A wrong VAT code or chart-of-accounts change affects every invoice after it.'])
    o += pair(
        mini('Communities', '/e/communities', D + 'communities.jpg', '276 Dubai and Abu Dhabi communities with ticker code, emirate, segment, master developer, average price per sq ft and gross yield.'),
        mini('Developers', '/e/developers', D + 'developers.jpg', '80+ developers with emirate, tier, headquarters and RERA / DMT developer ID.'))
    o += pair(
        mini('Branches', '/e/branches', D + 'branches.jpg', 'Offices, their Wi-Fi and location area for check-in, and the legal entity. Today: DXB – Head Office, Al Saqr Building, SZR.'),
        mini('Projects', '/e/properties', D + 'properties.jpg', 'Projects and listings (about 760 off-plan projects are preloaded), with developer, community, department, inventory source and status. **Bulk Upload Inventory** adds many at once.'))
    o += pair(
        mini('Project units', '/e/units', D + 'units.jpg', 'Individual apartments, villas and offices with type, status, bedrooms, area, sale price and annual rent.'),
        mini('Payment plans', '/e/payment_plan_templates', D + 'payplans.jpg', 'Off-plan instalment plans (for example 60/40, 70/30, 1% monthly) with booking, construction and handover percentages.'))

    o += chapter(14, 'Portals, launches, listings and matching', 'How SWK inventory reaches Bayut, Dubizzle, Property Finder and the website, and how buyers are matched to it.', 3)
    o += screen('Portals & matching (Dubai Agency Hub)', '/dubai-agency-hub', D + 'hub.jpg',
        'Average listing quality, 5-minute lead response SLA breaches, active brokers ranked, and compliance expiries. Below: the Property Finder XML feed and the Bayut / Dubizzle XML feed with download and copy-URL buttons, and a listing quality scorecard.',
        check=['Lead response over 5 minutes is the number that costs the most deals. Ask for it to be zero.', 'Only listings with a valid Trakheesi permit go into the feeds; expired or missing permits are blocked.'])
    o += screen('Off-plan launches', '/offplan', D + 'offplan.jpg',
        'New launches and promotions not yet handed over, each with a full launch page: description, starting price, payment plan, handover date and media. **Launch Developer Project** adds one; **Quick Form** captures an enquiry.')
    o += pair(
        mini('Listing studio', '/listings', D + 'listings.jpg', 'Live listings, average quality score, missing Trakheesi permits, Form A expiring, stale listings. The compliance gate lists every listing blocked from portals and why. Make brochures, slides and social posts here.', ['Fix "Missing Trakheesi" first: those listings cannot be advertised.']),
        mini('Find a property', '/smart-search', D + 'smartsearch.jpg', 'Describe what the client wants in plain words, for example "2 bed marina under 3.5m", and get a printable shortlist.'))

    o += chapter(15, 'Clients: leads, contacts and the vault', 'Every enquiry becomes a lead with a number. Client contact details are a company asset: staff work them, but they do not take them home.', 3)
    o += screen('Leads & Enquiries', '/e/leads', D + 'leads.jpg',
        'Every lead with number (L26000xx), client, department, contact person, phone, status (New, Contacted, Qualified…), source (WhatsApp, Bayut, Property Finder, Website, Referral) and owner. Once the website connection is set up, website enquiries arrive here automatically with source "Website".',
        how=['Use **Table**, **Board** or **Calendar** view.', '**New Lead** adds one; **Import** loads a file; **Smart import (OCR)** reads a photo or PDF.', 'Click a lead to open it.'],
        check=['Leads with status "New" for more than one hour.', 'Leads without an owner are nobody\'s job.', 'Source mix: which portal is worth its subscription?'])
    o += screen('A lead, opened', '/e/leads/5', X + 'x-leadrecord.jpg',
        'The full record: company, department, contact, phone, source, client finance status, marketing consent (PDPL), interest, estimated value, score and heat. On the right: comments, follow-ups, attachments, links, tags, complaints, video calls and history. **Convert to customer** turns it into a client.',
        check=['Marketing consent must be recorded before marketing messages are sent.', 'If a lead is lost, the non-conversion reason must be filled. That is how "Lost opportunities by reason" works.'])
    o += screen('Creating a new lead', '/e/leads?new=1', X + 'x-newlead.jpg',
        'The New Lead form. Client name is required; department, status, source, campaign, owner, interest, target area and finance status make the lead useful. **Help me write** drafts the explanation text with AI (it never saves or sends by itself).')
    o += pair(
        mini('Contacts & Clients', '/e/parties', D + 'parties.jpg', 'Buyers, sellers, landlords and tenants: one record per person or company, with customer/vendor flags, city and country.'),
        mini('Property vault (CRM Vault)', '/crm-vault', D + 'vault.jpg', 'Leadership-only database of owners and units. Leads are handed to staff with phone numbers hidden; staff call through the masked bridge.', ['Only Owner, Admin and Operations Manager see raw numbers.']))
    o += box('warn', 'The chain of custody for client data', [
        '**1. Admin custody:** the Admin imports lead workbooks into the vault and checks the counts.',
        '**2. Operations Manager:** the Admin releases a desk to Haseeb, who dispatches leads to staff in weekly batches with phone and email always hidden.',
        '**3. Staff:** see only their own dispatched leads under My deals and record every call outcome.',
        'Client phone numbers from the lists are not kept in the OS. When someone leaves, the Manager unassigns all their leads the same day.'])
    o += pair(
        mini('My deals', '/my-deals', D + 'mydeals.jpg', 'What a staff member sees: deals dispatched to them, with call and WhatsApp buttons that never reveal the owner\'s number.'),
        mini('WhatsApp', '/whatsapp', D + 'whatsapp.jpg', 'Live client WhatsApp threads once the WhatsApp Cloud API is connected. New numbers become leads automatically; owner numbers can ask the staff bot for "report" or "overdue".'))
    o += pair(
        mini('Email', '/email', D + 'email.jpg', 'Write from sales@, accounts@, info@, contact@ or support@swkpropertiesuae.com. Sent & queued shows status; replies arrive in the normal mailboxes.'),
        mini('Follow-ups & calls', '/e/activities', D + 'activities.jpg', 'Callbacks, meetings and the activity log. Every promise made to a client should be a dated activity here.'))
    o += pair(
        mini('Opportunities', '/e/opportunities', D + 'opps.jpg', 'Qualified buyer or tenant requirements. When one is marked Won, SWK OS drafts a Google review request for approval.'),
        mini('Lead assignment rules', '/e/lead_routing_rules', D + 'routing.jpg', 'Who gets which new lead automatically, by source, department or area.'))

    o += chapter(16, 'Mortgage Desk', 'For buyers who need finance: bank referrals, valuations, pre-approvals and deadlines in one place.', 3)
    o += pair(
        mini('Mortgage desk', '/mortgage-desk', D + 'mortgage.jpg', 'Active cases, total loan book, bank referral commission, pending valuations and overdue deadlines. Book a valuation, deadline or bank follow-up with client, bank (for example Emirates NBD), date and amount.'),
        mini('Mortgage cases', '/e/mortgage_cases', D + 'mcases.jpg', 'Every bank referral with its LTV and FOL milestones.', ['A mortgaged deal\'s Form F must allow for the bank timeline.']))

    o += chapter(17, 'Sales & leasing: the deal paperwork', 'Twelve screens, in the order the paperwork happens. Each record links to the deal, the property, the client and the advisor.', 3)
    o += screen('Deal files', '/e/jobs', D + 'jobs.jpg',
        'One file per deal: number (DL-26000xx), name, department, type (Sale or Lease), status, branch, property, unit and client. The deal file holds the 50/50 commission split.')
    o += screen('A deal file, opened', '/e/jobs/1', X + 'x-dealrecord.jpg',
        'Deal number, status, client, stage and revenue. The Details tab shows deal type, property and unit, listing agent, 3rd-party A2A share, SWK 50% share, advisor 50% share, buyer finance status, legal payment channel (for example SWK Company Bank Account), deal value, commission % and target close date. Charges and Timeline tabs hold the money lines and every change.',
        how=['**Share client status link** sends the client a read-only progress page.', '**Print deal file report** for the physical file.', '**Edit** to update; **Delete** goes to your delete requests.'],
        check=['The payment channel must be one of the legal channels (Chapter 30).', 'SWK share + advisor share + A2A share must equal the gross commission excluding VAT.'])
    rows = [
        ('Seller Form A', '/e/mandates', 'mandates', 'Seller and landlord listing mandates: type (exclusive sale or lease), property, owner, listing agent and A2A co-broking.'),
        ('Viewings', '/e/viewings', 'viewings', 'Scheduled visits with property, lead, agent, time, status and GPS check-in on site.'),
        ('Buyer offers', '/e/offers', 'offers', 'Written offers and counter-offers: purchase or lease, status, offer price and deposit.'),
        ('Form F / Sale contract', '/e/sales_contracts', 'contracts', 'Signed MOU / SPA with seller, buyer, agent, status, sale price and deposit.'),
        ('Developer NOC', '/e/developer_requests', 'noc', 'NOC requests, SOA and service-charge clearance, linked to the Form F.'),
        ('DLD transfer / Oqood', '/e/dld_filings', 'dldfile', 'Every government filing: broker forms, NOC, Oqood, title deed, mortgage registration, Ejari. Cannot be marked Registered without a reference number, and cannot be deleted.'),
        ('Leases & Ejari', '/e/leases', 'leases', 'Tenancy contracts with landlord, tenant, agent, Ejari number, rent, cheques and handover. Renewals check the RERA rent cap.'),
        ('Rent schedules', '/e/rent_schedules', 'rent', 'Each rent due date and amount, paid date and cheque number.'),
    ]
    for i in range(0, len(rows), 2):
        a, b = rows[i], rows[i + 1]
        o += pair(mini(a[0], a[1], D + a[2] + '.jpg', a[3]), mini(b[0], b[1], D + b[2] + '.jpg', b[3]))
    o += screen('Rent cheques (PDC vault)', '/pdc', D + 'pdc.jpg',
        'Post-dated cheques in the SWK vault, due for deposit, cleared and bounced, with the cheque register (cheque number, bank, tenant, maturity, amount, status) and exposure by bank. A bounced-cheque panel follows the UAE rules for recovery.',
        check=['Every Sunday evening: cheques maturing this week must be listed for deposit on the maturity date.', 'The vault count must match the physical safe. Count it monthly.'])
    o += screen('Landlord Hub (Owner 360)', '/owners', D + 'owners.jpg',
        'Each landlord\'s portfolio: units, valuation, net income, net yield after service charges, occupancy, RERA rent-cap uplift and hold-vs-sell signals, repair approvals, and Golden Visa status. **Share WhatsApp statement** and **Owner statements** send the payout statement.',
        check=['Landlord payouts must match collected rent minus agreed fees and approved repairs.'])
    return o
