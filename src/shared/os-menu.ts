/**
 * The SWK OS menu: every option, who may see it, and how sections are grouped. The website (src/web/swk/nav.ts adds the
 * icon components) and the mobile app's Home (GET /api/v1/launcher) are both built from this one list.
 * Icons are lucide names; the app maps them in mobile-native/src/lib/os-icons.ts.
 */
import {
  canAccessCrmVault,
  canAccessDocumentTemplates,
  canAccessFieldLiveMap,
  canAccessMasterLog,
  canAccessShabibsCorner,
  canAccessSwkAdminLogic,
  canPrintReceptionQr,
  canUseSalesDesk,
  isAdminSwkUser,
  isAllowedPathForRestrictedStaff,
  isIndependentExecutiveUser,
  isManagerSwkUser,
  isOwnerSwkUser,
  isRestrictedStaffUser,
  recordVisibility,
  canAssignCalls,
  type AccessFlags,
} from './access'

export type NavItem = { label: string; to: string; icon: string; module?: string; isNew?: boolean; desc?: string; group?: string }
export type NavSection = { key: string; label: string; items: NavItem[] }

/**
 * The menu of SWK OS, for the web sidebar, the launcher and the mobile app (GET /api/v1/launcher).
 * Names are the everyday words of a Dubai brokerage. Chat, WhatsApp and calling live in the separate SWK Inside app.
 */
export const SWK_CORE_SUITE_KEYS = new Set(['messages', 'sales_desk', 'work'])

