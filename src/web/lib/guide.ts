/**
 * SWK OS Visual Guide, in plain English. Powers:
 * 1. The Guide ON/OFF switch in the top bar (remembered on this device).
 * 2. The one-line intro strip at the top of every page.
 * 3. The "?" badges on every box while the guide is ON, and their What / Why answers.
 * 4. The "How it works" step-by-step walkthroughs.
 * 5. The role's "4 main buttons for today" on Home.
 */
import { useSyncExternalStore } from 'react'
import { findNav, APP_META } from '../swk/nav'

/* ------------------------------------------------------------------ on / off switch */
const KEY = 'swk.guide'
const subs = new Set<() => void>()
let guideOn = (() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })()

export function setGuideMode(on: boolean) {
  guideOn = on
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* private mode */ }
  subs.forEach(f => f())
}
export const toggleGuideMode = () => setGuideMode(!guideOn)
export function useGuideMode(): boolean {
  return useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb) } }, () => guideOn, () => false)
}

/* ------------------------------------------------------------------ catalogue types */
export interface GuideStep { title: string; action: string; result: string }
export interface GuideEntry { id: string; title: string; whatItIs: string; whyUsed: string; whoUsesIt: string; visual: VisualType }
export interface PageGuide { title: string; summary: string; whyUsed: string; whoUsesIt: string; visual: VisualType }

export type VisualType =
  | 'home' | 'live-numbers' | 'notes-alerts' | 'tasks' | 'team-board' | 'crm' | 'deals' | 'sales' | 'leasing'
  | 'mortgage' | 'finance' | 'records' | 'documents' | 'compliance' | 'team-hr' | 'field' | 'chat-phone'
  | 'owner' | 'website' | 'tools' | 'ai' | 'settings' | 'list' | 'form' | 'tabs'

