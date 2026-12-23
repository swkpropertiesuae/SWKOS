import { useState, type FormEvent, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Award,
  Building2,
  Calculator,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { buildClientHeaders, getFetchCredentials, resolveApiUrl } from '../lib/api'
import { BRAND } from '@/lib/brand'
import { MessageThread } from '../components/MessageThread'
import { SwkLogo } from '../components/SwkBrand'
import { SWK_COMPANY_ADDRESS, SWK_COMPANY_NAME, SWK_RERA_ORN, SWK_TRADE_LICENSE } from '@shared/corporate-footer'

/**
 * SWK Partner Hub (public, outside staff sign-in) — redesigned to match Betterway Hub's
 * luxury Navy sidebar + crisp architectural portal architecture in SWK Midnight Navy · Sapphire · Chrome.
 * Partners see only the client's first name, never their phone or email (UAE PDPL).
 */
const DEPARTMENTS = ['Sales of Off-Plan Projects', 'Secondary Projects', 'Leasing']
const INTERESTS = ['Apartment Sale', 'Villa Sale', 'Off-Plan Sale', 'Apartment Lease', 'Villa Lease', 'Commercial Sale', 'Commercial Lease', 'Land Sale']

type PartnerView = 'dashboard' | 'referrals' | 'payouts' | 'messages' | 'calculator'

async function call<T = any>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const res = await fetch(resolveApiUrl(path), {
    method,
    credentials: getFetchCredentials(),
    headers: buildClientHeaders(body === undefined ? undefined : { 'content-type': 'application/json' }, { forceWeb: true }),
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data as T
}
const get = <T = any>(path: string) => call<T>('GET', path)
const post = <T = any>(path: string, body: unknown) => call<T>('POST', path, body)
const aed = (n: number | null | undefined) => `AED ${Number(n ?? 0).toLocaleString('en-AE', { maximumFractionDigits: 0 })}`
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

const inputCls =
  'w-full h-10 rounded-xl border border-[#dae6e8] bg-[#f8fbfb] px-3 text-sm text-[#113236] focus:bg-white focus:border-[#1d5057] focus:outline-none transition-colors'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5 text-xs font-semibold text-[#1f3538]">
      <span>{label}</span>
      {children}
    </label>
  )
}

const partnerQc = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })

export function PartnerPortalPage() {
  return (
    <QueryClientProvider client={partnerQc}>
      <PortalShell />
    </QueryClientProvider>
  )
}

function PortalShell() {
  const me = useQuery({ queryKey: ['partner-me'], queryFn: () => get<any>('/api/public/partners/me'), retry: false })
  if (me.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f0f5f5]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#1d5057] border-t-transparent" aria-label="Loading" />
      </div>
    )
  }
  if (!me.data?.partner) return <SignInOrApply />
  return <PartnerHubWorkspace data={me.data} />
}