export const SWK_NAV: NavSection[] = [
  {
    key: 'messages',
    label: 'Chat & Calls App',
    items: [
      { label: 'SWK Inside app (chat & calls)', to: '/get-inside', icon: 'Smartphone', desc: 'Team chat, WhatsApp, calls and your leads, on Android and iPhone' },
    ],
  },
  {
    key: 'sales_desk',
    label: 'My Desk & Training',
    items: [
      { label: 'My desk', to: '/sales-desk', icon: 'ClipboardList', desc: 'Your day: deals, listings, viewings, NOCs and new contacts' },
      { label: 'Training', to: '/academy', icon: 'GraduationCap', desc: 'Courses, call scripts, RERA rules, slides and handbook' },
    ],
  },
  {
    key: 'work',
    label: 'My Work',
    items: [
      { label: 'My tasks', to: '/my-work', icon: 'ListChecks', module: 'projects', desc: 'What you must do today, by due date' },
      { label: 'Daily work & plan', to: '/daily-work', icon: 'SquareCheckBig', desc: 'Log today in a few taps and plan tomorrow' },
      { label: 'Hand over my work', to: '/work/handovers', icon: 'ArrowLeftRight', module: 'projects', desc: 'Give your open work to a colleague before leave' },
      { label: 'My sheets', to: '/sheets', icon: 'Table2', desc: 'Everything you entered, in rows and columns' },
      { label: 'My expenses & claims', to: '/expenses-claims', icon: 'Receipt', desc: 'Add an expense and claim it back once approved' },
      { label: 'Team tasks', to: '/e/tasks', icon: 'ListChecks', module: 'projects', desc: 'All tasks of the team as a list, board or calendar' },
      { label: 'Office projects', to: '/e/projects', icon: 'FolderKanban', module: 'projects', desc: 'Projects inside the company, with owner, budget and dates' },
      { label: 'Automatic rules', to: '/automations', icon: 'Zap', module: 'admin', desc: 'Reminders and actions the OS does by itself' },
    ],
  },
  {
    key: 'shabib_corner',
    label: 'Owner',
    items: [
      // Section 1: Overview
      { group: 'Overview', label: 'Owner home', to: '/owner', icon: 'Home', desc: 'Today’s summary and pending items' },
      { group: 'Overview', label: 'Approvals waiting', to: '/decisions', icon: 'CheckCheck', desc: 'Approve or reject every waiting request in one list' },
      // Section 2: Owner's Vault & Approvals (APL)
      { group: 'Private deals & approvals', label: 'Private deals', to: '/shabibs-corner?tab=fast-track', icon: 'Flame', desc: 'Urgent and VIP deals only the Owner sees' },
      { group: 'Private deals & approvals', label: 'Owner approvals', to: '/shabibs-corner?tab=approvals', icon: 'ShieldCheck', desc: 'Record changes, company seal, deletions and approvals' },
      // Section 3: Documents & Legal
      { group: 'Documents & Legal', label: 'Legal forms (Word / PDF)', to: '/shabibs-corner?tab=legal-forms', icon: 'FileSignature', desc: 'A2A, LOI, tenancy, Ejari and NOC forms' },
      { group: 'Documents & Legal', label: 'Deal closing files', to: '/shabibs-corner?tab=closings', icon: 'ClipboardCheck', desc: 'Step-by-step off-plan, resale, handover and lease files' },
      // Section 4: Team & Field
      // Section 5: Finance & Bank Rates
      { group: 'Finance & Bank Rates', label: 'All accounts & VAT', to: '/shabibs-corner?tab=ledger', icon: 'Wallet', desc: 'Profit, loss and VAT including private deals' },
      // Section 6: Data & Backups
      { group: 'Data & Backups', label: 'Upload client lists', to: '/shabibs-corner?tab=bulk-ai', icon: 'Sparkles', desc: 'Add an Excel file or a WhatsApp list to leads or private deals' },
    ],
  },
  {
    key: 'dashboard',
    label: 'Company Dashboard',
    items: [
      { label: 'Company dashboard', to: '/dashboard', icon: 'LayoutDashboard', module: 'dashboard', desc: 'Whole company: money, deals by department, pipeline and alerts' },
      { label: 'Dubai market prices', to: '/market', icon: 'LineChart', desc: 'Area prices, rents, yields and DLD transactions' },
      { label: 'Upload DLD transactions', to: '/dld-import', icon: 'FileSpreadsheet', module: 'properties', desc: 'Add transactions from the DLD open-data file' },
      { label: 'DLD & Dubai open data', to: '/open-data', icon: 'Database', isNew: true, desc: 'Official DLD and Data.Dubai data: search it and see what is connected' },
      { label: 'Reports', to: '/reports', icon: 'BarChart3', module: 'reports', desc: 'Sales, finance and team reports to view or export' },
    ],
  },
  {
    key: 'command',
    label: 'My Team',
    items: [
      { label: 'My team', to: '/my-team', icon: 'Users', desc: 'Each person’s calls, follow-ups, attendance, plans and activity; report to the Owner' },
      { label: 'Office today', to: '/command-center', icon: 'Radio', desc: 'Who is in, deals by stage, tasks, alerts and site visits' },
      { label: 'Staff performance', to: '/staff-report', icon: 'BarChart3', desc: 'Work, plans, follow-ups, closings and commission of each person' },
      { label: 'Manager approvals', to: '/e/universal_approvals', icon: 'CheckCheck', module: 'admin', desc: 'Requests waiting for a Manager' },
      { label: 'Calendar', to: '/calendar', icon: 'CalendarDays', desc: 'Viewings, valuations and meetings' },
    ],
  },
  {
    key: 'cold_calling',
    label: 'Calls & Follow-ups',
    items: [
      { label: 'My numbers to call', to: '/my-calls', icon: 'PhoneCall', desc: 'The numbers assigned to you, with the result of each call' },
      { label: 'Calling lists (Excel)', to: '/call-lists', icon: 'FileSpreadsheet', desc: 'Upload an Excel of numbers, give them to staff, see who called' },
      { label: 'Cold calls', to: '/cold-calling', icon: 'PhoneCall', module: 'crm', desc: 'Every call with its remark, and one tap to make a lead' },
      { label: 'Follow-ups', to: '/cold-calling?tab=followups', icon: 'CalendarCheck', module: 'crm', desc: 'Clients to call back: overdue, today and coming days' },
    ],
  },
  {
    key: 'clients',
    label: 'Leads & Clients',
    items: [
      { label: 'New enquiries', to: '/enquiries', icon: 'Inbox', isNew: true, desc: 'Website forms, live chat, portals and partners; answer within one hour' },
      { label: 'Leads', to: '/crm', icon: 'UserPlus', module: 'crm', desc: 'Every lead with its own reference number and status' },
      { label: 'Clients & owners', to: '/e/parties', icon: 'Users', module: 'crm', desc: 'Buyers, sellers, landlords and tenants' },
      { label: 'Property owners list', to: '/crm-vault', icon: 'ShieldCheck', module: 'admin', desc: 'Private owner database; hand out leads with numbers hidden' },
      { label: 'Partner agencies (A2A)', to: '/partner-agents', icon: 'Handshake', module: 'admin', desc: 'Other agencies we work with: approvals, referrals and payouts' },
      { label: 'My deals', to: '/my-deals', icon: 'Briefcase', desc: 'Deals given to me; call without seeing the number' },
      { label: 'WhatsApp', to: '/whatsapp', icon: 'MessageCircle', desc: 'My WhatsApp & client chats' },
      { label: 'Email', to: '/email', icon: 'Mail', module: 'crm', desc: 'Client emails' },
      { label: 'Client requirements', to: '/e/opportunities', icon: 'Target', module: 'crm', desc: 'What each buyer or tenant is looking for' },
      { label: 'Lead sharing rules', to: '/e/lead_routing_rules', icon: 'History', module: 'crm', desc: 'Who gets which new lead automatically' },
    ],
  },
  {
    key: 'pipeline',
    label: 'Deals & Listings',
    items: [
      { label: 'Deals board', to: '/pipeline', icon: 'KanbanSquare', module: 'sales', desc: 'Every off-plan, secondary and leasing deal, step by step' },
      { label: 'Share projects', to: '/share-projects', icon: 'Send', isNew: true, desc: 'Send a trending project to a client in your name: message, PDF pack and posters' },
      { label: 'Available inventory', to: '/available-inventory', icon: 'Building2', isNew: true, desc: 'Every unit we can offer now, from the newest developer and management lists' },
      { label: 'Add inventory list', to: '/inventory-lists', icon: 'FileSpreadsheet', isNew: true, desc: 'Upload a developer or management list in any format: Excel, PDF, photo or message' },
      { label: 'Trakheesi permits', to: '/permits', icon: 'BadgeCheck', isNew: true, desc: 'Permits with their units and adverts, and adverts to remove' },
      { label: 'Portal leads & matching', to: '/dubai-agency-hub', icon: 'Zap', module: 'properties', desc: 'Portal feeds, lead response times, buyer matching and expiring listings' },
      { label: 'Off-plan projects', to: '/offplan', icon: 'Rocket', module: 'properties', desc: 'New launches and promotions not yet handed over' },
      { label: 'Secondary', to: '/secondary', icon: 'KeyRound', module: 'properties', desc: 'Resale homes: owner, papers, prices, photos and the page for clients' },
      { label: 'Project presentations', to: '/ecosystem', icon: 'Clapperboard', module: 'properties', desc: 'Video, 3D, floor plans and PDF pack for every project' },
      { label: 'Brochures & adverts', to: '/listings', icon: 'Megaphone', module: 'properties', desc: 'Brochures, slides, social posts and portal listings' },
      { label: 'Bayut, PF & Dubizzle', to: '/portal-listings', icon: 'Globe2', module: 'properties', desc: 'Every Bayut, Property Finder and Dubizzle advert, by agent' },
      { label: 'Find a property', to: '/smart-search', icon: 'Search', module: 'properties', desc: 'Describe what the buyer wants and get a shortlist' },
    ],
  },
  {
    key: 'sales',
    label: 'Sales & Leasing',
    items: [
      { label: 'Deal files', to: '/e/jobs', icon: 'FileSignature', module: 'sales', desc: 'One file per deal, with the 50/50 commission split' },
      { label: 'Form A (listing agreement)', to: '/e/mandates', icon: 'FilePen', module: 'mandates', desc: 'Agreement with the seller or landlord to list the property' },
      { label: 'Viewings', to: '/e/viewings', icon: 'CalendarCheck', module: 'mandates', desc: 'Scheduled property visits' },
      { label: 'Building NOCs', to: '/nocs', icon: 'FileCheck', isNew: true, desc: 'Landlord and developer letters to show at the building' },
      { label: 'Offers', to: '/e/offers', icon: 'HandCoins', module: 'transactions', desc: 'Written offers and counter-offers' },
      { label: 'Form F / sale contract', to: '/e/sales_contracts', icon: 'FileCheck', module: 'transactions', desc: 'Signed MOU or SPA' },
      { label: 'Developer NOC', to: '/e/developer_requests', icon: 'FileCheck', module: 'transactions', desc: 'NOC from the developer, with service charges cleared' },
      { label: 'DLD transfer & Oqood', to: '/e/dld_filings', icon: 'FileCheck', module: 'transactions', desc: 'Trustee office transfer and title deed' },
      { label: 'Tenancy contracts & Ejari', to: '/e/leases', icon: 'KeyRound', module: 'leases', desc: 'Tenancy contracts, cheques and handovers' },
      { label: 'Rent payment dates', to: '/e/rent_schedules', icon: 'CalendarClock', module: 'leases', desc: 'When each rent payment is due' },
      { label: 'Rent cheques (PDC)', to: '/pdc', icon: 'Wallet', module: 'leases', desc: 'Post-dated cheques and their dates' },
      { label: 'Repairs asked by tenants', to: '/e/maintenance', icon: 'Wrench', module: 'leases', desc: 'Repair requests from tenants, who is on it and what it cost' },
      { label: 'Landlords', to: '/owners', icon: 'UserRoundCog', module: 'finance', desc: 'Each landlord’s properties and statements' },
      { label: 'Cancelled deals & refunds', to: '/withdrawals', icon: 'Scale', module: 'sales', desc: 'Cancellations that need the Owner' },
    ],
  },
  {
    key: 'mortgage_desk',
    label: 'Mortgages',
    items: [
      { label: 'Mortgage calculator & banks', to: '/mortgage-desk', icon: 'DevIcon', module: 'crm', desc: 'Bank rates, documents needed and what the client can borrow' },
      { label: 'Mortgage applications', to: '/e/mortgage_cases', icon: 'Briefcase', module: 'crm', desc: 'Every bank application and its stage' },
    ],
  },
  {
    key: 'expenses',
    label: 'Company Expenses',
    items: [
      { label: 'Company expenses & petty cash', to: '/expenses', icon: 'Receipt', module: 'finance', desc: 'What the company spent, petty cash and VAT' },
    ],
  },
  {
    key: 'finance',
    label: 'Accounts',
    items: [
      { label: 'Tax invoices', to: '/e/invoices', icon: 'Receipt', module: 'finance', desc: 'VAT invoices to clients and developers' },
      { label: 'Make an invoice', to: '/invoice-designer', icon: 'ReceiptText', module: 'finance', desc: 'Your own UAE tax invoice with VAT and bank details' },
      { label: 'Money received', to: '/e/receipts', icon: 'HandCoins', module: 'finance', desc: 'Payments received in the bank or office' },
      { label: 'Agent commissions', to: '/commissions', icon: 'Percent', module: 'finance', desc: 'What each agent earned, payment records and what is still to pay' },
      { label: 'Supplier bills', to: '/e/bills', icon: 'FileInput', module: 'finance', desc: 'Bills we must pay' },
      { label: 'Payments made', to: '/e/payments', icon: 'Banknote', module: 'finance', desc: 'Money we paid out' },
      { label: 'Bank statement check', to: '/e/bank_transactions', icon: 'Scale', module: 'finance', desc: 'Match the bank statement with our records' },
      { label: 'Profit, loss & VAT', to: '/finance/statements', icon: 'FileBarChart', module: 'finance', desc: 'Profit and loss, balance sheet and VAT 201' },
    ],
  },
  {
    key: 'master_log',
    label: 'Company Records',
    items: [
      { label: 'Company master lists', to: '/master-log', icon: 'Database', desc: 'Core lists of the company; changes need Owner approval' },
      { label: 'Communities & areas', to: '/e/communities', icon: 'Map', module: 'masters', desc: 'Dubai and Abu Dhabi communities with prices and yields' },
      { label: 'Developers', to: '/e/developers', icon: 'DevIcon', module: 'masters', desc: 'Developers with their RERA numbers and brochures' },
      { label: 'Departments', to: '/e/departments', icon: 'Users', module: 'admin', desc: 'Teams of the company' },
      { label: 'Projects & buildings', to: '/e/properties', icon: 'Building2', module: 'properties', desc: 'Dubai and Abu Dhabi projects and listings' },
      { label: 'Units', to: '/e/units', icon: 'Home', module: 'properties', desc: 'Apartments, villas, townhouses and offices' },
      { label: 'Payment plans', to: '/e/payment_plan_templates', icon: 'Rocket', module: 'properties', desc: 'Developer instalment plans' },
      { label: 'Office equipment', to: '/e/fixed_assets', icon: 'Smartphone', module: 'assets', desc: 'Laptops, phones, SIM cards, keys and furniture, and who has them' },
    ],
  },
  {
    key: 'vault',
    label: 'Documents',
    items: [
      { label: 'Client documents', to: '/client-vault', icon: 'FolderLock', module: 'documents', desc: 'Each client’s passport, Emirates ID, visa, contracts and deeds' },
      { label: 'All files', to: '/documents', icon: 'FileStack', module: 'documents', desc: 'Every uploaded file, with expiry dates' },
      { label: 'E-signatures', to: '/e/esign_requests', icon: 'FilePen', module: 'documents', desc: 'Send client agreements to sign' },
    ],
  },
  {
    key: 'compliance',
    label: 'RERA & Compliance',
    items: [
      { label: 'KYC checks', to: '/e/kyc_checks', icon: 'ShieldCheck', module: 'compliance', desc: 'Client ID and source of funds' },
      { label: 'RERA forms & Trakheesi', to: '/rera', icon: 'Gavel', module: 'compliance', desc: 'Advert permits and RERA forms' },
      { label: 'AML & goAML reports', to: '/e/aml_reports', icon: 'ShieldAlert', module: 'compliance', desc: 'Sanctions checks and goAML reports' },
      { label: 'Company licences', to: '/compliance', icon: 'BadgeCheck', module: 'compliance', desc: 'Trade licence and other expiry dates' },
      { label: 'Broker cards (BRN)', to: '/e/agent_authorisations', icon: 'IdCard', module: 'compliance', desc: 'RERA card renewals of each agent' },
      { label: 'Compliance cases', to: '/e/compliance_cases', icon: 'ShieldAlert', module: 'compliance', desc: 'Complaints and investigations' },
    ],
  },
  {
    key: 'team',
    label: 'HR & Salaries',
    items: [
      { label: 'Staff directory', to: '/team', icon: 'Contact', desc: 'Photos, phone numbers and roles' },
      { label: 'Staff files', to: '/e/employees', icon: 'Users', module: 'hr', desc: 'HR file of each person' },
      { label: 'Check in', to: '/reception-qr', icon: 'QrCode', desc: 'My check-in: at the office or from the field' },
      { label: 'Check-ins today', to: '/check-ins', icon: 'UserCheck', isNew: true, desc: 'Photos, field sign-ins and new phones to approve, and the office Wi-Fi' },
      { label: 'Attendance log', to: '/e/attendance', icon: 'Clock', module: 'hr', desc: 'Check-in and check-out of each day' },
      { label: 'Monthly attendance', to: '/attendance-sheet', icon: 'CalendarDays', isNew: true, desc: 'Every person, every day, with the salary deduction' },
      { label: 'Leave requests', to: '/e/leave_requests', icon: 'Plane', module: 'hr', desc: 'Annual and sick leave' },
      { label: 'Letter requests', to: '/e/hr_letters', icon: 'FileText', module: 'hr', desc: 'Salary certificates, NOCs and other letters staff asked for' },
      { label: 'Visas & Emirates IDs', to: '/e/immigration_cases', icon: 'ScrollText', module: 'hr', desc: 'Visa and Emirates ID expiry dates' },
      { label: 'Salaries (WPS)', to: '/e/payslips', icon: 'Banknote', module: 'hr', desc: 'Salary slips and WPS file' },
      { label: 'Staff warnings', to: '/warnings', icon: 'TriangleAlert', module: 'hr', desc: 'Warnings issued by the Owner to staff' },
      { label: 'Top agents', to: '/agents', icon: 'Trophy', module: 'sales', desc: 'Agents ranked by deals and viewings' },
    ],
  },
  {
    key: 'field',
    label: 'Site Visits',
    items: [
      { label: 'Start a site visit', to: '/field-duty', icon: 'Navigation', desc: 'Share location during a viewing; SOS button' },
      { label: 'Building NOCs', to: '/nocs', icon: 'FileCheck', isNew: true, desc: 'Landlord and developer letters to show at the building' },
      { label: 'Field & units map', to: '/live-map', icon: 'Map', isNew: true, desc: 'Live UAE map of projects, units, viewings, handovers and site visits' },
      { label: 'Team on the map', to: '/field-live', icon: 'MapPinned', module: 'admin', desc: 'Where field staff are right now' },
      { label: 'Site visits log', to: '/e/field_sessions', icon: 'MapPinned', module: 'hr', desc: 'Past visits with location' },
      { label: 'Daily reports', to: '/e/daily_reports', icon: 'ClipboardCheck', module: 'hr', desc: 'End-of-day report of each person' },
    ],
  },
  {
    key: 'website',
    label: 'Marketing & Website',
    items: [
      { label: 'Business cards & company files', to: '/digital-card', icon: 'IdCard', isNew: true, desc: 'Your digital business card, logos, letterhead and social media designs' },
      { label: 'Social media posts', to: '/social-media', icon: 'Megaphone', desc: 'Send raw videos for editing, get them back, and see daily posts' },
      { label: 'Website listings & pages', to: '/website', icon: 'Globe', module: 'website', desc: 'Listings, offers and updates on swkpropertiesuae.com' },
    ],
  },
  {
    key: 'tools',
    label: 'Tools',
    items: [
      { label: 'Word editor', to: '/utilities/word', icon: 'FileCode2', desc: 'Letters on letterhead, saved as Word or PDF' },
      { label: 'Document templates', to: '/studio', icon: 'FileCode2', module: 'documents', desc: 'RERA forms and company letters; add or delete your own' },
      { label: 'PDF & scan tools', to: '/document-tools', icon: 'ScanText', module: 'documents', desc: 'Read Emirates ID or passport, merge, split, watermark' },
      { label: 'Translator', to: '/utilities/translator', icon: 'Languages', desc: 'Translate with UAE property terms' },
      { label: 'Search UAE property', to: '/utilities/uae-search', icon: 'Search', desc: 'Bayut, Dubizzle, Property Finder, prices, mortgage and news' },
      { label: 'Calculators', to: '/toolkit', icon: 'Calculator', desc: 'DLD fees, return on investment, mortgage and cheques' },
      { label: 'Mobile apps', to: '/mobile-apps', icon: 'QrCode', desc: 'Install on Android or iPhone; download the logo' },
      { label: 'Colours & menu', to: '/customise-ui', icon: 'Palette', desc: 'Colours, text size, and what you see in the menu' },
    ],
  },
  {
    key: 'ai_lab',
    label: 'AI Assistant',
    items: [
      { label: 'AI assistant', to: '/ai', icon: 'Sparkles', module: 'ai', desc: 'Ask questions about deals, clients and the market' },
    ],
  },
  {
    key: 'admin',
    label: 'Settings',
    items: [
      { label: 'Company details', to: '/admin/settings', icon: 'Settings', module: 'admin', desc: 'Company details, logo, seal and office Wi-Fi' },
      { label: 'Branches', to: '/e/branches', icon: 'Building', module: 'admin', desc: 'Add, change or remove offices' },
      { label: 'Roles & access', to: '/admin/roles', icon: 'ShieldHalf', module: 'admin', desc: 'Who can see and change what' },
      { label: 'Website, WhatsApp & email', to: '/admin/integrations', icon: 'Plug', module: 'admin', desc: 'Connect the website, WhatsApp, email and property portals' },
      { label: 'Backups & Excel export', to: '/admin/backup', icon: 'DatabaseBackup', module: 'admin', desc: 'Download all data as Excel; daily backups' },
      { label: 'Change history', to: '/admin/audit', icon: 'History', module: 'admin', desc: 'Every change: who, what and when' },
      { label: 'Sign-in & security log', to: '/e/audit_events', icon: 'History', module: 'admin', desc: 'Sign-ins and security events' },
    ],
  },
]