/** One walkthrough per kind of screen: 3 steps, each "what you do" and "what happens next". */
export const VISUAL_SPECS: Record<VisualType, { badge: string; heading: string; steps: GuideStep[] }> = {
  home: { badge: 'Home', heading: 'How to find any screen in 2 seconds', steps: [
    { title: 'Start with your 4 main buttons', action: 'Click a card under "Your 4 main buttons for today".', result: 'The desk you use every day opens straight away.' },
    { title: 'Search or pick a group', action: 'Type a word like "viewing" or "Ejari", or click a group such as CRM & Sales.', result: 'Only the matching screens are shown.' },
    { title: 'Turn the Guide on when unsure', action: 'Switch Guide ON in the top bar.', result: 'Every box gets a ? button that explains what it is and how to use it.' },
  ] },
  'live-numbers': { badge: 'Live numbers', heading: 'How the live numbers work', steps: [
    { title: 'Read the counts', action: 'Look at the tiles: leads today, viewings this week, offers, decisions.', result: 'You see today’s workload without opening other pages.' },
    { title: 'Click a tile', action: 'Click the tile you want to act on.', result: 'The list behind that number opens, already filtered.' },
    { title: 'Numbers refresh by themselves', action: 'Keep the page open.', result: 'Counts update every minute.' },
  ] },
  'notes-alerts': { badge: 'Notes & alerts', heading: 'How to alert yourself or the team', steps: [
    { title: 'Press New', action: 'Click “New” on Notes & alerts.', result: 'A short four-step form opens.' },
    { title: 'Choose who, what and how', action: 'Pick Only me, One person or Everyone; write the message; choose Pop-up, Alarm or Note.', result: 'A plain sentence shows exactly what will happen.' },
    { title: 'Pick when and send', action: 'Choose Now, In 15 min, In 1 hour, Tomorrow 9:00 or a time, then Send.', result: 'It pops up or rings on their screen and phone at that time.' },
  ] },
  tasks: { badge: 'Tasks', heading: 'How tasks move from one person to another', steps: [
    { title: 'Assign a task', action: 'Click “Assign a task”, choose the person and a due date.', result: 'They are notified and see it in My Work.' },
    { title: 'Follow it', action: 'Use the Open / Assigned to me / Done today tabs.', result: 'You see who owes what, and what is late.' },
    { title: 'Close it', action: 'The person ticks it done.', result: 'It moves to Done and counts on Today’s board.' },
  ] },
  'team-board': { badge: 'Team board', heading: 'How to read Today’s board', steps: [
    { title: 'One column per department', action: 'Look at Off-Plan, Secondary and Leasing.', result: 'You see each person’s tasks due, done and closings.' },
    { title: 'Spot problems', action: 'Look for people with late tasks.', result: 'You know who needs help today.' },
    { title: 'Move someone', action: 'Click “Move” next to a person.', result: 'They appear under the right department.' },
  ] },
  crm: { badge: 'CRM', heading: 'How a lead becomes a client', steps: [
    { title: 'Add the lead', action: 'Click “New Lead”, enter name, phone, source and budget.', result: 'The lead gets a number and an owner.' },
    { title: 'Follow up', action: 'Log calls, WhatsApp and next follow-up date.', result: 'Reminders tell you when to call back.' },
    { title: 'Move it forward', action: 'When serious, open a viewing or deal file from the lead.', result: 'The same client carries through the whole deal.' },
  ] },
  deals: { badge: 'Deals board', heading: 'How the deals board works', steps: [
    { title: 'Every deal by stage', action: 'Read the columns from left (new) to right (closed).', result: 'You see where each deal stands.' },
    { title: 'Move a deal', action: 'Drag a card, or open it and change the stage.', result: 'The right person is told what to do next.' },
    { title: 'Open the file', action: 'Click a card.', result: 'All forms, documents and payments for that deal open in one place.' },
  ] },
  sales: { badge: 'Sales', heading: 'How a sale goes from Form A to DLD transfer', steps: [
    { title: 'Seller signs Form A', action: 'Create the listing agreement for the seller.', result: 'You are allowed to market the property.' },
    { title: 'Viewing, offer, Form F', action: 'Book viewings, log offers, then prepare Form F.', result: 'Buyer and seller agree the price on paper.' },
    { title: 'NOC and transfer', action: 'Request the developer NOC, then book the DLD transfer.', result: 'Ownership moves and commission is due.' },
  ] },
  leasing: { badge: 'Leasing', heading: 'How a lease is set up and collected', steps: [
    { title: 'Create the lease', action: 'Enter tenant, unit, rent and dates.', result: 'The contract is ready for Ejari.' },
    { title: 'Record the cheques', action: 'Add the rent cheques (PDC) with dates.', result: 'Each cheque gets a reminder before its date.' },
    { title: 'Renew or close', action: 'Act on the renewal alert before expiry.', result: 'No lease or cheque is missed.' },
  ] },
  mortgage: { badge: 'Mortgages', heading: 'How a mortgage case moves to the bank', steps: [
    { title: 'Open the case', action: 'Create a mortgage case for the buyer.', result: 'Documents and deadlines are tracked.' },
    { title: 'Check and compare', action: 'Use the calculators and bank rates to pick banks.', result: 'The client gets clear options.' },
    { title: 'Follow the bank', action: 'Log valuation, approval and disbursal dates.', result: 'Everyone sees the next bank step.' },
  ] },
  finance: { badge: 'Accounts', heading: 'How money is recorded', steps: [
    { title: 'Invoice or receipt', action: 'Create the tax invoice, then the receipt when paid.', result: 'VAT is added and numbered correctly.' },
    { title: 'Bills and commissions', action: 'Record supplier bills and agent commissions.', result: 'What the company owes is clear.' },
    { title: 'See the result', action: 'Open Profit, Balance & VAT.', result: 'Totals are ready for the accountant.' },
  ] },
  records: { badge: 'Company records', heading: 'How company records stay correct', steps: [
    { title: 'Find the record', action: 'Search for a developer, community or project.', result: 'One shared record is used everywhere.' },
    { title: 'Suggest a change', action: 'Edit the record and save.', result: 'The Owner is asked to approve it.' },
    { title: 'Approved', action: 'The Owner approves.', result: 'Every screen uses the new details.' },
  ] },
  documents: { badge: 'Documents', heading: 'How documents are kept and signed', steps: [
    { title: 'Upload', action: 'Drop the file onto the client or deal.', result: 'It is stored safely with the right person.' },
    { title: 'Find it later', action: 'Search by client, deal or file name.', result: 'No hunting through WhatsApp.' },
    { title: 'Send for signature', action: 'Click E-Signature and choose who signs.', result: 'You are told when it is signed.' },
  ] },
  compliance: { badge: 'Compliance', heading: 'How compliance is kept up to date', steps: [
    { title: 'Check the client', action: 'Run the KYC check before the deal.', result: 'The result is saved on the file.' },
    { title: 'Watch expiry dates', action: 'Look at licences and broker cards.', result: 'You are alerted before anything expires.' },
    { title: 'Report when needed', action: 'File an AML report from the case.', result: 'There is a full record for RERA.' },
  ] },
  'team-hr': { badge: 'Team & HR', heading: 'How staff records work', steps: [
    { title: 'Open the person', action: 'Find the staff member in the directory.', result: 'Their contract, visa and leave are in one place.' },
    { title: 'Approve requests', action: 'Approve leave or document requests.', result: 'The person is notified.' },
    { title: 'Watch visa dates', action: 'Check the expiry alerts.', result: 'Renewals start in time.' },
  ] },
  field: { badge: 'Field visits', heading: 'How field visits are logged', steps: [
    { title: 'Start a visit', action: 'Press Start, choose the client or property.', result: 'Your location is pinned.' },
    { title: 'Stay safe', action: 'Press SOS if anything goes wrong.', result: 'The Owner and admin are alerted at once.' },
    { title: 'End the visit', action: 'Press End Visit and add a note.', result: 'The visit is logged for your manager.' },
  ] },
  'chat-phone': { badge: 'Inside & Phone', heading: 'How to message or call', steps: [
    { title: 'Pick a chat', action: 'Open a team group or a person.', result: 'The conversation opens.' },
    { title: 'Share work', action: 'Attach a deal, file or location.', result: 'Everyone sees the same details.' },
    { title: 'Call', action: 'Use the softphone or the masked call button.', result: 'The call is logged on the client.' },
  ] },
  owner: { badge: 'Owner', heading: 'How the Owner clears decisions', steps: [
    { title: 'See what waits', action: 'Open All Decisions.', result: 'Every request is in one list.' },
    { title: 'Approve or reject', action: 'Click Approve or Reject with a short reason.', result: 'The person is told at once.' },
    { title: 'Keep an eye', action: 'Check private deals and combined accounts.', result: 'The whole business on one screen.' },
  ] },
  website: { badge: 'Website', heading: 'How the website is updated', steps: [
    { title: 'Pick a listing', action: 'Choose a property to publish.', result: 'A website listing is prepared.' },
    { title: 'Check the text and photos', action: 'Review the preview.', result: 'It looks right before going live.' },
    { title: 'Publish', action: 'Click Publish.', result: 'It appears on swkpropertiesuae.com.' },
  ] },
  tools: { badge: 'Tools', heading: 'How to use the tools', steps: [
    { title: 'Pick a tool', action: 'Choose Word, PDF, translator or calculator.', result: 'The tool opens.' },
    { title: 'Do the job', action: 'Write, convert, translate or calculate.', result: 'The result is ready on screen.' },
    { title: 'Save or share', action: 'Download it or attach it to a client.', result: 'It is kept with the right file.' },
  ] },
  ai: { badge: 'AI', heading: 'How to ask the AI assistant', steps: [
    { title: 'Ask in plain words', action: 'Type a question, e.g. “draft a viewing follow-up”.', result: 'The assistant answers in seconds.' },
    { title: 'Check the answer', action: 'Read it before using it.', result: 'You stay in control.' },
    { title: 'Use it', action: 'Copy, send or save the answer.', result: 'Less typing for routine work.' },
  ] },
  settings: { badge: 'Settings', heading: 'How company settings work', steps: [
    { title: 'Open a setting', action: 'Pick company details, roles or connections.', result: 'The current settings show.' },
    { title: 'Change it', action: 'Edit and save.', result: 'The change applies to everyone.' },
    { title: 'Check the history', action: 'Open Change history.', result: 'You see who changed what.' },
  ] },
  list: { badge: 'List', heading: 'How to use a list', steps: [
    { title: 'Find a row', action: 'Type in search or pick a status.', result: 'The list narrows down.' },
    { title: 'Open or add', action: 'Click a row to open it, or press New.', result: 'The full record opens.' },
    { title: 'Switch the view', action: 'Choose Table, Board or Calendar.', result: 'See the same records the way you prefer.' },
  ] },
  form: { badge: 'Form', heading: 'How to fill this form', steps: [
    { title: 'Fill the required boxes', action: 'Start with the boxes marked *.', result: 'The form can be saved.' },
    { title: 'Add details', action: 'Add anything else you know.', result: 'Less back-and-forth later.' },
    { title: 'Save', action: 'Press Save.', result: 'The record is created and the right people are told.' },
  ] },
  tabs: { badge: 'Steps', heading: 'How the step tabs work', steps: [
    { title: 'Follow the numbers', action: 'Work from tab 1 to the last tab.', result: 'You follow the normal order of work.' },
    { title: 'Jump anywhere', action: 'Click any tab.', result: 'That screen opens.' },
    { title: 'Next button', action: 'Press “Next” at the end of the bar.', result: 'The next step opens.' },
  ] },
}

