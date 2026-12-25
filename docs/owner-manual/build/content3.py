from blocks import *

D = 'img/d/'; X = 'img/x/'; M = 'img/m/'

def part4():
    o = part(4, 'Money, documents and compliance', 'Where the commission becomes cash, where every paper is kept, and where SWK proves to RERA, DLD and the FIU that it plays by the rules.', 'business-bay.jpg', 'Chapters 18 – 20')
    o += chapter(18, 'Accounts', 'Tax invoices, receipts, the 50/50 commission split, supplier bills, payments, bank matching and the financial statements, all in AED with UAE VAT at 5%.', 4)
    o += box('tip', 'The 50/50 commission formula used by SWK OS', [
        '**Company net pool** = gross commission (excluding VAT) − third-party A2A partner share.',
        '**SWK share** = 50% of the net pool. **Sales advisor share** = 50% of the net pool.',
        'Example: a AED 2,850,000 sale at 2% gives AED 57,000 gross. With no A2A partner, SWK receives AED 28,500 and the advisor AED 28,500. If an A2A partner takes AED 17,000, the pool is AED 40,000 and each side receives AED 20,000.'])
    rows = [
        ('Tax invoices', '/e/invoices', 'invoices', 'Client VAT invoices, credit notes and PINT AE e-invoices. An invoice cannot be posted for VAT until the company TRN is saved in Company settings.'),
        ('Receipts', '/e/receipts', 'receipts', 'Money received: customer, date, method (bank transfer, cheque…), bank account, amount and unallocated balance.'),
        ('Commissions (50/50)', '/e/agent_commissions', 'commissions', 'Each advisor\'s commission line and payout status.'),
        ('Supplier bills', '/e/bills', 'bills', 'Incoming vendor bills to approve and pay.'),
        ('Payments', '/e/payments', 'payments', 'Outgoing company transfers, including refunds and commission payouts.'),
        ('Bank matching', '/e/bank_transactions', 'bank', 'Bank statement lines matched to receipts and payments. Import CSV or MT940 statements under Bank import.'),
    ]
    for i in range(0, len(rows), 2):
        a, b = rows[i], rows[i + 1]
        o += pair(mini(a[0], a[1], D + a[2] + '.jpg', a[3]), mini(b[0], b[1], D + b[2] + '.jpg', b[3]))
    o += screen('Profit, balance & VAT', '/finance/statements', D + 'statements.jpg',
        'Financial statements on demand: receivables and payables ageing, trial balance, profit & loss, balance sheet, general ledger, VAT return (indicative) and the tax invoice register. Pick one, set the period, then export or print.',
        check=['Receivables ageing over 60 days: call the client this week.', 'VAT return: your accountant confirms before filing with the FTA.'])
    o += pair(
        mini('Bank statement import', '/finance/bank-import', D + 'bankimport.jpg', 'Upload a CSV or SWIFT MT940 file. Lines are de-duplicated and automatically matched to receipts and payments within 10 days.'),
        mini('Year-end close', '/finance/year-end', D + 'yearend.jpg', 'Closes the books for a financial year: moves profit or loss to retained earnings and locks the period so nobody can post into it.', ['Close only after your auditor signs off.']))

    o += chapter(19, 'Documents', 'Every file attached to any record, each client\'s KYC pack, and e-signature requests.', 4)
    o += screen('Client documents', '/client-vault', D + 'clientvault.jpg',
        'A document checklist per client: passport, Emirates ID, residence visa, salary certificate, payslips, bank statements, AECB credit report, signed bank application, title deed, Form F, Oqood and developer SOA/NOC. Each item shows missing, uploaded or expiring.',
        check=['No Form F or transfer should proceed with identity documents marked "Missing".'])
    o += pair(
        mini('All files', '/documents', D + 'documents.jpg', 'Every uploaded file, searchable by name, category, linked record or expiry.'),
        mini('E-signatures', '/e/esign_requests', D + 'esign.jpg', 'Send agreements to clients to sign and track the status.'))

    o += chapter(20, 'Compliance', 'Dubai real estate brings RERA, DLD, DET and anti-money-laundering duties. These screens hold the evidence. They are aids, not legal advice: confirm figures with RERA, DLD, the FIU or your adviser.', 4)
    o += screen('RERA centre', '/rera', D + 'rera.jpg',
        'Office compliance score, Trakheesi permit coverage, active Form A mandates and registered brokers, with tabs for regulatory overview and licences, Trakheesi and Madmoun permits, goAML/KYC screening and the statutory RERA forms library. The licences list shows each registration, authority, reference, expiry and status.',
        check=['Trakheesi coverage should be 100% of advertised listings.', 'Any licence row marked "To verify" needs its reference and expiry entered.'])
    o += screen('Trade licences & Compliance Centre', '/compliance', D + 'compliance.jpg',
        'A readiness score and an action list: trade licence, DLD brokerage licence, RERA registration, escrow account approval, VAT status and TRN, agent DLD compliance, licensed activities. **Generate calendar** puts every deadline on the calendar.')
    rows = [
        ('KYC checks', '/e/kyc_checks', 'kyc', 'One record per check per client: identity, residence, beneficial owners, source of funds, sanctions, PEP, adverse media. Review every 6 / 12 / 24 months for high / medium / low risk.'),
        ('AML & goAML reports', '/e/aml_reports', 'aml', 'Log of suspicious-activity and goAML reports. "Filed" needs the goAML reference; filed reports cannot be edited or deleted. Cash deals at or above AED 55,000 are flagged.'),
        ('Broker cards (BRN)', '/e/agent_authorisations', 'brn', 'Each advisor\'s RERA card, BRN, exam status and expiry.'),
        ('Risk cases', '/e/compliance_cases', 'risk', 'Compliance reviews and complaints: category, source, severity, status and the staff involved.'),
    ]
    for i in range(0, len(rows), 2):
        a, b = rows[i], rows[i + 1]
        o += pair(mini(a[0], a[1], D + a[2] + '.jpg', a[3]), mini(b[0], b[1], D + b[2] + '.jpg', b[3]))
    o += box('warn', 'Watch out: tipping-off', 'Never tell a client that a suspicious-activity report is being considered or has been filed. Keep goAML records visible only to the compliance officer and yourself.')
    return o