// ------------------------------------------------------------------ company layout (routes/layout.ts)
/** Hidden / renamed built-in sections and items, the Owner's own sections, and custom lists. Set once /api/layout loads. */
export type NavLayout = {
  hidden_sections?: string[]
  hidden_items?: string[]
  renamed?: Record<string, string>
  custom_sections?: { key: string; label: string; blurb?: string; items: { label: string; to: string; desc?: string }[] }[]
}
export type CustomListMeta = { key: string; name: string; description: string; section_key: string }
let LAYOUT: NavLayout = {}
let CUSTOM_LISTS: CustomListMeta[] = []
/** Never hidden, so nobody is locked out of the controls (mirrors LOCKED_* in routes/layout.ts). */
export const LOCKED_SECTIONS = new Set(['shabib_corner', 'admin'])
export const LOCKED_ITEMS = new Set(['/owner', '/decisions', '/admin/settings', '/admin/sections', '/customise-ui', '/lists'])

export function setNavLayout(layout: NavLayout | null | undefined, lists: CustomListMeta[] | null | undefined) {
  LAYOUT = layout ?? {}
  CUSTOM_LISTS = lists ?? []
}
export const getNavLayout = () => LAYOUT

/** The menu as the company has arranged it: built-in sections (minus hidden ones, with new names), custom lists, own sections. */
export function navSections(): NavSection[] {
  const hiddenS = new Set(LAYOUT.hidden_sections ?? [])
  const hiddenI = new Set(LAYOUT.hidden_items ?? [])
  const listItem = (l: CustomListMeta): NavItem => ({ label: l.name, to: `/lists/${l.key}`, icon: 'Table2', desc: l.description || 'Custom list' })
  const custom: NavSection[] = (LAYOUT.custom_sections ?? []).map(cs => ({
    key: cs.key,
    label: LAYOUT.renamed?.[cs.key] || cs.label,
    items: cs.items.map(i => ({ label: i.label, to: i.to, icon: 'Link2', desc: i.desc })),
  }))
  const all = [...SWK_NAV, ...custom]
  const keys = new Set(all.map(s => s.key))
  return all
    .filter(sec => LOCKED_SECTIONS.has(sec.key) || !hiddenS.has(sec.key))
    .map(sec => ({
      ...sec,
      label: LAYOUT.renamed?.[sec.key] || sec.label,
      items: [
        ...sec.items.filter(i => LOCKED_ITEMS.has(i.to.split('?')[0] || '') || !hiddenI.has(i.to)),
        // Custom lists go into the section chosen for them (Tools when that section no longer exists).
        ...CUSTOM_LISTS.filter(l => (keys.has(l.section_key) ? l.section_key : 'tools') === sec.key).map(listItem),
        ...(sec.key === 'admin' ? [
          { label: 'Sections & menu', to: '/admin/sections', icon: 'LayoutList', module: 'admin', desc: 'Hide, rename or add sections for the whole company' },
          { label: 'Custom lists', to: '/lists', icon: 'Table2', desc: 'Create a new kind of list with your own columns' },
        ] : []),
      ],
    }))
}

