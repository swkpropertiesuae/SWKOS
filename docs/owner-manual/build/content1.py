from blocks import *

D = 'img/d/'; X = 'img/x/'; M = 'img/m/'

def front():
    return f'''
<section class="titlepage">
  <img class="tp-emblem" src="img/brand/swk-emblem.png" alt="SWK emblem">
  <div class="tp-kicker">SWK PROPERTIES L.L.C · DUBAI · RERA ORN 51517</div>
  <h1>The Owner&rsquo;s Book</h1>
  <p class="tp-sub">A complete, screen-by-screen working manual for SWK OS on the web and on the phone, and a plan for running the company from it.</p>
  <table class="tp-meta">
    <tr><td>Prepared for</td><td><b>Mr. Shabib Siraj</b><br>Owner &amp; Managing Director, SWK Properties L.L.C</td></tr>
    <tr><td>Written by</td><td><b>Shameem Harfath S M</b><br>Founder, Product Builder &amp; Strategist, DigitalBurj</td></tr>
    <tr><td>Edition</td><td>First edition, 30 November 2026<br>SWK OS v1.0 (web) · SWK OS phone app 5.0.0</td></tr>
    <tr><td>Live system</td><td>os.swk.properties</td></tr>
  </table>
  <div class="tp-foot"><img src="img/brand/db-wordmark.png" alt="DigitalBurj"><span>Learn. Build. Transform.</span></div>
</section>

<section class="letter">
  <div class="kicker">A letter before you begin</div>
  <h2>Dear Mr. Shabib,</h2>
  <p>SWK OS was built around one idea: the Owner of a Dubai brokerage should be able to see the whole company from one desk, and nothing important should happen without his knowledge. Every lead, viewing, Form F, cheque, commission, check-in and deletion lands in one place, with your name at the top of the approval chain.</p>
  <p>This book is written for you, not for a developer. It uses simple words and real screens. Every screenshot in it was taken from SWK OS itself, signed in as you, on a computer and on a phone. Where a screen asks you to decide something, the book says what to look at before you press the button.</p>
  <p>Read Part 1 once. Keep Part 9 (your planning rhythm) and Part 10 (what to cross-check) on your desk. Use the rest as a reference: when a team member says &ldquo;it is in the PDC vault&rdquo; or &ldquo;I sent it to Decisions&rdquo;, open the chapter and you will know exactly what they mean and what to verify.</p>
  <p>A system is only as honest as the habits around it. The software will hold every record, every reason and every timestamp. Your daily five minutes on <b>Owner Home</b> and <b>Decisions</b> is what turns that record into control.</p>
  <p>With respect,</p>
  <div class="sign"><b>Shameem Harfath S M</b><br>Founder, Product Builder &amp; Strategist<br>DigitalBurj</div>
  <img class="letter-mark" src="img/brand/db-bos.png" alt="DigitalBurj Business OS">
</section>

<section class="howto">
  <div class="kicker">How to read this book</div>
  <h2>Four symbols, one promise</h2>
  <div class="legend4">
    <div><span class="lbl how">How to use it</span><p>Numbered steps. Do them in order, exactly as written.</p></div>
    <div><span class="lbl chk">Cross-check</span><p>What you, as Owner, should verify on that screen before trusting it.</p></div>
    <div><span class="box-tag tip">Shameem&rsquo;s note</span><p>Advice from the person who designed the workflow: shortcuts, traps and why things are the way they are.</p></div>
    <div><span class="box-tag warn">Watch out</span><p>Something that can cost money, break a rule, or expose client data if done wrongly.</p></div>
  </div>
  <h3>Numbered circles on screenshots</h3>
  <p>Some screenshots carry gold numbered circles <span class="mk inline">1</span>. The list under the picture explains each one.</p>
  <h3>About the example data</h3>
  <p>The screenshots were taken on a private test copy of SWK OS filled with <b>fictional sample records</b> (for example &ldquo;Horizon Investments LLC&rdquo;, &ldquo;Ahmed Al Mansoori&rdquo; and the &ldquo;Marina Crown Tower&rdquo; deal). They show what each screen looks like when it is in use. Your live system at os.swk.properties holds your real data and will show different names and numbers. Names of real SWK team members appear only where the system itself shows them (for example the Team Directory and the approval chain).</p>
  <h3>Menu names</h3>
  <p>The Owner and Admin can rename or hide menu sections (Chapter 27). This book uses the standard names. If a name looks different on your screen, the address shown under each heading (for example <code>/decisions</code>) never changes: type it after <code>os.swk.properties</code> to open the screen directly.</p>
</section>

<section class="toc"><div class="kicker">Contents</div><h2>What is inside</h2>@@TOC@@</section>
'''


