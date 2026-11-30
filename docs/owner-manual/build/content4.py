from blocks import *

def rhythm(rows):
    h = '<div class="rhythm">'
    for t, title, body in rows:
        h += f'<div class="rr"><div class="rt">{E(t)}</div><div><b>{E(title)}</b><p>{esc(body)}</p></div></div>'
    return h + '</div>'

def checklist(title, items):
    return f'<div class="cl"><div class="clt">{E(title)}</div><ul>' + ''.join(f'<li><span class="sq"></span>{esc(i)}</li>' for i in items) + '</ul></div>'

def part9():
    o = part(9, 'Planning yourself', 'A working rhythm for the Owner: what to do every day, week, month, quarter and year, and how to set targets the system can measure.', 'downtown-dubai.jpg', 'Chapters 29 – 31')
    o += chapter(29, 'Your daily rhythm', 'Fifteen minutes in the morning and ten in the evening are enough when the system does the collecting.', 9)
    o += rhythm([
        ('09:30', 'Morning briefing arrives', 'When WhatsApp is connected, SWK OS sends you the morning brief: decisions waiting, new leads, viewings today, overdue items.'),
        ('09:35', 'Owner Home and Decisions', 'Clear every decision older than 24 hours. Approve or reject with a reason. Nothing should wait for you overnight twice.'),
        ('10:05', 'Check-in closes for "on time"', 'Staff checking in after 10:05 AM are marked late with the exact minutes.'),
        ('10:30', 'Attendance report', 'On time, late and absent, by WhatsApp. Compare with Owner Home "Staff in". Not sent on Sundays.'),
        ('11:00', 'Leads not contacted', 'Open Leads, filter Status = New. Anything older than one hour: ask the owner of the lead why.'),
        ('13:00', 'Deals board', 'Look at Form F/SPA, Dev NOC and DLD Transfer columns. These are where commission is closest and delays are most expensive.'),
        ('18:00', 'Owner workspace', 'Team to-dos (done vs to-do) and Verified site visits (GPS and photos).'),
        ('19:00', 'Daily reports', 'Every staff member submits a daily report. Missing reports are followed up the next morning by the Manager.'),
    ])
    o += chapter(30, 'Weekly, monthly, quarterly and yearly', 'The calendar of a well-run brokerage. Put these as recurring items in the SWK OS calendar (Schedule activity) so they also remind you.', 9)
    o += h3('Every week')
    o += bullets(['**Sunday evening:** PDC vault: cheques maturing this week, ready for deposit.', '**Monday:** calendar Agenda: overdue items, each assigned by name. Import the latest DLD transactions.', '**Wednesday:** Deals board review with the Manager in Table view: next step and date for every deal older than 14 days.', '**Thursday:** delete requests and change history filtered by "delete"; Manager approvals cleared.', '**Saturday:** Top advisors: viewings and deals this week against target.'])
    o += h3('Every month')
    o += bullets(['First working day: Download All Data (Excel) from the Owner workspace and store it safely.', 'Receivables ageing; unbilled revenue close to zero; commission payouts match receipts.', 'Bank matching complete for the month; VAT figures to the accountant.', 'Count the physical PDC safe against the vault.', 'Payroll approved and the WPS file sent to the bank.', 'Roles & access: anyone who left has been deactivated; all their leads were unassigned the same day.', 'Lost opportunities by reason: one change to the sales script.'])
    o += h3('Every quarter')
    o += bullets(['Quarter targets per advisor on Top advisors; podium recognition.', 'Compliance Centre readiness score and RERA centre: licences, BRN cards, Trakheesi coverage.', 'KYC reviews due (high-risk clients every 6 months).', 'Test a restore of a backup with the server administrator.', 'Review automations and AI employees: what ran, what failed, what to switch off.'])
    o += h3('Key dates on the horizon')
    o += table(['Date', 'What', 'Where in SWK OS'], [
        ['30 Oct 2026', 'E-invoicing ASP appointment deadline for revenue of AED 50m or more', 'Settings › Connections › E-invoicing; Owner Home warning'],
        ['31 Mar 2027', 'E-invoicing ASP appointment deadline for other businesses', 'Same; warnings start four months before'],
        ['30 Jun 2027', 'Phone app certificate pins expire: app update needed before', 'Developer task; Chapter 28'],
        ['Each renewal', 'Trade licence, DLD/RERA registrations, BRN cards, visas, Emirates IDs', 'Compliance Centre; Broker cards; Visas & Emirates IDs'],
        ['Year end', 'Close the financial year after audit', 'Accounts › Year-end close'],
    ])
    o += chapter(31, 'Planning targets the system can measure', 'A plan is only useful if SWK OS can tell you every day whether you are on track. Build your plan from the numbers the system already counts.', 9)
    o += p('Work backwards from the commission you want, using your own conversion rates from the Reports (lead → viewing → offer → Form F). The example below uses illustrative rates; replace them with yours after three months of data.')
    o += table(['Step', 'Example monthly figure', 'Where you watch it'], [
        ['Commission target for SWK (company share)', 'AED 300,000', 'Business dashboard · Combined accounts'],
        ['Gross commission needed (50/50, no A2A)', 'AED 600,000', 'Commissions (50/50)'],
        ['Average gross commission per deal', 'AED 40,000', 'Reports › Deal profitability'],
        ['Deals to close', '15', 'Deals board › Commission column'],
        ['Offers needed (1 in 2 closes)', '30', 'Buyer offers'],
        ['Viewings needed (1 in 5 gives an offer)', '150', 'Viewings · Verified site visits'],
        ['Qualified leads needed (1 in 3 views)', '450', 'Leads · Opportunities'],
    ])
    o += box('tip', "Shameem's note", 'Give each advisor their own line of this table, enter the targets on Top advisors, and review it every Saturday. When a number falls behind, the table tells you which step to fix: more leads, faster response, better viewings, or stronger negotiation.')
    return o