export interface LauncherCategory {
  id: string
  title: string
  shortLabel: string
  subtitle: string
  keys: string[]
}

/** Groups on the All Apps page, in the order the work is done. */
export const LAUNCHER_CATEGORIES: LauncherCategory[] = [
  { id: 'workflow', title: 'Leads to closing', shortLabel: 'Leads & Deals', subtitle: 'Start here: enquiries and calls, clients, listings, deals and mortgages', keys: ['sales_desk', 'clients', 'cold_calling', 'pipeline', 'sales', 'mortgage_desk'] },
  { id: 'executive', title: 'My team and my work', shortLabel: 'Team & Work', subtitle: 'What each person did, tasks, approvals and the company dashboard', keys: ['command', 'work', 'dashboard', 'shabib_corner', 'messages'] },
  { id: 'finance_docs', title: 'Money and documents', shortLabel: 'Money & Docs', subtitle: 'Expenses, invoices, commissions, client documents and RERA', keys: ['expenses', 'finance', 'vault', 'compliance', 'master_log'] },
  { id: 'team_ops', title: 'HR and site visits', shortLabel: 'HR & Visits', subtitle: 'Attendance, leave, visas, salaries and site visits', keys: ['team', 'field'] },
  { id: 'digital', title: 'Marketing and website', shortLabel: 'Marketing', subtitle: 'Social media posts and swkpropertiesuae.com', keys: ['website', 'social_media'] },
  { id: 'tools_admin', title: 'Tools and settings', shortLabel: 'Tools', subtitle: 'Letters, PDF tools, calculators, AI assistant and company details', keys: ['tools', 'ai_lab', 'admin'] },
]

