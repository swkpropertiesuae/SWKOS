import { useEffect, useState, type FormEvent, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, MotionConfig, motion, useMotionTemplate, useMotionValue } from 'motion/react'
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Phone,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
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
import { BRAND } from '@/lib/brand'
import { SwkLogo } from '../components/SwkBrand'
import { Animated3dAppIcon } from '../components/Animated3dAppIcon'
import { BottomGradient } from '../components/os/ModernAnimatedSignIn'
import { QrDeskSignIn } from '../components/QrDeskSignIn'

interface ArchitecturalPlate {
  id: string
  index: string
  title: string
  location: string
  caption: string
  image: string
  focal: string
}

const ARCHITECTURAL_PLATES: readonly ArchitecturalPlate[] = [
  {
    id: 'szr-suite',
    index: '01',
    title: 'SZR Executive Suite',
    location: '25th Floor · Al Saqr Business Tower',
    caption: 'Overlooking the Museum of the Future & Emirates Towers corridor',
    image: BRAND.hqSuite,
    focal: 'object-center',
  },
  {
    id: 'boardroom',
    index: '02',
    title: 'Al Saqr Boardroom',
    location: 'Advisory & DLD Closings Desk',
    caption: 'Direct Downtown Dubai & Burj Khalifa institutional mandate desk',
    image: BRAND.hqBoardroom,
    focal: 'object-center',
  },
  {
    id: 'skyline',
    index: '03',
    title: 'Downtown Twilight',
    location: 'Dubai Real Estate Corridor',
    caption: 'Off-Plan Launches · Secondary Brokerage · Leasing & Asset Management',
    image: BRAND.dubaiSkyline,
    focal: 'object-center',
  },
] as const

const SPRING_EASE = [0.22, 1, 0.36, 1] as const

function formatDubaiClock(): string {
  const now = new Date()
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now)
}

/**
 * SWK Properties OS — Bespoke Corporate Architectural Sign-In.
 * Crafted in SWK's official logo palette (#061428 Midnight Navy · #144272 Sapphire Steel · #5E9ED2 Glacial Chrome)
 * with Framer Motion layoutId spring transitions, Figma architectural registration grid,
 * interactive 21st.dev mouse-tracking glass spotlight, conic border-beam telemetry bento,
 * and live Al Saqr Business Tower Dubai HQ photography showcase.
 */