def part1():
    o = part(1, 'Your first fifteen minutes', 'Sign in, understand the screen, and learn the five controls you will use on every page.', 'sheikh-zayed-road.jpg', 'Chapters 1 – 4')
    o += chapter(1, 'Signing in safely', 'SWK OS lives at os.swk.properties. You sign in with your own work email and password, on the web or in the phone app. Nobody else should ever type your password.', 1)
    o += box('warn', 'Watch out: your account is the master key',
        ['Only the Owner can change the Owner account. Not even the Admin can.', 'If you forget your password, the server administrator resets it with the Operations Runbook procedure (a hidden prompt on the server). Never send a password by WhatsApp or email.', 'Turn on two-step verification on day one (Chapter 27, Profile & security).'])
    o += screen('The sign-in page', '/login', D + 'login.jpg',
        'The left side tells visitors who SWK Properties is: the Sheikh Zayed Road head office, RERA ORN 51517, DET licence 1511391 and office hours (Mon–Fri 10:00 AM – 7:00 PM, Sat 10:00 AM – 4:00 PM, Sunday closed). The right side is the sign-in card.',
        how=['Type `shabib@swk.properties` in **Work email**.', 'Type your password. Press the eye icon only if nobody is watching your screen.', 'If you turned on two-step verification, enter the 6-digit code from your authenticator app when asked.', 'Press **Sign in**. You land on **Owner Home** (Chapter 5).'],
        check=['The address bar must read os.swk.properties with a padlock. Never sign in from a link in an email or WhatsApp message.', 'Tick **Remember my email** only on your own computer or phone.', 'If sign-in fails several times the account locks for a while. That is a protection, not a fault.'],
        marks=[(75, 44, 1), (75, 53, 2), (89, 49, 3), (75, 64, 4), (85, 72, 5), (60, 3.5, 6)],
        leg=[('1', 'Work email.'), ('2', 'Password.'), ('3', 'Forgot password: sends reset steps.'), ('4', 'Sign in.'), ('5', 'Office QR check-in: for staff attendance, not for you.'), ('6', 'Reception QR shortcut for the front desk.')])
    o += chapter(2, 'The screen, explained', 'Every page of SWK OS has the same frame. Learn it once and every one of the 120 screens becomes familiar.', 1)
    o += screen('The frame around every page', '/owner', D + 'owner.jpg',
        'This is Owner Home, but the frame is identical everywhere: a top bar, a section menu on the left, a numbered step strip across the top of the page, and two round buttons at the bottom right.',
        marks=[(2, 3, 1), (17, 3, 2), (47, 3, 3), (63, 3, 4), (76, 3, 5), (81.3, 3, 6), (84.5, 3, 7), (91, 3, 8), (97, 3, 9), (8, 9, 10), (10, 30, 11), (30, 10.5, 12), (93, 10.5, 13), (82, 96, 14), (95, 96, 15)],
        leg=[('1', 'Back: the previous screen, or one level up.'), ('2', 'Breadcrumb: where you are (SWK OS › Owner › Owner Home).'), ('3', 'Dubai clock and date. All times in SWK OS are Dubai time.'), ('4', 'Search everything (shortcut Ctrl + K).'), ('5', 'Customise UI: colours, text size, sections.'), ('6', 'Inside messenger: team chat.'), ('7', 'Notifications bell. A red dot means something new.'), ('8', 'Quick Add: create a lead, deal, viewing and more from any page.'), ('9', 'Your account (SS): profile, password, sign out.'), ('10', 'All apps: back to the launcher of all sections.'), ('11', 'Section menu. Each screen has a step number (01, 02…).'), ('12', 'Step strip: the same screens across the top, in working order.'), ('13', 'Prev / Next: walk through the section step by step.'), ('14', 'Softphone: the office phone in your browser.'), ('15', 'Inside: opens team chat in a side panel.')])
    o += box('tip', "Shameem's note", 'The step numbers are not decoration. Each section is ordered the way the work really happens in a Dubai brokerage. When you are unsure what comes next, press **Next** at the top right. Your team learns the same order, so "step 6 in Sales & leasing" means the same thing to everyone.')
    o += chapter(3, 'Quick Add, Search and Notifications', 'Three buttons in the top bar save more time than any menu. Use them from any page.', 1)
    o += screen('Quick Add', '/owner', X + 'x-quickadd.jpg',
        'Quick Add opens a short list of the most common new records: New Lead, New Deal File, New Mortgage Case, Book Viewing, Add Project, New Lease (Ejari) and Daily Report. Each opens the right form directly.',
        how=['Press **Quick Add** at the top right.', 'Choose the kind of record.', 'Fill the form. Fields marked * are required.', 'Press **Create**. The record appears in its list and in the audit log with your name.'],
        check=['Staff see only the items their role allows. If someone says "Quick Add has no Deal File for me", that is a permission setting (Chapter 27), not a bug.'])
    o += screen('Search everything (Ctrl + K)', '/owner', X + 'x-search-typed.jpg',
        'Press Ctrl + K (Cmd + K on a Mac) or click the search box. Type a name, a unit, a reference or an area. Results are grouped: deals, properties, leads, clients and screens. Press Enter on the highlighted result to open it.',
        how=['Press **Ctrl + K**.', 'Type at least three letters, for example `Marina`.', 'Use the arrow keys, then **Enter**. Press **Esc** to close.'],
        check=['Search only shows what the signed-in person may see. When a staff member cannot find a record that you can, that is the access rule working.'])
    o += screen('Notifications', '/owner', X + 'x-bell.jpg',
        'The bell lists events that need your attention: here two pending delete requests from the Operations Manager, each with the reason he gave. Click an item to open it, or **Mark all read**.',
        check=['A notification is a signal, not the decision. Always decide on the Decisions screen (Chapter 6), where you see the full detail.'])
    o += chapter(4, 'All apps: the launcher', 'All apps is the map of the whole company. Every section of SWK OS is a tile here.', 1)
    o += screen('All apps', '/home', D + 'home.jpg',
        'The launcher greets you, shows "Today at SWK" (leads today, viewings, offers) and how many items are waiting for your decision. Below are all sections as tiles, each with its number of screens.',
        how=['Click **All apps** at the top of any section menu to come here.', 'Type in **Search sections and screens** to jump straight to a screen.', 'Use the filter chips (Owner & management, Sales & clients, Money documents & compliance, Team & tools) to narrow the tiles.', 'Click a tile to open that section at its first step.', 'Drag a tile to reorder; pin the ones you use most to keep them on top.'],
        check=['The red "waiting for your decision" line must match the number on Owner Home and on the Business dashboard. All three use one shared count.'],
        marks=[(18, 9, 1), (25, 36, 2), (82, 9, 3), (82, 30, 4), (77, 36, 5), (50, 72, 6)],
        leg=[('1', 'Greeting and "Carry on" to the screen you used last.'), ('2', 'Search sections and screens.'), ('3', 'Today at SWK: leads, viewings and offers today.'), ('4', 'Waiting for your decision. Click to go straight there.'), ('5', 'Shortcuts: QR check-in, Inside, Mobile apps, Customise UI.'), ('6', 'All sections, as tiles.')])
    o += table(['Section', 'What lives there', 'Chapter'], [
        ['Owner', 'Owner Home, Decisions, Owner workspace and its ten tools', '5 – 9'],
        ['Team today', 'Who is in, operations records, Manager approvals, delete requests, calendar', '10'],
        ['Dashboard', 'Business dashboard, Market Pulse, DLD Import, Reports', '11'],
        ['Company records', 'Communities, developers, branches, projects, units, payment plans', '13'],
        ['Deals board', 'Pipeline, portals & matching, off-plan launches, listing studio, find a property', '12, 14'],
        ['Clients', 'Leads, contacts, property vault, my deals, WhatsApp, email, follow-ups', '15'],
        ['Mortgage Desk', 'Mortgage desk and mortgage cases', '16'],
        ['Sales & leasing', 'Deal files, Form A, viewings, offers, Form F, NOC, DLD, leases, cheques, landlords, withdrawals', '17'],
        ['Documents', 'Client documents, all files, e-signatures', '19'],
        ['Accounts', 'Invoices, receipts, 50/50 commissions, bills, payments, bank matching, statements', '18'],
        ['Compliance', 'KYC, RERA centre, AML & goAML, trade licences, broker cards, risk cases', '20'],
        ['Website & Social', 'Website studio, website listings, offers & promotions', '24'],
        ['Team · Field visits', 'Directory, HR, attendance, leave, visas, payroll, field GPS, daily reports', '21, 22'],
        ['SWK Inside · Work · Phone', 'Team chat, tasks and projects, automations, softphone', '23'],
        ['AI assistant · Tools', 'AI assistant, Word editor, templates, PDF tools, translator, calculators', '25, 26'],
        ['Settings', 'Company, branches, roles, connections, backups, change history, sections, lists', '27'],
    ], 'compact')
    return o