/* ------------------------------------------------------------------ pages */
const SECTION_WHO: Record<string, string> = {
  messages: 'All staff', work: 'All staff', phone: 'All staff', shabib_corner: 'Owner', command: 'Owner · Managers',
  dashboard: 'Owner · Managers · Admin', master_log: 'Admin · Owner', pipeline: 'Agents · Team managers · Owner',
  clients: 'Agents · Team managers · Owner', mortgage_desk: 'Mortgage advisors · Managers', sales: 'Agents · Admin · Owner',
  vault: 'All staff · Admin', finance: 'Accounts · Owner', compliance: 'Compliance · Admin · Owner', website: 'Marketing · Owner',
  team: 'HR · Managers · Owner', field: 'Agents · Managers', ai_lab: 'All staff', tools: 'All staff', admin: 'Admin · Owner',
}
const SECTION_VISUAL: Record<string, VisualType> = {
  messages: 'chat-phone', phone: 'chat-phone', work: 'tasks', shabib_corner: 'owner', command: 'team-board', dashboard: 'live-numbers',
  master_log: 'records', pipeline: 'deals', clients: 'crm', mortgage_desk: 'mortgage', sales: 'sales', vault: 'documents',
  finance: 'finance', compliance: 'compliance', website: 'website', team: 'team-hr', field: 'field', ai_lab: 'ai', tools: 'tools', admin: 'settings',
}
const LEASING = /lease|rent|pdc|landlord|ejari/i

