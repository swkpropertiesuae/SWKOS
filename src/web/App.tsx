import { Navigate,Route,Routes,useLocation,useParams,Link } from 'react-router-dom'
import { Suspense,lazy,useCallback,useState,type ReactNode } from 'react'
import { useMeta } from './lib/meta'
import { canAccessSwkAdminLogic,canAccessMasterLog,canAccessShabibsCorner,canPrintReceptionQr,canAccessCrmVault,canAccessDocumentTemplates,canAccessFieldLiveMap,isRestrictedStaffUser,isAllowedPathForRestrictedStaff,isOwnerSwkUser,isAdminSwkUser,isManagerSwkUser,canUseSalesDesk } from '@shared/access'
import { Shell } from './components/Shell'
import { NoticePanel } from './components/NoticePanel'
import { BrandSplashScreen } from './components/BrandSplashScreen'
import { Login } from './pages/Login'
import { Launcher } from './pages/Launcher'
import { Loading } from './ui/kit'
import { QrCode, ShieldCheck } from 'lucide-react'
import { TonePanel } from './components/ui/TonePanel'
import { BracketLink } from './components/ui/SwissPrimitives'

// Core workspace pages (code-split for instant mobile & Android WebView boot)
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })))
const EmailPage = lazy(() => import('./pages/EmailPage'))
const DldImportPage = lazy(() => import('./pages/swk/DldImportPage'))
const AvailableInventoryPage = lazy(() => import('./pages/swk/AvailableInventoryPage'))
const InventoryListsPage = lazy(() => import('./pages/swk/InventoryListsPage'))
const PermitsPage = lazy(() => import('./pages/swk/PermitsPage'))
const OpenDataPage = lazy(() => import('./pages/swk/OpenDataPage'))
const OwnerHome = lazy(() => import('./pages/OwnerHome'))
const DecisionsPage = lazy(() => import('./pages/DecisionsPage'))
const SectionsPage = lazy(() => import('./pages/SectionsPage'))
const CustomListsPage = lazy(() => import('./pages/CustomListsPage').then(m => ({ default: m.CustomListsPage })))
const CustomListPage = lazy(() => import('./pages/CustomListsPage').then(m => ({ default: m.CustomListPage })))
const Workspaces = lazy(() => import('./pages/Workspaces').then(m => ({ default: m.Workspaces })))
const WorkspaceUtilities = lazy(() => import('./pages/Workspaces').then(m => ({ default: m.WorkspaceUtilities })))
const EntityListPage = lazy(() => import('./pages/EntityPages').then(m => ({ default: m.EntityListPage })))
const EntityRecordPage = lazy(() => import('./pages/EntityPages').then(m => ({ default: m.EntityRecordPage })))
const CalendarPage = lazy(() => import('./pages/CalendarPage').then(m => ({ default: m.CalendarPage })))
const ReportsPage = lazy(() => import('./pages/ReportPages').then(m => ({ default: m.ReportsPage })))
const ToolsPage = lazy(() => import('./pages/ToolsPage').then(m => ({ default: m.ToolsPage })))
const DocumentsPage = lazy(() => import('./pages/DocumentsPage').then(m => ({ default: m.DocumentsPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then(m => ({ default: m.ProfilePage })))
const LegalPage = lazy(() => import('./pages/LegalPage').then(m => ({ default: m.LegalPage })))
const RolesPage = lazy(() => import('./pages/AdminPages').then(m => ({ default: m.RolesPage })))
const SettingsPage = lazy(() => import('./pages/AdminPages').then(m => ({ default: m.SettingsPage })))
const AuditPage = lazy(() => import('./pages/AdminPages').then(m => ({ default: m.AuditPage })))
const BackupPage = lazy(() => import('./pages/AdminPages').then(m => ({ default: m.BackupPage })))
const CompliancePage = lazy(() => import('./pages/CompliancePage').then(m => ({ default: m.CompliancePage })))
const WorkQueuePage = lazy(() => import('./pages/WorkPages').then(m => ({ default: m.WorkQueuePage })))
const HandoverPage = lazy(() => import('./pages/WorkPages').then(m => ({ default: m.HandoverPage })))
const PublicTrack = lazy(() => import('./pages/PublicTrack').then(m => ({ default: m.PublicTrack })))
const PublicListing = lazy(() => import('./pages/PublicListing').then(m => ({ default: m.PublicListing })))
const PromoterShowcasePage = lazy(() => import('./pages/PromoterShowcasePage').then(m => ({ default: m.PromoterShowcasePage })))
const AcceptInvite = lazy(() => import('./pages/AcceptInvite').then(m => ({ default: m.AcceptInvite })))
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage').then(m => ({ default: m.IntegrationsPage })))
const AiPage = lazy(() => import('./pages/AiPage').then(m => ({ default: m.AiPage })))
const WhatsAppPage = lazy(() => import('./pages/WhatsAppPage').then(m => ({ default: m.WhatsAppPage })))
const ChatPage = lazy(() => import('./pages/ChatPage').then(m => ({ default: m.ChatPage })))
const InsideApp = lazy(() => import('./pages/inside/InsideApp'))
const PortalPage = lazy(() => import('./pages/PortalPage').then(m => ({ default: m.PortalPage })))
const ReceptionDisplayPage = lazy(() => import('./pages/ReceptionDisplayPage').then(m => ({ default: m.ReceptionDisplayPage })))
const InspectList = lazy(() => import('./pages/InspectPage').then(m => ({ default: m.InspectList })))
const InspectPage = lazy(() => import('./pages/InspectPage').then(m => ({ default: m.InspectPage })))
const SmartSearchPage = lazy(() => import('./pages/SmartSearchPage').then(m => ({ default: m.SmartSearchPage })))
const BankImportPage = lazy(() => import('./pages/FinanceExtras').then(m => ({ default: m.BankImportPage })))
const YearEndPage = lazy(() => import('./pages/FinanceExtras').then(m => ({ default: m.YearEndPage })))
const WpsPage = lazy(() => import('./pages/FinanceExtras').then(m => ({ default: m.WpsPage })))
const PrintPage = lazy(() => import('./print/PrintPage').then(m => ({ default: m.PrintPage })))
const StudioHome = lazy(() => import('./pages/StudioPage').then(m => ({ default: m.StudioHome })))
const StudioEditor = lazy(() => import('./pages/StudioPage').then(m => ({ default: m.StudioEditor })))
const PortalListingsPage = lazy(() => import('./pages/swk/PortalListingsPage'))
const CommissionsPage = lazy(() => import('./pages/swk/CommissionsPage'))
const WarningsPage = lazy(() => import('./pages/swk/WarningsPage'))
const AccessMatrixPage = lazy(() => import('./pages/swk/AccessMatrixPage'))
const PartnerAgentsPage = lazy(() => import('./pages/swk/PartnerAgentsPage'))
const QrApprovePage = lazy(() => import('./pages/swk/QrApprovePage'))
const PartnerPortalPage = lazy(() => import('./pages/PartnerPortalPage').then(m => ({ default: m.PartnerPortalPage })))
const MyWarningsPage = lazy(() => import('./pages/swk/MyWarningsPage'))
const InvoiceDesignerPage = lazy(() => import('./pages/swk/InvoiceDesignerPage'))
const NewInvoicePage = lazy(() => import('./pages/NewInvoicePage').then(m => ({ default: m.NewInvoicePage })))

// SWK real-estate modules (code-split)
const MarketPage = lazy(() => import('./pages/swk/MarketPage'))
const ColdCallingPage = lazy(() => import('./pages/swk/ColdCallingPage'))
const ToolkitPage = lazy(() => import('./pages/swk/ToolkitPage'))
const ShareProjects = lazy(() => import('./pages/EcosystemPage').then(m => ({ default: m.ShareProjects })))
const EcosystemList = lazy(() => import('./pages/EcosystemPage').then(m => ({ default: m.EcosystemList })))
const EcosystemDetail = lazy(() => import('./pages/EcosystemPage').then(m => ({ default: m.EcosystemDetail })))
const EcosystemOpen = lazy(() => import('./pages/EcosystemPage').then(m => ({ default: m.EcosystemOpen })))
const ListingsStudio = lazy(() => import('./pages/swk/ListingsStudio'))
const OffPlanPage = lazy(() => import('./pages/swk/OffPlanPage'))
const SecondaryPage = lazy(() => import('./pages/swk/SecondaryPage'))
const PdcVault = lazy(() => import('./pages/swk/PdcVault'))
const PipelinePage = lazy(() => import('./pages/swk/PipelinePage'))
const AgentsPage = lazy(() => import('./pages/swk/AgentsPage'))
const ReraCentre = lazy(() => import('./pages/swk/ReraCentre'))
const Owner360 = lazy(() => import('./pages/swk/Owner360'))
const EnterpriseMasterOsPage = lazy(() => import('./pages/swk/EnterpriseMasterOsPage'))
const CheckInsPage = lazy(() => import('./pages/swk/CheckInsPage'))
const ReceptionQrPage = lazy(() => import('./pages/swk/ReceptionQrPage'))
const RecycleBinPage = lazy(() => import('./pages/swk/RecycleBinPage'))
const WithdrawalsPage = lazy(() => import('./pages/swk/WithdrawalsPage'))
const CrmVaultPage = lazy(() => import('./pages/swk/CrmVaultPage'))
const MyAssignedDealsPage = lazy(() => import('./pages/swk/MyAssignedDealsPage'))
const TeamDirectoryPage = lazy(() => import('./pages/swk/TeamPage').then(m => ({ default: m.TeamDirectoryPage })))
const TeamProfilePage = lazy(() => import('./pages/swk/TeamPage').then(m => ({ default: m.TeamProfilePage })))
const WebsiteStudioPage = lazy(() => import('./pages/swk/WebsiteStudioPage'))
const AutomationsPage = lazy(() => import('./pages/swk/AutomationsPage'))
const MyWorkPage = lazy(() => import('./pages/swk/MyWorkPage'))
const DocumentToolsPage = lazy(() => import('./pages/swk/DocumentToolsPage'))
const UtilitiesHubPage = lazy(() => import('./pages/swk/UtilitiesHubPage'))
const WordStudioPage = lazy(() => import('./pages/swk/WordStudioPage'))
const TranslatorPage = lazy(() => import('./pages/swk/TranslatorPage'))
const UnifiedSearchPage = lazy(() => import('./pages/swk/UnifiedSearchPage'))
const UaeSearchPage = lazy(() => import('./pages/swk/UaeSearchPage'))
const PhonePage = lazy(() => import('./pages/swk/PhonePage'))
const FieldDutyPage = lazy(() => import('./pages/swk/FieldDutyPage'))
const NocsPage = lazy(() => import('./pages/swk/NocsPage'))
const FieldLiveMapPage = lazy(() => import('./pages/swk/FieldLiveMapPage'))
const LiveOperationsMapPage = lazy(() => import('./pages/swk/LiveOperationsMapPage'))
const ShabibsCornerPage = lazy(() => import('./pages/swk/ShabibsCornerPage'))
const MasterLogPage = lazy(() => import('./pages/swk/MasterLogPage'))
const CommandCenterPage = lazy(() => import('./pages/swk/CommandCenterPage'))
const ClientDocumentVaultPage = lazy(() => import('./pages/swk/ClientDocumentVaultPage'))
const MortgageDeskPage = lazy(() => import('./pages/swk/MortgageDeskPage'))
const AiCaseStudyPage = lazy(() => import('./pages/swk/AiCaseStudyPage'))
const DubaiAgencyHubPage = lazy(() => import('./pages/swk/DubaiAgencyHubPage'))
const MobileAppsPage = lazy(() => import('./pages/swk/MobileAppsPage'))
const DailyWorkPage = lazy(() => import('./pages/swk/DailyWorkPage'))
const MyTeamPage = lazy(() => import('./pages/swk/MyTeamPage'))
const EnquiriesPage = lazy(() => import('./pages/swk/EnquiriesPage'))
const DigitalCardPage = lazy(() => import('./pages/swk/DigitalCardPage'))
const StaffReportPage = lazy(() => import('./pages/swk/StaffReportPage'))
const SheetsPage = lazy(() => import('./pages/swk/SheetsPage'))
const ExpenseClaimsPage = lazy(() => import('./pages/swk/ExpenseClaimsPage'))
const MyCallsPage = lazy(() => import('./pages/swk/MyCallsPage'))
const CallListsPage = lazy(() => import('./pages/swk/CallListsPage'))
const AttendanceSheetPage = lazy(() => import('./pages/swk/AttendanceSheetPage'))
const SocialMediaPage = lazy(() => import('./pages/swk/SocialMediaPage'))
const CustomiseUiPage = lazy(() => import('./pages/swk/CustomiseUiPage'))
const CustomModulePage = lazy(() => import('./pages/swk/CustomModulePage'))
const SidebarPage = lazy(() => import('./pages/swk/SidebarPage'))
const ExpensesPage = lazy(() => import('./pages/swk/ExpensesPage'))
const CrmHubPage = lazy(() => import('./pages/swk/CrmHubPage'))
const PublicAppDownloadPage = lazy(() => import('./pages/PublicAppDownloadPage'))
const PublicInsideDownloadPage = lazy(() => import('./pages/PublicInsideDownloadPage'))
const SalesDeskPage = lazy(() => import('./pages/swk/SalesDeskPage'))
const AcademyPage = lazy(() => import('./pages/swk/AcademyPage'))

function Guard({ module, children }: { module: string; children: ReactNode }) {
  const { can, me } = useMeta()
  if (module === 'admin' && !canAccessSwkAdminLogic(me)) {
    return <NoticePanel kind="no-access" message="Administration is only for the Owner and the people the Owner chooses." />
  }
  return can(module, 'view') ? <>{children}</> : <NoticePanel kind="no-access" />
}
function JobAliasRedirect() {
  const { id } = useParams()
  return <Navigate to={id ? `/e/jobs/${id}` : '/e/jobs'} replace />
}
/** Staff-only guard: prevents portal accounts from loading internal staff tools and eliminates 403 API probes. */
function StaffGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return me.party_id
    ? <NoticePanel kind="no-access" message="This part of SWK OS is for company staff only." />
    : <>{children}</>
}
/** The reception code screen exists only for Owner, Admin and Haseeb: everyone else is sent home and never loads the page code. */
function QrGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return canPrintReceptionQr(me) ? <>{children}</> : <Navigate to="/home" replace />
}
/** Sales Desk: the five sales agents plus Owner, Admin and the Operations Manager. */
function SalesDeskGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return canUseSalesDesk(me) ? <>{children}</> : <NoticePanel kind="no-access" message="The Sales Desk is for the sales team and management." />
}
function CrmVaultGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return canAccessCrmVault(me) ? <>{children}</> : <NoticePanel kind="no-access" message="The Property Vault is open to company leadership only." />
}
/** Partner agencies: Owner, Admin and Operations Manager (the server checks the same). */
function PartnerGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return !me.party_id && (isOwnerSwkUser(me) || isAdminSwkUser(me) || isManagerSwkUser(me)) ? <>{children}</> : <NoticePanel kind="no-access" message="Partner agencies are managed by the Owner, Admin and Operations Manager." />
}
/** Live Field GPS Map is restricted strictly to authorized leadership via canAccessFieldLiveMap. */
function FieldLiveGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return canAccessFieldLiveMap(me)
    ? <>{children}</>
    : <NoticePanel kind="no-access" message="The live team map is open to company leadership only." />
}
function DocTemplateGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return canAccessDocumentTemplates(me)
    ? <>{children}</>
    : <NoticePanel kind="no-access" message="Document templates are open to the Owner, Admin, HR and Office Admin." />
}
function OwnerOnlyGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return canAccessShabibsCorner(me)
    ? <>{children}</>
    : <NoticePanel kind="no-access" message="This page is for the Company Owner only." />
}
function MasterLogGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return canAccessMasterLog(me)
    ? <>{children}</>
    : <NoticePanel kind="no-access" message="Company records are open to the Owner, Admin, Operations Manager and Office Admin only." />
}

