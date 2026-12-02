import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import {
  Activity,
  ArrowUpRight,
  Building2,
  Calculator,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  Mail,
  MapPin,
  Phone,
  QrCode,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react'
import { SWK_OS_TEAM_PROFILES } from '@shared/swk-team-profiles'
import {
  SWK_COMPANY_ADDRESS,
  SWK_COMPANY_EMAIL,
  SWK_COMPANY_HOURS,
  SWK_COMPANY_NAME,
  SWK_COMPANY_PHONE,
  SWK_RERA_ORN,
  SWK_TRADE_LICENSE,
} from '@shared/corporate-footer'
import { get, post } from '../lib/api'
import { useMeta } from '../lib/meta'
import { clearMobileSession, getMobileDeviceAuthPayload, isNativeMobile, setMobileSession } from '../lib/mobileBridge'
import { clearFastQueryCache } from '../lib/prefetch'
import { SwissAtmosphereBackdrop } from '../components/ui/ShaderBackground'
import { BRAND } from '@/lib/brand'

const WEBSITE_TEAM = SWK_OS_TEAM_PROFILES.filter(m => m.onWebsite && m.photo)

const DUBAI_MARKET_TICKER = [
  { label: 'RERA ORN', value: SWK_RERA_ORN, tag: 'DLD LICENSED' },
  { label: 'DET TRADE LICENCE', value: SWK_TRADE_LICENSE, tag: 'DUBAI' },
  { label: 'DUBAI MARINA YIELD', value: '7.4% GROSS', tag: '2026' },
  { label: 'DOWNTOWN DUBAI', value: 'AED 2,680/SQFT', tag: 'PRIME' },
  { label: 'PALM JUMEIRAH', value: 'AED 3,950/SQFT', tag: 'LUXURY' },
  { label: 'DUBAI HILLS ESTATE', value: 'AED 2,140/SQFT', tag: 'VILLA / APT' },
  { label: 'MAX LTV (≤ AED 5M)', value: '80% EXPAT · 85% NATIONAL', tag: 'CBUAE' },
  { label: '3M EIBOR', value: '4.28%', tag: 'CBUAE' },
]

const DUBAI_PRESETS = [
  { label: 'JVC · 1.4M', price: 1_400_000 },
  { label: 'Dubai Hills · 3.5M', price: 3_500_000 },
  { label: 'Palm · 7.5M', price: 7_500_000 },
]

type ResidencyOption = 'expat' | 'national' | 'nonres'

const EASE_OUT = [0.22, 1, 0.36, 1] as const

const GLOSSY_CARD_STYLE: React.CSSProperties = {
  background: 'linear-gradient(155deg, rgba(255,255,255,0.93) 0%, rgba(243,247,252,0.82) 55%, rgba(255,255,255,0.90) 100%)',
  backdropFilter: 'blur(24px) saturate(165%)',
  WebkitBackdropFilter: 'blur(24px) saturate(165%)',
  border: '1px solid rgba(255,255,255,0.96)',
  boxShadow:
    '0 28px 64px -26px rgba(10, 25, 47, 0.20), 0 8px 24px -12px rgba(20, 66, 114, 0.12), inset 0 1.5px 0 rgba(255,255,255,0.98), inset 0 -1px 0 rgba(20,66,114,0.08)',
}

const GLOSSY_SUBTILE_STYLE: React.CSSProperties = {
  background: 'linear-gradient(160deg, rgba(255,255,255,0.94), rgba(235,243,251,0.78))',
  border: '1px solid rgba(20,66,114,0.13)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.96), 0 6px 16px -12px rgba(10,25,47,0.16)',
}

function fmtAed(n: number, compact = false) {
  if (compact && n >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(2)}M`
  if (compact && n >= 1_000) return `AED ${Math.round(n / 1_000)}K`
  return `AED ${Math.round(n).toLocaleString('en-US')}`
}

/**
 * SWK Properties OS Frosted Crystal-Glass Sign-In.
 * Split crystal-glass architectural layout, market ticker ribbon, interactive Dubai estimator,
 * and animated sliding auth card — 100% branded in SWK Properties Deep Navy & Architectural Blue.
 */
export function Login() {
  const { reload } = useMeta()
  const qc = useQueryClient()
  const nav = useNavigate()

  const [authTab, setAuthTab] = useState<'signin' | 'office'>('signin')
  const [email, setEmail] = useState(() => localStorage.getItem('swk.remember') || '')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem('swk.remember')))
  const [needTotp, setNeedTotp] = useState(false)
  const [totp, setTotp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [demo, setDemo] = useState<{ enabled: boolean; email: string; password: string } | null>(null)
  const [demoBusy, setDemoBusy] = useState(false)

  const [dubaiClock, setDubaiClock] = useState('Dubai Live GST')
  useEffect(() => {
    const tick = () => {
      const s = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      })
        .format(new Date())
        .toUpperCase()
      setDubaiClock(`Dubai ${s} GST`)
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    void get<any>('/api/demo/status').then(setDemo).catch(() => {})
  }, [])

  // Interactive Dubai Property & Mortgage Estimator
  const [propPrice, setPropPrice] = useState(3_500_000)
  const [residency, setResidency] = useState<ResidencyOption>('expat')
  const bestRate = residency === 'nonres' ? 4.99 : 3.99

  const liveCalc = useMemo(() => {
    const ltv =
      residency === 'national'
        ? propPrice > 5_000_000
          ? 0.75
          : 0.85
        : residency === 'nonres'
          ? 0.6
          : propPrice > 5_000_000
            ? 0.7
            : 0.8
    const loan = Math.round(propPrice * ltv)
    const downPayment = propPrice - loan
    const trusteeFee = propPrice < 500_000 ? 2_100 : 4_200
    const dldFee = Math.round(propPrice * 0.04 + 580 + trusteeFee)
    const monthlyRate = bestRate / 100 / 12
    const months = 25 * 12
    const emi = Math.round(
      (loan * monthlyRate * Math.pow(1 + monthlyRate, months)) / (Math.pow(1 + monthlyRate, months) - 1),
    )
    return { ltvPct: Math.round(ltv * 100), loan, downPayment, dldFee, emi }
  }, [propPrice, residency, bestRate])

  const signIn = async (loginEmail: string, loginPassword: string, code?: string) => {
    if (!isNativeMobile()) await clearMobileSession()
    const mobilePayload = isNativeMobile() ? await getMobileDeviceAuthPayload() : {}
    const r = await post<any>('/api/auth/login', { email: loginEmail, password: loginPassword, totp: code, ...mobilePayload })
    if (r.needsTotp) {
      setNeedTotp(true)
      throw new Error('Enter the 6-digit code from your authenticator app to finish signing in.')
    }
    if (r.session_token) {
      await setMobileSession(r.session_token, r.device_id ?? (mobilePayload as any).device_id ?? null)
    }
    clearFastQueryCache(qc)
    await reload()
    nav('/home', { replace: true })
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const trimmed = email.trim()
    if (!trimmed || !password) {
      setError('Enter your work email and password.')
      return
    }
    if (needTotp && !/^\d{6}$/.test(totp)) {
      setError('Enter the 6-digit code from your authenticator app.')
      return
    }
    setBusy(true)
    try {
      await signIn(trimmed, password, needTotp ? totp : undefined)
      if (remember) localStorage.setItem('swk.remember', trimmed)
      else localStorage.removeItem('swk.remember')
    } catch (err: any) {
      setError(err?.message || 'Sign-in failed. Check your email and password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-[100dvh] flex flex-col bg-[#f3f7fb] text-[#0A192F] selection:bg-[#144272] selection:text-white overflow-x-hidden">
        <SwissAtmosphereBackdrop variant="login" enabled />

        {/* Crisp Frosted Glass Dubai Real Estate Market Ribbon */}
        <div
          className="relative z-10 w-full border-b border-[#144272]/12 overflow-hidden py-2.5"
          style={{
            background: 'rgba(255,255,255,0.82)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
          }}
        >
          <div className="swk-ticker-track items-center gap-6 px-4" style={{ animationDuration: '76s' }}>
            {[...DUBAI_MARKET_TICKER, ...DUBAI_MARKET_TICKER].map((item, i) => (
              <div key={`${item.label}-${i}`} className="inline-flex items-center gap-2 text-[11px] whitespace-nowrap">
                <span className="size-1.5 rounded-full bg-[#144272]" />
                <span className="font-semibold text-[#475b70]">{item.label}</span>
                <span className="font-mono-num font-bold text-[#0A192F]">{item.value}</span>
                <span className="px-2 py-0.5 rounded-full bg-[#eaf3fb] text-[9px] font-bold text-[#144272] tracking-wider border border-[#144272]/15">
                  {item.tag}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Main Split Frosted Crystal-Glass Stage (1380px max-w) */}
        <div className="relative z-10 flex-1 px-4 py-6 sm:p-6 lg:p-8 grid lg:grid-cols-[1.12fr_0.95fr] gap-6 max-w-[1380px] w-full mx-auto items-stretch">
          {/* Left Crystal-Glass SWK Dubai Advisory Showcase */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            aria-label="SWK Properties Dubai brokerage overview"
            className="hidden lg:flex flex-col justify-between rounded-[30px] p-8 xl:p-10 overflow-hidden relative"
            style={GLOSSY_CARD_STYLE}
          >
            {/* Top specular SWK Navy -> Sky shine bar */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-[3px] rounded-b-full"
              style={{
                background: 'linear-gradient(90deg, #0A192F 0%, #144272 52%, #72bfe8 100%)',
              }}
            />

            <div className="space-y-6">
              {/* Brand Bar + Live Dubai Clock */}
              <div className="flex items-center justify-between gap-3 pb-5 border-b border-[#144272]/12">
                <a href="https://www.swkpropertiesuae.com" target="_blank" rel="noopener noreferrer" className="no-underline">
                  <img
                    src={BRAND.logoLight}
                    alt={SWK_COMPANY_NAME}
                    className="h-11 w-auto object-contain"
                  />
                </a>
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 border border-[#144272]/18 shadow-sm text-[11px] font-mono-num font-semibold text-[#144272]">
                  <span className="size-2 rounded-full bg-[#16a34a]" />
                  {dubaiClock}
                </div>
              </div>

              {/* Headline */}
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#eaf3fb] border border-[#144272]/18 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#144272]">
                  <Activity size={13} className="text-[#144272]" /> SWK Properties · Sheikh Zayed Road HQ
                </div>
                <h1 className="font-display text-[#0A192F] text-3xl xl:text-[38px] font-extrabold leading-[1.09] tracking-[-0.035em] m-0">
                  Dubai real estate operations,{' '}
                  <span className="text-[#144272]">engineered for crisp clarity.</span>
                </h1>
                <p className="text-[13.5px] text-[#475b70] leading-relaxed max-w-xl m-0">
                  Live website integration with swkpropertiesuae.com, RERA ORN {SWK_RERA_ORN} compliance desk, off-plan &amp; secondary sales pipeline, corporate letterhead studio, and Owner-synced controls across web and mobile.
                </p>
              </div>

              {/* Interactive 2026 UAE Property & Mortgage Estimator Panel */}
              <div className="rounded-[24px] p-5 space-y-4" style={GLOSSY_SUBTILE_STYLE}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#144272]/12">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0A192F]">
                    <span className="grid size-7 place-items-center rounded-full bg-[#144272]/12 text-[#144272]">
                      <Calculator size={14} />
                    </span>
                    2026 Dubai Property &amp; Mortgage Estimator
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DUBAI_PRESETS.map(p => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setPropPrice(p.price)}
                        className={`px-3 py-1 rounded-full text-[10.5px] font-bold cursor-pointer transition border ${
                          propPrice === p.price
                            ? 'bg-[#0A192F] text-white border-[#0A192F] shadow-sm'
                            : 'bg-white/90 text-[#2c3e55] border-[#144272]/14 hover:bg-[#eaf3fb]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#3e5266] font-semibold flex items-center gap-1.5">
                      <Building2 size={13} className="text-[#2f6d96]" /> Property Value
                    </span>
                    <span className="font-mono-num font-bold text-lg text-[#0A192F]">{fmtAed(propPrice)}</span>
                  </div>
                  <input
                    type="range"
                    min={800_000}
                    max={15_000_000}
                    step={100_000}
                    value={propPrice}
                    onChange={e => setPropPrice(Number(e.target.value))}
                    aria-label="Dubai Property Value"
                    className="w-full accent-[#144272] cursor-pointer"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {(
                      [
                        { id: 'expat', label: 'UAE Expat (80% LTV)' },
                        { id: 'national', label: 'UAE National (85% LTV)' },
                        { id: 'nonres', label: 'Non-Resident (60% LTV)' },
                      ] as const
                    ).map(r => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setResidency(r.id)}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer border transition ${
                          residency === r.id
                            ? 'bg-[#144272] text-white border-[#144272] shadow-sm'
                            : 'bg-white/85 text-[#2c3e55] border-[#144272]/16 hover:bg-[#eaf3fb]'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 pt-3 border-t border-[#144272]/12">
                  <div className="p-3 rounded-[16px] bg-white/92 border border-[#144272]/12 shadow-xs">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#5a6d82]">Est. Monthly EMI</div>
                    <div className="font-mono-num text-base font-extrabold text-[#144272] mt-1">{fmtAed(liveCalc.emi)}</div>
                    <div className="text-[10px] text-[#5a6d82]">@ {bestRate}% · 25 yrs</div>
                  </div>
                  <div className="p-3 rounded-[16px] bg-white/92 border border-[#144272]/12 shadow-xs">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#5a6d82]">Max Loan ({liveCalc.ltvPct}%)</div>
                    <div className="font-mono-num text-base font-extrabold text-[#0A192F] mt-1">{fmtAed(liveCalc.loan, true)}</div>
                    <div className="text-[10px] text-[#5a6d82]">CBUAE cap</div>
                  </div>
                  <div className="p-3 rounded-[16px] bg-white/92 border border-[#144272]/12 shadow-xs">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#5a6d82]">Down Payment</div>
                    <div className="font-mono-num text-base font-extrabold text-[#2f6d96] mt-1">{fmtAed(liveCalc.downPayment, true)}</div>
                    <div className="text-[10px] text-[#5a6d82]">{100 - liveCalc.ltvPct}% equity</div>
                  </div>
                  <div className="p-3 rounded-[16px] bg-white/92 border border-[#144272]/12 shadow-xs">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#5a6d82]">4% DLD + Trustee</div>
                    <div className="font-mono-num text-base font-extrabold text-[#0A192F] mt-1">{fmtAed(liveCalc.dldFee, true)}</div>
                    <div className="text-[10px] text-[#166534] font-semibold">DLD Verified</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Synced Advisory Team Strip (All 11 Website Portraits) & Statutory Footer */}
            <div className="space-y-4 pt-6">
              <div className="p-3.5 rounded-[20px] bg-white/88 border border-[#144272]/14 shadow-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex items-center -space-x-2 shrink-0">
                    {WEBSITE_TEAM.map(member => (
                      <div
                        key={member.slug}
                        title={`${member.name} — ${member.title}`}
                        className="size-9 rounded-full overflow-hidden border-2 border-white bg-[#eef4fa] shadow-xs transition-transform hover:z-10 hover:scale-110"
                      >
                        <img src={member.photo} alt={member.name} className="size-full object-cover object-top" />
                      </div>
                    ))}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#144272]">
                      Synced Website Advisory Team ({WEBSITE_TEAM.length})
                    </div>
                    <div className="text-[12px] font-semibold text-[#0A192F] truncate">
                      swkpropertiesuae.com · Off-Plan · Luxury Villas · Leasing · Mortgage
                    </div>
                  </div>
                </div>
                <a
                  href="https://www.swkpropertiesuae.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-[#eaf3fb] px-3 py-1 text-[11px] font-bold text-[#144272] no-underline hover:bg-[#144272] hover:text-white transition"
                >
                  Website <ArrowUpRight size={12} />
                </a>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#475b70]">
                <span>© {new Date().getFullYear()} {SWK_COMPANY_NAME} · {SWK_COMPANY_ADDRESS}</span>
                <span className="inline-flex items-center gap-1 text-[#144272] font-semibold shrink-0">
                  <TrendingUp size={12} /> RERA ORN {SWK_RERA_ORN}
                </span>
              </div>
            </div>
          </motion.section>

          {/* Right Crystal-Glass Staff Sign-In Card */}
          <section className="flex items-center justify-center">
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.05, ease: EASE_OUT }}
              className="relative w-full max-w-[478px] rounded-[30px] p-6 sm:p-8 space-y-5 overflow-hidden"
              style={GLOSSY_CARD_STYLE}
            >
              {/* Glossy top crystal highlight strip */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                style={{
                  background: 'linear-gradient(90deg, #0A192F 0%, #144272 58%, #72bfe8 100%)',
                }}
              />

              {/* Card Brand Header */}
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[#144272]/12">
                  <img
                    src={BRAND.logoLight}
                    alt="SWK Properties"
                    className="h-10 w-auto object-contain"
                  />
                  <span className="px-3 py-1 rounded-full bg-[#eaf3fb] border border-[#144272]/18 text-[#144272] text-[10px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1.5">
                    <Landmark size={11} className="text-[#144272]" /> Dubai Desk
                  </span>
                </div>

                {/* Mobile Compact Live Strip */}
                <div className="lg:hidden px-3.5 py-2.5 rounded-2xl bg-[#eaf3fb] border border-[#144272]/18 flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#144272]">
                    <Landmark size={13} className="text-[#144272]" /> RERA ORN {SWK_RERA_ORN}
                  </span>
                  <span className="font-mono-num font-bold text-[#0A192F]">
                    DET {SWK_TRADE_LICENSE}
                  </span>
                </div>

                {/* Animated Glossy Sliding Pill Switcher */}
                <div className="relative grid grid-cols-2 p-1 rounded-full bg-[#eaf1f8] border border-[#144272]/15 shadow-inner">
                  {(
                    [
                      { id: 'signin', label: 'Staff Sign In' },
                      { id: 'office', label: 'Reception QR & HQ' },
                    ] as const
                  ).map(t => {
                    const active = authTab === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setAuthTab(t.id)
                          setError('')
                        }}
                        className={`relative z-10 py-2 rounded-full text-xs font-bold cursor-pointer border-0 bg-transparent transition-colors ${
                          active ? 'text-white' : 'text-[#475b70] hover:text-[#0A192F]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="swk-login-tab-pill"
                            transition={{ type: 'spring', bounce: 0.16, duration: 0.4 }}
                            className="absolute inset-0 -z-10 rounded-full"
                            style={{
                              background: 'linear-gradient(135deg, #144272 0%, #0A192F 100%)',
                              boxShadow: '0 8px 18px -6px rgba(10,25,47,0.52), inset 0 1px 0 rgba(255,255,255,0.22)',
                            }}
                          />
                        )}
                        {t.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {authTab === 'signin' ? (
                  <motion.div
                    key="signin"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    className="space-y-4"
                  >
                    <div>
                      <h2 className="m-0 font-display text-[22px] font-extrabold tracking-[-0.03em] text-[#0A192F]">
                        Sign in to SWK OS
                      </h2>
                      <p className="m-0 mt-0.5 text-xs text-[#475b70]">
                        Access your Dubai brokerage, live website sync, CRM, and RERA compliance desk.
                      </p>
                    </div>

                    {error && (
                      <div
                        role="alert"
                        className="rounded-2xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-3 text-[12.5px] font-medium text-[#9f1239]"
                      >
                        {error}
                      </div>
                    )}

                    <form onSubmit={onSubmit} className="space-y-3.5" noValidate>
                      <div>
                        <label htmlFor="login-email" className="mb-1.5 block text-[11.5px] font-semibold text-[#2c3e55]">
                          Work email
                        </label>
                        <div className="relative">
                          <Mail size={14} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5a6d82]" />
                          <input
                            id="login-email"
                            name="email"
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            placeholder="you@swk.properties"
                            className="h-11 w-full rounded-full border border-[#144272]/20 bg-white/95 pl-10 pr-4 text-[13.5px] text-[#0A192F] outline-none no-focus-outline transition placeholder:text-[#8fa4bd] focus:border-[#144272] focus:ring-4 focus:ring-[#144272]/12"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <label htmlFor="login-password" className="block text-[11.5px] font-semibold text-[#2c3e55]">
                            Password
                          </label>
                          <button
                            type="button"
                            onClick={() => nav('/accept-invite')}
                            className="cursor-pointer border-0 bg-transparent p-0 text-[11.5px] font-bold text-[#144272] hover:underline"
                          >
                            Forgot password?
                          </button>
                        </div>
                        <div className="relative">
                          <Lock size={14} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5a6d82]" />
                          <input
                            id="login-password"
                            name="password"
                            type={showPw ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            className="h-11 w-full rounded-full border border-[#144272]/20 bg-white/95 pl-10 pr-11 text-[13.5px] text-[#0A192F] outline-none no-focus-outline transition placeholder:text-[#8fa4bd] focus:border-[#144272] focus:ring-4 focus:ring-[#144272]/12"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPw(v => !v)}
                            aria-label={showPw ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[#5a6d82] hover:bg-[#eef4fa] hover:text-[#0A192F]"
                          >
                            {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>

                      {needTotp && (
                        <div>
                          <label htmlFor="login-totp" className="mb-1.5 block text-[11.5px] font-semibold text-[#2c3e55]">
                            Authenticator code
                          </label>
                          <input
                            id="login-totp"
                            name="totp"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            autoFocus
                            value={totp}
                            onChange={e => setTotp(e.target.value.replace(/\D/g, ''))}
                            placeholder="6-digit code"
                            className="h-11 w-full rounded-full border border-[#144272]/20 bg-white px-4 text-center font-mono text-[16px] tracking-[0.35em] text-[#0A192F] outline-none no-focus-outline focus:border-[#144272]"
                          />
                        </div>
                      )}

                      <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[12.5px] text-[#475b70]">
                        <input
                          type="checkbox"
                          checked={remember}
                          onChange={e => setRemember(e.target.checked)}
                          className="h-4 w-4 rounded accent-[#144272]"
                        />
                        <span>Remember my email on this device</span>
                      </label>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[44px] rounded-full text-xs font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer border-0 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-55"
                        style={{
                          background: 'linear-gradient(135deg, #144272 0%, #0A192F 100%)',
                          boxShadow: '0 12px 24px -10px rgba(10,25,47,0.58)',
                        }}
                      >
                        {busy ? 'Signing in…' : 'Sign in'}
                      </button>

                      {demo?.enabled && (
                        <button
                          type="button"
                          disabled={demoBusy}
                          onClick={async () => {
                            setDemoBusy(true)
                            setError('')
                            try {
                              await signIn(demo.email, demo.password)
                            } catch (err: any) {
                              setError(err?.message || 'Demo sign-in unavailable.')
                              setDemoBusy(false)
                            }
                          }}
                          className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[#144272]/20 bg-white/90 px-5 text-xs font-bold text-[#0A192F] transition hover:border-[#0A192F] hover:bg-[#eaf3fb] disabled:opacity-55"
                        >
                          {demoBusy ? 'Opening demo…' : 'Explore the demo workspace'}
                        </button>
                      )}
                    </form>
                  </motion.div>
                ) : (
                  <motion.div
                    key="office"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    className="space-y-4"
                  >
                    <div>
                      <h2 className="m-0 font-display text-[22px] font-extrabold tracking-[-0.03em] text-[#0A192F]">
                        Office QR Check-In &amp; HQ
                      </h2>
                      <p className="m-0 mt-0.5 text-xs text-[#475b70]">
                        Scan at the Al Saqr Business Tower reception desk or connect with SWK Properties Dubai.
                      </p>
                    </div>

                    <Link
                      to="/reception-qr"
                      className="flex items-center gap-3.5 rounded-[20px] border border-[#144272]/20 bg-[#eaf3fb]/80 p-4 text-[#0A192F] no-underline hover:bg-[#eaf3fb] transition"
                    >
                      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#0A192F] text-[#72bfe8]">
                        <QrCode size={22} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold">Open Reception QR Scanner</div>
                        <div className="text-xs text-[#475b70]">Instant office attendance check-in &amp; live shift sync</div>
                      </div>
                      <ArrowUpRight size={16} className="text-[#144272] shrink-0" />
                    </Link>

                    <div className="rounded-[20px] border border-[#144272]/14 bg-white/90 p-4 space-y-2.5 text-xs text-[#2c3e55]">
                      <div className="flex items-start gap-2">
                        <MapPin size={14} className="text-[#144272] shrink-0 mt-0.5" />
                        <span>{SWK_COMPANY_ADDRESS}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Phone size={14} className="text-[#144272] shrink-0" />
                        <a href={`tel:${SWK_COMPANY_PHONE.replace(/\s+/g, '')}`} className="font-semibold text-[#0A192F] no-underline hover:underline">
                          {SWK_COMPANY_PHONE}
                        </a>
                      </div>
                      <div className="flex items-center gap-2">
                        <Mail size={14} className="text-[#144272] shrink-0" />
                        <a href={`mailto:${SWK_COMPANY_EMAIL}`} className="font-semibold text-[#0A192F] no-underline hover:underline">
                          {SWK_COMPANY_EMAIL}
                        </a>
                      </div>
                      <div className="pt-2 border-t border-[#144272]/10 flex items-center justify-between text-[11px] text-[#5a6d82]">
                        <span>{SWK_COMPANY_HOURS}</span>
                        <a href="https://www.swkpropertiesuae.com" target="_blank" rel="noopener noreferrer" className="font-bold text-[#144272] no-underline hover:underline">
                          swkpropertiesuae.com ↗
                        </a>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Compliance Trust Strip */}
              <div className="pt-3 border-t border-[#144272]/12 flex items-center justify-between gap-2 text-[11px] text-[#475b70]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-[#166534] shrink-0" />
                  RERA ORN {SWK_RERA_ORN} · Audit-logged session
                </span>
                <span className="font-mono-num text-[10px] font-semibold">Web · iOS · Android</span>
              </div>
            </motion.div>
          </section>
        </div>
      </div>
    </MotionConfig>
  )
}