export function Login() {
  const { reload } = useMeta()
  const qc = useQueryClient()
  const nav = useNavigate()
  const location = useLocation()
  const fromPath = typeof (location.state as any)?.from === 'string' ? String((location.state as any).from) : ''
  const postLoginDest =
    fromPath.startsWith('/inside')
      ? fromPath
      : typeof window !== 'undefined' &&
          (window.location.hostname.toLowerCase().startsWith('inside.') ||
            (window as any).__SWK_CONFIG__?.APP_MODE === 'inside' ||
            (window as any).__SWK_CONFIG__?.START_ROUTE === '/inside')
        ? '/inside'
        : '/home'

  const [mode, setMode] = useState<'password' | 'qr'>('password')
  const [plateIdx, setPlateIdx] = useState(0)
  const [dubaiTime, setDubaiTime] = useState(() => formatDubaiClock())
  const [email, setEmail] = useState(() => localStorage.getItem('swk.remember') || '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem('swk.remember')))
  const [needTotp, setNeedTotp] = useState(false)
  const [totp, setTotp] = useState('')
  const [busy, setBusy] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)
  const [error, setError] = useState('')
  const [demo, setDemo] = useState<{ enabled: boolean; email: string; password: string } | null>(null)

  // 21st.dev GPU-only mouse spotlight for architectural stage & executive vault card
  const stageX = useMotionValue(360)
  const stageY = useMotionValue(260)
  const stageSpotlight = useMotionTemplate`radial-gradient(600px circle at ${stageX}px ${stageY}px, rgba(94, 158, 210, 0.22), rgba(20, 66, 114, 0.08) 42%, transparent 72%)`

  const vaultX = useMotionValue(220)
  const vaultY = useMotionValue(120)
  const vaultGlow = useMotionTemplate`radial-gradient(360px circle at ${vaultX}px ${vaultY}px, rgba(94, 158, 210, 0.14), transparent 70%)`

  const onStageMouseMove = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    stageX.set(e.clientX - r.left)
    stageY.set(e.clientY - r.top)
  }

  const onVaultMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    vaultX.set(e.clientX - r.left)
    vaultY.set(e.clientY - r.top)
  }

  useEffect(() => {
    void get<any>('/api/demo/status').then(setDemo).catch(() => {})
  }, [])

  useEffect(() => {
    const clock = window.setInterval(() => setDubaiTime(formatDubaiClock()), 1000)
    return () => window.clearInterval(clock)
  }, [])

  useEffect(() => {
    const rotator = window.setInterval(() => {
      setPlateIdx((i) => (i + 1) % ARCHITECTURAL_PLATES.length)
    }, 9000)
    return () => window.clearInterval(rotator)
  }, [])

  const activePlate = ARCHITECTURAL_PLATES[plateIdx] ?? ARCHITECTURAL_PLATES[0]!
  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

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
    nav(postLoginDest, { replace: true })
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const trimmed = email.trim()
    if (!trimmed || !password) {
      setError('Please enter your work email and password.')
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
      <div className="relative min-h-[100dvh] grid lg:grid-cols-[minmax(0,1.22fr)_minmax(440px,0.88fr)] bg-[#eef2f7] text-[#061428] overflow-x-hidden">
        {/* =====================================================================
            LEFT 58% — AL SAQR ARCHITECTURAL COMMAND CANVAS
            Real SWK Dubai HQ photography + Figma Blueprint Grid + 21st.dev Spotlight & Border-Beam
            ===================================================================== */}
        <section
          aria-label="SWK Properties Dubai architectural stage"
          onMouseMove={onStageMouseMove}
          className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#040e1e] text-white select-none"
        >
          {/* Cross-fading Real SWK Properties HQ Photography Layer */}
          <AnimatePresence mode="sync">
            <motion.img
              key={activePlate.id}
              src={activePlate.image}
              alt={activePlate.title}
              initial={{ opacity: 0, scale: 1.05 }}
              animate={{ opacity: 0.58, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.05, ease: SPRING_EASE }}
              className={`pointer-events-none absolute inset-0 size-full object-cover ${activePlate.focal}`}
            />
          </AnimatePresence>

          {/* Corporate Midnight Navy → Institutional Sapphire Editorial Scrim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(122deg, rgba(4, 14, 30, 0.90) 0%, rgba(7, 25, 52, 0.70) 50%, rgba(16, 52, 96, 0.34) 100%), linear-gradient(180deg, rgba(4, 14, 30, 0.62) 0%, transparent 26%, rgba(4, 14, 30, 0.88) 100%)',
            }}
          />

          {/* Figma Architectural Precision Grid + Subtle Coordinate Crosshairs */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-65"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(158, 197, 230, 0.065) 1px, transparent 1px), linear-gradient(to bottom, rgba(158, 197, 230, 0.065) 1px, transparent 1px)',
              backgroundSize: '56px 56px',
            }}
          />

          {/* 21st.dev Mouse-Tracking Glacial Chrome Spotlight */}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ background: stageSpotlight }}
          />

          {/* Top Animated SWK Sapphire → Chrome Perimeter Hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[3px]"
            style={{
              background: 'linear-gradient(90deg, #061428 0%, #144272 26%, #5e9ed2 54%, #dcebfb 72%, #144272 100%)',
              backgroundSize: '220% 100%',
              animation: 'bwWelcomeBeamSweep 11s ease-in-out infinite',
            }}
          />

          {/* Subtle Figma Registration Corner Marks */}
          <span aria-hidden="true" className="pointer-events-none absolute left-6 top-6 z-20 text-[11px] font-mono text-[#5e9ed2]/55">+</span>
          <span aria-hidden="true" className="pointer-events-none absolute right-6 top-6 z-20 text-[11px] font-mono text-[#5e9ed2]/55">+</span>
          <span aria-hidden="true" className="pointer-events-none absolute left-6 bottom-6 z-20 text-[11px] font-mono text-[#5e9ed2]/55">+</span>
          <span aria-hidden="true" className="pointer-events-none absolute right-6 bottom-6 z-20 text-[11px] font-mono text-[#5e9ed2]/55">+</span>

          {/* Top Brand Bar: Official SWK Dark Lockup + Live Dubai GST Telemetry Pill */}
          <header className="relative z-20 flex items-center justify-between gap-4 px-12 pt-9">
            <a
              href="https://www.swkpropertiesuae.com"
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex items-center gap-3 no-underline"
            >
              <SwkLogo
                tone="dark"
                variant="master"
                label={SWK_COMPANY_NAME}
                className="h-16 xl:h-[76px] w-auto drop-shadow-[0_6px_22px_rgba(0,0,0,0.45)] transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </a>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#5e9ed2]/35 bg-[#061428]/72 px-3.5 py-1.5 text-[11px] font-mono font-semibold text-[#dcebfb] backdrop-blur-md shadow-[inset_0_1px_0_rgba(184,216,244,0.18)]">
                <span className="size-1.5 rounded-full bg-[#10b981] shadow-[0_0_8px_#10b981]" aria-hidden="true" />
                <span>DUBAI · {dubaiTime} GST</span>
              </span>
              <span className="hidden xl:inline-flex items-center rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#b8d8f4] backdrop-blur-md">
                RERA ORN {SWK_RERA_ORN}
              </span>
            </div>
          </header>

          {/* Center Editorial Architectural Composition */}
          <div className="relative z-20 my-auto px-12 py-8 space-y-7 max-w-[740px]">
            {/* Staggered Framer Typographic Reveal */}
            <div className="space-y-4">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: SPRING_EASE }}
                className="inline-flex items-center gap-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#9ec5e6]"
              >
                <span className="inline-block h-px w-8 bg-gradient-to-r from-[#5e9ed2] to-[#dcebfb]" aria-hidden="true" />
                <span>SWK Properties Institutional OS</span>
              </motion.div>

              <motion.h2
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.07, ease: SPRING_EASE }}
                className="m-0 font-display text-[38px] xl:text-[46px] font-semibold tracking-[-0.036em] leading-[1.06] text-white"
              >
                Dubai Real Estate,{' '}
                <span className="block mt-1">
                  engineered for{' '}
                  <span className="font-editorial italic font-normal bg-gradient-to-r from-[#dcebfb] via-[#9ec5e6] to-[#5e9ed2] bg-clip-text text-transparent">
                    institutional command.
                  </span>
                </span>
              </motion.h2>

              <motion.p
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.14, ease: SPRING_EASE }}
                className="m-0 max-w-[540px] text-[14.5px] leading-[1.6] text-slate-200/82"
              >
                One unified brokerage command platform across Off-Plan Launches, Secondary Sales,
                Leasing Mandates, DLD Trustee Transfers, RERA Form A/B/F &amp; Executive Governance.
              </motion.p>
            </div>

            {/* 21st.dev Frosted Glass Institutional Telemetry Bento (with Border-Beam Hero Tile) */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.22, ease: SPRING_EASE }}
              className="grid grid-cols-3 gap-3"
            >
              {/* Tile 1: Conic Chrome Border-Beam */}
              <div className="swk-border-beam rounded-[18px] p-[1px] shadow-[0_18px_40px_-20px_rgba(0,0,0,0.75)]">
                <div className="swk-border-beam-inner h-full rounded-[17px] bg-[#061428]/90 backdrop-blur-xl px-4 py-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[#9ec5e6]">
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Regulated</span>
                    <ShieldCheck size={14} className="text-[#5e9ed2]" />
                  </div>
                  <div className="font-display font-mono-num text-[17px] font-bold text-white tracking-[-0.02em]">
                    ORN {SWK_RERA_ORN}
                  </div>
                  <div className="text-[11px] text-slate-300/75 leading-snug">
                    DET Licence #{SWK_TRADE_LICENSE}
                  </div>
                </div>
              </div>

              {/* Tile 2: Brokerage Desks */}
              <div className="rounded-[18px] border border-[#5e9ed2]/28 bg-[#061428]/72 backdrop-blur-xl px-4 py-3.5 space-y-1.5 shadow-[inset_0_1px_0_rgba(184,216,244,0.16)]">
                <div className="flex items-center justify-between text-[#9ec5e6]">
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Deal Desk</span>
                  <Building2 size={14} className="text-[#5e9ed2]" />
                </div>
                <div className="font-display text-[17px] font-bold text-white tracking-[-0.02em]">
                  12-Stage Board
                </div>
                <div className="text-[11px] text-slate-300/75 leading-snug">
                  Off-Plan · Secondary · Lease
                </div>
              </div>

              {/* Tile 3: Zero-Leak Security */}
              <div className="rounded-[18px] border border-[#5e9ed2]/28 bg-[#061428]/72 backdrop-blur-xl px-4 py-3.5 space-y-1.5 shadow-[inset_0_1px_0_rgba(184,216,244,0.16)]">
                <div className="flex items-center justify-between text-[#9ec5e6]">
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Governance</span>
                  <Lock size={14} className="text-[#5e9ed2]" />
                </div>
                <div className="font-display text-[17px] font-bold text-white tracking-[-0.02em]">
                  Zero-Leak RBAC
                </div>
                <div className="text-[11px] text-slate-300/75 leading-snug">
                  Role-isolated vaults &amp; audit log
                </div>
              </div>
            </motion.div>

            {/* Interactive Architectural Plate Selector (Framer layoutId Chrome Rail) */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.30, ease: SPRING_EASE }}
              className="rounded-[18px] border border-white/12 bg-[#040e1e]/68 backdrop-blur-xl p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#dcebfb]">{activePlate.location}</span>
                <span className="text-slate-300/75 truncate">{activePlate.caption}</span>
              </div>
              <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="SWK Properties Dubai HQ views">
                {ARCHITECTURAL_PLATES.map((plate, i) => {
                  const isActive = i === plateIdx
                  return (
                    <button
                      key={plate.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setPlateIdx(i)}
                      className={`relative text-left rounded-xl px-3 py-2 border transition cursor-pointer ${
                        isActive
                          ? 'border-[#5e9ed2]/55 bg-[#144272]/45 text-white'
                          : 'border-white/10 bg-white/[0.03] text-slate-300/80 hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-bold text-[#9ec5e6]">{plate.index}</span>
                        {isActive && <span className="size-1.5 rounded-full bg-[#9ec5e6]" aria-hidden="true" />}
                      </div>
                      <div className="mt-0.5 text-[11.5px] font-bold truncate">{plate.title}</div>
                      {isActive && (
                        <motion.span
                          layoutId="swk-plate-rail"
                          transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                          className="pointer-events-none absolute inset-x-2.5 -bottom-[1px] h-[2px] rounded-full bg-gradient-to-r from-[#5e9ed2] via-[#dcebfb] to-[#5e9ed2]"
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            </motion.div>
          </div>

          {/* Bottom Institutional Specification Bar */}
          <footer className="relative z-20 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 px-12 py-5 text-[11px] text-slate-300/85 bg-[#040e1e]/55 backdrop-blur-md">
            <div className="flex items-center gap-4">
              <SwkLogo
                tone="dark"
                variant="nav"
                label={SWK_COMPANY_NAME}
                className="h-10 w-auto shrink-0"
              />
              <span className="h-6 w-[1px] bg-white/15 hidden xl:inline-block" aria-hidden="true" />
              <div className="flex items-center gap-2">
                <MapPin size={13} className="text-[#5AC3FD] shrink-0" />
                <span className="font-medium text-slate-200">Al Saqr Business Tower, 25th Floor · Sheikh Zayed Road, Dubai</span>
              </div>
            </div>
            <div className="flex items-center gap-4 font-mono text-[10.5px] text-[#9ec5e6]/85">
              <span>25°12&apos;48&quot;N · 55°16&apos;54&quot;E</span>
              <a
                href="https://www.swkpropertiesuae.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-sans font-semibold text-[#dcebfb] hover:text-white no-underline transition"
              >
                swkpropertiesuae.com <ArrowUpRight size={12} />
              </a>
            </div>
          </footer>
        </section>

        {/* =====================================================================
            RIGHT 42% — PRECISION EXECUTIVE ACCESS VAULT
            Crisp Architectural Slate + Elevated Pure-White Vault Card + Spring Tabs
            ===================================================================== */}
        <main
          className="relative flex flex-col justify-between bg-[#f2f6fb] px-5 py-6 sm:px-10 lg:px-12 xl:px-14"
          style={{
            backgroundImage: 'radial-gradient(rgba(20, 66, 114, 0.085) 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        >
          {/* Mobile-Only Compact Corporate Midnight-Navy Brand Strip */}
          <div className="lg:hidden -mx-5 -mt-6 mb-5 relative overflow-hidden bg-[#061428] px-5 py-4 text-white border-b border-[#5e9ed2]/35">
            <img
              src={BRAND.hqSuite}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full object-cover opacity-25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#061428]/95 via-[#0b2447]/88 to-[#144272]/80"
            />
            <div className="relative z-10 flex items-center justify-between gap-3">
              <SwkLogo tone="dark" variant="nav" label={SWK_COMPANY_NAME} className="h-12 sm:h-14 w-auto" />
              <span className="rounded-full border border-[#5e9ed2]/45 bg-white/10 px-2.5 py-1 font-mono text-[10px] font-bold text-[#dcebfb] backdrop-blur-md">
                ORN {SWK_RERA_ORN}
              </span>
            </div>
          </div>

          {/* Top Utility Bar */}
          <div className="flex items-center justify-between lg:justify-end gap-2">
            <span className="inline-flex lg:hidden items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#50647e]">
              <span className="size-1.5 rounded-full bg-[#10b981]" aria-hidden="true" />
              DUBAI · {dubaiTime} GST
            </span>
            <Link
              to="/reception-qr"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#c3d4e8] bg-white px-3.5 py-1.5 text-[11.5px] font-bold text-[#0a2444] shadow-[0_2px_8px_-4px_rgba(6,20,40,0.16)] hover:border-[#144272] hover:bg-[#eaf2fa] transition no-underline"
            >
              <QrCode size={13} className="text-[#144272]" />
              <span>HQ Kiosk Display</span>
              <ArrowRight size={13} className="text-[#5e9ed2]" />
            </Link>
          </div>

          {/* Centered Executive Access Vault Card */}
          <div className="mx-auto w-full max-w-[436px] my-auto py-6">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, ease: SPRING_EASE }}
              onMouseMove={onVaultMouseMove}
              className="relative overflow-hidden rounded-[24px] border border-[#d2dfee] bg-white p-6 sm:p-8 shadow-[0_28px_64px_-28px_rgba(6,20,40,0.22),0_1px_3px_rgba(6,20,40,0.06)]"
            >
              {/* Top Metallic SWK Sapphire-to-Chrome Hairline */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                style={{
                  background: 'linear-gradient(90deg, #0B1E2E 0%, #215879 35%, #549ECB 70%, #98A2AB 100%)',
                }}
              />

              {/* Subtle 21st.dev Mouse-Tracking Card Sheen */}
              <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-70"
                style={{ background: vaultGlow }}
              />

              <div className="relative z-10 space-y-6">
                {/* Vault Card Header + Official SWK 3D Architectural Emblem */}
                <div className="flex items-start gap-3.5">
                  <Animated3dAppIcon size={66} priority alt="SWK Properties Emblem" />

                  <div className="min-w-0 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#144272]">
                      <span className="inline-block h-2.5 w-[2px] rounded-full bg-[#5e9ed2]" aria-hidden="true" />
                      <span>Staff Access · Dubai HQ</span>
                    </div>
                    <h1 className="m-0 font-display text-[26px] sm:text-[28px] font-bold tracking-[-0.032em] leading-[1.1] text-[#061428]">
                      Sign in to{' '}
                      <span className="font-editorial italic font-normal text-[#144272]">SWK OS</span>
                    </h1>
                    <p className="m-0 text-[12.5px] text-[#50647e] leading-snug">
                      Use your corporate SWK Properties credentials to launch your workspace.
                    </p>
                  </div>
                </div>

                {/* Framer Spring-Animated Mode Switch */}
                <div
                  role="tablist"
                  aria-label="Sign-in method"
                  className="relative grid grid-cols-2 rounded-[14px] border border-[#d6e0ec] bg-[#eef3f9] p-1 text-[12px] font-bold"
                >
                  {(
                    [
                      { id: 'password', label: 'Work Email', icon: KeyRound },
                      { id: 'qr', label: 'Reception QR & HQ', icon: QrCode },
                    ] as const
                  ).map((tab) => {
                    const active = mode === tab.id
                    const Icon = tab.icon
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setMode(tab.id)
                          setError('')
                        }}
                        className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-[10px] py-2 border-0 bg-transparent transition-colors cursor-pointer ${
                          active ? 'text-[#061428]' : 'text-[#50647e] hover:text-[#061428]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="swk-auth-tab"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 -z-10 rounded-[10px] bg-white shadow-[0_2px_8px_-2px_rgba(6,20,40,0.14),0_0_0_1px_rgba(20,66,114,0.08)]"
                          />
                        )}
                        <Icon size={13} className={active ? 'text-[#144272]' : 'text-[#64748b]'} aria-hidden="true" />
                        <span>{tab.label}</span>
                      </button>
                    )
                  })}
                </div>

                <AnimatePresence mode="wait">
                  {mode === 'password' ? (
                    <motion.form
                      key="password-form"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: SPRING_EASE }}
                      onSubmit={onSubmit}
                      className="space-y-4"
                      noValidate
                    >
                      {/* Work Email Field */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label htmlFor="email" className="block text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#1e2f47]">
                            Work Email
                          </label>
                          {emailLooksValid && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#059669]">
                              <Check size={11} /> Verified format
                            </span>
                          )}
                        </div>
                        <div className="relative group">
                          <Mail
                            size={15}
                            aria-hidden="true"
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748b] transition-colors group-focus-within:text-[#144272]"
                          />
                          <input
                            id="email"
                            name="email"
                            type="email"
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value)
                              if (error) setError('')
                            }}
                            placeholder="name@swk.properties"
                            autoComplete="email"
                            required
                            className="h-11 w-full rounded-xl border border-[#c6d4e4] bg-[#fbfdff] pl-10 pr-3.5 text-[13.5px] font-medium text-[#061428] placeholder:text-[#8296ae] shadow-[inset_0_1px_2px_rgba(6,20,40,0.04)] transition focus:border-[#144272] focus:bg-white focus:ring-4 focus:ring-[#144272]/12 outline-none"
                          />
                        </div>
                      </div>

                      {/* Password Field */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label htmlFor="password" className="block text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#1e2f47]">
                            Password
                          </label>
                          {capsLock && (
                            <span className="rounded-full bg-amber-50 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Caps Lock ON
                            </span>
                          )}
                        </div>
                        <div className="relative group">
                          <Lock
                            size={15}
                            aria-hidden="true"
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748b] transition-colors group-focus-within:text-[#144272]"
                          />
                          <input
                            id="password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value)
                              if (error) setError('')
                            }}
                            onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                            placeholder="Enter your password"
                            autoComplete="current-password"
                            required
                            className="h-11 w-full rounded-xl border border-[#c6d4e4] bg-[#fbfdff] pl-10 pr-11 text-[13.5px] font-medium text-[#061428] placeholder:text-[#8296ae] shadow-[inset_0_1px_2px_rgba(6,20,40,0.04)] transition focus:border-[#144272] focus:bg-white focus:ring-4 focus:ring-[#144272]/12 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-3 top-1/2 -translate-y-1/2 grid size-7 place-items-center rounded-lg text-[#50647e] hover:bg-[#eaf2fa] hover:text-[#144272] transition cursor-pointer border-0 bg-transparent"
                          >
                            {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>

                      {/* 2FA Authenticator Code */}
                      {needTotp && (
                        <div className="space-y-1.5 rounded-xl border border-[#bfd7ee] bg-[#eef5fc] p-3">
                          <label htmlFor="login-totp" className="block text-[11.5px] font-bold uppercase tracking-[0.06em] text-[#0a2444]">
                            Authenticator Code (2FA)
                          </label>
                          <input
                            id="login-totp"
                            name="totp"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            autoFocus
                            value={totp}
                            onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
                            placeholder="000000"
                            className="h-11 w-full rounded-xl border border-[#bdd4ec] bg-white px-4 text-center font-mono text-[18px] font-bold tracking-[0.42em] text-[#061428] outline-none focus:border-[#144272] focus:ring-4 focus:ring-[#144272]/15"
                          />
                        </div>
                      )}

                      {/* Remember & Accept Invite */}
                      <div className="flex items-center justify-between gap-2 text-[12px] text-[#50647e]">
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={remember}
                            onChange={(e) => setRemember(e.target.checked)}
                            className="size-4 rounded accent-[#144272]"
                          />
                          <span>Remember my email</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => nav('/accept-invite')}
                          className="bg-transparent border-0 p-0 text-[11.5px] font-bold text-[#144272] hover:text-[#061428] hover:underline cursor-pointer"
                        >
                          Accept invite / Reset
                        </button>
                      </div>

                      {/* Inline Error Alert */}
                      {error && (
                        <div
                          role="alert"
                          className="rounded-xl border border-[#f3c6c3] bg-[#fdf0ef] px-3.5 py-2.5 text-[12.5px] font-semibold text-[#9b1f1c]"
                        >
                          {error}
                        </div>
                      )}

                      {/* Signature Metallic SWK Navy-Sapphire CTA Button (Exact accessible label: "Sign in") */}
                      <button
                        type="submit"
                        disabled={busy}
                        className="group/btn relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-[#5e9ed2]/55 text-[13.5px] font-bold tracking-[-0.01em] text-white shadow-[inset_0_1px_0_rgba(184,216,244,0.34),0_16px_32px_-14px_rgba(6,20,40,0.65)] transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                        style={{
                          background:
                            'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, transparent 52%), linear-gradient(135deg, #061428 0%, #0d2d57 52%, #144272 100%)',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 to-transparent opacity-0 group-hover/btn:opacity-100"
                          style={{ animation: 'swkChromeSweep 2.6s ease-in-out infinite' }}
                        />
                        <span>{busy ? 'Signing in…' : 'Sign in'}</span>
                        <ArrowRight size={15} aria-hidden="true" className="transition-transform group-hover/btn:translate-x-0.5" />
                        <BottomGradient />
                      </button>
                    </motion.form>
                  ) : (
                    <motion.div
                      key="qr-panel"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22, ease: SPRING_EASE }}
                      className="space-y-3.5"
                    >
                      <div className="relative h-32 rounded-2xl overflow-hidden border border-[#bfd7ee]">
                        <img
                          src={BRAND.hqReception}
                          alt="SWK Properties Al Saqr Reception Desk"
                          className="absolute inset-0 size-full object-cover"
                        />
                        <div
                          className="absolute inset-0"
                          style={{
                            background: 'linear-gradient(180deg, rgba(6,20,40,0.22) 0%, rgba(6,20,40,0.88) 100%)',
                          }}
                        />
                        <div className="bw-qr-scan-beam" aria-hidden="true" />
                        <div className="relative z-10 h-full p-3.5 flex flex-col justify-end text-white">
                          <div className="font-display text-[16px] font-bold leading-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]" style={{ color: '#ffffff' }}>
                            Office QR Check-In &amp; HQ
                          </div>
                          <div className="text-[11px] text-[#dcebfb] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" style={{ color: '#dcebfb' }}>
                            Al Saqr Business Tower · 25th Floor Reception
                          </div>
                        </div>
                      </div>

                      <Link
                        to="/reception-qr"
                        className="flex items-center gap-3 rounded-2xl border border-[#144272]/25 bg-[#eaf2fa] p-3.5 text-[#061428] no-underline hover:bg-[#dceafb] transition"
                      >
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#061428] text-[#b8d8f4] border border-[#5e9ed2]/40">
                          <QrCode size={18} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold">Open Reception QR Scanner</div>
                          <div className="text-[11px] text-[#395575]">Instant office attendance &amp; live shift sync</div>
                        </div>
                        <ArrowUpRight size={15} className="text-[#144272] shrink-0" />
                      </Link>

                      {!isNativeMobile() && (
                        <QrDeskSignIn
                          onSignedIn={async () => {
                            clearFastQueryCache(qc)
                            await reload()
                            nav(postLoginDest, { replace: true })
                          }}
                        />
                      )}

                      <div className="space-y-2 rounded-2xl border border-[#d6e0ec] bg-[#f7f9fc] p-3.5 text-[11.5px] text-[#1e2f47]">
                        <div className="flex items-start gap-2">
                          <MapPin size={13} className="text-[#144272] shrink-0 mt-0.5" />
                          <span>{SWK_COMPANY_ADDRESS}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Phone size={13} className="text-[#144272] shrink-0" />
                          <a href={`tel:${SWK_COMPANY_PHONE.replace(/\s+/g, '')}`} className="font-bold text-[#061428] no-underline hover:underline">
                            {SWK_COMPANY_PHONE}
                          </a>
                        </div>
                        <div className="flex items-center gap-2">
                          <Mail size={13} className="text-[#144272] shrink-0" />
                          <a href={`mailto:${SWK_COMPANY_EMAIL}`} className="font-bold text-[#061428] no-underline hover:underline">
                            {SWK_COMPANY_EMAIL}
                          </a>
                        </div>
                        <div className="text-[10.5px] text-[#50647e] pt-1.5 border-t border-[#d6e0ec]">{SWK_COMPANY_HOURS}</div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Demo Workspace Launcher (when DEMO_ENABLED=true) */}
                {demo?.enabled && (
                  <div className="pt-4 border-t border-[#e2eaf3]">
                    <div className="rounded-2xl border border-[#bfd7ee] bg-[#f5f9fe] p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#144272]">
                            <Sparkles size={11} className="text-[#5e9ed2]" />
                            Interactive Demo Sandbox
                          </div>
                          <div className="text-[11.5px] text-[#50647e] mt-0.5">
                            Explore SWK Properties OS safely with sample Dubai brokerage workflows.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={demoBusy || busy}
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
                        className="w-full rounded-xl border border-[#144272]/28 bg-white hover:bg-[#eaf2fa] text-[#061428] py-2 px-3 text-[12px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
                      >
                        <span>{demoBusy ? 'Opening demo…' : 'Explore the demo workspace'}</span>
                        <ArrowRight size={13} aria-hidden="true" className="text-[#144272]" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Security Assurance Strip inside Vault Card */}
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#e7eef6] text-[10.5px] text-[#64748b]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <ShieldCheck size={12} className="text-[#144272]" />
                    Audit-logged RBAC session
                  </span>
                  <span className="font-mono font-semibold text-[#50647e]">TLS 1.3 · UAE</span>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Corporate Footer with Master Vector Logo */}
          <footer className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#50647e] border-t border-[#d6e0ec] pt-4">
            <div className="flex items-center gap-3">
              <SwkLogo
                tone="light"
                variant="nav"
                label={SWK_COMPANY_NAME}
                className="h-11 w-auto shrink-0"
              />
              <span className="h-6 w-[1px] bg-[#d6e0ec]" aria-hidden="true" />
              <span>
                © {new Date().getFullYear()} {SWK_COMPANY_NAME} · RERA ORN {SWK_RERA_ORN}
              </span>
            </div>
            <a
              href="https://www.swkpropertiesuae.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#1074CA] hover:text-[#0B2545] hover:underline no-underline"
            >
              swkpropertiesuae.com →
            </a>
          </footer>
        </main>
      </div>
    </MotionConfig>
  )
}