def part5():
    o = part(5, 'People, field and office', 'Who works at SWK, who is in today, who is in the field right now, and how the team talks and works together.', 'dubai-creek-harbour.jpg', 'Chapters 21 – 23')
    o += chapter(21, 'Team, attendance and HR', 'Attendance is proven, not claimed: staff check in by scanning the reception QR on the locked office Wi-Fi with their own registered phone and their own password.', 5)
    o += screen('Team directory', '/team', D + 'team.jpg',
        'Everyone at the 25th floor, Al Saqr Building, with role badge (Owner, Manager, Website, Staff), bio, track record and experience. Filters show who appears on the website and who is office management.')
    o += screen('Reception check-in display', '/reception-display', D + 'receptiondisplay.jpg',
        'The QR shown at reception. It opens only for you, the Admin and Haseeb, and only from the office network. **Fixed** mode is one code for a printed poster; **Rotating** mode changes it every 30 seconds for a screen. **Regenerate** makes every printed code useless. (The code is blurred in this book on purpose.)',
        how=['You or the Admin choose the office Wi-Fi on the Check-ins page or in the app. Until then nobody can check in at the office.', 'Open the reception display on the front-desk screen or print the poster.', 'Staff take the check-in photo, then scan the code or check in on the office Wi-Fi. Field sign-ins and new phones wait on the Check-ins page for approval.'],
        check=['If the poster was photographed or shared outside the office, press **Regenerate** and reprint.', 'Check-in up to 10:05 AM is on time. Three late arrivals in seven days raise an alert.'])
    o += pair(
        mini('Office check-in (staff view)', '/reception-qr', D + 'receptionqr.jpg', 'What a staff member sees: the photo step, then the office or the field sign-in.'),
        mini('Attendance log', '/e/attendance', D + 'attendance.jpg', 'Every check-in and check-out in Dubai time, with late minutes.'))
    o += pair(
        mini('Staff & HR records', '/e/employees', D + 'employees.jpg', 'Employee master: number, name, department, designation, branch, status, join date, work email, passport and visa expiry.'),
        mini('Leave requests', '/e/leave_requests', D + 'leave.jpg', 'Annual and sick leave applications and approvals.'))
    o += pair(
        mini('Visas & Emirates IDs', '/e/immigration_cases', D + 'visas.jpg', 'Visa, work permit, medical and Emirates ID steps per employee, with fees and expiry.'),
        mini('Payroll (WPS)', '/e/payslips', D + 'payslips.jpg', 'Monthly payslips. Once approved, **WPS salary file** (`/hr/wps`) builds the SIF file for the bank.'))
    o += screen('Top advisors', '/agents', D + 'agents.jpg',
        'The agent leaderboard: team GCI for the quarter, deals closed, viewings, BRN licence alerts, a quarter podium and targets versus actual for each advisor. Buttons let you notify of targets, run a mid-month review and check document expiries.',
        check=['Use it in the monthly meeting. Praise the podium in public; discuss the bottom of the list in private.'])

    o += chapter(22, 'Field visits', 'When an advisor leaves the office for a viewing, they start a field visit. Their location is shared during the visit only, with an SOS button for safety.', 5)
    o += pair(
        mini('Start a field visit', '/field-duty', D + 'fieldduty.jpg', 'Choose the purpose (viewing, snagging, developer visit), the community and the viewing reference, then **Start Field Duty**. A red **SOS Emergency Alert** button is always visible.'),
        mini('Team on the map', '/field-live', D + 'fieldlive.jpg', 'Live map of active field staff and recent closed visits. Every look at this map is logged for privacy.'))
    o += pair(
        mini('Field visits log', '/e/field_sessions', D + 'fieldlog.jpg', 'Past visits with start, end, duration and location.'),
        mini('Daily reports', '/e/daily_reports', D + 'daily.jpg', 'The mandatory end-of-day summary from each staff member, with calls, viewings and line manager.', ['A missing daily report is a missing day of evidence.']))

    o += chapter(23, 'SWK Inside, SWK Work and SWK Phone', 'Three built-in tools that keep company conversations, tasks and calls inside SWK OS instead of personal WhatsApp and personal phones.', 5)
    o += pair(
        mini('SWK Inside messenger', '/chat', D + 'chat.jpg', 'Team chats, groups and broadcasts. Messages stay inside SWK OS and are visible only to the people in the chat.'),
        mini('My work', '/my-work', D + 'mywork.jpg', 'Your own tasks by due date. Add a task with priority and date in one line.'))
    o += pair(
        mini('Team tasks', '/e/tasks', D + 'tasks.jpg', 'All team tasks as table, board or calendar.'),
        mini('Projects', '/e/projects', D + 'projects.jpg', 'Internal projects with owners, budgets and dates.'))
    o += screen('Automations', '/automations', D + 'automations.jpg',
        'No-code rules: a trigger (for example "Lead created"), a condition and an action (for example "Create follow-up task"). Ready blueprints include: new lead → follow-up call task; lead qualified → tell the sales group; leave request → notify HR; invoice paid → celebrate in Inside; support ticket → owner task.',
        check=['Every active automation should have a named owner. Check **Automation runs** monthly for failures.'])
    o += screen('SWK Phone & Dialer', '/phone', D + 'phone.jpg',
        'A softphone in the browser and the phone app: dial pad, directory of colleague extensions, call history, and masked calling to vault owners. It needs the company SIP trunk (for example from du) to be configured under Configure SIP Trunk & Extensions.')
    return o