/** The intro strip for a page, from its menu entry. */
export function getPageGuide(pathname: string, search: string): PageGuide | null {
  if (pathname === '/home' || pathname === '/') return null
  const here = findNav(pathname, search)
  if (!here) return null
  const { section, item } = here
  const visual = LEASING.test(item.to + item.label) ? 'leasing' : SECTION_VISUAL[section.key] ?? (item.to.startsWith('/e/') ? 'list' : 'tools')
  return {
    title: item.label,
    summary: item.desc || APP_META[section.key]?.blurb || `Work with ${item.label.toLowerCase()}.`,
    whyUsed: 'Everyone works from the same screen, so nothing is lost and the next person always knows what to do.',
    whoUsesIt: SECTION_WHO[section.key] ?? 'All staff',
    visual,
  }
}

/* ------------------------------------------------------------------ boxes ("?" badges) */
const BOXES: Array<{ re: RegExp; entry: Omit<GuideEntry, 'id'> }> = [
  { re: /good (morning|afternoon|evening)|welcome/i, entry: { title: 'Welcome banner & search', whatItIs: 'Your greeting with today’s live numbers and a search box for every screen in SWK OS.', whyUsed: 'Jump to any screen by typing two or three letters instead of clicking through menus.', whoUsesIt: 'All staff', visual: 'home' } },
  { re: /main buttons|start here/i, entry: { title: 'Your 4 main buttons', whatItIs: 'The four screens your role uses most, in the order you normally use them.', whyUsed: 'Start your day in one click.', whoUsesIt: 'All staff', visual: 'home' } },
  { re: /at a glance|live pulse/i, entry: { title: 'At a glance', whatItIs: 'Today’s key counts and quick buttons for check-in, Inside and Customise.', whyUsed: 'Know the day’s workload in one second.', whoUsesIt: 'All staff', visual: 'live-numbers' } },
  { re: /notes|alerts|alarm|reminder/i, entry: { title: 'Notes & alerts', whatItIs: 'Notes, pop-ups and alarms for yourself, one colleague or the whole team.', whyUsed: 'Nobody forgets a meeting, call-back or deadline.', whoUsesIt: 'All staff · Managers send to others', visual: 'notes-alerts' } },
  { re: /task/i, entry: { title: 'Tasks', whatItIs: 'Tasks assigned from one person to another, with due dates.', whyUsed: 'Everyone sees who owes what and what is late.', whoUsesIt: 'All staff', visual: 'tasks' } },
  { re: /today.?s board|department|not yet in a department/i, entry: { title: 'Today’s board', whatItIs: 'Each department’s people with tasks due, done today and closings this month.', whyUsed: 'Spot who needs help before the day slips.', whoUsesIt: 'Owner · Managers', visual: 'team-board' } },
  { re: /section|modules|all apps/i, entry: { title: 'All sections', whatItIs: 'Every workspace in SWK OS, grouped.', whyUsed: 'Open any part of the business from Home.', whoUsesIt: 'All staff', visual: 'home' } },
  { re: /decision|approv/i, entry: { title: 'Decisions & approvals', whatItIs: 'Requests waiting for a yes or no.', whyUsed: 'Work keeps moving because approvals are never forgotten.', whoUsesIt: 'Owner · Managers', visual: 'owner' } },
  { re: /lead|enquir|contact|client/i, entry: { title: 'Leads & clients', whatItIs: 'Buyers, tenants and sellers with their follow-ups.', whyUsed: 'No enquiry slips through the cracks.', whoUsesIt: 'Agents · Team managers', visual: 'crm' } },
  { re: /deal|pipeline|stage/i, entry: { title: 'Deals', whatItIs: 'Every deal and the stage it is at.', whyUsed: 'See what needs to happen next to close.', whoUsesIt: 'Agents · Owner', visual: 'deals' } },
  { re: /invoice|receipt|payment|vat|commission|bill/i, entry: { title: 'Money', whatItIs: 'Invoices, receipts, payments and commissions.', whyUsed: 'Every dirham is recorded with VAT.', whoUsesIt: 'Accounts · Owner', visual: 'finance' } },
  { re: /lease|rent|cheque|ejari/i, entry: { title: 'Leasing', whatItIs: 'Leases, Ejari and rent cheques.', whyUsed: 'No renewal or cheque is missed.', whoUsesIt: 'Leasing agents · Accounts', visual: 'leasing' } },
  { re: /document|file|vault|sign/i, entry: { title: 'Documents', whatItIs: 'Files linked to clients and deals.', whyUsed: 'Find any document in seconds.', whoUsesIt: 'All staff', visual: 'documents' } },
]