function SignInOrApply() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'signin' | 'apply'>('signin')
  const [err, setErr] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState<Record<string, any>>({ partnerType: 'agent', agreement: false })
  const set = (k: string) => (e: any) => setF(s => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    setDone('')
    try {
      if (tab === 'signin') {
        await post('/api/public/partners/login', { email: f.email, password: f.password })
        await qc.invalidateQueries({ queryKey: ['partner-me'] })
      } else {
        await post('/api/public/partners/apply', f)
        setDone('Thank you. SWK Properties will review your application and confirm by email or phone. You can sign in once approved.')
      }
    } catch (ex) {
      setErr(msg(ex))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f0f5f5] text-[#113236] flex flex-col lg:flex-row">
      {/* Left 45% Midnight Navy Partner Brand Stage */}
      <aside className="relative lg:w-[44%] bg-[#113236] text-white p-8 lg:p-12 flex flex-col justify-between overflow-hidden border-b lg:border-b-0 lg:border-r border-[#64abb4]/25">
        <img src={BRAND.dubaiSkyline} alt="" aria-hidden className="absolute inset-0 size-full object-cover opacity-18 pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-br from-[#113236]/95 via-[#113236]/90 to-[#1d5057]/70 pointer-events-none" />
        <div className="relative z-10 flex items-center justify-between gap-2">
          <SwkLogo tone="dark" variant="master" className="h-9 w-auto" />
          <span className="px-3 py-1 rounded-full bg-[#64abb4]/20 border border-[#64abb4]/45 text-[#c3e4e9] text-[10px] font-bold uppercase tracking-[0.16em]">
            Partner Hub
          </span>
        </div>
        <div className="relative z-10 my-10 space-y-4 max-w-md">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#64abb4]">
            <Handshake className="w-4 h-4" /> A2A Brokerage &amp; Referral Network
          </div>
          <h1 className="m-0 font-display text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-white">
            SWK Partner Portal for Dubai Agencies &amp; Affiliates.
          </h1>
          <p className="m-0 text-sm text-slate-300 leading-relaxed">
            Submit off-plan, secondary, and leasing referrals directly to SWK Properties&apos; Al Saqr advisory desk, track live deal stages with full UAE PDPL privacy, and view transparent bank payouts.
          </p>
          <div className="grid grid-cols-3 gap-2.5 pt-2">
            <div className="p-3 rounded-2xl bg-white/8 border border-white/12">
              <div className="text-base font-bold font-mono text-[#c3e4e9]">A2A</div>
              <div className="text-[11px] text-slate-300">RERA Agents</div>
            </div>
            <div className="p-3 rounded-2xl bg-white/8 border border-white/12">
              <div className="text-base font-bold font-mono text-[#95dbe4]">PDPL</div>
              <div className="text-[11px] text-slate-300">Client Safe</div>
            </div>
            <div className="p-3 rounded-2xl bg-white/8 border border-white/12">
              <div className="text-base font-bold font-mono text-white">IBAN</div>
              <div className="text-[11px] text-slate-300">Direct Payout</div>
            </div>
          </div>
        </div>
        <div className="relative z-10 text-[11px] text-slate-300 space-y-0.5 pt-4 border-t border-white/10">
          <div className="font-semibold text-white">{SWK_COMPANY_NAME}</div>
          <div>RERA ORN {SWK_RERA_ORN} · DET Licence #{SWK_TRADE_LICENSE}</div>
          <div className="opacity-80">{SWK_COMPANY_ADDRESS}</div>
        </div>
      </aside>

      {/* Right Partner Auth / Application Card */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[560px] space-y-5">
          <div>
            <h2 className="m-0 font-display text-2xl font-bold text-[#113236]">
              {tab === 'signin' ? 'Sign in to the partner page' : 'Apply to Join the Partner Network'}
            </h2>
            <p className="m-0 text-xs text-[#455d60] mt-1">
              RERA-registered Dubai agencies (A2A) and approved referral affiliates
            </p>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#e0ecee] border border-[#cfe1e4]" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'signin'}
              onClick={() => setTab('signin')}
              className={`h-9 rounded-lg text-xs font-bold border-0 cursor-pointer transition ${
                tab === 'signin' ? 'bg-[#113236] text-white shadow-sm' : 'bg-transparent text-[#455d60] hover:text-[#113236]'
              }`}
            >
              Partner Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'apply'}
              onClick={() => setTab('apply')}
              className={`h-9 rounded-lg text-xs font-bold border-0 cursor-pointer inline-flex items-center justify-center gap-1.5 transition ${
                tab === 'apply' ? 'bg-[#113236] text-white shadow-sm' : 'bg-transparent text-[#455d60] hover:text-[#113236]'
              }`}
            >
              <UserPlus size={14} /> Become a Partner
            </button>
          </div>

          <section className="rounded-3xl border border-[#dae6e8] bg-white p-6 shadow-md">
            {err && <p role="alert" className="mb-3 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700">{err}</p>}
            {done && <p role="status" className="mb-3 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-800">{done}</p>}

            <form onSubmit={submit} className="grid gap-3.5">
              {tab === 'apply' ? (
                <>
                  <Field label="I am">
                    <select className={inputCls} value={f.partnerType} onChange={set('partnerType')}>
                      <option value="agent">A RERA-registered agent or agency (A2A)</option>
                      <option value="affiliate">A referral partner (not an agent)</option>
                    </select>
                  </Field>
                  <Field label="Full name"><input className={inputCls} required value={f.contactName ?? ''} onChange={set('contactName')} /></Field>
                  {f.partnerType === 'agent' && (
                    <>
                      <Field label="Agency name"><input className={inputCls} required value={f.agencyName ?? ''} onChange={set('agencyName')} /></Field>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="RERA BRN"><input className={inputCls} value={f.reraBrn ?? ''} onChange={set('reraBrn')} /></Field>
                        <Field label="Agency ORN (optional)"><input className={inputCls} value={f.reraOrn ?? ''} onChange={set('reraOrn')} /></Field>
                      </div>
                    </>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Phone / WhatsApp"><input className={inputCls} required value={f.phone ?? ''} onChange={set('phone')} /></Field>
                    <Field label="Email"><input className={inputCls} type="email" required value={f.email ?? ''} onChange={set('email')} /></Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Bank name (for payouts)"><input className={inputCls} value={f.bankName ?? ''} onChange={set('bankName')} /></Field>
                    <Field label="UAE IBAN"><input className={inputCls} placeholder="AE.." value={f.iban ?? ''} onChange={set('iban')} /></Field>
                  </div>
                  <Field label="Choose a password"><input className={inputCls} type="password" required minLength={10} value={f.password ?? ''} onChange={set('password')} /></Field>
                  <label className="flex items-start gap-2 text-xs text-[#314a4d]">
                    <input type="checkbox" checked={!!f.agreement} onChange={set('agreement')} className="mt-0.5 accent-[#1d5057]" />
                    <span>I agree to the SWK Properties partner terms. Client funds are never received in a personal account, and commission is paid only to the bank details above after the deal closes.</span>
                  </label>
                  <button type="submit" disabled={busy} className="h-11 rounded-xl bg-gradient-to-r from-[#113236] to-[#1d5057] text-white text-sm font-bold border-0 cursor-pointer inline-flex items-center justify-center gap-2 hover:brightness-110">
                    <Send size={15} /> {busy ? 'Sending…' : 'Send Application'}
                  </button>
                </>
              ) : (
                <>
                  <Field label="Email"><input className={inputCls} type="email" required autoComplete="username" value={f.email ?? ''} onChange={set('email')} /></Field>
                  <Field label="Password"><input className={inputCls} type="password" required autoComplete="current-password" value={f.password ?? ''} onChange={set('password')} /></Field>
                  <button type="submit" disabled={busy} className="h-11 rounded-xl bg-gradient-to-r from-[#113236] to-[#1d5057] text-white text-sm font-bold border-0 cursor-pointer hover:brightness-110">
                    {busy ? 'Signing in…' : 'Sign in'}
                  </button>
                </>
              )}
            </form>
          </section>
        </div>
      </main>
    </div>
  )
}

function PartnerHubWorkspace({ data }: { data: any }) {
  const qc = useQueryClient()
  const p = data.partner
  const d = data.dashboard
  const [view, setView] = useState<PartnerView>('dashboard')
  const [drawer, setDrawer] = useState(false)
  const [referModal, setReferModal] = useState(false)
  const [calcPrice, setCalcPrice] = useState(2_000_000)
  const [calcCommPct, setCalcCommPct] = useState(2)

  const refs = useQuery({ queryKey: ['partner-refs'], queryFn: () => get<any>('/api/public/partners/referrals') })
  const pays = useQuery({ queryKey: ['partner-pays'], queryFn: () => get<any>('/api/public/partners/payouts') })
  const [f, setF] = useState<Record<string, any>>({ department: DEPARTMENTS[0], clientConsent: false })
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const set = (k: string) => (e: any) => setF(s => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const refer = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setNote('')
    try {
      await post('/api/public/partners/referrals', { ...f, budgetAed: f.budgetAed ? Number(f.budgetAed) : undefined })
      setF({ department: DEPARTMENTS[0], clientConsent: false })
      setNote('Referral sent. An SWK advisor will contact your client.')
      await Promise.all(['partner-refs', 'partner-me'].map(k => qc.invalidateQueries({ queryKey: [k] })))
    } catch (ex) {
      setNote(msg(ex))
    } finally {
      setBusy(false)
    }
  }

  const logout = async () => {
    await post('/api/public/partners/logout', {})
    await qc.invalidateQueries({ queryKey: ['partner-me'] })
  }

  const navItems: Array<{ id: PartnerView; label: string; icon: any }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'referrals', label: 'Referrals', icon: Users },
    { id: 'payouts', label: 'Payouts', icon: Wallet },
    { id: 'messages', label: 'Messages', icon: MessageCircle },
    { id: 'calculator', label: 'Earnings calculator', icon: Calculator },
  ]

  const grossComm = Math.round(calcPrice * (calcCommPct / 100))
  const partnerShare = Math.round(grossComm * (Number(p.splitPct ?? 0) / 100))

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#113236] text-white">
      <div className="flex items-center justify-between px-5 pb-4 pt-6">
        <SwkLogo tone="dark" variant="nav" className="h-7 w-auto" />
        <button type="button" onClick={() => setDrawer(false)} className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 lg:hidden bg-transparent border-0 cursor-pointer" aria-label="Close menu">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="mx-4 rounded-xl p-3 bg-[#112d31] border border-[#214348]">
        <p className="m-0 truncate text-[13.5px] font-semibold text-white">{p.agencyName || p.contactName}</p>
        <p className="m-0 mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[#acd3d8]">
          <Award className="h-3.5 w-3.5 text-[#64abb4]" />
          {p.partnerCode} · {p.splitPct}% Share
        </p>
      </div>
      <div className="px-4 pt-4">
        <button
          type="button"
          onClick={() => {
            setDrawer(false)
            setReferModal(true)
          }}
          className="w-full h-10 rounded-xl bg-[#64abb4] hover:bg-[#7ebec7] text-[#113236] text-xs font-bold border-0 cursor-pointer inline-flex items-center justify-center gap-2 transition"
        >
          <Send className="h-4 w-4" /> Refer a Client
        </button>
      </div>
      <nav className="mt-5 flex-1 space-y-1 px-3" aria-label="Partner portal">
        {navItems.map(item => {
          const Icon = item.icon
          const active = view === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id)
                setDrawer(false)
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold border-0 cursor-pointer transition ${
                active ? 'bg-[#1d5057] text-white' : 'bg-transparent text-[#c8dbde] hover:bg-white/8 hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#c3e4e9]' : 'text-[#64abb4]'}`} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>
      <div className="p-4 border-t border-white/10">
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-2 h-9 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-white border-0 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#f0f5f5] text-[#113236] flex">
      {/* Desktop Left Navy Sidebar (Betterway Hub layout) */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {drawer && (
        <div className="lg:hidden fixed inset-0 z-50 flex bg-slate-950/60" onClick={() => setDrawer(false)}>
          <div className="w-72 max-w-[85vw] h-full" onClick={e => e.stopPropagation()}>{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white/92 backdrop-blur-md border-b border-[#dae6e8] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={() => setDrawer(true)} className="lg:hidden p-2 rounded-xl bg-[#e9f2f3] border-0 cursor-pointer" aria-label="Open menu">
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="m-0 font-display text-base font-bold text-[#113236]">
              {navItems.find(n => n.id === view)?.label || 'Partner page'}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#edf6f7] border border-[#c6e0e3] text-[11px] font-bold text-[#1d5057]">
              <ShieldCheck className="w-3.5 h-3.5" /> {p.splitPct}% Net Share
            </span>
            <button
              type="button"
              onClick={() => setReferModal(true)}
              className="h-8 px-3 rounded-xl bg-[#1d5057] hover:bg-[#11363a] text-white text-xs font-bold border-0 cursor-pointer inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> Refer Client
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
          {/* KPI Strip */}
          <section className="grid grid-cols-2 md:grid-cols-5 gap-3" aria-label="Your figures">
            {[
              { k: 'Referrals', v: d.referrals, accent: 'border-l-[#113236]' },
              { k: 'Active', v: d.active, accent: 'border-l-[#1d5057]' },
              { k: 'Converted', v: d.converted, accent: 'border-l-[#059669]' },
              { k: 'Paid to You', v: aed(d.paidAed), accent: 'border-l-[#64abb4]' },
              { k: 'Approved Pending', v: aed(d.pendingAed), accent: 'border-l-amber-500' },
            ].map(item => (
              <div key={item.k} className={`rounded-2xl border border-[#dae6e8] border-l-4 ${item.accent} bg-white p-4 shadow-xs`}>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#455d60]">{item.k}</div>
                <div className="mt-1.5 text-xl font-bold font-mono text-[#113236]">{item.v}</div>
              </div>
            ))}
          </section>

          {view === 'messages' ? (
            <section className="max-w-3xl rounded-3xl bg-white p-5 shadow-xs sm:p-6">
              <h2 className="m-0 mb-3 font-display text-lg font-semibold">Messages with SWK Properties</h2>
              <MessageThread id="partner" load={() => get('/api/public/partners/messages')} send={body => post('/api/public/partners/messages', { body })} />
            </section>
          ) : view === 'calculator' ? (
            <section className="rounded-2xl border border-[#dae6e8] bg-white p-6 shadow-xs space-y-4 max-w-2xl">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#1d5057]" />
                <h2 className="m-0 font-display text-lg font-bold">Partner Commission Estimator</h2>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label="Property Transaction Value (AED)">
                  <input type="number" className={inputCls} value={calcPrice} onChange={e => setCalcPrice(Number(e.target.value) || 0)} />
                </Field>
                <Field label="Agency Commission Rate (%)">
                  <input type="number" step="0.5" className={inputCls} value={calcCommPct} onChange={e => setCalcCommPct(Number(e.target.value) || 0)} />
                </Field>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 pt-2">
                <div className="rounded-xl bg-[#f1f8f9] border border-[#c6e0e3] p-4">
                  <div className="text-xs font-semibold text-[#455d60]">Estimated Gross Brokerage Fee</div>
                  <div className="text-2xl font-bold font-mono text-[#113236] mt-1">{aed(grossComm)}</div>
                </div>
                <div className="rounded-xl bg-[#113236] text-white p-4">
                  <div className="text-xs font-semibold text-[#c3e4e9]">Your Partner Share ({p.splitPct}%)</div>
                  <div className="text-2xl font-bold font-mono text-white mt-1">{aed(partnerShare)}</div>
                </div>
              </div>
            </section>
          ) : (
            <div className="grid gap-5 lg:grid-cols-12 items-start">
              {(view === 'dashboard' || view === 'referrals') && (
                <section className={`${view === 'dashboard' ? 'lg:col-span-7' : 'lg:col-span-12'} rounded-2xl border border-[#dae6e8] bg-white shadow-xs overflow-hidden`}>
                  <div className="px-5 py-4 border-b border-[#dae6e8] flex items-center justify-between">
                    <div>
                      <h2 className="m-0 text-sm font-bold text-[#113236]">Your Client Referrals</h2>
                      <p className="m-0 text-xs text-[#455d60]">UAE PDPL compliant — first names &amp; live deal stage only</p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-[#f7fbfc] text-[#455d60] uppercase text-[10.5px]">
                        <tr>
                          <th className="text-left px-4 py-3">Client</th>
                          <th className="text-left px-4 py-3">Department</th>
                          <th className="text-left px-4 py-3">Stage</th>
                          <th className="text-left px-4 py-3">Payout</th>
                          <th className="text-left px-4 py-3">Sent</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e9f2f3]">
                        {(refs.data?.referrals ?? []).map((r: any) => (
                          <tr key={r.id} className="hover:bg-[#f8fbfb]">
                            <td className="px-4 py-3 font-semibold">{r.client_first_name}</td>
                            <td className="px-4 py-3 text-[#455d60]">{r.department}</td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 rounded-full bg-[#edf6f7] text-[#1d5057] font-semibold text-[11px]">{r.stage}</span>
                            </td>
                            <td className="px-4 py-3 font-mono">
                              {r.payout_status}{r.payout_amount_aed ? ` · ${aed(r.payout_amount_aed)}` : ''}
                            </td>
                            <td className="px-4 py-3 text-[#455d60] font-mono">{String(r.created_at).slice(0, 10)}</td>
                          </tr>
                        ))}
                        {!refs.isLoading && !(refs.data?.referrals?.length) && (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center text-[#455d60]">
                              No referrals yet. Click <strong>Refer Client</strong> to submit your first client.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {(view === 'dashboard' || view === 'payouts') && (
                <section className={`${view === 'dashboard' ? 'lg:col-span-5' : 'lg:col-span-12'} rounded-2xl border border-[#dae6e8] bg-white shadow-xs overflow-hidden`}>
                  <div className="px-5 py-4 border-b border-[#dae6e8]">
                    <h2 className="m-0 text-sm font-bold text-[#113236]">Commission Payouts</h2>
                    <p className="m-0 text-xs text-[#455d60]">Verified bank transfers to your registered IBAN</p>
                  </div>
                  <div className="p-4 space-y-2.5">
                    {(pays.data?.payouts ?? []).map((x: any) => (
                      <div key={x.id} className="rounded-xl border border-[#dae6e8] bg-[#f8fbfb] p-3 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-bold font-mono text-[#113236]">{aed(x.amount_aed)}</div>
                          <div className="text-[11px] text-[#455d60]">{x.reference || x.status}</div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 font-bold text-[11px]">
                          {x.status}
                        </span>
                      </div>
                    ))}
                    {!pays.isLoading && !(pays.data?.payouts?.length) && (
                      <div className="py-6 text-center text-xs text-[#455d60]">No payouts recorded yet.</div>
                    )}
                  </div>
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Refer Client Modal */}
      {referModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs" onMouseDown={e => { if (e.target === e.currentTarget) setReferModal(false) }}>
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-[#dae6e8] shadow-2xl">
            <div className="px-5 py-4 border-b border-[#dae6e8] flex items-center justify-between">
              <h3 className="m-0 font-display text-base font-bold text-[#113236]">Refer a Client to SWK Properties</h3>
              <button type="button" onClick={() => setReferModal(false)} className="p-1.5 rounded-lg bg-transparent border-0 cursor-pointer text-[#455d60]" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={refer} className="p-5 grid gap-3">
              <Field label="Client name"><input className={inputCls} required value={f.clientName ?? ''} onChange={set('clientName')} /></Field>
              <Field label="Client phone / WhatsApp"><input className={inputCls} required value={f.clientPhone ?? ''} onChange={set('clientPhone')} /></Field>
              <Field label="Client email (optional)"><input className={inputCls} type="email" value={f.clientEmail ?? ''} onChange={set('clientEmail')} /></Field>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Department">
                  <select className={inputCls} value={f.department} onChange={set('department')}>{DEPARTMENTS.map(x => <option key={x}>{x}</option>)}</select>
                </Field>
                <Field label="Looking for">
                  <select className={inputCls} value={f.interest ?? ''} onChange={set('interest')}><option value="">Not sure yet</option>{INTERESTS.map(x => <option key={x}>{x}</option>)}</select>
                </Field>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Budget (AED)"><input className={inputCls} inputMode="numeric" value={f.budgetAed ?? ''} onChange={set('budgetAed')} /></Field>
                <Field label="Community"><input className={inputCls} value={f.community ?? ''} onChange={set('community')} /></Field>
              </div>
              <Field label="Note for SWK"><textarea className="w-full rounded-xl border border-[#dae6e8] bg-[#f8fbfb] p-2.5 text-sm" rows={3} value={f.note ?? ''} onChange={set('note')} /></Field>
              <label className="flex items-start gap-2 text-xs text-[#314a4d]">
                <input type="checkbox" checked={!!f.clientConsent} onChange={set('clientConsent')} className="mt-0.5 accent-[#1d5057]" />
                <span>My client agreed to be contacted by SWK Properties.</span>
              </label>
              {note && <p role="status" className="m-0 rounded-xl bg-[#edf6f7] p-2.5 text-xs font-semibold text-[#1d5057]">{note}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReferModal(false)} className="h-9 px-4 rounded-xl border border-[#dae6e8] bg-white text-xs font-semibold cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="h-9 px-4 rounded-xl bg-[#1d5057] text-white text-xs font-bold border-0 cursor-pointer inline-flex items-center gap-1.5">
                  <Send size={14} /> {busy ? 'Sending…' : 'Send Referral'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