def part6():
    o = part(6, 'Marketing, AI and tools', 'The website, the AI assistant, and the everyday tools: letters, templates, PDFs, translation and calculators.', 'palm-jumeirah.jpg', 'Chapters 24 – 26')
    o += chapter(24, 'Website & Social', 'swkpropertiesuae.com is fed from SWK OS. Listings, offers and updates are managed here and published to the website.', 6)
    o += screen('Website studio', '/website', D + 'website.jpg',
        'How many listings are on the website, hot offers, spotlight deals and social campaigns, with tabs for inventory, offers & spotlight, site updates & banners and social media. **Publish & deploy** sends the inventory to the website repository, which updates the live site.',
        check=['Every listing on the website needs a valid permit, the same as the portals.', 'After publishing, open the website on your phone and check one listing.'])
    o += pair(
        mini('Website listings', '/e/website_listings', D + 'weblist.jpg', 'Every website listing with reference, title, purpose, status, show-on-website and hot-offer switches, badge and community.'),
        mini('Offers & promotions', '/e/website_promotions', D + 'promos.jpg', 'Trending launches and hot offers with eyebrow, price guide and live-on-website switch.'))

    o += chapter(25, 'The AI assistant', 'An internal assistant that answers questions about deals, clients and the market, drafts text, and can run as "AI employees" with your approval rules.', 6)
    o += screen('AI assistant', '/ai', D + 'ai.jpg',
        'Chat with the assistant, with options for deep reasoning, live data and confidential (zero-retention) mode. Tabs: AI Brain, AI Agents, Brief, Approvals, Voice, Activity and the provider pool. It needs at least one AI provider connected under Settings › Connections.',
        check=['AI employees are switched off until you turn them on. Start at "Ask first" or "Acts internally, asks before sending".', 'Under Connections › AI, choose which AI companies may receive data. DeepSeek is blocked by default.', 'Treat AI numbers as a starting point; the tools read real data but the wording is the model\'s.'])
    o += pair(
        mini('AI training examples', '/ai-training', D + 'aitrain.jpg', 'Past Dubai deal and mortgage case studies (challenge, strategy, outcome) that the assistant learns from. Add your own wins as new cases.'),
        mini('AI Receptionist', '/ai', D + 'ai.jpg', 'Optional: answers the office phone 24/7 in English and Arabic, captures leads and books call-backs. It needs a SIP trunk and a voice platform; it always says it is an AI.'))

    o += chapter(26, 'Tools', 'Everyday utilities that keep work inside SWK OS.', 6)
    o += screen('All tools', '/utilities', D + 'utilities.jpg',
        'Word studio, PDF & camera scan, UAE translator, unified search, UAE calculators & PDC & QR, and the field-day pack.')
    rows = [
        ('Word editor', '/utilities/word', 'word', 'Letters on SWK letterhead, saved as Word or PDF, with an inline AI assistant.'),
        ('Document templates', '/studio', 'studio', 'The Document Studio library: corporate governance, policies, sales, off-plan, leasing, property management, HR, compliance, letters and more. Placeholders fill from Company settings.'),
        ('PDF & scan tools', '/document-tools', 'doctools', 'Read an Emirates ID or passport (OCR), scan pages with the camera, convert to Word, watermark, merge, split.'),
        ('Translator', '/utilities/translator', 'translator', 'English ⇄ Arabic with a UAE glossary lock (Ejari, Oqood, Form A, Form F, Trakheesi, NOC, Golden Visa).'),
        ('Calculators', '/toolkit', 'toolkit', 'Buyer cost-to-close (DLD 4%, trustee and agency fees), CBUAE mortgage, RERA rent index, yield, Golden Visa, commission split, off-plan schedule, PDC split.'),
        ('Search everything', '/utilities/search', 'usearch', 'One search across SWK OS records, the website and the Dubai market.'),
        ('Mobile apps', '/mobile-apps', 'mobileapps', 'Install links for Android and iPhone and the official brand files.'),
        ('Customise look & sections', '/customise-ui', 'customise', 'Colours, light or dark, text size and which sections and shortcuts you see.'),
    ]
    for i in range(0, len(rows), 2):
        a, b = rows[i], rows[i + 1]
        o += pair(mini(a[0], a[1], D + a[2] + '.jpg', a[3]), mini(b[0], b[1], D + b[2] + '.jpg', b[3]))
    return o