export interface BoxInfo { heading: string; hasForm: boolean; hasTable: boolean; isTabBar: boolean; page: PageGuide | null }

export function resolveBoxGuide(b: BoxInfo): GuideEntry {
  const id = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
  if (b.isTabBar) return { id: 'tabs', title: 'Step tabs', whatItIs: 'The screens of this section in their normal working order.', whyUsed: 'Follow the work step by step, or jump to any step.', whoUsesIt: b.page?.whoUsesIt ?? 'All staff', visual: 'tabs' }
  const hit = BOXES.find(x => x.re.test(b.heading))
  if (hit) return { id: id(hit.entry.title), ...hit.entry }
  const title = b.heading || b.page?.title || 'This box'
  if (b.hasTable) return { id: id(title), title, whatItIs: `A list of ${title.toLowerCase()} you can search, open and add to.`, whyUsed: 'Everything of this kind in one place, always up to date.', whoUsesIt: b.page?.whoUsesIt ?? 'All staff', visual: 'list' }
  if (b.hasForm) return { id: id(title), title, whatItIs: `A form to add or change ${title.toLowerCase()}.`, whyUsed: 'Saves the details once so everyone uses the same information.', whoUsesIt: b.page?.whoUsesIt ?? 'All staff', visual: 'form' }
  return { id: id(title), title, whatItIs: b.page ? `Part of ${b.page.title}: ${b.page.summary}` : `${title} on this screen.`, whyUsed: b.page?.whyUsed ?? 'Helps you do this job quickly and correctly.', whoUsesIt: b.page?.whoUsesIt ?? 'All staff', visual: b.page?.visual ?? 'home' }
}