export const QUICK_CREATE: { label: string; desc: string; to: string; icon: string; module: string }[] = [
  { label: 'Cold call', desc: 'Save a call, its remark and when to call back', to: '/cold-calling', icon: 'PhoneCall', module: 'crm' },
  { label: 'New lead', desc: 'Buyer, seller, tenant or landlord', to: '/crm?new=1', icon: 'UserPlus', module: 'crm' },
  { label: 'New deal', desc: 'Off-plan, secondary or leasing deal file', to: '/e/jobs?new=1', icon: 'Briefcase', module: 'sales' },
  { label: 'Book a viewing', desc: 'Property, client, date and time', to: '/e/viewings?new=1', icon: 'CalendarCheck', module: 'mandates' },
  { label: 'Mortgage', desc: 'What the client can borrow, and the bank file', to: '/mortgage-desk', icon: 'DevIcon', module: 'crm' },
  { label: 'Expense', desc: 'Add an expense with its receipt', to: '/expenses', icon: 'Receipt', module: 'finance' },
  { label: 'Start a site visit', desc: 'Check in at the property with your location', to: '/field-duty', icon: 'Navigation', module: 'hr' },
]

export function findNav(pathname: string, search = '') {
  const full = search ? `${pathname}${search}` : pathname
  let best: { section: NavSection; item: NavItem } | null = null
  let bestExactQuery = false
  for (const section of navSections())
    for (const item of section.items) {
      if (item.to.includes('?')) {
        if (full === item.to) return { section, item }
        // Cross-links that live inside Owner with `?from=owner` should ONLY match when `?from=owner` is present,
        // so opening /documents or /mortgage-desk from the main launcher stays in its own module cleanly.
        if (item.to.includes('from=owner')) continue
      }
      const p = item.to.split('?')[0]
      if (pathname === p || pathname.startsWith(p + '/')) {
        if (!best || (!bestExactQuery && p.length > best.item.to.split('?')[0].length)) {
          best = { section, item }
          bestExactQuery = false
        }
      }
    }
  return best
}