def part2():
    o = part(2, "The Owner's desk", 'The screens that exist only for you: what is waiting for your decision, what your team did today, and the private tools of the Owner workspace.', 'downtown-dubai.jpg', 'Chapters 5 – 11')
    o += chapter(5, 'Owner Home: your landing page', 'After you sign in, SWK OS opens Owner Home. It answers two questions in this order: what is waiting for me, and how is today going.', 2)
    o += screen('Owner Home', '/owner', D + 'owner.jpg',
        'At the top: every item waiting for your decision, oldest first, with Details, Reject and Approve. Then six numbers for today: staff checked in (for example 0 / 16), new leads and how many are not yet contacted, viewings in the last 7 days, open deals, money collected this month and late tasks. Then "Go to" shortcuts to the main screens.',
        how=['Read the decision list first. Press **Details** to see the full record before deciding.', 'Approve or Reject (a reason is required to reject).', 'Scan the six numbers. A red border means something needs attention (for example nobody checked in yet).', 'Click any number to open the list behind it.'],
        check=['**Staff in** after 10:05 AM: compare with the 10:30 AM attendance report.', '**New leads not yet contacted**: any lead older than one hour without contact is a lost-deal risk.', '**Collected** this month should match receipts in Accounts (Chapter 18).', 'When e-invoicing is not yet set up, Owner Home shows a warning from four months before the legal deadline (Chapter 29).'],
        marks=[(9, 28, 1), (40, 22, 2), (93, 27, 3), (40, 52, 4), (55, 73, 5)],
        leg=[('1', 'Owner section menu, steps 01–12.'), ('2', 'Waiting for your decision.'), ('3', 'Details · Reject · Approve.'), ('4', "Today's six numbers."), ('5', 'Go to: the main screens.')])
    o += chapter(6, 'Decisions: one inbox for every approval', 'Seal and signature requests, deal withdrawals at Owner stage, delete requests, Manager decisions and company-record changes all arrive in one list. The same count appears on Owner Home, the dashboard, the Owner workspace and the morning brief.', 2)
    o += screen('Decisions', '/decisions', D + 'decisions.jpg',
        'Each row shows the type (here "Delete request"), what it is about, the reason given, who asked and when. The oldest item is at the top so nothing waits forever.',
        how=['Open **Decisions** (Owner section, step 02).', 'Press **Details** to read the full record and its history.', 'Press **Approve** if you agree.', 'Or press **Reject**, write the reason, and confirm. The requester is told.'],
        check=['Is the reason specific? "Duplicate enquiry from WhatsApp" is acceptable; "not needed" is not.', 'Who asked? A delete request for a client record from someone who does not own that client deserves a call.', 'For money items (withdrawals, refunds), the Manager review must already be done.'],
        marks=[(85, 30, 1), (93, 30, 2)], leg=[('1', 'Details and Reject.'), ('2', 'Approve.')])
    o += screen('Rejecting with a reason', '/decisions', X + 'x-reject.jpg',
        'Rejecting always asks for a reason. The reason is saved with the request and in the change history, so the team learns your standard over time.',
        tip='Write reasons you would be happy to read again in a year, for example "Keep: client still active, follow up by Haseeb on Thursday". Your reasons become the company rulebook.')
    o += chapter(7, 'Delete requests: nothing disappears quietly', 'When anyone other than you deletes a record, it is not erased. It goes to the Pending Delete Bin with a full snapshot and a mandatory reason, and waits for you.', 2)
    o += screen('Delete requests & Manager decisions', '/recycle-bin', D + 'recycle.jpg',
        'Four counters at the top: pending deletions, rejected and restored, approved and deleted by you, and Manager administrative decisions waiting for you. The table lists each request with its bin number (BIN-2600000x), the record, who asked, the reason and two buttons: **Owner Approve Delete** or **Reject & Keep**.',
        how=['Open **Team today › Delete requests** (or click a delete item in Decisions).', 'Click **View Record** to see exactly what would be removed.', 'Choose **Owner Approve Delete** (permanent, with an audit snapshot) or **Reject & Keep** (the record stays).', 'Use **Full Audit Log** to see every past decision.'],
        check=['Several deletions by one person in a short time is a pattern worth asking about.', 'Client and deal records linked to money should almost never be deleted. Finished deals and financial records use cancel or void instead.', 'Every edit and delete also notifies the Manager (Mohammad Haseeb) and IT/BDM (Talha Shabbir).'],
        where='Team today › Delete requests')
    o += chapter(8, 'Withdrawals and refunds', 'When a buyer, seller or developer withdraws after a booking or closing, SWK OS calculates what is refundable and what is forfeited, routes it through the Manager, and only then to you.', 2)
    o += screen('Withdrawals & Refunds', '/withdrawals', D + 'withdrawals.jpg',
        'Three rule cards explain the policy: developer/seller withdrawal (100% refund of client funds), client withdrawal or mortgage contingency (per the signed booking form or Form F terms), and the strict legal refund channel (company bank, escrow or licensed VARA channel only). Below is the list of active and past withdrawal cases.',
        how=['A team member presses **Log Deal Withdrawal & Refund Case** and fills the deal, who withdrew, the stage and the amounts.', 'The Manager reviews (Manager Review).', 'You approve at Owner stage (Owner Approve). You cannot approve before the Manager has reviewed.', 'Accounts records the payment (Mark Refund Paid).'],
        check=['The refund must go back through a legal channel, never to or from a personal account.', 'Compare the forfeiture with the signed SPA, booking form or Form F clause.', 'Check the refund is recorded in Accounts › Payments on the same day it is paid.'],
        where='Sales & leasing › Withdrawals & Refunds')
    return o
