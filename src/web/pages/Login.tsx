import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import {
  ArrowUpRight,
  Building2,
  Calculator,
  Clock,
  Eye,
  EyeOff,
  Globe,
  Headphones,
  KeyRound,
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
  SWK_DESKS,
  SWK_RERA_ORN,
  SWK_TRADE_LICENSE,
} from '@shared/corporate-footer'
import { get, post } from '../lib/api'
import { useMeta } from '../lib/meta'
import { clearMobileSession, getMobileDeviceAuthPayload, isNativeMobile, setMobileSession } from '../lib/mobileBridge'
import { clearFastQueryCache } from '../lib/prefetch'
import { SwissAtmosphereBackdrop } from '../components/ui/ShaderBackground'
import {
  AnimatedTabRail,
  ArchitecturalShowcase,
  CorporateActionButton,
  InteractiveField,
  SpotlightSurface,
} from '../components/ui/CorporatePrimitives21'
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
type ShowcaseTab = 'hq' | 'calc' | 'desks'

const EASE_OUT = [0.22, 1, 0.36, 1] as const
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function fmtAed(n: number, compact = false) {
  if (compact && n >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(2)}M`
  if (compact && n >= 1_000) return `AED ${Math.round(n / 1_000)}K`
  return `AED ${Math.round(n).toLocaleString('en-US')}`
}

/**
 * SWK Properties OS — Corporate Executive Sign-In.
 * Unified with swkpropertiesuae.com Al Saqr Business Tower architecture:
 * warm limestone canvas, crisp white spotlight surfaces, executive charcoal-navy,
 * brushed bronze highlights, and 21st.dev active form micro-interactions.
 */
export function Login() {
  const { reload } = useMeta()
  const qc = useQueryClient()
  const nav = useNavigate()

  const [authTab, setAuthTab] = useState<'signin' | 'office'>('signin')
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('hq')
  const [activeAdvisor, setActiveAdvisor] = useState(0)

  const [email, setEmail] = useState(() => localStorage.getItem('swk.remember') || '')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem('swk.remember')))
  const [needTotp, setNeedTotp] = useState(false)
  const [totp, setTotp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shakeCount, setShakeCount] = useState(0)
  const [focusedField, setFocusedField] = useState<null | 'email' | 'password' | 'totp'>(null)
  const [capsLock, setCapsLock] = useState(false)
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

  const emailValid = EMAIL_RE.test(email.trim())
  const featuredAdvisor = WEBSITE_TEAM[activeAdvisor] ?? WEBSITE_TEAM[0]

  const signIn = async (loginEmail: string, loginPassword: string, code?: string) => {
    if (!isNativeMobile()) await clearMobileSession()
    const mobilePayload = isNativeMobile() ? await getMobileDeviceAuthPayload() : {}
    const r = await post<any>('/api/auth/login', {
      email: loginEmail,
      password: loginPassword,
      totp: code,
      ...mobilePayload,
    })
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

  const triggerError = (msg: string) => {
    setError(msg)
    setShakeCount(c => c + 1)
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const trimmed = email.trim()
    if (!trimmed || !password) {
      triggerError('Enter your work email and password.')
      return
    }
    if (needTotp && !/^\d{6}$/.test(totp)) {
      triggerError('Enter the 6-digit code from your authenticator app.')
      return
    }
    setBusy(true)
    try {
      await signIn(trimmed, password, needTotp ? totp : undefined)
      if (remember) localStorage.setItem('swk.remember', trimmed)
      else localStorage.removeItem('swk.remember')
    } catch (err: any) {
      triggerError(err?.message || 'Sign-in failed. Check your email and password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-[100dvh] flex flex-col bg-[#f5f4f0] text-[#111824] selection:bg-[#121c2b] selection:text-white overflow-x-hidden">
        <SwissAtmosphereBackdrop variant="login" enabled />

        {/* Architectural Dubai Real Estate Market Ribbon */}
        <div
          className="relative z-10 w-full border-b border-[#e2dfd7] overflow-hidden py-2.5"
          style={{
            background: 'rgba(255, 255, 255, 0.90)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
          }}
        >
          <div className="swk-ticker-track items-center gap-6 px-4" style={{ animationDuration: '76s' }}>
            {[...DUBAI_MARKET_TICKER, ...DUBAI_MARKET_TICKER].map((item, i) => (
              <div key={`${item.label}-${i}`} className="inline-flex items-center gap-2 text-[11px] whitespace-nowrap">
                <span className="size-1.5 rounded-[2px] bg-[#9a7b4f]" />
                <span className="font-semibold text-[#525b66]">{item.label}</span>
                <span className="font-mono-num font-bold text-[#111824]">{item.value}</span>
                <span className="px-2 py-0.5 rounded-[5px] bg-[#f5f3ee] text-[9px] font-bold text-[#7a5f39] tracking-wider border border-[#e3dccb]">
                  {item.tag}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Main Split Corporate Stage (1380px max-w) */}
        <div className="relative z-10 flex-1 px-4 py-6 sm:p-6 lg:p-8 grid lg:grid-cols-[1.15fr_0.92fr] gap-6 max-w-[1380px] w-full mx-auto items-stretch">
          {/* Left Executive SWK Properties Al Saqr HQ Showcase */}
          <motion.section
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            aria-label="SWK Properties Dubai brokerage overview"
            className="hidden lg:flex flex-col"
          >
            <SpotlightSurface
              topAccent
              spotlightColor="rgba(154, 123, 79, 0.09)"
              className="flex-1 flex flex-col justify-between rounded-[18px] bg-white border border-[#dfdcd4] shadow-[0_24px_56px_-28px_rgba(17,24,36,0.18)] p-7 xl:p-9"
            >
              <div className="space-y-5">
                {/* Brand Bar + Live Dubai Clock */}
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#ece9e1]">
                  <a
                    href="https://www.swkpropertiesuae.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="no-underline inline-flex items-center"
                  >
                    <img
                      src={BRAND.logoLight}
                      alt={SWK_COMPANY_NAME}
                      className="h-11 w-auto object-contain"
                    />
                  </a>
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-[#f7f6f2] border border-[#e2dfd7] text-[11px] font-mono-num font-semibold text-[#111824]">
                    <span className="size-2 rounded-full bg-[#16a34a]" />
                    <Clock size={12} className="text-[#9a7b4f]" />
                    {dubaiClock}
                  </div>
                </div>

                {/* Headline & Interactive Showcase Mode Switcher */}
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="space-y-1.5 max-w-xl">
                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[6px] bg-[#f7f3eb] border border-[#e3d9c6] text-[10px] font-bold uppercase tracking-[0.14em] text-[#7a5f39]">
                      <Landmark size={12} className="text-[#9a7b4f]" /> Al Saqr Business Tower · Sheikh Zayed Road
                    </div>
                    <h1 className="font-display text-[#111824] text-[28px] xl:text-[34px] font-extrabold leading-[1.1] tracking-[-0.032em] m-0">
                      Dubai real estate operations,{' '}
                      <span className="text-[#9a7b4f]">built on executive clarity.</span>
                    </h1>
                  </div>
                </div>

                <AnimatedTabRail
                  layoutId="swk-login-showcase-tab"
                  size="sm"
                  value={showcaseTab}
                  onChange={setShowcaseTab}
                  items={[
                    { id: 'hq', label: 'Al Saqr HQ', icon: <Building2 size={13} /> },
                    { id: 'calc', label: '2026 UAE Estimator', icon: <Calculator size={13} /> },
                    { id: 'desks', label: 'Dubai Desks', icon: <Headphones size={13} /> },
                  ]}
                />

                {/* Interactive Showcase Panel Body */}
                <AnimatePresence mode="wait" initial={false}>
                  {showcaseTab === 'hq' && (
                    <motion.div
                      key="tab-hq"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: EASE_OUT }}
                      className="space-y-4"
                    >
                      <ArchitecturalShowcase heightClass="h-[248px] xl:h-[272px]" />

                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="rounded-[10px] border border-[#e6e3db] bg-[#faf9f6] p-3">
                          <div className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#6b7280]">
                            RERA Licensed
                          </div>
                          <div className="mt-1 font-mono-num text-[15px] font-bold text-[#111824]">
                            ORN {SWK_RERA_ORN}
                          </div>
                          <div className="text-[10.5px] text-[#7a5f39] font-medium">Dubai Land Dept.</div>
                        </div>
                        <div className="rounded-[10px] border border-[#e6e3db] bg-[#faf9f6] p-3">
                          <div className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#6b7280]">
                            DET Licence
                          </div>
                          <div className="mt-1 font-mono-num text-[15px] font-bold text-[#111824]">
                            {SWK_TRADE_LICENSE}
                          </div>
                          <div className="text-[10.5px] text-[#525b66]">SWK Properties LLC</div>
                        </div>
                        <div className="rounded-[10px] border border-[#e6e3db] bg-[#faf9f6] p-3">
                          <div className="text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#6b7280]">
                            Live Portal Sync
                          </div>
                          <div className="mt-1 font-mono-num text-[15px] font-bold text-[#166534]">
                            Active 24/7
                          </div>
                          <div className="text-[10.5px] text-[#525b66]">swkpropertiesuae.com</div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {showcaseTab === 'calc' && (
                    <motion.div
                      key="tab-calc"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: EASE_OUT }}
                      className="rounded-[14px] border border-[#e4e1d8] bg-[#faf9f6] p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e6e3db]">
                        <div className="flex items-center gap-2 text-xs font-bold text-[#111824]">
                          <span className="grid size-7 place-items-center rounded-[7px] bg-[#121c2b] text-[#c8a870]">
                            <Calculator size={14} />
                          </span>
                          2026 CBUAE Property &amp; Mortgage Estimator
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {DUBAI_PRESETS.map(p => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => setPropPrice(p.price)}
                              className={`px-2.5 py-1 rounded-[7px] text-[10.5px] font-bold cursor-pointer transition border ${
                                propPrice === p.price
                                  ? 'bg-[#121c2b] text-white border-[#121c2b]'
                                  : 'bg-white text-[#374151] border-[#ddd9d0] hover:border-[#111824]'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#525b66] font-semibold flex items-center gap-1.5">
                            <Building2 size={13} className="text-[#9a7b4f]" /> Property Value
                          </span>
                          <span className="font-mono-num font-bold text-lg text-[#111824]">
                            {fmtAed(propPrice)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={800_000}
                          max={15_000_000}
                          step={100_000}
                          value={propPrice}
                          onChange={e => setPropPrice(Number(e.target.value))}
                          aria-label="Dubai Property Value"
                          className="w-full accent-[#9a7b4f] cursor-pointer"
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
                              className={`px-3 py-1.5 rounded-[7px] text-[11px] font-semibold cursor-pointer border transition ${
                                residency === r.id
                                  ? 'bg-[#121c2b] text-[#e6d5b8] border-[#121c2b]'
                                  : 'bg-white text-[#374151] border-[#ddd9d0] hover:border-[#9a7b4f]'
                              }`}
                            >
                              {r.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 pt-3 border-t border-[#e6e3db]">
                        <div className="p-3 rounded-[10px] bg-white border border-[#e4e1d8]">
                          <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#6b7280]">
                            Est. Monthly EMI
                          </div>
                          <div className="font-mono-num text-[15px] font-extrabold text-[#111824] mt-1">
                            {fmtAed(liveCalc.emi)}
                          </div>
                          <div className="text-[10px] text-[#7a5f39] font-medium">@ {bestRate}% · 25 yrs</div>
                        </div>
                        <div className="p-3 rounded-[10px] bg-white border border-[#e4e1d8]">
                          <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#6b7280]">
                            Max Loan ({liveCalc.ltvPct}%)
                          </div>
                          <div className="font-mono-num text-[15px] font-extrabold text-[#111824] mt-1">
                            {fmtAed(liveCalc.loan, true)}
                          </div>
                          <div className="text-[10px] text-[#6b7280]">CBUAE cap</div>
                        </div>
                        <div className="p-3 rounded-[10px] bg-white border border-[#e4e1d8]">
                          <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#6b7280]">
                            Down Payment
                          </div>
                          <div className="font-mono-num text-[15px] font-extrabold text-[#9a7b4f] mt-1">
                            {fmtAed(liveCalc.downPayment, true)}
                          </div>
                          <div className="text-[10px] text-[#6b7280]">{100 - liveCalc.ltvPct}% equity</div>
                        </div>
                        <div className="p-3 rounded-[10px] bg-white border border-[#e4e1d8]">
                          <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#6b7280]">
                            4% DLD + Trustee
                          </div>
                          <div className="font-mono-num text-[15px] font-extrabold text-[#111824] mt-1">
                            {fmtAed(liveCalc.dldFee, true)}
                          </div>
                          <div className="text-[10px] text-[#166534] font-semibold">DLD Verified</div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {showcaseTab === 'desks' && (
                    <motion.div
                      key="tab-desks"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: EASE_OUT }}
                      className="space-y-3"
                    >
                      <div className="grid grid-cols-1 gap-2.5">
                        {[SWK_DESKS.sales, SWK_DESKS.general, SWK_DESKS.uk].map(desk => (
                          <div
                            key={desk.label}
                            className="flex items-center justify-between gap-3 rounded-[12px] border border-[#e4e1d8] bg-[#faf9f6] p-3.5 hover:border-[#9a7b4f] transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-bold text-[#111824]">{desk.label}</div>
                              <div className="text-[11px] text-[#525b66] mt-0.5">{desk.scope}</div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <a
                                href={`tel:${desk.phone.replace(/\s+/g, '')}`}
                                className="inline-flex items-center gap-1.5 rounded-[7px] border border-[#dcd9d0] bg-white px-2.5 py-1.5 text-[11px] font-mono-num font-bold text-[#111824] no-underline hover:border-[#111824]"
                              >
                                <Phone size={11} className="text-[#9a7b4f]" />
                                {desk.phone}
                              </a>
                              <a
                                href={desk.whatsapp}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-[7px] bg-[#121c2b] px-2.5 py-1.5 text-[11px] font-semibold text-white no-underline hover:bg-[#1e2e45]"
                              >
                                WhatsApp <ArrowUpRight size={11} />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="rounded-[10px] border border-[#e4e1d8] bg-white px-3.5 py-2.5 flex items-center justify-between text-[11.5px] text-[#525b66]">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin size={13} className="text-[#9a7b4f]" /> {SWK_COMPANY_ADDRESS}
                        </span>
                        <span className="font-semibold text-[#111824] shrink-0">
                          <Globe size={12} className="inline mr-1 text-[#9a7b4f]" />
                          swkpropertiesuae.com
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Interactive Advisory Team Strip (Hover/Click to inspect advisors) */}
              <div className="space-y-3.5 pt-5 mt-5 border-t border-[#ece9e1]">
                <div className="p-3 rounded-[12px] bg-[#faf9f6] border border-[#e5e2da] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex items-center -space-x-2.5 shrink-0">
                      {WEBSITE_TEAM.map((member, idx) => {
                        const selected = idx === activeAdvisor
                        return (
                          <button
                            key={member.slug}
                            type="button"
                            onMouseEnter={() => setActiveAdvisor(idx)}
                            onFocus={() => setActiveAdvisor(idx)}
                            onClick={() => setActiveAdvisor(idx)}
                            title={`${member.name} — ${member.title}`}
                            className={`size-8 rounded-full overflow-hidden border-2 bg-[#efede7] p-0 cursor-pointer transition-transform ${
                              selected
                                ? 'border-[#9a7b4f] scale-110 z-20 ring-2 ring-[#9a7b4f]/25'
                                : 'border-white hover:z-10 hover:scale-105'
                            }`}
                          >
                            <img src={member.photo} alt={member.name} className="size-full object-cover object-top" />
                          </button>
                        )
                      })}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#7a5f39]">
                        Synced Advisory Desk ({WEBSITE_TEAM.length})
                      </div>
                      <div className="text-[12px] font-semibold text-[#111824] truncate">
                        {featuredAdvisor
                          ? `${featuredAdvisor.name} · ${featuredAdvisor.title}`
                          : 'swkpropertiesuae.com · Off-Plan · Villas · Leasing'}
                      </div>
                    </div>
                  </div>
                  <a
                    href="https://www.swkpropertiesuae.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-white border border-[#dcd8ce] px-2.5 py-1.5 text-[11px] font-bold text-[#111824] no-underline hover:bg-[#121c2b] hover:text-white hover:border-[#121c2b] transition"
                  >
                    Website <ArrowUpRight size={12} />
                  </a>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-[#6b7280]">
                  <span>
                    © {new Date().getFullYear()} {SWK_COMPANY_NAME} · {SWK_COMPANY_ADDRESS}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#111824] font-semibold shrink-0">
                    <TrendingUp size={12} className="text-[#9a7b4f]" /> RERA ORN {SWK_RERA_ORN}
                  </span>
                </div>
              </div>
            </SpotlightSurface>
          </motion.section>

          {/* Right Executive Sign-In Card (21st.dev Spotlight + BorderBeam + Active Fields) */}
          <section className="flex items-center justify-center">
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.45, delay: 0.05, ease: EASE_OUT }}
              className="w-full max-w-[476px]"
            >
              <SpotlightSurface
                beam
                topAccent
                beamDuration={13}
                spotlightColor="rgba(154, 123, 79, 0.10)"
                className="rounded-[18px] bg-white border border-[#dfdcd4] shadow-[0_28px_64px_-28px_rgba(17,24,36,0.22)] p-6 sm:p-8 space-y-5"
              >
                {/* Card Brand Header */}
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[#ece9e1]">
                    <img
                      src={BRAND.logoLight}
                      alt="SWK Properties"
                      className="h-10 w-auto object-contain"
                    />
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#f7f3eb] border border-[#e3d9c6] text-[#7a5f39] text-[10px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1.5">
                      <Landmark size={11} className="text-[#9a7b4f]" /> Dubai Desk
                    </span>
                  </div>

                  {/* Mobile Compact Architectural Banner */}
                  <div className="lg:hidden relative rounded-[12px] overflow-hidden border border-[#e2dfd7] h-24">
                    <img
                      src={BRAND.hqBoardroom}
                      alt="SWK Properties Al Saqr HQ"
                      className="absolute inset-0 size-full object-cover"
                    />
                    <div
                      className="absolute inset-0"
                      style={{ background: 'linear-gradient(90deg, rgba(17,24,36,0.88) 0%, rgba(17,24,36,0.52) 100%)' }}
                    />
                    <div className="relative z-10 h-full px-3.5 py-2.5 flex flex-col justify-between text-white">
                      <div className="text-[10px] uppercase tracking-[0.12em] font-semibold text-[#e6d5b8]">
                        Al Saqr Business Tower · Dubai
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold">RERA ORN {SWK_RERA_ORN}</span>
                        <span className="font-mono-num text-[#e6d5b8]">DET {SWK_TRADE_LICENSE}</span>
                      </div>
                    </div>
                  </div>

                  {/* Animated 21st.dev Sliding Segmented Switcher */}
                  <AnimatedTabRail
                    layoutId="swk-login-tab-pill"
                    value={authTab}
                    onChange={tab => {
                      setAuthTab(tab)
                      setError('')
                    }}
                    items={[
                      { id: 'signin', label: 'Staff Sign In', icon: <KeyRound size={13} /> },
                      { id: 'office', label: 'Reception QR & HQ', icon: <QrCode size={13} /> },
                    ]}
                  />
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
                        <h2 className="m-0 font-display text-[22px] font-extrabold tracking-[-0.03em] text-[#111824]">
                          Sign in to SWK OS
                        </h2>
                        <p className="m-0 mt-0.5 text-xs text-[#525b66]">
                          Access your Dubai brokerage, live website sync, CRM, and RERA compliance desk.
                        </p>
                      </div>

                      {error && (
                        <div
                          key={shakeCount}
                          role="alert"
                          className="swk-shake rounded-[10px] border border-[#fecdd3] bg-[#fff1f2] px-3.5 py-2.5 text-[12.5px] font-medium text-[#9f1239]"
                        >
                          {error}
                        </div>
                      )}

                      <form onSubmit={onSubmit} className="space-y-3.5" noValidate>
                        <InteractiveField
                          id="login-email"
                          label="Work email"
                          icon={<Mail size={14} />}
                          focused={focusedField === 'email'}
                          valid={emailValid}
                          invalid={Boolean(error && !email.trim())}
                        >
                          <input
                            id="login-email"
                            name="email"
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onFocus={() => setFocusedField('email')}
                            onBlur={() => setFocusedField(f => (f === 'email' ? null : f))}
                            onChange={e => {
                              setEmail(e.target.value)
                              if (error) setError('')
                            }}
                            placeholder="you@swk.properties"
                            className="h-11 w-full rounded-[9px] border border-[#d4d1c9] bg-[#fdfcfa] pl-10 pr-9 text-[13.5px] text-[#111824] outline-none no-focus-outline transition placeholder:text-[#9ca3af] focus:border-[#121c2b] focus:bg-white focus:ring-4 focus:ring-[#9a7b4f]/14"
                          />
                        </InteractiveField>

                        <InteractiveField
                          id="login-password"
                          label="Password"
                          icon={<Lock size={14} />}
                          focused={focusedField === 'password'}
                          invalid={Boolean(error && !password)}
                          capsLock={capsLock}
                          rightSlot={
                            <button
                              type="button"
                              onClick={() => nav('/accept-invite')}
                              className="cursor-pointer border-0 bg-transparent p-0 text-[11.5px] font-semibold text-[#7a5f39] hover:text-[#111824] hover:underline"
                            >
                              Forgot password?
                            </button>
                          }
                        >
                          <input
                            id="login-password"
                            name="password"
                            type={showPw ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={password}
                            onFocus={() => setFocusedField('password')}
                            onBlur={() => {
                              setFocusedField(f => (f === 'password' ? null : f))
                              setCapsLock(false)
                            }}
                            onKeyUp={e => setCapsLock(e.getModifierState('CapsLock'))}
                            onKeyDown={e => setCapsLock(e.getModifierState('CapsLock'))}
                            onChange={e => {
                              setPassword(e.target.value)
                              if (error) setError('')
                            }}
                            placeholder="Enter your password"
                            className="h-11 w-full rounded-[9px] border border-[#d4d1c9] bg-[#fdfcfa] pl-10 pr-11 text-[13.5px] text-[#111824] outline-none no-focus-outline transition placeholder:text-[#9ca3af] focus:border-[#121c2b] focus:bg-white focus:ring-4 focus:ring-[#9a7b4f]/14"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPw(v => !v)}
                            aria-label={showPw ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[7px] border-0 bg-transparent text-[#6b7280] hover:bg-[#f0eee8] hover:text-[#111824]"
                          >
                            {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </InteractiveField>

                        {needTotp && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="space-y-2"
                          >
                            <InteractiveField
                              id="login-totp"
                              label="Authenticator code (2FA)"
                              focused={focusedField === 'totp'}
                              valid={totp.length === 6}
                            >
                              <input
                                id="login-totp"
                                name="totp"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={6}
                                autoFocus
                                value={totp}
                                onFocus={() => setFocusedField('totp')}
                                onBlur={() => setFocusedField(f => (f === 'totp' ? null : f))}
                                onChange={e => setTotp(e.target.value.replace(/\D/g, ''))}
                                placeholder="000 000"
                                className="h-11 w-full rounded-[9px] border border-[#d4d1c9] bg-white px-4 text-center font-mono text-[17px] font-bold tracking-[0.42em] text-[#111824] outline-none no-focus-outline focus:border-[#121c2b] focus:ring-4 focus:ring-[#9a7b4f]/15"
                              />
                            </InteractiveField>
                            <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
                              {[0, 1, 2, 3, 4, 5].map(n => (
                                <span
                                  key={n}
                                  className={`h-1.5 w-6 rounded-full transition-colors ${
                                    totp.length > n ? 'bg-[#9a7b4f]' : 'bg-[#e4e1d8]'
                                  }`}
                                />
                              ))}
                            </div>
                          </motion.div>
                        )}

                        <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[12.5px] text-[#525b66]">
                          <input
                            type="checkbox"
                            checked={remember}
                            onChange={e => setRemember(e.target.checked)}
                            className="h-4 w-4 rounded accent-[#121c2b]"
                          />
                          <span>Remember my email on this device</span>
                        </label>

                        <CorporateActionButton
                          type="submit"
                          disabled={busy}
                          className="w-full"
                        >
                          {busy ? 'Signing in…' : 'Sign in'}
                        </CorporateActionButton>

                        {demo?.enabled && (
                          <CorporateActionButton
                            type="button"
                            variant="secondary"
                            disabled={demoBusy}
                            onClick={async () => {
                              setDemoBusy(true)
                              setError('')
                              try {
                                await signIn(demo.email, demo.password)
                              } catch (err: any) {
                                triggerError(err?.message || 'Demo sign-in unavailable.')
                                setDemoBusy(false)
                              }
                            }}
                            className="w-full min-h-[42px]"
                          >
                            {demoBusy ? 'Opening demo…' : 'Explore the demo workspace'}
                          </CorporateActionButton>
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
                      <div className="relative h-28 rounded-[12px] overflow-hidden border border-[#e2dfd7]">
                        <img
                          src={BRAND.hqReception}
                          alt="SWK Properties Reception Desk"
                          className="absolute inset-0 size-full object-cover"
                        />
                        <div
                          className="absolute inset-0"
                          style={{
                            background: 'linear-gradient(180deg, rgba(17,24,36,0.18) 0%, rgba(17,24,36,0.84) 100%)',
                          }}
                        />
                        <div className="relative z-10 h-full p-3.5 flex flex-col justify-end text-white">
                          <h2 className="m-0 font-display text-[19px] font-bold tracking-[-0.02em] !text-white">
                            Office QR Check-In &amp; HQ
                          </h2>
                          <p className="m-0 text-[11.5px] text-white/85">
                            Al Saqr Business Tower · 25th Floor Reception Desk
                          </p>
                        </div>
                      </div>

                      <Link
                        to="/reception-qr"
                        className="flex items-center gap-3.5 rounded-[12px] border border-[#dcd8ce] bg-[#faf9f6] p-4 text-[#111824] no-underline hover:border-[#9a7b4f] hover:bg-[#f7f3eb] transition"
                      >
                        <span className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-[#121c2b] text-[#c8a870]">
                          <QrCode size={21} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-bold">Open Reception QR Scanner</div>
                          <div className="text-[11.5px] text-[#525b66]">
                            Instant office attendance check-in &amp; live shift sync
                          </div>
                        </div>
                        <ArrowUpRight size={16} className="text-[#9a7b4f] shrink-0" />
                      </Link>

                      <div className="rounded-[12px] border border-[#e4e1d8] bg-white p-4 space-y-2.5 text-xs text-[#374151]">
                        <div className="flex items-start gap-2">
                          <MapPin size={14} className="text-[#9a7b4f] shrink-0 mt-0.5" />
                          <span>{SWK_COMPANY_ADDRESS}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Phone size={14} className="text-[#9a7b4f] shrink-0" />
                          <a
                            href={`tel:${SWK_COMPANY_PHONE.replace(/\s+/g, '')}`}
                            className="font-semibold text-[#111824] no-underline hover:underline"
                          >
                            {SWK_COMPANY_PHONE}
                          </a>
                        </div>
                        <div className="flex items-center gap-2">
                          <Mail size={14} className="text-[#9a7b4f] shrink-0" />
                          <a
                            href={`mailto:${SWK_COMPANY_EMAIL}`}
                            className="font-semibold text-[#111824] no-underline hover:underline"
                          >
                            {SWK_COMPANY_EMAIL}
                          </a>
                        </div>
                        <div className="pt-2 border-t border-[#ece9e1] flex items-center justify-between text-[11px] text-[#6b7280]">
                          <span>{SWK_COMPANY_HOURS}</span>
                          <a
                            href="https://www.swkpropertiesuae.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-[#7a5f39] no-underline hover:underline"
                          >
                            swkpropertiesuae.com ↗
                          </a>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Compliance Trust Strip */}
                <div className="pt-3 border-t border-[#ece9e1] flex items-center justify-between gap-2 text-[11px] text-[#525b66]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck size={13} className="text-[#166534] shrink-0" />
                    RERA ORN {SWK_RERA_ORN} · Audit-logged session
                  </span>
                  <span className="font-mono-num text-[10px] font-semibold text-[#6b7280]">
                    Web · iOS · Android
                  </span>
                </div>
              </SpotlightSurface>
            </motion.div>
          </section>
        </div>
      </div>
    </MotionConfig>
  )
}