function CommandCenterGuard({ children }: { children: ReactNode }) {
  const { me } = useMeta()
  if (!me) return <Loading />
  return canAccessSwkAdminLogic(me) || canPrintReceptionQr(me)
    ? <>{children}</>
    : <NoticePanel kind="no-access" message="Team today is open to management and reception only." />
}
function EmailGuard({ children }: { children: ReactNode }) {
  const { me, can } = useMeta()
  if (!me) return <Loading />
  if (me.party_id) return <NoticePanel kind="no-access" message="Email is for company staff only." />
  return can('crm', 'view') || can('finance', 'view') || can('admin', 'view')
    ? <>{children}</>
    : <NoticePanel kind="no-access" message="Your account does not have Email yet." />
}
const Statements = () => <ReportsPage fixed={['trial_balance', 'profit_loss', 'balance_sheet', 'general_ledger', 'vat_return', 'ar_aging', 'ap_aging', 'tax_invoice_register']} />

export default function App() {
  const { me, loading } = useMeta()
  const loc = useLocation()
  const isInsideHost =
    typeof window !== 'undefined' &&
    (window.location.hostname.toLowerCase().startsWith('inside.') ||
      (window as any).__SWK_CONFIG__?.APP_MODE === 'inside' ||
      (window as any).__SWK_CONFIG__?.START_ROUTE === '/inside')
  const isInsidePath = loc.pathname === '/inside' || loc.pathname.startsWith('/inside/')
  // The Owner starts on Owner Home (decisions first); inside.* / standalone Inside APK starts in SWK Inside; everyone else on the app launcher.
  const defaultLanding = isInsideHost ? '/inside' : me && isOwnerSwkUser(me) ? '/owner' : '/home'
  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window === 'undefined') return false
    // Native Android/iOS already renders a hardware SplashScreen; skip the secondary web splash for instant boot
    if ((window as any).Capacitor?.isNativePlatform?.() || (window as any).__SWK_CONFIG__?.MOBILE_SHELL) return false
    if (isInsideHost || isInsidePath) return false
    if (
      loc.pathname.startsWith('/l/') ||
      loc.pathname.startsWith('/p/') ||
      loc.pathname.startsWith('/t/') ||
      loc.pathname.startsWith('/print/') ||
      loc.pathname === '/get-app' ||
      loc.pathname.startsWith('/get-app/') ||
      loc.pathname === '/download-app' ||
      loc.pathname.startsWith('/download-app/') ||
      loc.pathname === '/app' ||
      loc.pathname.startsWith('/app/') ||
      loc.pathname === '/get-inside' ||
      loc.pathname.startsWith('/get-inside/') ||
      loc.pathname === '/download-inside' ||
      loc.pathname.startsWith('/download-inside/') ||
      loc.pathname === '/inside-app' ||
      loc.pathname.startsWith('/inside-app/')
    ) return false
    try {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
      if (sessionStorage.getItem('swk.splash.shown') === '1') return false
    } catch { /* ignore storage restrictions */ }
    return true
  })
  const handleSplashDone = useCallback(() => {
    try { sessionStorage.setItem('swk.splash.shown', '1') } catch { /* ignore */ }
    setShowSplash(false)
  }, [])
  if (loc.pathname === '/partners' || loc.pathname.startsWith('/partners/')) return <Suspense fallback={<Loading />}><PartnerPortalPage /></Suspense>
  if (loc.pathname === '/accept-invite') return <Suspense fallback={<Loading />}><AcceptInvite /></Suspense>
  if (loc.pathname.startsWith('/t/')) return <Suspense fallback={<Loading />}><Routes><Route path="/t/:token" element={<PublicTrack />} /></Routes></Suspense>
  if (loc.pathname.startsWith('/l/')) return <Suspense fallback={<Loading />}><Routes><Route path="/l/:token" element={<PublicListing />} /></Routes></Suspense>
  if (loc.pathname.startsWith('/p/')) return <Suspense fallback={<Loading />}><Routes><Route path="/p/:slug" element={<PromoterShowcasePage />} /></Routes></Suspense>
  const isPublicAppDownload =
    loc.pathname === '/get-app' ||
    loc.pathname.startsWith('/get-app/') ||
    loc.pathname === '/download-app' ||
    loc.pathname.startsWith('/download-app/') ||
    loc.pathname === '/app' ||
    loc.pathname.startsWith('/app/')
  if (isPublicAppDownload) {
    return (
      <Suspense fallback={<div className="min-h-[100dvh] grid place-items-center bg-[#2f5f8f] text-white"><Loading label="Preparing SWK Properties Mobile App…" /></div>}>
        <PublicAppDownloadPage />
      </Suspense>
    )
  }
  const isPublicInsideDownload =
    loc.pathname === '/get-inside' ||
    loc.pathname.startsWith('/get-inside/') ||
    loc.pathname === '/download-inside' ||
    loc.pathname.startsWith('/download-inside/') ||
    loc.pathname === '/inside-app' ||
    loc.pathname.startsWith('/inside-app/')
  if (isPublicInsideDownload) {
    return (
      <Suspense fallback={<div className="min-h-[100dvh] grid place-items-center bg-[#2f5f8f] text-white"><Loading label="Preparing Standalone SWK Inside App…" /></div>}>
        <PublicInsideDownloadPage />
      </Suspense>
    )
  }
  const isStandaloneReceptionQr =
    loc.pathname === '/qr-checkin' ||
    loc.pathname.startsWith('/qr-checkin/') ||
    loc.pathname === '/reception-qr' ||
    loc.pathname.startsWith('/reception-qr/') ||
    loc.pathname === '/swk/reception-qr' ||
    loc.pathname.startsWith('/swk/reception-qr/') ||
    loc.pathname === '/qr-reception' ||
    loc.pathname.startsWith('/qr-reception/')
  if (isStandaloneReceptionQr) {
    return (
      <Suspense fallback={<div className="h-full grid place-items-center bg-[#2f5f8f] text-white"><Loading label="Starting Standalone Reception QR Terminal…" /></div>}>
        <ReceptionQrPage />
      </Suspense>
    )
  }
  if (showSplash) return <BrandSplashScreen ready={!loading} onDone={handleSplashDone} />
  if (loading) return <div className="h-full grid place-items-center"><Loading label={isInsidePath || isInsideHost ? 'Starting SWK Inside…' : 'Starting SWK OS…'} /></div>
  if (!me) return <Routes><Route path="/login" element={<Login />} /><Route path="*" element={<Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />} /></Routes>
  if (me.mustChangePassword && !loc.pathname.startsWith('/profile')) return <Navigate to="/profile" replace />
  if (isRestrictedStaffUser(me) && !isAllowedPathForRestrictedStaff(loc.pathname)) {
    return (
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route element={<Shell />}>
            <Route
              path="*"
              element={
                <div className="max-w-2xl mx-auto my-12">
                  <TonePanel
                    tone="gold"
                    icon={<ShieldCheck size={17} />}
                    eyebrow="Your SWK OS account"
                    title="This page isn’t part of your account"
                  >
                    <p className="m-0 mb-2 text-sm text-body leading-relaxed">
                      You’re signed in as <b className="text-ink">{me.name}</b>. Your account opens <b className="text-ink">Check-in</b>, the <b className="text-ink">Company Manual</b>, <b className="text-ink">Market Pulse</b>, the <b className="text-ink">Academy</b> and the <b className="text-ink">General workspace</b>.
                    </p>
                    <p className="m-0 mb-5 text-sm text-muted leading-relaxed">
                      Other pages are for the Owner, Admin and Operations Manager. If you need one for your work, ask your manager.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <BracketLink to="/reception-qr?scan=1" variant="dark" size="sm">
                        <QrCode size={14} className="text-[#c9e9fb]" /> Scan &amp; Check In Attendance
                      </BracketLink>
                      <Link to="/get-inside" className="btn outline sm no-underline">SWK Inside App</Link>
                      {canUseSalesDesk(me) && <Link to="/sales-desk" className="btn outline sm no-underline">Sales Desk</Link>}
                      <Link to="/academy" className="btn outline sm no-underline">Academy</Link>
                      <Link to="/market" className="btn outline sm no-underline">Market Pulse</Link>
                      <Link to="/home" className="btn outline sm no-underline">All Apps</Link>
                    </div>
                  </TonePanel>
                </div>
              }
            />
          </Route>
        </Routes>
      </Suspense>
    )
  }
  const loginRedirectTarget =
    typeof (loc.state as any)?.from === 'string' && String((loc.state as any).from).startsWith('/inside')
      ? String((loc.state as any).from)
      : defaultLanding
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<Navigate to={loginRedirectTarget} replace />} />
        {/* Standalone SWK Inside App (Internal Messenger + Leads Vault + Cloud PBX Extensions + External Lines) runs full-screen outside OS Shell */}
        <Route path="/inside" element={<StaffGuard><InsideApp /></StaffGuard>} />
        <Route path="/inside/*" element={<StaffGuard><InsideApp /></StaffGuard>} />
        {/* the brokerage dashboard has its own navigation and dock, so it fills the screen outside the OS frame */}
        <Route path="/brokerage" element={<Navigate to="/pipeline" replace />} />
        <Route element={<Shell />}>
          <Route index element={<Navigate to={defaultLanding} replace />} />
          <Route path="/home" element={isInsideHost ? <Navigate to="/inside" replace /> : <Launcher />} />
          <Route path="/sidebar" element={<StaffGuard><SidebarPage /></StaffGuard>} />
          <Route path="/expenses" element={<Guard module="finance"><ExpensesPage /></Guard>} />
          <Route path="/crm" element={<Guard module="crm"><CrmHubPage /></Guard>} />
          <Route path="/owner" element={<OwnerOnlyGuard><OwnerHome /></OwnerOnlyGuard>} />
          <Route path="/decisions" element={<OwnerOnlyGuard><DecisionsPage /></OwnerOnlyGuard>} />
          <Route path="/partner-agents" element={<PartnerGuard><PartnerAgentsPage /></PartnerGuard>} />
          <Route path="/owner/access-matrix" element={<OwnerOnlyGuard><AccessMatrixPage /></OwnerOnlyGuard>} />
          <Route path="/admin/sections" element={<Guard module="admin"><SectionsPage /></Guard>} />
          <Route path="/lists" element={<StaffGuard><CustomListsPage /></StaffGuard>} />
          <Route path="/lists/:key" element={<StaffGuard><CustomListPage key={loc.pathname} /></StaffGuard>} />
          <Route path="/shabibs-corner" element={<OwnerOnlyGuard><ShabibsCornerPage /></OwnerOnlyGuard>} />
          <Route path="/master-log" element={<MasterLogGuard><MasterLogPage /></MasterLogGuard>} />
          <Route path="/command-center" element={<CommandCenterGuard><CommandCenterPage /></CommandCenterGuard>} />
          <Route path="/client-vault" element={<Guard module="documents"><ClientDocumentVaultPage /></Guard>} />
          <Route path="/mortgage-desk" element={<Guard module="crm"><MortgageDeskPage /></Guard>} />
          <Route path="/ai-training" element={<Guard module="ai"><AiCaseStudyPage /></Guard>} />
          <Route path="/dubai-agency-hub" element={<Guard module="properties"><DubaiAgencyHubPage /></Guard>} />
          <Route path="/mobile-apps" element={<StaffGuard><MobileAppsPage /></StaffGuard>} />
          <Route path="/customise-ui" element={<CustomiseUiPage />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/enterprise/master-os" element={<Guard module="admin"><EnterpriseMasterOsPage /></Guard>} />
          <Route path="/reception-display" element={<QrGuard><ReceptionDisplayPage /></QrGuard>} />
          <Route path="/recycle-bin" element={<Guard module="admin"><RecycleBinPage /></Guard>} />
          <Route path="/withdrawals" element={<Guard module="admin"><WithdrawalsPage /></Guard>} />
          <Route path="/crm-vault" element={<CrmVaultGuard><CrmVaultPage /></CrmVaultGuard>} />
          <Route path="/my-deals" element={<StaffGuard><MyAssignedDealsPage /></StaffGuard>} />
          <Route path="/sales-desk" element={<SalesDeskGuard><SalesDeskPage /></SalesDeskGuard>} />
          <Route path="/academy" element={<StaffGuard><AcademyPage /></StaffGuard>} />
          <Route path="/academy/*" element={<StaffGuard><AcademyPage /></StaffGuard>} />
          <Route path="/utilities" element={<StaffGuard><UtilitiesHubPage /></StaffGuard>} />
          <Route path="/daily-work" element={<StaffGuard><DailyWorkPage /></StaffGuard>} />
          <Route path="/my-team" element={<StaffGuard><MyTeamPage /></StaffGuard>} />
          <Route path="/enquiries" element={<StaffGuard><EnquiriesPage /></StaffGuard>} />
          <Route path="/digital-card" element={<StaffGuard><DigitalCardPage /></StaffGuard>} />
          <Route path="/staff-report" element={<StaffGuard><StaffReportPage /></StaffGuard>} />
          <Route path="/sheets" element={<StaffGuard><SheetsPage /></StaffGuard>} />
          <Route path="/sheets/:key" element={<StaffGuard><SheetsPage /></StaffGuard>} />
          <Route path="/expenses-claims" element={<StaffGuard><ExpenseClaimsPage /></StaffGuard>} />
          <Route path="/my-calls" element={<StaffGuard><MyCallsPage /></StaffGuard>} />
          <Route path="/call-lists" element={<StaffGuard><CallListsPage /></StaffGuard>} />
          <Route path="/attendance-sheet" element={<StaffGuard><AttendanceSheetPage /></StaffGuard>} />
          <Route path="/social-media" element={<StaffGuard><SocialMediaPage /></StaffGuard>} />
          <Route path="/utilities/word" element={<StaffGuard><WordStudioPage /></StaffGuard>} />
          <Route path="/utilities/translator" element={<StaffGuard><TranslatorPage /></StaffGuard>} />
          <Route path="/utilities/search" element={<StaffGuard><UnifiedSearchPage /></StaffGuard>} />
          <Route path="/utilities/uae-search" element={<StaffGuard><UaeSearchPage /></StaffGuard>} />
          <Route path="/phone" element={<StaffGuard><PhonePage /></StaffGuard>} />
          <Route path="/field-duty" element={<StaffGuard><FieldDutyPage /></StaffGuard>} />
          <Route path="/nocs" element={<StaffGuard><NocsPage /></StaffGuard>} />
          <Route path="/field-live" element={<FieldLiveGuard><FieldLiveMapPage /></FieldLiveGuard>} />
          <Route path="/live-map" element={<StaffGuard><LiveOperationsMapPage /></StaffGuard>} />
          <Route path="/document-tools" element={<Guard module="documents"><DocumentToolsPage /></Guard>} />
          <Route path="/my-work" element={<Guard module="projects"><MyWorkPage /></Guard>} />
          <Route path="/automations" element={<Guard module="admin"><AutomationsPage /></Guard>} />
          <Route path="/team" element={<TeamDirectoryPage />} />
          <Route path="/team/:slug" element={<TeamProfilePage />} />
          <Route path="/website" element={<StaffGuard><WebsiteStudioPage /></StaffGuard>} />
          <Route path="/workspaces" element={<Workspaces />} />
          <Route path="/market" element={<MarketPage />} />
          <Route path="/cold-calling" element={<ColdCallingPage />} />
          <Route path="/dld-import" element={<Guard module="properties"><DldImportPage /></Guard>} />
          <Route path="/available-inventory" element={<StaffGuard><AvailableInventoryPage /></StaffGuard>} />
          <Route path="/inventory-lists" element={<StaffGuard><InventoryListsPage /></StaffGuard>} />
          <Route path="/inventory-lists/:id" element={<StaffGuard><InventoryListsPage /></StaffGuard>} />
          <Route path="/inventory-import" element={<Navigate to="/inventory-lists" replace />} />
          <Route path="/check-ins" element={<StaffGuard><CheckInsPage /></StaffGuard>} />
          <Route path="/permits" element={<StaffGuard><PermitsPage /></StaffGuard>} />
          <Route path="/open-data" element={<StaffGuard><OpenDataPage /></StaffGuard>} />
          <Route path="/toolkit" element={<ToolkitPage />} />
          <Route path="/qr-approve" element={<QrApprovePage />} />
          <Route path="/share-projects" element={<StaffGuard><ShareProjects /></StaffGuard>} />
          <Route path="/ecosystem" element={<StaffGuard><EcosystemList /></StaffGuard>} />
          <Route path="/ecosystem/for/:entity/:id" element={<StaffGuard><EcosystemOpen /></StaffGuard>} />
          <Route path="/ecosystem/:id" element={<StaffGuard><EcosystemDetail key={loc.pathname} /></StaffGuard>} />
          <Route path="/listings" element={<Guard module="properties"><ListingsStudio /></Guard>} />
          <Route path="/offplan" element={<Guard module="properties"><OffPlanPage /></Guard>} />
          <Route path="/secondary" element={<Guard module="properties"><SecondaryPage /></Guard>} />
          <Route path="/pdc" element={<Guard module="leases"><PdcVault /></Guard>} />
          <Route path="/pipeline" element={<Guard module="sales"><PipelinePage /></Guard>} />
          <Route path="/agents" element={<Guard module="hr"><AgentsPage /></Guard>} />
          <Route path="/rera" element={<Guard module="compliance"><ReraCentre /></Guard>} />
          <Route path="/owners" element={<Guard module="finance"><Owner360 /></Guard>} />
          <Route path="/workspace/:workspace" element={<Workspaces key={loc.pathname} />} />
          <Route path="/workspace-tools" element={<WorkspaceUtilities />} />
          <Route path="/e/:entity" element={<EntityListPage />} />
          <Route path="/e/:entity/:id" element={<EntityRecordPage />} />
          <Route path="/jobs/:id" element={<JobAliasRedirect />} />
          <Route path="/work/queues" element={<Guard module="projects"><WorkQueuePage /></Guard>} />
          <Route path="/work/handovers" element={<Guard module="projects"><HandoverPage /></Guard>} />
          <Route path="/email" element={<EmailGuard><EmailPage /></EmailGuard>} />
          <Route path="/smart-search" element={<Guard module="properties"><SmartSearchPage /></Guard>} />
          <Route path="/portal" element={<PortalPage />} />
          <Route path="/inspect" element={<Guard module="leases"><InspectList /></Guard>} />
          <Route path="/inspect/:id" element={<Guard module="leases"><InspectPage /></Guard>} />
          <Route path="/chat" element={<StaffGuard><ChatPage /></StaffGuard>} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/reports" element={<Guard module="reports"><ReportsPage /></Guard>} />
          <Route path="/finance/statements" element={<Guard module="finance"><Statements /></Guard>} />
          <Route path="/studio" element={<DocTemplateGuard><Guard module="documents"><StudioHome /></Guard></DocTemplateGuard>} />
          <Route path="/studio/:id" element={<DocTemplateGuard><Guard module="documents"><StudioEditor key={loc.pathname} /></Guard></DocTemplateGuard>} />
          <Route path="/finance/new-invoice" element={<Guard module="finance"><NewInvoicePage /></Guard>} />
          <Route path="/invoice-designer" element={<Guard module="finance"><InvoiceDesignerPage /></Guard>} />
          <Route path="/commissions" element={<Guard module="finance"><CommissionsPage /></Guard>} />
          <Route path="/portal-listings" element={<Guard module="properties"><PortalListingsPage /></Guard>} />
          <Route path="/warnings" element={<Guard module="hr"><WarningsPage /></Guard>} />
          <Route path="/my-warnings" element={<StaffGuard><MyWarningsPage /></StaffGuard>} />
          <Route path="/design/corbel" element={<Navigate to="/pipeline" replace />} />
          <Route path="/documents" element={<Guard module="documents"><DocumentsPage /></Guard>} />
          <Route path="/tools" element={<ToolsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/legal" element={<LegalPage />} />
          <Route path="/admin/roles" element={<Guard module="admin"><RolesPage /></Guard>} />
          <Route path="/settings" element={<Navigate to="/admin/settings" replace />} />
          <Route path="/admin/settings" element={<Guard module="admin"><SettingsPage /></Guard>} />
          <Route path="/admin/audit" element={<Guard module="admin"><AuditPage /></Guard>} />
          <Route path="/admin/integrations" element={<Guard module="admin"><IntegrationsPage /></Guard>} />
          <Route path="/ai" element={<Guard module="ai"><AiPage /></Guard>} />
          <Route path="/whatsapp" element={<StaffGuard><WhatsAppPage /></StaffGuard>} />
          <Route path="/finance/bank-import" element={<Guard module="finance"><BankImportPage /></Guard>} />
          <Route path="/finance/year-end" element={<Guard module="finance"><YearEndPage /></Guard>} />
          <Route path="/hr/wps" element={<Guard module="hr"><WpsPage /></Guard>} />
          <Route path="/compliance" element={<Guard module="compliance"><CompliancePage /></Guard>} />
          <Route path="/admin/backup" element={<Guard module="admin"><BackupPage /></Guard>} />
          <Route path="/custom/:slug" element={<StaffGuard><CustomModulePage /></StaffGuard>} />
          <Route path="/print/:entity/:id" element={<PrintPage />} />
          <Route path="*" element={<NoticePanel kind="not-found" />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
