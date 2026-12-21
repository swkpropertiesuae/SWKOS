import type { LucideIcon } from 'lucide-react'
import {
  Globe2,
  TriangleAlert,
  LayoutDashboard,
  LineChart,
  KanbanSquare,
  CalendarDays,
  Sparkles,
  Building2,
  Home,
  Rocket,
  Map,
  Landmark as DevIcon,
  Megaphone,
  UserPlus,
  Users,
  Target,
  PhoneCall,
  MessageCircle,
  Mail,
  FilePen,
  CalendarCheck,
  HandCoins,
  FileSignature,
  FileCheck,
  ShieldCheck,
  KeyRound,
  CalendarClock,
  Wallet,
  ReceiptText,
  Wrench,
  ClipboardCheck,
  DoorOpen,
  UserRoundCog,
  FileBarChart,
  Percent,
  Receipt,
  FileInput,
  Banknote,
  Scale,
  BadgeCheck,
  ScrollText,
  FileStack,
  Trophy,
  IdCard,
  Clock,
  Plane,
  Calculator,
  FileCode2,
  BarChart3,
  Settings,
  ShieldHalf,
  History,
  Plug,
  DatabaseBackup,
  Building,
  Gavel,
  Layers,
  ShieldAlert,
  CheckCheck,
  MapPinned,
  Briefcase,
  Star,
  PackageCheck,
  QrCode,
  Trash2,
  Globe,
  Flame,
  Contact,
  MessagesSquare,
  ListChecks,
  FolderKanban,
  Workflow,
  Zap,
  ScanText,
  Languages,
  Search,
  Navigation,
  MessageCircleMore,
  SquareCheckBig,
  Gauge,
  UsersRound,
  Handshake,
  Settings2,
  Crown,
  Database,
  FolderLock,
  Brain,
  Radio,
  Palette,
  FileSpreadsheet,
  Table2,
  Link2,
  LayoutList,
  GraduationCap,
  Smartphone,
  ClipboardList,
  Clapperboard,
} from 'lucide-react'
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
} from '@shared/swk-staff-access'

export type NavItem = { label: string; to: string; icon: LucideIcon; module?: string; isNew?: boolean; desc?: string; group?: string }
export type NavSection = { key: string; label: string; items: NavItem[] }

/**
 * Restructured SWK OS — Clean Business-Suite Architecture:
 * Owner (Unified Shelter), Internal Dashboard, Team Today, CRM, Deals Board, Sales & Leasing,
 * Mortgage & Bank Desk, ERP (Accounts, Company Records, Documents, Compliance),
 * HRM (Team & Payroll, Field Visits), Social Media & Website, Utility Tools, AI Assistant, Settings
 * + SWK Core Suite (Inside app, Sales Desk, Work). Chat, WhatsApp and calling live in the separate SWK Inside mobile app.
 */
export const SWK_CORE_SUITE_KEYS = new Set(['messages', 'sales_desk', 'work'])