export type AppTone = 'navy' | 'champ' | 'oasis' | 'ocean' | 'dune' | 'plum'
export const APP_META: Record<string, { blurb: string; icon: string; tone: AppTone }> = {
  messages: { blurb: 'Team chat, WhatsApp and calls on your phone', icon: 'Smartphone', tone: 'oasis' },
  sales_desk: { blurb: 'Your day in one place, and training', icon: 'ClipboardList', tone: 'champ' },
  work: { blurb: 'Tasks, daily work and plan, sheets and expenses', icon: 'SquareCheckBig', tone: 'champ' },
  shabib_corner: { blurb: 'Approvals, private deals and all accounts', icon: 'Crown', tone: 'champ' },
  command: { blurb: 'What each person did, attendance, performance and approvals', icon: 'Radio', tone: 'navy' },
  dashboard: { blurb: 'Company numbers, market prices and reports', icon: 'Gauge', tone: 'ocean' },
  cold_calling: { blurb: 'Numbers to call, calling lists and follow-ups', icon: 'PhoneCall', tone: 'oasis' },
  expenses: { blurb: 'What the company spent, petty cash and VAT', icon: 'Receipt', tone: 'champ' },
  master_log: { blurb: 'Developers, communities, projects and units', icon: 'Database', tone: 'champ' },
  pipeline: { blurb: 'Deals board, off-plan projects, portals and brochures', icon: 'KanbanSquare', tone: 'oasis' },
  clients: { blurb: 'New enquiries, leads, clients, WhatsApp and partners', icon: 'UsersRound', tone: 'oasis' },
  mortgage_desk: { blurb: 'Bank rates, calculator and applications', icon: 'DevIcon', tone: 'plum' },
  sales: { blurb: 'Viewings, offers, Form A and F, NOC, DLD and tenancy', icon: 'Handshake', tone: 'champ' },
  vault: { blurb: 'Client documents, all files and e-signatures', icon: 'FolderLock', tone: 'navy' },
  finance: { blurb: 'Invoices, receipts, commissions, VAT and profit and loss', icon: 'Wallet', tone: 'oasis' },
  compliance: { blurb: 'Trakheesi, KYC, AML, licences and broker cards', icon: 'ShieldCheck', tone: 'dune' },
  website: { blurb: 'Listings, offers and updates on swkpropertiesuae.com', icon: 'Globe', tone: 'oasis' },
  team: { blurb: 'Staff, attendance, leave, visas and salaries', icon: 'Contact', tone: 'ocean' },
  field: { blurb: 'Visits with location, team map and daily reports', icon: 'MapPinned', tone: 'champ' },
  ai_lab: { blurb: 'AI assistant and the examples it learns from', icon: 'Brain', tone: 'plum' },
  tools: { blurb: 'Word editor, templates, PDF tools, translator and calculators', icon: 'Wrench', tone: 'plum' },
  admin: { blurb: 'Company details, branches, roles and backups', icon: 'Settings2', tone: 'navy' },
}

export type LauncherApp = { key: string; label: string; blurb: string; icon: string; tone: AppTone; items: NavItem[]; landing: string }