def part7():
    o = part(7, 'The control room', 'Settings decide who sees what, which systems are connected, and whether your data is safe. Most of it is the Admin\'s job; checking it is yours.', 'dubai-hills-estate.jpg', 'Chapter 27')
    o += chapter(27, 'Settings, security and your profile', 'Eleven screens. Read each once; then check the five marked items every month (Part 10).', 7)
    o += screen('Company settings', '/admin/settings', D + 'settings.jpg',
        'Company name in English and Arabic, address, Dubai Chamber and commercial register numbers, legal form, establishment card, corporate tax reference, Google review link, plus tabs for finance & approvals, document text and company seal, e-mail, UAE compliance and tracking links. The **Office Wi-Fi** for check-in is here too, for you and the Admin.',
        check=['TRN and licence numbers must match the certificates exactly. They print on every invoice.', 'The company seal image is used only on documents where it is chosen or approved.'])
    o += screen('Roles & access', '/admin/roles', D + 'roles.jpg',
        'Each role (Admin, Owner, Manager, BDM & IT Admin, Sales Advisor, Sales, Operations, Accounts, Property Mgmt, HR…) with a grid of modules and the actions allowed: view, create, edit, delete, approve, export.',
        check=['Export is the most sensitive right after delete. Give it only to roles that truly need it.', 'Staff roles should never have Admin module access.'])
    o += screen('Connections (Integrations)', '/admin/integrations', D + 'integrations.jpg',
        'Omni-Route AI pool and failover, Meta lead ads, Property Finder, Bayut and Dubizzle, Skyloov / Reelly / Next, Madmoun (Abu Dhabi), e-signature, Google calendar, WhatsApp, email, website lead webhook, e-invoicing and more. Secrets are encrypted and never shown again after saving.',
        check=['After any change, press the connection\'s **Test** button.', 'E-invoicing: record the accredited service provider (ASP) before the deadline.'])
    o += screen('Backups & Excel export', '/admin/backup', D + 'backup.jpg',
        'Download all data as one Excel workbook, run a daily backup now, see the daily Excel backups and database snapshots, and system storage and health (version, time zone, database size, e-mail status, retention).',
        check=['Once a month, download the full Excel and open it: a backup you have never opened is a hope, not a backup.'])
    o += screen('Change history (audit log)', '/admin/audit', D + 'audit.jpg',
        'Every change: when, who, the action (create, update, delete pending, approve), the record and its label. Filter by record type, user, action and dates.',
        check=['Filter by "delete" and by your top advisors once a week.'])
    o += pair(
        mini('Sign-in & security log', '/e/audit_events', D + 'auditevents.jpg', 'Sign-ins, failed attempts and security events.'),
        mini('Sections & menu', '/admin/sections', D + 'sections.jpg', 'Hide, rename or add menu sections for the whole company. Owner Home, Decisions and Settings cannot be hidden.'))
    o += pair(
        mini('Custom lists', '/lists', D + 'lists.jpg', 'Create a new kind of list with your own columns (text, number, amount, date, yes/no, choice, phone, email, link), place it in any section and share it with all staff or management only.'),
        mini('Branches', '/e/branches', D + 'branches.jpg', 'Add, change or remove offices and their check-in Wi-Fi.'))
    o += screen('Your profile and two-step verification', '/profile', D + 'profile.jpg',
        'Your photo, extension, languages and the "About me" text colleagues see. Below: **Change password** and **Two-step verification**.',
        how=['Install an authenticator app (Microsoft Authenticator, Google Authenticator or 1Password).', 'Under **Two-step verification** press **Set up** and scan the code with the app.', 'Type the 6-digit code to confirm.', 'From now on SWK OS asks for a code after your password.'],
        check=['Use a long password that you use nowhere else, stored in a password manager.'])
    return o