export const SWK_NAV: NavSection[] = [
  {
    key: 'messages',
    label: 'SWK Inside',
    items: [
      { label: 'Get the SWK Inside app', to: '/get-inside', icon: Smartphone, isNew: true, desc: 'Team chat, WhatsApp, Cloud PBX calling and your assigned leads, on Android and iPhone' },
    ],
  },
  {
    key: 'sales_desk',
    label: 'Sales Desk',
    items: [
      { label: 'Sales Desk', to: '/sales-desk', icon: ClipboardList, isNew: true, desc: 'Your day: deal board, inventory, viewings, NOCs and new contacts' },
      { label: 'SWK Real Estate Academy', to: '/academy', icon: GraduationCap, isNew: true, desc: 'Courses, scripts, compliance, language, slides, handbook and encyclopedia' },
    ],
  },
  {
    key: 'work',
    label: 'SWK Work',
    items: [
      { label: 'My Work', to: '/my-work', icon: ListChecks, module: 'projects', isNew: true, desc: 'My tasks today, by due date' },
      { label: 'Team Tasks', to: '/e/tasks', icon: ListChecks, module: 'projects', desc: 'Table, board & calendar of all team tasks' },
      { label: 'Projects', to: '/e/projects', icon: FolderKanban, module: 'projects', desc: 'Projects with owners, budgets & dates' },
      { label: 'Automations', to: '/automations', icon: Zap, module: 'admin', isNew: true, desc: 'No-code workflow rules' },
      { label: 'Automation Runs', to: '/e/workflow_runs', icon: Workflow, module: 'admin', desc: 'Execution history' },
    ],
  },
  {
    key: 'shabib_corner',
    label: 'Owner',
    items: [
      // Section 1: Overview
      { group: 'Overview', label: 'Owner Home', to: '/owner', icon: Home, desc: 'Today’s summary and pending items' },
      { group: 'Overview', label: 'All Decisions', to: '/decisions', icon: CheckCheck, desc: 'Approve or reject every waiting request in one list' },
      // Section 2: Owner's Vault & Approvals (APL)
      { group: 'Owner’s Vault & APL', label: 'Private Deals Vault', to: '/shabibs-corner?tab=fast-track', icon: Flame, desc: 'Urgent and VIP deals only the Owner sees' },
      { group: 'Owner’s Vault & APL', label: 'Deals by Stage', to: '/shabibs-corner?tab=playbook', icon: KanbanSquare, desc: 'Every company deal across all 12 stages' },
      { group: 'Owner’s Vault & APL', label: 'Owner Approvals (APL)', to: '/shabibs-corner?tab=approvals', icon: ShieldCheck, desc: 'Record changes, seals, deletions and approvals' },
      // Section 3: Documents & Legal
      { group: 'Documents & Legal', label: 'Legal Forms (Word / PDF)', to: '/shabibs-corner?tab=legal-forms', icon: FileSignature, desc: 'A2A, LOI, tenancy, Ejari and NOC forms' },
      { group: 'Documents & Legal', label: 'Deal Closing Files', to: '/shabibs-corner?tab=closings', icon: ClipboardCheck, desc: 'Step-by-step off-plan, resale, handover and lease files' },
      { group: 'Documents & Legal', label: 'Client Document Vault', to: '/client-vault?from=owner', icon: FolderLock, desc: 'Passports, Emirates IDs, visas, contracts and deeds' },
      { group: 'Documents & Legal', label: 'All Company Files', to: '/documents?from=owner', icon: FileStack, desc: 'Every uploaded company document with expiry tracking' },
      { group: 'Documents & Legal', label: 'Projects & Brochures', to: '/shabibs-corner?tab=catalog-studio', icon: Building2, desc: 'Developers, areas, projects, units and brochures' },
      // Section 4: Team & Field
      { group: 'Team & Site Visits', label: 'Team Daily To-Do', to: '/shabibs-corner?tab=team-tasks', icon: ListChecks, desc: 'What each staff member has to do today' },
      { group: 'Team & Site Visits', label: 'Verified Site Visits', to: '/shabibs-corner?tab=forensic-visits', icon: MapPinned, desc: 'Site visits and viewings with GPS location and photos' },
      // Section 5: Finance & Bank Rates
      { group: 'Finance & Bank Rates', label: 'Commissions & Expenses', to: '/shabibs-corner?tab=commissions', icon: Percent, desc: 'Commissions paid, received and pending; expenses' },
      { group: 'Finance & Bank Rates', label: 'Combined Accounts & VAT', to: '/shabibs-corner?tab=ledger', icon: Wallet, desc: 'Profit, loss and VAT including private deals' },
      { group: 'Finance & Bank Rates', label: 'Mortgage & Bank Rates', to: '/mortgage-desk?from=owner', icon: DevIcon, desc: 'Salaried & self-employed info, CTO, avg balance & bank rates' },
      // Section 6: Data & Backups
      { group: 'Data & Backups', label: 'Bulk Upload (CSV / AI)', to: '/shabibs-corner?tab=bulk-ai', icon: Sparkles, desc: 'Import CSV or WhatsApp lists into leads or private deals' },
      { group: 'Data & Backups', label: 'Master Excel & Backups', to: '/admin/backup?from=owner', icon: DatabaseBackup, desc: 'Download all company data as Excel and daily backups' },
    ],
  },
  {
    key: 'dashboard',
    label: 'Internal Dashboard',
    items: [
      { label: 'Company dashboard', to: '/dashboard', icon: LayoutDashboard, module: 'dashboard', desc: 'Whole company: money, deals by department, pipeline and alerts' },
      { label: 'Market Pulse', to: '/market', icon: LineChart, desc: 'Area prices, rents, yields and DLD transactions' },
      { label: 'DLD Import', to: '/dld-import', icon: FileSpreadsheet, module: 'properties', desc: 'Add transactions from the DLD open-data file' },
      { label: 'Inventory Import', to: '/inventory-import', icon: FileSpreadsheet, module: 'properties', isNew: true, desc: 'Developer / management inventory lists in any format, into OS units' },
      { label: 'Reports', to: '/reports', icon: BarChart3, module: 'reports', desc: 'Sales, finance and team reports to view or export' },
    ],
  },
  {
    key: 'command',
    label: 'Team Today',
    items: [
      { label: 'Team today', to: '/command-center', icon: Radio, desc: 'Who is in, deals by stage, tasks, alerts and field visits' },
      { label: 'Operations records', to: '/enterprise/master-os', icon: ShieldCheck, module: 'admin', desc: 'Daily reports, NOCs, commissions and controls' },
      { label: 'Manager approvals', to: '/e/universal_approvals', icon: CheckCheck, module: 'admin', desc: 'Requests waiting for a Manager' },
      { label: 'Delete requests', to: '/recycle-bin', icon: Trash2, module: 'admin', desc: 'Deletions and Manager decisions waiting for the Owner' },
      { label: 'Calendar', to: '/calendar', icon: CalendarDays, desc: 'Viewings, valuations & meetings' },
    ],
  },
  {
    key: 'cold_calling',
    label: 'Cold Calling',
    items: [
      { label: 'Cold Calling Sheet', to: '/cold-calling', icon: PhoneCall, module: 'crm', desc: 'Daily cold calling log, remarks, SIP click-to-dial & Ref # conversion' },
      { label: 'Follow-Ups Queue', to: '/cold-calling?tab=followups', icon: CalendarCheck, module: 'crm', desc: 'Overdue, due today & scheduled client callbacks' },
    ],
  },
  {
    key: 'clients',
    label: 'CRM',
    items: [
      { label: 'CRM & Permanent Ref #', to: '/crm', icon: UserPlus, module: 'crm', isNew: true, desc: 'Permanent Ref # leads, live Green Ongoing & Red Cancelled/Lost monitor' },
      { label: 'Leads & Enquiries', to: '/e/leads', icon: UserPlus, module: 'crm', desc: 'Full leads table, routing & assigned clients' },
      { label: 'Contacts & Clients', to: '/e/parties', icon: Users, module: 'crm', desc: 'Buyers, sellers, landlords & tenants' },
      { label: 'Property vault', to: '/crm-vault', icon: ShieldCheck, module: 'admin', desc: 'Private owner database; hand out leads with numbers hidden' },
      { label: 'Partner agencies', to: '/partner-agents', icon: Handshake, module: 'admin', desc: 'A2A partner agencies and referral partners: approvals, referrals and payouts' },
      { label: 'My deals', to: '/my-deals', icon: Briefcase, desc: 'Deals given to me; call without seeing the number' },
      { label: 'WhatsApp', to: '/whatsapp', icon: MessageCircle, module: 'crm', desc: 'Live client WhatsApp threads' },
      { label: 'Email Inbox', to: '/email', icon: Mail, module: 'crm', desc: 'Client email inbox' },
      { label: 'Follow-Ups & Calls', to: '/e/activities', icon: CalendarCheck, module: 'crm', desc: 'Callbacks, meetings & activity log' },
      { label: 'Opportunities', to: '/e/opportunities', icon: Target, module: 'crm', desc: 'Qualified buyer/tenant requirements' },
      { label: 'Lead assignment rules', to: '/e/lead_routing_rules', icon: History, module: 'crm', desc: 'Who gets which new lead automatically' },
    ],
  },
  {
    key: 'pipeline',
    label: 'Deals Board',
    items: [
      { label: 'Deals board', to: '/pipeline', icon: KanbanSquare, module: 'sales', desc: '12-stage Off-Plan, Secondary & Leasing board + Deal Desk' },
      { label: 'Portals & matching', to: '/dubai-agency-hub', icon: Zap, module: 'properties', desc: 'Portal feeds, lead response times, buyer matching and expiring listings' },
      { label: 'Off-plan launches', to: '/offplan', icon: Rocket, module: 'properties', desc: 'New launches and promotions not yet handed over' },
      { label: 'Project ecosystems', to: '/ecosystem', icon: Clapperboard, module: 'properties', desc: 'Trailer, 3D model, renders, plans and PDF pack for every project' },
      { label: 'Listing studio', to: '/listings', icon: Megaphone, module: 'properties', desc: 'Brochures, slides, social posts and portal listings' },
      { label: 'Bayut & PF listings', to: '/portal-listings', icon: Globe2, module: 'properties', desc: 'Every Bayut, Property Finder and Dubizzle advert, by agent' },
      { label: 'Find a property', to: '/smart-search', icon: Search, module: 'properties', desc: 'Describe what the buyer wants and get a shortlist' },
    ],
  },
  {
    key: 'sales',
    label: 'Sales & Leasing',
    items: [
      { label: 'Deal files', to: '/e/jobs', icon: FileSignature, module: 'sales', desc: 'One file per deal, with the 50/50 commission split' },
      { label: 'Seller Form A', to: '/e/mandates', icon: FilePen, module: 'mandates', desc: 'Seller listing mandates' },
      { label: 'Viewings', to: '/e/viewings', icon: CalendarCheck, module: 'mandates', desc: 'Scheduled property visits' },
      { label: 'Buyer Offers', to: '/e/offers', icon: HandCoins, module: 'transactions', desc: 'Written offers & counter-offers' },
      { label: 'Form F / Sale Contract', to: '/e/sales_contracts', icon: FileCheck, module: 'transactions', desc: 'Signed MOU / SPA' },
      { label: 'Developer NOC', to: '/e/developer_requests', icon: FileCheck, module: 'transactions', desc: 'SOA & Developer clearance' },
      { label: 'DLD Transfer / Oqood', to: '/e/dld_filings', icon: FileCheck, module: 'transactions', desc: 'Trustee transfer & Title Deed' },
      { label: 'Leases & Ejari', to: '/e/leases', icon: KeyRound, module: 'leases', desc: 'Tenancy contracts, PDC cheques & handovers' },
      { label: 'Rent Schedules', to: '/e/rent_schedules', icon: CalendarClock, module: 'leases', desc: 'Rent payment dates & schedules' },
      { label: 'Rent Cheques (PDC)', to: '/pdc', icon: Wallet, module: 'leases', desc: 'Post-dated cheques tracker' },
      { label: 'Landlord Hub', to: '/owners', icon: UserRoundCog, module: 'finance', desc: 'Owner portfolios & payout statements' },
      { label: 'Withdrawals & Refunds', to: '/withdrawals', icon: Scale, module: 'sales', desc: 'Cancellations & Owner sign-off' },
    ],
  },
  {
    key: 'mortgage_desk',
    label: 'Mortgage & Bank Desk',
    items: [
      { label: 'Mortgage & Bank Desk', to: '/mortgage-desk', icon: DevIcon, module: 'crm', desc: 'Salaried & self-employed requirements, CTO, avg balance, live bank rates & valuations' },
      { label: 'Mortgage Cases', to: '/e/mortgage_cases', icon: Briefcase, module: 'crm', desc: 'All active bank referrals & LTV/FOL milestones' },
    ],
  },
  {
    key: 'expenses',
    label: 'Expenses & Petty Cash',
    items: [
      { label: 'Expenses & Petty Cash Hub', to: '/expenses', icon: Receipt, module: 'finance', isNew: true, desc: 'My sheet, company spend, petty cash, UAE 5% VAT & All-Time Reports' },
      { label: 'All-Time Reports & Print', to: '/expenses?tab=reports', icon: FileBarChart, module: 'finance', desc: 'Date-range analytics, CSV export & corporate print summary' },
      { label: 'Expense Ledger', to: '/e/expenses', icon: Wallet, module: 'finance', desc: 'Full searchable expense records' },
    ],
  },
  {
    key: 'finance',
    label: 'ERP · Accounts',
    items: [
      { label: 'Expense sheet', to: '/expenses', icon: Wallet, module: 'finance', desc: 'Staff and company expenses, petty cash & All-Time Reports' },
      { label: 'Tax Invoices', to: '/e/invoices', icon: Receipt, module: 'finance', desc: 'Client VAT invoices & PINT AE' },
      { label: 'Invoice designer', to: '/invoice-designer', icon: ReceiptText, module: 'finance', desc: 'Custom UAE tax invoice with VAT, IBAN, SWIFT and IFSC — preview & save' },
      { label: 'Receipts', to: '/e/receipts', icon: HandCoins, module: 'finance', desc: 'Confirmed bank receipts' },
      { label: 'Agent commissions', to: '/commissions', icon: Percent, module: 'finance', desc: 'What each agent earned, payment records and what is still to pay' },
      { label: 'Supplier Bills', to: '/e/bills', icon: FileInput, module: 'finance', desc: 'Incoming vendor bills' },
      { label: 'Payments', to: '/e/payments', icon: Banknote, module: 'finance', desc: 'Outgoing corporate transfers' },
      { label: 'Bank Matching', to: '/e/bank_transactions', icon: Scale, module: 'finance', desc: 'Statement reconciliation' },
      { label: 'Profit, Balance & VAT', to: '/finance/statements', icon: FileBarChart, module: 'finance', desc: 'IFRS P&L, GL & UAE VAT 201' },
    ],
  },
  {
    key: 'master_log',
    label: 'ERP · Company Records',
    items: [
      { label: 'Company records', to: '/master-log', icon: Database, desc: 'Core lists of the company; changes need Owner approval' },
      { label: 'Communities', to: '/e/communities', icon: Map, module: 'masters', desc: 'All Dubai & Abu Dhabi communities, yields & masterplans' },
      { label: 'Developers', to: '/e/developers', icon: DevIcon, module: 'masters', desc: '80+ Dubai & Abu Dhabi master developers & RERA/DMT IDs' },
      { label: 'Branches', to: '/e/branches', icon: Building, module: 'admin', desc: 'Offices, their Wi-Fi and location area for check-in' },
      { label: 'Departments', to: '/e/departments', icon: Users, module: 'admin', desc: 'Management, BDM, HR, Accounts, Sales & Ops' },
      { label: 'Projects', to: '/e/properties', icon: Building2, module: 'properties', desc: 'Dubai and Abu Dhabi projects and listings' },
      { label: 'Project Units', to: '/e/units', icon: Home, module: 'properties', desc: 'Individual residences, villas, townhouses & offices' },
      { label: 'Payment Plans', to: '/e/payment_plan_templates', icon: Rocket, module: 'properties', desc: 'Off-plan developer instalment plans' },
    ],
  },
  {
    key: 'vault',
    label: 'ERP · Documents',
    items: [
      { label: 'Client documents', to: '/client-vault', icon: FolderLock, module: 'documents', desc: 'Each client’s passport, Emirates ID, visa, contracts and deeds' },
      { label: 'All files', to: '/documents', icon: FileStack, module: 'documents', desc: 'Every uploaded file, with expiry dates' },
      { label: 'E-Signatures', to: '/e/esign_requests', icon: FilePen, module: 'documents', desc: 'Send client agreements to sign' },
    ],
  },
  {
    key: 'compliance',
    label: 'ERP · Compliance',
    items: [
      { label: 'KYC Checks', to: '/e/kyc_checks', icon: ShieldCheck, module: 'compliance', desc: 'Client ID, PEP & source of funds' },
      { label: 'RERA Centre', to: '/rera', icon: Gavel, module: 'compliance', desc: 'Trakheesi permits & RERA forms' },
      { label: 'AML & goAML Reports', to: '/e/aml_reports', icon: ShieldAlert, module: 'compliance', desc: 'Sanctions screening & goAML filings' },
      { label: 'Trade Licences', to: '/compliance', icon: BadgeCheck, module: 'compliance', desc: 'Company licences & statutory calendar' },
      { label: 'Broker Cards (BRN)', to: '/e/agent_authorisations', icon: IdCard, module: 'compliance', desc: 'Agent RERA card renewals' },
      { label: 'Risk Cases', to: '/e/compliance_cases', icon: ShieldAlert, module: 'compliance', desc: 'Compliance investigations' },
    ],
  },
  {
    key: 'team',
    label: 'HRM · Team & Payroll',
    items: [
      { label: 'Team Directory', to: '/team', icon: Contact, desc: 'Profiles, bios & role access' },
      { label: 'Staff & HR Records', to: '/e/employees', icon: Users, module: 'hr', desc: 'Employee master directory' },
      { label: 'Office check-in', to: '/reception-qr', icon: QrCode, desc: 'Reception QR code for daily attendance' },
      { label: 'Attendance Log', to: '/e/attendance', icon: Clock, module: 'hr', desc: 'Daily check-in & check-out log' },
      { label: 'Leave Requests', to: '/e/leave_requests', icon: Plane, module: 'hr', desc: 'Annual & sick leave approvals' },
      { label: 'Visas & Emirates IDs', to: '/e/immigration_cases', icon: ScrollText, module: 'hr', desc: 'Visa & EID expiry tracking' },
      { label: 'Payroll (WPS)', to: '/e/payslips', icon: Banknote, module: 'hr', desc: 'MOHRE WPS salary slips' },
      { label: 'Warning register', to: '/warnings', icon: TriangleAlert, module: 'hr', desc: 'Warnings issued by the Owner to staff' },
      { label: 'Top advisors', to: '/agents', icon: Trophy, module: 'sales', desc: 'Advisors ranked by deals and viewings' },
    ],
  },
  {
    key: 'field',
    label: 'HRM · Field Visits',
    items: [
      { label: 'Start a field visit', to: '/field-duty', icon: Navigation, desc: 'Share location during a viewing; SOS button' },
      { label: 'Team on the map', to: '/field-live', icon: MapPinned, module: 'admin', desc: 'Where field staff are right now' },
      { label: 'Field visits log', to: '/e/field_sessions', icon: MapPinned, module: 'hr', desc: 'Past site visits with location' },
      { label: 'Office check-in', to: '/reception-qr', icon: QrCode, desc: 'Reception QR code for daily attendance' },
      { label: 'Daily Reports', to: '/e/daily_reports', icon: ClipboardCheck, module: 'hr', desc: 'Mandatory end-of-day staff summary' },
    ],
  },
  {
    key: 'website',
    label: 'Social Media & Website',
    items: [
      { label: 'Social Media Studio', to: '/social-media', icon: Megaphone, isNew: true, desc: 'Upload raw videos for Admin/IT editing, receive edited files & track daily platform updates' },
      { label: 'Website studio', to: '/website', icon: Globe, module: 'website', desc: 'Listings, offers and updates on swkpropertiesuae.com' },
      { label: 'Website Listings', to: '/e/website_listings', icon: Building2, module: 'website', desc: 'All listings on swkpropertiesuae.com' },
      { label: 'Offers & Promotions', to: '/e/website_promotions', icon: Flame, module: 'website', desc: 'Trending spotlight & hot offers' },
    ],
  },
  {
    key: 'tools',
    label: 'Utility Tools',
    items: [
      { label: 'All tools', to: '/utilities', icon: Wrench, desc: 'Word editor, PDF tools, translator and search' },
      { label: 'Word editor', to: '/utilities/word', icon: FileCode2, desc: 'Letters on letterhead, saved as Word or PDF' },
      { label: 'Document templates', to: '/studio', icon: FileCode2, module: 'documents', desc: 'RERA forms and company letters; add or delete your own' },
      { label: 'PDF & scan tools', to: '/document-tools', icon: ScanText, module: 'documents', desc: 'Read Emirates ID or passport, merge, split, watermark' },
      { label: 'Translator', to: '/utilities/translator', icon: Languages, desc: 'Translate with UAE property terms' },
      { label: 'Calculators', to: '/toolkit', icon: Calculator, desc: 'DLD fees, return on investment, mortgage and cheques' },
      { label: 'Search everything', to: '/utilities/search', icon: Search, desc: 'Search SWK OS, the website and the market' },
      { label: 'Mobile apps', to: '/mobile-apps', icon: QrCode, desc: 'Install on Android or iPhone; download the logo' },
      { label: 'Customise look & sections', to: '/customise-ui', icon: Palette, desc: 'Colours, text size, and which sections and shortcuts you see' },
    ],
  },
  {
    key: 'ai_lab',
    label: 'AI Assistant',
    items: [
      { label: 'AI assistant', to: '/ai', icon: Sparkles, module: 'ai', desc: 'Ask questions about deals, clients and the market' },
      { label: 'AI training examples', to: '/ai-training', icon: Brain, module: 'ai', desc: 'Past Dubai deal and mortgage cases the assistant learns from' },
    ],
  },
  {
    key: 'admin',
    label: 'Settings',
    items: [
      { label: 'Company settings', to: '/admin/settings', icon: Settings, module: 'admin', desc: 'Company details, logo, seal and office Wi-Fi' },
      { label: 'Branches', to: '/e/branches', icon: Building, module: 'admin', desc: 'Add, change or remove offices' },
      { label: 'Roles & access', to: '/admin/roles', icon: ShieldHalf, module: 'admin', desc: 'Who can see and change what' },
      { label: 'Connections', to: '/admin/integrations', icon: Plug, module: 'admin', desc: 'Website, WhatsApp, email and property portals' },
      { label: 'Backups & Excel export', to: '/admin/backup', icon: DatabaseBackup, module: 'admin', desc: 'Download all data as Excel; daily backups' },
      { label: 'Change history', to: '/admin/audit', icon: History, module: 'admin', desc: 'Every change: who, what and when' },
      { label: 'Sign-in & security log', to: '/e/audit_events', icon: History, module: 'admin', desc: 'Sign-ins and security events' },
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
  const listItem = (l: CustomListMeta): NavItem => ({ label: l.name, to: `/lists/${l.key}`, icon: Table2, desc: l.description || 'Custom list' })
  const custom: NavSection[] = (LAYOUT.custom_sections ?? []).map(cs => ({
    key: cs.key,
    label: LAYOUT.renamed?.[cs.key] || cs.label,
    items: cs.items.map(i => ({ label: i.label, to: i.to, icon: Link2, desc: i.desc })),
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
          { label: 'Sections & menu', to: '/admin/sections', icon: LayoutList, module: 'admin', desc: 'Hide, rename or add sections for the whole company' },
          { label: 'Custom lists', to: '/lists', icon: Table2, desc: 'Create a new kind of list with your own columns' },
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

/** Workflow-ordered Launcher Categories matching BETTERWAYOS 100%, adapted for SWK Real Estate Agency */
export const LAUNCHER_CATEGORIES: LauncherCategory[] = [
  {
    id: 'workflow',
    title: '1. Pinned Real Estate Workflow (Start Here Daily)',
    shortLabel: 'Real Estate Flow',
    subtitle: 'Step-by-step brokerage chain: Cold Calling & Follow-Ups → Permanent Ref # CRM → 12-Step Deals Board → Sales & Leasing → Mortgage Desk',
    keys: ['sales_desk', 'cold_calling', 'clients', 'pipeline', 'sales', 'mortgage_desk'],
  },
  {
    id: 'executive',
    title: '2. Executive Dashboard, Owner Suite & Internal Comms',
    shortLabel: 'Dashboards & Chat',
    subtitle: 'Live Green/Red lead monitor, Owner Shabib Siraj command suite, Team Today, SWK Inside app & Work',
    keys: ['dashboard', 'shabib_corner', 'command', 'messages', 'work'],
  },
  {
    id: 'finance_docs',
    title: '3. Expenses, Accounts, Documents & Compliance',
    shortLabel: 'Money & Docs',
    subtitle: 'Staff & company expenses, petty cash, UAE VAT invoices, 50/50 commissions, client vault, master records & RERA/AML compliance',
    keys: ['expenses', 'finance', 'vault', 'master_log', 'compliance'],
  },
  {
    id: 'team_ops',
    title: '4. Team & Field Operations',
    shortLabel: 'Team & Field',
    subtitle: 'SWK staff roster, Reception QR check-in, attendance, payroll WPS, field viewings GPS & daily reports',
    keys: ['team', 'field'],
  },
  {
    id: 'digital',
    title: '5. Social Media & Website Management',
    shortLabel: 'Social & Website',
    subtitle: 'Social Media Studio (raw video upload, Admin/IT editing & daily platform updates), live swkpropertiesuae.com listings & campaigns',
    keys: ['website', 'social_media'],
  },
  {
    id: 'tools_admin',
    title: '6. Utility Tools, AI & Settings',
    shortLabel: 'Tools & Settings',
    subtitle: 'Word & Document Studio, PDF/OCR tools, calculators, AI Assistant, mobile apps & company governance',
    keys: ['tools', 'ai_lab', 'admin'],
  },
]

export const QUICK_CREATE: { label: string; desc: string; to: string; icon: LucideIcon; module: string }[] = [
  { label: 'Cold Call Entry', desc: 'Log outbound call, remarks & callback', to: '/cold-calling', icon: PhoneCall, module: 'crm' },
  { label: 'New Lead (Ref #)', desc: 'Create buyer/tenant lead with permanent Ref #', to: '/crm?new=1', icon: UserPlus, module: 'crm' },
  { label: 'New Deal File', desc: 'Open a 12-stage Off-Plan, Secondary or Lease deal', to: '/e/jobs?new=1', icon: Briefcase, module: 'sales' },
  { label: 'Book Viewing', desc: 'Schedule a verified property viewing', to: '/e/viewings?new=1', icon: CalendarCheck, module: 'mandates' },
  { label: 'Mortgage Case', desc: 'Open bank eligibility / valuation file', to: '/mortgage-desk', icon: DevIcon, module: 'crm' },
  { label: 'Log Expense / Petty Cash', desc: 'Submit claim with UAE 5% VAT & receipt proof', to: '/expenses', icon: Receipt, module: 'finance' },
  { label: 'Field Visit Check-In', desc: 'Start GPS viewing check-in & safety tracking', to: '/field-duty', icon: Navigation, module: 'hr' },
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
export const APP_META: Record<string, { blurb: string; icon: LucideIcon; tone: AppTone }> = {
  messages: { blurb: 'Chat, WhatsApp and calls now live in the SWK Inside mobile app', icon: Smartphone, tone: 'oasis' },
  sales_desk: { blurb: 'Your day: deal board, inventory, viewings, NOCs, contacts and the Academy', icon: ClipboardList, tone: 'champ' },
  work: { blurb: 'My tasks today, team tasks, projects and automatic rules', icon: SquareCheckBig, tone: 'champ' },
  shabib_corner: { blurb: 'Owner Home, decisions, private deals and combined accounts', icon: Crown, tone: 'champ' },
  command: { blurb: 'Who is in, deals by stage, tasks, alerts and field visits', icon: Radio, tone: 'navy' },
  dashboard: { blurb: 'Live Green/Red lead monitor, day-by-day ledger, Market Pulse & reports', icon: Gauge, tone: 'ocean' },
  cold_calling: { blurb: 'Cold calling log, remarks, SIP click-to-dial, follow-up queue & Ref # conversion', icon: PhoneCall, tone: 'oasis' },
  expenses: { blurb: 'My expense sheet, company spend, petty cash float, 5% VAT & All-Time Reports', icon: Receipt, tone: 'champ' },
  master_log: { blurb: 'Developers, areas, projects and branches; changes need Owner approval', icon: Database, tone: 'champ' },
  pipeline: { blurb: '12-stage Off-Plan, Secondary & Leasing board, Deal Desk, portals & launches', icon: KanbanSquare, tone: 'oasis' },
  clients: { blurb: 'Permanent Ref # CRM, contacts, property vault, WhatsApp and follow-ups', icon: UsersRound, tone: 'oasis' },
  mortgage_desk: { blurb: 'Mortgage cases, deadlines, valuations and bank follow-ups', icon: DevIcon, tone: 'plum' },
  sales: { blurb: 'Deal files, forms A and F, viewings, offers, NOC, DLD and leases', icon: Handshake, tone: 'champ' },
  vault: { blurb: 'Client documents, all files and e-signatures', icon: FolderLock, tone: 'navy' },
  finance: { blurb: 'Invoices, receipts, commissions, VAT and profit and loss', icon: Wallet, tone: 'oasis' },
  compliance: { blurb: 'KYC, RERA permits, AML reports, licences and broker cards', icon: ShieldCheck, tone: 'dune' },
  website: { blurb: 'Listings, offers and updates on swkpropertiesuae.com', icon: Globe, tone: 'oasis' },
  team: { blurb: 'Staff, check-in, attendance, leave, visas and payroll', icon: Contact, tone: 'ocean' },
  field: { blurb: 'Field visits with location, team map and SOS', icon: MapPinned, tone: 'champ' },
  ai_lab: { blurb: 'AI assistant and the examples it learns from', icon: Brain, tone: 'plum' },
  tools: { blurb: 'Word editor, templates, PDF tools, translator and calculators', icon: Wrench, tone: 'plum' },
  admin: { blurb: 'Company details, branches, roles, connections and backups', icon: Settings2, tone: 'navy' },
}

export type LauncherApp = { key: string; label: string; blurb: string; icon: LucideIcon; tone: AppTone; items: NavItem[]; landing: string }

export const RESTRICTED_STAFF_LAUNCHER_APPS: LauncherApp[] = [
  {
    key: 'sales_desk',
    label: 'Sales Desk',
    blurb: 'Deal board, inventory, viewings, NOCs and new contacts for the day',
    icon: ClipboardList,
    tone: 'champ',
    landing: '/sales-desk',
    items: [{ label: 'Sales Desk', to: '/sales-desk', icon: ClipboardList, desc: 'Your day in one place' }],
  },
  {
    key: 'academy',
    label: 'Academy',
    blurb: 'Real estate courses, scripts, compliance and the encyclopedia',
    icon: GraduationCap,
    tone: 'plum',
    landing: '/academy',
    items: [{ label: 'SWK Real Estate Academy', to: '/academy', icon: GraduationCap, desc: 'Learn, take quizzes, download slides' }],
  },
  {
    key: 'social_media',
    label: 'Social Media Studio',
    blurb: 'Upload raw videos/content for Admin & IT editing and track daily social updates',
    icon: Megaphone,
    tone: 'oasis',
    landing: '/social-media',
    items: [{ label: 'Social Media Studio', to: '/social-media', icon: Megaphone, desc: 'Upload videos, get edited files & share daily updates' }],
  },
  {
    key: 'messages',
    label: 'SWK Inside app',
    blurb: 'Team chat, WhatsApp, calls and your leads on your phone',
    icon: Smartphone,
    tone: 'oasis',
    landing: '/get-inside',
    items: [{ label: 'Get the SWK Inside app', to: '/get-inside', icon: Smartphone, desc: 'Android and iPhone' }],
  },
  {
    key: 'attendance',
    label: 'Attendance & field visits',
    blurb: 'Office check-in, field visits, my attendance and daily reports',
    icon: Clock,
    tone: 'champ',
    landing: '/reception-qr',
    items: [
      { label: 'Office check-in', to: '/reception-qr', icon: QrCode, desc: 'Scan the reception QR code each morning' },
      { label: 'Start a field visit', to: '/field-duty', icon: Navigation, desc: 'Share location during a viewing; SOS button' },
      { label: 'My attendance', to: '/e/attendance', icon: Clock, module: 'hr', desc: 'My check-in history' },
      { label: 'Leave Requests', to: '/e/leave_requests', icon: Plane, module: 'hr', desc: 'Apply for holiday or sick leave' },
      { label: 'Daily report', to: '/e/daily_reports', icon: ClipboardCheck, module: 'hr', desc: 'What I did today' },
    ],
  },
  {
    key: 'tools',
    label: 'Tools',
    blurb: 'Word editor, translator, search and calculators',
    icon: Wrench,
    tone: 'navy',
    landing: '/utilities',
    items: [
      { label: 'All tools', to: '/utilities', icon: Wrench, desc: 'Word editor, PDF tools, translator and search' },
      { label: 'Word editor', to: '/utilities/word', icon: FileCode2, desc: 'Write letters, save as Word or PDF' },
      { label: 'Translator', to: '/utilities/translator', icon: Languages, desc: 'Translate with UAE property terms' },
      { label: 'Search everything', to: '/utilities/search', icon: Search, desc: 'Search records you can see and the market' },
      { label: 'Calculators', to: '/toolkit', icon: Calculator, desc: 'DLD fees, return on investment, mortgage and cheques' },
      { label: 'Mobile apps', to: '/mobile-apps', icon: QrCode, desc: 'Install on Android or iPhone' },
      { label: 'Customise look & sections', to: '/customise-ui', icon: Palette, desc: 'Colours, text size, sections and shortcuts' },
    ],
  },
  {
    key: 'market_pulse',
    label: 'Market Pulse',
    blurb: 'Area prices, rents, yields and developers',
    icon: LineChart,
    tone: 'oasis',
    landing: '/market',
    items: [
      { label: 'Market Pulse', to: '/market', icon: LineChart, desc: 'Area prices, rents and yields' },
      { label: 'Dubai Communities', to: '/e/communities', icon: Map, module: 'masters', desc: 'Prime Dubai districts' },
      { label: 'Master Developers', to: '/e/developers', icon: DevIcon, module: 'masters', desc: 'Emaar, Nakheel, Sobha, DAMAC & more' },
    ],
  },
  {
    key: 'general',
    label: 'My deals',
    blurb: 'My deals, AI assistant, calendar and team',
    icon: Briefcase,
    tone: 'ocean',
    landing: '/my-deals',
    items: [
      { label: 'My deals', to: '/my-deals', icon: Briefcase, desc: 'Deals given to me; call without seeing the number' },
      { label: 'AI Assistant', to: '/ai', icon: Sparkles, module: 'ai', desc: 'Internal SWK AI assistant' },
      { label: 'Calendar', to: '/calendar', icon: CalendarDays, desc: 'Company schedule & events' },
      { label: 'Team Profiles', to: '/team', icon: Contact, desc: 'Colleagues & extensions' },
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
} | null | undefined

export function isAdminOnlyItem(item: NavItem): boolean {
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
  item: NavItem,
  can: (module: string, action?: 'view') => boolean,
  user?: NavAccessUser,
): boolean {
  if (!user || user.party_id) return false
  const clean = item.to.split('?')[0] || ''
  if (clean === '/shabibs-corner' || clean === '/owner' || clean === '/decisions' || item.to.includes('from=owner')) return canAccessShabibsCorner(user)
  if (clean === '/master-log') return canAccessMasterLog(user)
  if (clean === '/sales-desk') return canUseSalesDesk(user)
  if (clean === '/get-inside' || clean === '/academy' || clean === '/social-media') return true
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
          return (!i.module || can(i.module, 'view')) && isAllowedPathForRestrictedStaff(clean)
        })
        return items.length ? { ...app, items, landing: items[0]!.to } : null
      })
      .filter((app): app is LauncherApp => Boolean(app))
    // Lists the Owner shared with all staff.
    if (CUSTOM_LISTS.length) {
      const items = CUSTOM_LISTS.map(l => ({ label: l.name, to: `/lists/${l.key}`, icon: Table2, desc: l.description || 'Company list' }))
      apps.push({ key: 'custom_lists', label: 'Company lists', blurb: items.map(i => i.label).slice(0, 4).join(', '), icon: Table2, tone: 'navy', items, landing: items[0]!.to })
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
      ? { blurb: getNavLayout().custom_sections?.find(c => c.key === s.key)?.blurb || items.map(i => i.label).slice(0, 4).join(', '), icon: LayoutList, tone: 'navy' as AppTone }
      : undefined)
    if (!items.length || !meta) continue
    out.push({ key: s.key, label: s.label, ...meta, items, landing: items[0]!.to })
  }
  return out
}

const RECENT_KEY = 'swk.recent'
export function clearRecentVisits() {
  try { localStorage.removeItem(RECENT_KEY) } catch { /* ignore */ }
}
export function rememberVisit(pathname: string, search = '') {
  const hit = findNav(pathname, search)
  if (!hit) return
  try {
    const list: string[] = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    localStorage.setItem(RECENT_KEY, JSON.stringify([hit.item.to, ...list.filter(t => t !== hit.item.to)].slice(0, 8)))
  } catch { /* ignore */ }
}
export function recentItems(can: (module: string, action?: 'view') => boolean, limit = 4, user?: NavAccessUser): (NavItem & { section: string })[] {
  let list: string[] = []
  try { list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') } catch { /* ignore */ }
  const all = navSections().flatMap(s => s.items.map(i => ({ ...i, section: s.label })))
  return list
    .map(to => all.find(i => i.to === to))
    .filter((i): i is NavItem & { section: string } => Boolean(i && isNavItemVisible(i, can, user)))
    .slice(0, limit)
}