export const RESTRICTED_STAFF_LAUNCHER_APPS: LauncherApp[] = [
  {
    key: 'my_sheets',
    label: 'Sheets, calls & expenses',
    blurb: 'Numbers to call, your entries as sheets, expenses and claims',
    icon: 'Table2',
    tone: 'navy',
    landing: '/my-calls',
    items: [
      { label: 'My numbers to call', to: '/my-calls', icon: 'PhoneCall', desc: 'The numbers assigned to you' },
      { label: 'My expenses & claims', to: '/expenses-claims', icon: 'Receipt', desc: 'Add an expense and claim it back once approved' },
      { label: 'My sheets', to: '/sheets', icon: 'Table2', desc: 'Everything you entered, in rows and columns' },
    ],
  },
  {
    key: 'sales_desk',
    label: 'My desk',
    blurb: 'Deals, listings, viewings and new contacts for the day',
    icon: 'ClipboardList',
    tone: 'champ',
    landing: '/sales-desk',
    items: [
      { label: 'My desk', to: '/sales-desk', icon: 'ClipboardList', desc: 'Your day: deals, listings, viewings, NOCs and new contacts' },
      { label: 'Share projects', to: '/share-projects', icon: 'Send', isNew: true, desc: 'Send a trending project to a client in your name: message, PDF pack and posters' },
      { label: 'Available inventory', to: '/available-inventory', icon: 'Building2', isNew: true, desc: 'Every unit we can offer now, from the newest developer and management lists' },
      { label: 'Add inventory list', to: '/inventory-lists', icon: 'FileSpreadsheet', isNew: true, desc: 'Upload a developer or management list in any format: Excel, PDF, photo or message' },
      { label: 'Trakheesi permits', to: '/permits', icon: 'BadgeCheck', isNew: true, desc: 'Permits with their units and adverts, and adverts to remove' },
    ],
  },
  {
    key: 'academy',
    label: 'Training',
    blurb: 'Courses, call scripts and RERA rules',
    icon: 'GraduationCap',
    tone: 'plum',
    landing: '/academy',
    items: [{ label: 'Training', to: '/academy', icon: 'GraduationCap', desc: 'Courses, call scripts, RERA rules, slides and handbook' }],
  },
  {
    key: 'social_media',
    label: 'Social media posts',
    blurb: 'Send videos for editing and see daily posts',
    icon: 'Megaphone',
    tone: 'oasis',
    landing: '/social-media',
    items: [{ label: 'Social media posts', to: '/social-media', icon: 'Megaphone', desc: 'Send raw videos for editing, get them back, and see daily posts' }],
  },
  {
    key: 'messages',
    label: 'SWK Inside app',
    blurb: 'Team chat, WhatsApp, calls and your leads on your phone',
    icon: 'Smartphone',
    tone: 'oasis',
    landing: '/get-inside',
    items: [{ label: 'SWK Inside app (chat & calls)', to: '/get-inside', icon: 'Smartphone', desc: 'Team chat, WhatsApp, calls and your leads, on Android and iPhone' }],
  },
  {
    key: 'attendance',
    label: 'Attendance & site visits',
    blurb: 'Office check-in, site visits, leave and daily report',
    icon: 'Clock',
    tone: 'champ',
    landing: '/reception-qr',
    items: [
      { label: 'Check in', to: '/reception-qr', icon: 'QrCode', desc: 'Each morning: at the office or from the field' },
      { label: 'Check-ins today', to: '/check-ins', icon: 'UserCheck', isNew: true, desc: 'Photos, field sign-ins and new phones to approve, and the office Wi-Fi' },
      { label: 'Start a site visit', to: '/field-duty', icon: 'Navigation', desc: 'Share location during a viewing; SOS button' },
      { label: 'Building NOCs', to: '/nocs', icon: 'FileCheck', isNew: true, desc: 'Landlord and developer letters to show at the building' },
      { label: 'My attendance', to: '/e/attendance', icon: 'Clock', module: 'hr', desc: 'My check-in history' },
      { label: 'Monthly attendance', to: '/attendance-sheet', icon: 'CalendarDays', desc: 'My month, day by day' },
      { label: 'Daily work & plan', to: '/daily-work', icon: 'SquareCheckBig', desc: 'Log today in a few taps and plan tomorrow' },
      { label: 'Leave Requests', to: '/e/leave_requests', icon: 'Plane', module: 'hr', desc: 'Apply for holiday or sick leave' },
      { label: 'Ask HR for a letter', to: '/e/hr_letters', icon: 'FileText', module: 'hr', desc: 'Salary certificate, NOC and other letters' },
      { label: 'Daily report', to: '/e/daily_reports', icon: 'ClipboardCheck', module: 'hr', desc: 'What I did today' },
    ],
  },
  {
    key: 'tools',
    label: 'Tools',
    blurb: 'Word editor, translator, search and calculators',
    icon: 'Wrench',
    tone: 'navy',
    landing: '/utilities',
    items: [
      { label: 'All tools', to: '/utilities', icon: 'Wrench', desc: 'Word editor, PDF tools, translator and search' },
      { label: 'Word editor', to: '/utilities/word', icon: 'FileCode2', desc: 'Write letters, save as Word or PDF' },
      { label: 'Translator', to: '/utilities/translator', icon: 'Languages', desc: 'Translate with UAE property terms' },
      { label: 'Search UAE property', to: '/utilities/uae-search', icon: 'Search', desc: 'Bayut, Dubizzle, Property Finder, prices, mortgage and news' },
      { label: 'Search everything', to: '/utilities/search', icon: 'Search', desc: 'Search records you can see and the market' },
      { label: 'Calculators', to: '/toolkit', icon: 'Calculator', desc: 'DLD fees, return on investment, mortgage and cheques' },
      { label: 'Mobile apps', to: '/mobile-apps', icon: 'QrCode', desc: 'Install on Android or iPhone' },
      { label: 'Colours & menu', to: '/customise-ui', icon: 'Palette', desc: 'Colours, text size, and what you see in the menu' },
    ],
  },
  {
    key: 'market_pulse',
    label: 'Market prices',
    blurb: 'Area prices, rents, yields and developers',
    icon: 'LineChart',
    tone: 'oasis',
    landing: '/market',
    items: [
      { label: 'Dubai market prices', to: '/market', icon: 'LineChart', desc: 'Area prices, rents and yields' },
      { label: 'DLD & Dubai open data', to: '/open-data', icon: 'Database', isNew: true, desc: 'Official DLD and Data.Dubai data: search it and see what is connected' },
      { label: 'Communities & areas', to: '/e/communities', icon: 'Map', module: 'masters', desc: 'Dubai and Abu Dhabi communities with prices and yields' },
      { label: 'Developers', to: '/e/developers', icon: 'DevIcon', module: 'masters', desc: 'Developers with their RERA numbers and brochures' },
    ],
  },
  {
    key: 'general',
    label: 'My deals',
    blurb: 'My deals, my team, enquiries and calendar',
    icon: 'Briefcase',
    tone: 'ocean',
    landing: '/my-deals',
    items: [
      { label: 'My deals', to: '/my-deals', icon: 'Briefcase', desc: 'Deals given to me; call without seeing the number' },
      { label: 'My team', to: '/my-team', icon: 'Users', desc: 'My day and my team’s day; team leaders see each person’s activity' },
      { label: 'Enquiries given to me', to: '/enquiries', icon: 'Inbox', desc: 'Website, chat and portal enquiries you must answer' },
      { label: 'AI assistant', to: '/ai', icon: 'Sparkles', module: 'ai', desc: 'Ask about deals, clients and the market' },
      { label: 'Calendar', to: '/calendar', icon: 'CalendarDays', desc: 'Company schedule & events' },
      { label: 'Staff directory', to: '/team', icon: 'Contact', desc: 'Photos, phone numbers and roles' },
    ],
  },
]