/* ------------------------------------------------------------------ Home: role's 4 main buttons */
export type RoleProfile = 'owner' | 'admin' | 'manager' | 'independent' | 'hr' | 'office_admin' | 'agent' | 'restricted'
export interface MainButton { title: string; hint: string; to: string }
export const ROLE_LABEL: Record<RoleProfile, string> = { owner: 'Owner', admin: 'Admin', manager: 'Operations Manager', independent: 'Independent', hr: 'HR', office_admin: 'Office admin', agent: 'Agent', restricted: 'Staff' }

export const ROLE_MAIN_BUTTONS: Record<RoleProfile, MainButton[]> = {
  owner: [
    { title: 'Approve waiting requests', hint: 'Every decision waiting for you, in one list', to: '/decisions' },
    { title: 'Deals board', hint: 'Every deal by stage and who acts next', to: '/pipeline' },
    { title: 'Business dashboard', hint: 'Cash, revenue, leads and market in one view', to: '/dashboard' },
    { title: 'Team today', hint: 'Who is in, tasks, alerts and field visits', to: '/command-center' },
  ],
  admin: [
    { title: 'Manager approvals', hint: 'Requests waiting for a yes or no', to: '/e/universal_approvals' },
    { title: 'Deal files', hint: 'Forms, NOC, DLD and payments per deal', to: '/e/jobs' },
    { title: 'Tax invoices', hint: 'Invoices and receipts with VAT', to: '/e/invoices' },
    { title: 'Staff & HR records', hint: 'Contracts, visas and leave', to: '/e/employees' },
  ],
  manager: [
    { title: 'Team today', hint: 'Who is in, tasks and alerts', to: '/command-center' },
    { title: 'Leads & enquiries', hint: 'New leads and who is following up', to: '/e/leads' },
    { title: 'Deals board', hint: 'Every deal by stage', to: '/pipeline' },
    { title: 'Manager approvals', hint: 'Leave, expenses and other requests', to: '/e/universal_approvals' },
  ],
  independent: [
    { title: 'CRM & Permanent Ref #', hint: 'Leads, contacts, WhatsApp & follow-ups', to: '/crm' },
    { title: 'Deals board', hint: '12-stage Off-Plan, Secondary & Leasing deals', to: '/pipeline' },
    { title: 'Off-Plan & Properties', hint: 'Launches, portals, listings & matching', to: '/offplan' },
    { title: 'Client Documents & KYC', hint: 'Client vault, files & RERA compliance', to: '/client-vault' },
  ],
  hr: [
    { title: 'Staff & HR records', hint: 'Every employee file', to: '/e/employees' },
    { title: 'Leave requests', hint: 'Approve or reject leave', to: '/e/leave_requests' },
    { title: 'Visas & Emirates IDs', hint: 'Expiry dates and renewals', to: '/e/immigration_cases' },
    { title: 'Attendance log', hint: 'Who checked in and when', to: '/e/attendance' },
  ],
  office_admin: [
    { title: 'Office check-in', hint: 'QR check-in and today’s attendance', to: '/reception-qr' },
    { title: 'Calendar', hint: 'Viewings, meetings and deadlines', to: '/calendar' },
    { title: 'Client documents', hint: 'Upload and find client files', to: '/client-vault' },
    { title: 'Team tasks', hint: 'Tasks for the whole office', to: '/e/tasks' },
  ],
  agent: [
    { title: 'My work today', hint: 'Your tasks and follow-ups due today', to: '/my-work' },
    { title: 'Leads & enquiries', hint: 'Your leads and next calls', to: '/e/leads' },
    { title: 'Viewings', hint: 'Book and record viewings', to: '/e/viewings' },
    { title: 'My deals', hint: 'Your deals and what comes next', to: '/my-deals' },
  ],
  restricted: [
    { title: 'Office check-in', hint: 'Check in with the office QR', to: '/reception-qr' },
    { title: 'My deals', hint: 'Your deals and documents', to: '/my-deals' },
    { title: 'SWK Inside', hint: 'Team chat and announcements', to: '/chat' },
    { title: 'Calendar', hint: 'Your appointments', to: '/calendar' },
  ],
}