def part10():
    o = part(10, 'What to cross-check', 'The Owner\'s control checklists. Tick them on the schedule shown, and keep this part on your desk.', 'business-bay.jpg', 'Chapters 32 – 35')
    o += chapter(32, 'Money controls', 'Most brokerage losses come from money moving through the wrong channel or commission being paid before it is received.', 10)
    o += box('warn', 'Zero tolerance: personal accounts', 'No client money may ever be received in a sales advisor\'s personal bank account. SWK OS refuses such entries on receipts, deals and transactions.')
    o += table(['Permitted UAE payment channels'], [['SWK company bank account (AED / foreign currency)'], ['Developer DLD escrow account'], ["Manager's cheque / post-dated cheques (PDC)"], ['Licensed UAE exchange house'], ['UAE-permitted crypto / USDT through a VARA-licensed gateway']], 'compact')
    o += checklist('Money checklist', [
        'Every receipt this week appears in Bank matching against a bank line.',
        'No commission is paid out before the commission is received from the developer or client.',
        'Each payout equals 50% of (gross excluding VAT − A2A share).',
        'Refunds went through Manager review, then your approval, then a legal channel.',
        'PDC vault count matches the physical safe.',
        'Unbilled revenue is close to zero at month end.',
        'Combined accounts include private deals for VAT.'])
    o += chapter(33, 'Data and people controls', 'Client data is the business. Protect it from loss, from leaving staff and from careless sharing.', 10)
    o += checklist('Data & people checklist', [
        'Every delete request had a specific reason; patterns from one person were questioned.',
        'Staff see client numbers only through the masked bridge; calling booklets never left management.',
        'Leavers: account deactivated, leads unassigned and phone device removed on their last day.',
        'Change history reviewed for unusual edits to price, commission or client name.',
        'Sign-in log: no repeated failed attempts on management accounts.',
        'Export permission held only by roles that need it.',
        'Marketing messages only to leads with consent recorded.'])
    o += chapter(34, 'Compliance controls', 'Indicative aids, not legal advice. Confirm thresholds and rules with RERA, DLD, the FIU or your adviser.', 10)
    o += checklist('Compliance checklist', [
        'Every advertised listing has a valid Trakheesi permit (warnings start 30 days before expiry).',
        'Every advisor has a current BRN card; expiries in the next 60 days are being renewed.',
        'KYC complete before Form F: identity, residence, source of funds, sanctions and PEP.',
        'Cash deals of AED 55,000 or more reviewed for a goAML report; decisions written down.',
        'Lease renewals respect the RERA rent cap and the 90-day notice, or carry a written override reason.',
        'DLD filings marked Registered all have a government reference number.',
        'Trade licence, DLD and RERA registrations show expiry dates in the Compliance Centre.'])
    o += table(['Current rent below RERA index by', 'Maximum increase'], [['up to 10%', '0%'], ['11 – 20%', '5%'], ['21 – 30%', '10%'], ['31 – 40%', '15%'], ['more than 40%', '20%']], 'compact')
    o += chapter(35, 'System and security controls', 'Five minutes a month keeps the platform itself healthy.', 10)
    o += checklist('System checklist', [
        'Two-step verification on for Owner and Admin accounts.',
        'Last nightly backup ran; a full Excel export was opened this month.',
        'Office Wi-Fi is locked; the reception QR was regenerated after any leak.',
        'Connections tested after changes; secrets never shared in chat.',
        'AI providers allowed are the ones you chose; AI employees at the autonomy you approved.',
        'Phone app version current; certificate pin refresh planned before 30 June 2027.',
        'Server updates are done only through the runbook commands by the server administrator.'])
    o += h3('Red flags: call the Manager the same day')
    o += bullets(['A lead deleted or reassigned right after a client asked for a viewing.', 'A deal whose payment channel was changed after Form F.', 'Field visits with no GPS from an advisor who reports many viewings.', 'A staff phone trying to check in a second person.', 'Commission paid on a deal still in Form F/SPA stage.', 'Many exports by one user in a short time.'], 'flags')
    return o