export type NavAccessUser = {
  id?: number | null
  email?: string | null
  name?: string | null
  role?: string | null
  role_name?: string | null
  party_id?: number | null
  permissions?: any
  access?: AccessFlags | null
} | null | undefined

/** Inventory lists, permits and check-ins are looked after by the Owner, Admin and Managers. */
export const canAddInventory = (user: NavAccessUser) => isOwnerSwkUser(user) || isAdminSwkUser(user) || isManagerSwkUser(user)

export function isAdminOnlyItem(item: Pick<NavItem, 'to' | 'module'>): boolean {
  const clean = item.to.split('?')[0] || ''
  return (
    item.module === 'admin' ||
    clean.startsWith('/admin') ||
    clean === '/recycle-bin' ||
    clean === '/withdrawals' ||
    clean === '/approvals' ||
    clean === '/e/universal_approvals' ||
    clean === '/enterprise/master-os' ||
    clean === '/crm-vault' ||
    clean === '/field-live'
  )
}

const INDEPENDENT_HIDDEN_PATHS = new Set([
  '/reception-qr',
  '/field-duty',
  '/my-warnings',
  '/withdrawals',
  '/my-deals',
  '/e/lead_routing_rules',
  '/command-center',
  '/master-log',
])

const INDEPENDENT_HIDDEN_SECTIONS = new Set([
  'command',
  'field',
  'expenses',
  'finance',
  'website',
  'admin',
  'shabib_corner',
  'master_log',
])

export function isNavItemVisible(
  item: Pick<NavItem, 'to' | 'module'>,
  can: (module: string, action?: 'view') => boolean,
  user?: NavAccessUser,
): boolean {
  if (!user || user.party_id) return false
  const clean = item.to.split('?')[0] || ''
  if (clean === '/shabibs-corner' || clean === '/owner' || clean === '/decisions' || item.to.includes('from=owner')) return canAccessShabibsCorner(user)
  if (clean === '/master-log') return canAccessMasterLog(user)
  if (clean === '/sales-desk') return canUseSalesDesk(user)
  if (clean === '/get-inside' || clean === '/academy' || clean === '/social-media') return true
  if (['/daily-work', '/attendance-sheet', '/sheets', '/expenses-claims', '/my-calls', '/my-team', '/enquiries', '/digital-card'].includes(clean)) return true
  if (clean === '/call-lists') return canAssignCalls(user)
  if (clean === '/available-inventory' || clean === '/permits' || clean === '/open-data' || clean === '/share-projects') return true
  if (clean === '/inventory-lists' || clean === '/check-ins') return canAddInventory(user)
  if (clean === '/staff-report') return recordVisibility(user) !== 'own'
  if (clean === '/command-center') return canAccessSwkAdminLogic(user) || canPrintReceptionQr(user)
  if (clean === '/crm-vault' && !canAccessCrmVault(user)) return false
  if (clean === '/partner-agents') return isOwnerSwkUser(user) || isAdminSwkUser(user) || isManagerSwkUser(user)
  if (clean === '/field-live' && !canAccessFieldLiveMap(user)) return false
  if ((clean === '/studio' || clean === '/e/doc_templates') && !canAccessDocumentTemplates(user)) return false
  if (isIndependentExecutiveUser(user) && INDEPENDENT_HIDDEN_PATHS.has(clean)) return false
  const adminOk = canAccessSwkAdminLogic(user)
  if (!adminOk && isAdminOnlyItem(item)) return false
  if (item.module && !can(item.module, 'view')) return false
  if (isRestrictedStaffUser(user) && !isAllowedPathForRestrictedStaff(clean)) return false
  return true
}

/** Permission-filtered apps for the launcher. An app is hidden when none of its features are permitted. */
export function launcherApps(can: (module: string, action?: 'view') => boolean, user?: NavAccessUser): LauncherApp[] {
  if (user && isRestrictedStaffUser(user)) {
    const apps = RESTRICTED_STAFF_LAUNCHER_APPS
      .map(app => {
        const items = app.items.filter(i => {
          const clean = i.to.split('?')[0] || ''
          if (clean === '/sales-desk') return canUseSalesDesk(user)
          if (clean === '/get-inside') return true
          if (clean === '/inventory-lists' || clean === '/check-ins') return canAddInventory(user)
          return (!i.module || can(i.module, 'view')) && isAllowedPathForRestrictedStaff(clean)
        })
        return items.length ? { ...app, items, landing: items[0]!.to } : null
      })
      .filter((app): app is LauncherApp => Boolean(app))
    // Lists the Owner shared with all staff.
    if (CUSTOM_LISTS.length) {
      const items = CUSTOM_LISTS.map(l => ({ label: l.name, to: `/lists/${l.key}`, icon: 'Table2', desc: l.description || 'Company list' }))
      apps.push({ key: 'custom_lists', label: 'Company lists', blurb: items.map(i => i.label).slice(0, 4).join(', '), icon: 'Table2', tone: 'navy', items, landing: items[0]!.to })
    }
    return apps
  }
  const out: LauncherApp[] = []
  const isIndependent = Boolean(user && isIndependentExecutiveUser(user))
  for (const s of navSections()) {
    if (s.key === 'shabib_corner' && !canAccessShabibsCorner(user)) continue
    if (s.key === 'master_log' && !canAccessMasterLog(user)) continue
    if (s.key === 'admin' && !canAccessSwkAdminLogic(user)) continue
    if (isIndependent && INDEPENDENT_HIDDEN_SECTIONS.has(s.key)) continue
    const items = s.items.filter(i => isNavItemVisible(i, can, user))
    const meta = APP_META[s.key] ?? (s.key.startsWith('custom_')
      ? { blurb: getNavLayout().custom_sections?.find(c => c.key === s.key)?.blurb || items.map(i => i.label).slice(0, 4).join(', '), icon: 'LayoutList', tone: 'navy' as AppTone }
      : undefined)
    if (!items.length || !meta) continue
    out.push({ key: s.key, label: s.label, ...meta, items, landing: items[0]!.to })
  }
  return out
}