def part8():
    o = part(8, 'SWK OS on your phone', 'The same SWK OS, packaged as an Android and iPhone app, with what a browser cannot do: fingerprint and Face ID, the camera, push alerts, GPS and calls on the lock screen.', 'sheikh-zayed-road.jpg', 'Chapter 28')
    o += chapter(28, 'The phone app', 'Every screen, role and permission in the app is identical to the website, because the app runs the website\'s own build and talks to the same server.', 8)
    o += h3('Installing')
    o += steps(['Open **Tools › Mobile apps** on a computer, or ask the Admin for the install link.', 'Android: install from the company\'s Google Play track or the APK link. iPhone: install through the company App Store or Apple Business Manager link.', 'Open the app and sign in with your normal email and password.', 'Allow notifications and set up fingerprint or Face ID when asked.'])
    o += box('warn', 'Watch out: the app connection has an expiry date', 'The app pins the security certificate of os.swk.properties. Those pins expire on **30 June 2027**. The developer must refresh them and publish an app update before then, or the app will stop connecting. Put it in your calendar for May 2027.')
    o += '<div class="phones">' + phone(M + 'login.jpg', 'Sign in', 'Sign in on the phone') + phone(M + 'owner.jpg', 'Owner Home', 'Owner Home: decisions first', [(6, 96.5, 1), (25, 96.5, 2), (50, 96.5, 3), (69, 96.5, 4), (88, 96.5, 5)]) + phone(M + 'decisions.jpg', 'Decisions', 'Approve or reject in one tap') + '</div>'
    o += legend([('1', 'Home.'), ('2', 'Inside messenger.'), ('3', 'Centre button: quick actions (QR check-in, field GPS, softphone, apps).'), ('4', 'AI assistant.'), ('5', 'Apps: every section.')])
    o += '<div class="phones">' + phone(X + 'm-menu.jpg', 'Menu', 'The ☰ menu: section and steps') + phone(X + 'm-quick.jpg', 'Quick actions', 'Quick actions & company apps') + phone(X + 'm-leadrecord.jpg', 'Lead', 'A lead record on the phone') + '</div>'
    o += table(['What the app adds', 'What it means for you'], [
        ['Fingerprint / Face ID lock', 'The app locks after 45 seconds in the background or 10 minutes idle. Your sign-in is kept in the phone\'s secure keystore.'],
        ['Screenshot protection', 'Client data cannot be screen-recorded or captured from the app.'],
        ['Office QR check-in', 'Staff scan the reception QR with the camera. One phone checks in one person per day.'],
        ['Field duty GPS', 'Live location during a visit, with a visible notification; mock-location apps are detected.'],
        ['Calls on the lock screen', 'SWK Phone calls ring like normal calls (CallKit on iPhone).'],
        ['Push notifications', 'Decisions, approvals and alerts arrive even when the app is closed.'],
        ['Back button (Android)', 'Closes the open menu or dialog first, then goes back; on Home, press twice to leave.'],
        ['Files and printing', 'Excel, PDFs and statements save to Downloads/SWK OS (Android) or the share sheet (iPhone). Print opens the phone\'s print dialog.'],
        ['Offline notice', 'Shows when you lose connection; saved changes sync when you are back online.'],
    ], 'compact')
    o += '<div class="phones">' + phone(M + 'dashboard.jpg', 'Dashboard', 'Business dashboard') + phone(M + 'pipeline.jpg', 'Deals board', 'Deals board') + phone(M + 'corner.jpg', 'Owner workspace', 'Owner workspace') + '</div>'
    o += '<div class="phones">' + phone(M + 'command.jpg', 'Team today', 'Team today') + phone(M + 'calendar.jpg', 'Calendar', 'Company calendar') + phone(M + 'recycle.jpg', 'Delete requests', 'Delete requests') + '</div>'
    o += '<div class="phones">' + phone(M + 'market.jpg', 'Market Pulse', 'Market Pulse in a meeting') + phone(M + 'toolkit.jpg', 'Calculators', 'Cost-to-close calculator') + phone(M + 'fieldduty.jpg', 'Field duty', 'Field duty GPS') + '</div>'
    o += '<div class="phones">' + phone(M + 'receptionqr.jpg', 'Check-in', 'Office check-in camera') + phone(M + 'chat.jpg', 'Inside', 'SWK Inside') + phone(M + 'profile.jpg', 'Profile', 'Profile & security') + '</div>'
    return o