def appendix():
    o = part(11, 'Appendices', 'Who can do what, a finder for every screen, the UAE terms used in SWK OS, and notes on this edition.', 'dubai-marina.jpg', 'A – E')
    o += chapter('A', 'Who can do what', 'The access rules that matter most to the Owner.', 11)
    o += table(['Action', 'Owner', 'Admin', 'Manager', 'Staff'], [
        ['Change the Owner account', 'Yes', 'No', 'No', 'No'],
        ['Lock or change the office Wi-Fi', 'No', 'Yes', 'No', 'No'],
        ['See the reception code screen and print the QR', 'Yes', 'Yes', 'Yes (Haseeb)', 'No'],
        ['Open the CRM Vault and dispatch leads', 'Yes', 'Yes', 'Yes', 'Masked queue only'],
        ['Open employee records', 'Yes', 'Yes', 'Yes', 'No'],
        ['Approve deletions and withdrawals', 'Final approver', 'Yes', 'Reviews', 'No'],
        ['Owner Home, Decisions, Owner workspace', 'Yes', 'No', 'No', 'No'],
    ])
    o += table(['Account holder', 'Role', 'Sign-in'], [
        ['Shabib Siraj', 'Owner & Managing Director', 'shabib@swk.properties'],
        ['SWK Admin', 'Admin', 'admin@swk.properties'],
        ['Mohammad Haseeb', 'Operations Manager', 'haseeb@swk.properties'],
        ['Talha, Saifullah, Samarth, Meenakshi', 'Staff', '@swk.properties'],
        ['Fareed, Shahid, Umar, Sanketh', 'Staff', '@swk.rent'],
    ], 'compact')
    o += chapter('B', 'Screen finder', 'Type any address after os.swk.properties to open the screen directly.', 11)
    from finder import FINDER
    o += table(['Screen', 'Address', 'Chapter'], FINDER, 'finder')
    o += chapter('C', 'UAE terms used in SWK OS', 'Plain-English meanings.', 11)
    o += table(['Term', 'Meaning'], [
        ['A2A', 'Agent-to-agent agreement: two brokerages share a deal and its commission.'],
        ['BRN / ORN', 'Broker registration number (each agent) / office registration number (SWK: 51517).'],
        ['DLD', 'Dubai Land Department: registers sales, leases and brokers.'],
        ['Ejari', 'The official registration of a Dubai tenancy contract.'],
        ['Escrow', 'Developer project account into which off-plan payments must be made.'],
        ['Form A', 'Listing agreement between seller (or landlord) and broker.'],
        ['Form F (MOU)', 'Sale agreement between buyer and seller in a secondary sale.'],
        ['goAML', 'The FIU system for reporting suspicious transactions.'],
        ['KYC / PEP', 'Know Your Customer checks / politically exposed person.'],
        ['LTV', 'Loan-to-value: how much of the price a bank lends.'],
        ['NOC', 'No-objection certificate from the developer before transfer.'],
        ['Oqood', 'Interim registration of an off-plan unit with DLD.'],
        ['PDC', 'Post-dated cheque, usually for rent.'],
        ['PINT AE', 'The UAE e-invoice format sent through an accredited service provider (ASP).'],
        ['RERA', 'Real Estate Regulatory Agency (part of DLD).'],
        ['SPA', 'Sale and purchase agreement, usually with a developer.'],
        ['Trakheesi', 'DLD advertising permit required before a property is advertised.'],
        ['WPS / SIF', 'Wages Protection System / the salary file sent to the bank.'],
    ], 'compact')
    o += chapter('D', 'Notes on this edition', 'What this book is based on, and its limits.', 11)
    o += bullets([
        'Written from the SWK OS code and documentation as merged on 30 November 2026 (latest change: phone apps on Capacitor 8 / Android 16, back button, file saving, printing and store readiness).',
        'Screenshots were taken on a private test copy at 1440 × 900 (computer) and 390 × 844 (phone), signed in as the Owner, with fictional sample data. Your live screens show your real data.',
        'Integrations (WhatsApp, email providers, portals, banks, e-invoicing, SIP telephony, AI providers) need real credentials and are proven only when their Test buttons pass on your live system.',
        'Compliance figures (rent cap bands, AED 55,000 cash threshold, review intervals, deadlines) are indicative. Confirm them with the authority or your adviser.',
        'Menu names can be changed by the Owner or Admin; the addresses in the screen finder do not change.'])
    return o


def closing():
    return '''<section class="closing">
  <img src="img/brand/swk-logo-dark.png" class="cl-swk" alt="SWK Properties">
  <p class="cl-q">&ldquo;From arrival to address: every listing, viewing, lease, transfer, cheque, commission and staff member in one private business workspace.&rdquo;</p>
  <div class="cl-by">
    <div><b>Shameem Harfath S M</b><br>Founder, Product Builder &amp; Strategist<br>DigitalBurj</div>
    <img src="img/brand/db-wordmark.png" alt="DigitalBurj">
  </div>
  <p class="cl-small">Prepared exclusively for Mr. Shabib Siraj, Owner &amp; Managing Director, SWK Properties L.L.C · 25th Floor, Al Saqr Building, Sheikh Zayed Road, Dubai · RERA ORN 51517 · DET Licence 1511391. Confidential: for SWK Properties management only.</p>
</section>'''
