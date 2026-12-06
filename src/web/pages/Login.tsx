import React, { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  FileCheck2,
  KeyRound,
  Landmark,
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
import { LogoAmbientBackground } from '../components/os/LogoAmbientBackground'
import {
  AnimatedInput,
  BottomGradient,
  BoxReveal,
  TechOrbitDisplay,
  type OrbitIconSpec,
} from '../components/os/ModernAnimatedSignIn'

const ORBIT_ITEMS: OrbitIconSpec[] = [
  { id: 'rera', label: `RERA ORN ${SWK_RERA_ORN} Licensed`, icon: <ShieldCheck size={18} />, radius: 132, duration: 24, delay: 0 },
  { id: 'dld', label: 'Dubai DLD Trustee & Oqood', icon: <Building2 size={18} />, radius: 132, duration: 24, delay: 12 },
  { id: 'developers', label: 'Off-Plan & Secondary Projects', icon: <Sparkles size={18} />, radius: 205, duration: 34, delay: 4, reverse: true },
  { id: 'contracts', label: 'RERA Form A, B, F & Ejari', icon: <FileCheck2 size={18} />, radius: 205, duration: 34, delay: 15, reverse: true },
  { id: 'portal', label: 'Isolated Client Portal', icon: <Lock size={18} />, radius: 205, duration: 34, delay: 25, reverse: true },
  { id: 'mortgage', label: 'UAE Mortgage Advisory Desk', icon: <Landmark size={18} />, radius: 274, duration: 42, delay: 8 },
]

/**
 * SWK Properties OS — Sovereign DIFC Executive Sign-In (100% BETTERWAYOS Architecture).
 * Left: Glossy Institutional Emerald & Brushed Gold 21st.dev TechOrbitDisplay with SWK emblem medallion.
 * Right: Ultra-clean Warm Alabaster sign-in card with Work Email / Reception QR & HQ toggle,
 * 2FA TOTP support, and Demo Workspace quick launch.
 */
export function Login() {
  const { reload } = useMeta()
  const qc = useQueryClient()
  const nav = useNavigate()

  const [mode, setMode] = useState<'password' | 'qr'>('password')
  const [email, setEmail] = useState(() => localStorage.getItem('swk.remember') || '')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem('swk.remember')))
  const [needTotp, setNeedTotp] = useState(false)
  const [totp, setTotp] = useState('')
  const [busy, setBusy] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)
  const [error, setError] = useState('')
  const [demo, setDemo] = useState<{ enabled: boolean; email: string; password: string } | null>(null)

  useEffect(() => {
    void get<any>('/api/demo/status').then(setDemo).catch(() => {})
  }, [])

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
      <div className="relative min-h-[100dvh] grid lg:grid-cols-2 bg-[#f5f3ee] text-[#0b1320] overflow-x-hidden">
        {/* Left Half — 21st.dev ModernAnimatedSignIn Glossy Institutional Emerald Orbit Stage */}
        <section
          aria-label="SWK Properties Dubai brand stage"
          className="relative hidden lg:flex flex-col justify-between overflow-hidden text-white"
          style={{
            background:
              'linear-gradient(166deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.02) 32%, transparent 50%), radial-gradient(70% 70% at 88% 12%, rgba(215,177,88,0.24) 0%, transparent 58%), radial-gradient(65% 75% at 10% 92%, rgba(23,147,115,0.40) 0%, transparent 62%), linear-gradient(145deg, #042b21 0%, #074435 45%, #0c5f4b 78%, #053529 100%)',
          }}
        >
          <LogoAmbientBackground variant="login" enabled />

          {/* Top Animated Emerald → Gold Perimeter Hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[3px]"
            style={{
              background: 'linear-gradient(90deg, #0e6954 0%, #179373 28%, #d7b158 56%, #ecd9a2 72%, #0e6954 100%)',
              backgroundSize: '220% 100%',
              animation: 'bwWelcomeBeamSweep 12s ease-in-out infinite',
            }}
          />

          {/* Top Brand Mark */}
          <div className="relative z-20 flex items-center justify-between px-10 pt-8">
            <a href="https://www.swkpropertiesuae.com" target="_blank" rel="noopener noreferrer" className="no-underline">
              <img src={BRAND.logoWhite} alt={SWK_COMPANY_NAME} className="h-9 w-auto object-contain" />
            </a>
            <span className="rounded-full border border-[#d7b158]/40 bg-white/10 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#ecd9a2] backdrop-blur-md">
              Dubai · UAE
            </span>
          </div>

          {/* Center 21st.dev TechOrbitDisplay + Glossy Sculpted SWK Emblem Medallion */}
          <div className="relative z-10 flex-1 flex items-center justify-center min-h-[480px]">
            <TechOrbitDisplay
              iconsArray={ORBIT_ITEMS}
              centerContent={
                <div className="flex flex-col items-center gap-4">
                  <div
                    className="grid size-24 place-items-center rounded-[26px] border border-[#d7b158]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_24px_48px_-14px_rgba(0,0,0,0.65)]"
                    style={{
                      background:
                        'linear-gradient(160deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.03) 45%, transparent 52%), linear-gradient(145deg, #10765e 0%, #074435 55%, #04281f 100%)',
                    }}
                  >
                    <img
                      src={BRAND.iconDark}
                      alt="SWK Properties Emblem"
                      className="size-15 object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="font-display text-2xl font-bold tracking-[-0.03em] text-white">
                      SWK Properties <span className="font-editorial italic font-normal text-[#ecd9a2]">OS</span>
                    </div>
                    <p className="m-0 text-[12.5px] text-emerald-100/80 max-w-[270px]">
                      Institutional Dubai Real Estate Brokerage Operations
                    </p>
                  </div>
                </div>
              }
            />
          </div>

          {/* Minimal Institutional Footer */}
          <div className="relative z-20 flex items-center justify-between px-10 pb-8 text-[11px] text-emerald-100/75 border-t border-white/10 pt-5">
            <span>
              RERA ORN {SWK_RERA_ORN} · DET Licence #{SWK_TRADE_LICENSE}
            </span>
            <span className="text-[#ecd9a2] font-medium">Al Saqr Business Tower, SZR</span>
          </div>
        </section>

        {/* Right Half — Ultra-Clean, Uncluttered Warm Alabaster Sign-In Form */}
        <main className="relative flex flex-col justify-between bg-[#fbfaf7] px-6 py-8 sm:px-12 lg:px-16">
          {/* Top Header */}
          <div className="flex items-center justify-between lg:justify-end">
            <img src={BRAND.logoLight} alt={SWK_COMPANY_NAME} className="h-9 w-auto object-contain lg:hidden" />
            <Link
              to="/reception-qr"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0e6954]/25 bg-white px-3.5 py-1.5 text-[11.5px] font-semibold text-[#0a4a3e] hover:border-[#d7b158] hover:bg-[#edf7f4] transition no-underline"
            >
              <QrCode size={13} /> Reception QR <ArrowRight size={13} />
            </Link>
          </div>

          {/* Centered Minimal Form Container */}
          <div className="mx-auto w-full max-w-[400px] py-10 space-y-6">
            <div className="space-y-2">
              <BoxReveal delay={0.04}>
                <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.15em] text-[#8a6518]">
                  <span className="inline-block h-3 w-[2px] rounded-full bg-[#d7b158]" aria-hidden />
                  Staff Sign In · Dubai HQ
                </div>
              </BoxReveal>
              <BoxReveal delay={0.08} width="100%">
                <h1 className="m-0 font-display text-[32px] font-bold tracking-[-0.035em] text-[#07382f] leading-[1.1]">
                  Welcome{' '}
                  <span className="font-editorial italic font-normal text-[#0e6954]">back</span>
                </h1>
              </BoxReveal>
              <BoxReveal delay={0.12} width="100%">
                <p className="m-0 text-[13.5px] text-[#516075]">
                  Sign in with your SWK Properties work credentials to open the OS.
                </p>
              </BoxReveal>
            </div>

            {/* Clean Mode Switch (Work Email / Reception QR & HQ) */}
            <div className="grid grid-cols-2 rounded-xl border border-[#dedad0] bg-[#f1efe9] p-1 text-[12px] font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode('password')
                  setError('')
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 border-0 transition cursor-pointer ${
                  mode === 'password' ? 'bg-white text-[#07382f] shadow-sm' : 'bg-transparent text-[#516075] hover:text-[#07382f]'
                }`}
              >
                <KeyRound size={13} /> Work Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('qr')
                  setError('')
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 border-0 transition cursor-pointer ${
                  mode === 'qr' ? 'bg-white text-[#07382f] shadow-sm' : 'bg-transparent text-[#516075] hover:text-[#07382f]'
                }`}
              >
                <QrCode size={14} /> QR Check-In
              </button>
            </div>

            {mode === 'password' ? (
              <form onSubmit={onSubmit} className="space-y-4" noValidate>
                <AnimatedInput
                  id="email"
                  label="Work Email"
                  type="email"
                  value={email}
                  onChange={(v) => {
                    setEmail(v)
                    if (error) setError('')
                  }}
                  placeholder="you@swk.properties"
                  autoComplete="email"
                  required
                />
                <AnimatedInput
                  id="password"
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(v) => {
                    setPassword(v)
                    if (error) setError('')
                  }}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />

                {needTotp && (
                  <div className="space-y-1.5">
                    <label htmlFor="login-totp" className="block text-[12px] font-semibold text-[#273449]">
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
                      className="h-11 w-full rounded-xl border border-[#d6d1c6] bg-white px-4 text-center font-mono text-[17px] font-bold tracking-[0.4em] text-[#0b1320] outline-none focus:border-[#0e6954] focus:ring-2 focus:ring-[#0e6954]/20"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 text-[12px] text-[#516075]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                      className="size-4 rounded accent-[#074637]"
                    />
                    <span>Remember my email</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => nav('/accept-invite')}
                    className="bg-transparent border-0 p-0 text-[11.5px] font-semibold text-[#8a6518] hover:text-[#07382f] hover:underline cursor-pointer"
                  >
                    Accept invite / Reset
                  </button>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#f3c6c3] bg-[#fdf0ef] px-3.5 py-2.5 text-[12.5px] font-medium text-[#9b1f1c]"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="group/btn relative flex h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-[#d7b158]/45 text-[13.5px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.26),0_14px_28px_-12px_rgba(5,53,41,0.58)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, transparent 50%), linear-gradient(135deg, #053529 0%, #0a5543 55%, #0e6954 100%)',
                  }}
                >
                  <span>{busy ? 'Signing in…' : 'Sign in'}</span>
                  <ArrowRight size={15} aria-hidden="true" className="transition-transform group-hover/btn:translate-x-0.5" />
                  <BottomGradient />
                </button>
              </form>
            ) : (
              <div className="rounded-2xl border border-[#dedad0] bg-white p-4 shadow-sm space-y-3.5">
                <div className="relative h-28 rounded-xl overflow-hidden border border-[#e2dfd7]">
                  <img
                    src={BRAND.hqReception}
                    alt="SWK Properties Reception Desk"
                    className="absolute inset-0 size-full object-cover"
                  />
                  <div
                    className="absolute inset-0"
                    style={{ background: 'linear-gradient(180deg, rgba(4,44,34,0.20) 0%, rgba(4,44,34,0.88) 100%)' }}
                  />
                  <div className="relative z-10 h-full p-3.5 flex flex-col justify-end text-white">
                    <div className="font-display text-[17px] font-bold leading-tight">Office QR Check-In &amp; HQ</div>
                    <div className="text-[11px] text-[#ecd9a2]">Al Saqr Business Tower · 25th Floor Reception</div>
                  </div>
                </div>

                <Link
                  to="/reception-qr"
                  className="flex items-center gap-3 rounded-xl border border-[#0e6954]/30 bg-[#edf7f4] p-3.5 text-[#07382f] no-underline hover:bg-[#dfeee9] transition"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#042c22] text-[#ecd9a2]">
                    <QrCode size={19} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold">Open Reception QR Scanner</div>
                    <div className="text-[11px] text-[#39574f]">Instant office attendance &amp; live shift sync</div>
                  </div>
                  <ArrowUpRight size={15} className="text-[#0e6954] shrink-0" />
                </Link>

                <div className="space-y-2 text-[11.5px] text-[#374151] pt-1">
                  <div className="flex items-start gap-2">
                    <MapPin size={13} className="text-[#8a6518] shrink-0 mt-0.5" />
                    <span>{SWK_COMPANY_ADDRESS}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone size={13} className="text-[#8a6518] shrink-0" />
                    <a href={`tel:${SWK_COMPANY_PHONE.replace(/\s+/g, '')}`} className="font-semibold text-[#0b1320] no-underline hover:underline">
                      {SWK_COMPANY_PHONE}
                    </a>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail size={13} className="text-[#8a6518] shrink-0" />
                    <a href={`mailto:${SWK_COMPANY_EMAIL}`} className="font-semibold text-[#0b1320] no-underline hover:underline">
                      {SWK_COMPANY_EMAIL}
                    </a>
                  </div>
                  <div className="text-[10.5px] text-[#64748b] pt-1 border-t border-[#ece9e1]">{SWK_COMPANY_HOURS}</div>
                </div>
              </div>
            )}

            {/* Demo Workspace Launcher (when DEMO_ENABLED=true) */}
            {demo?.enabled && (
              <div className="pt-3 border-t border-[#e5e1d8]">
                <div className="rounded-2xl border border-[#d7b158]/45 bg-white p-3.5 shadow-xs space-y-2">
                  <div>
                    <div className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[#8a6518]">
                      Interactive Demo Workspace
                    </div>
                    <div className="text-[11.5px] text-[#516075]">
                      Explore SWK Properties OS with live Dubai real estate workflows safely in demo mode.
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
                    className="w-full rounded-xl border border-[#0e6954]/30 bg-[#edf7f4] hover:bg-[#dfeee9] text-[#07382f] py-2 px-3 text-[12px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <span>{demoBusy ? 'Opening demo…' : 'Explore the demo workspace'}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Minimal Clean Footer */}
          <footer className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748b] border-t border-[#e5e1d8] pt-4">
            <span>
              © {new Date().getFullYear()} {SWK_COMPANY_NAME} · RERA ORN {SWK_RERA_ORN}
            </span>
            <a
              href="https://www.swkpropertiesuae.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#0e6954] hover:underline no-underline"
            >
              swkpropertiesuae.com →
            </a>
          </footer>
        </main>
      </div>
    </MotionConfig>
  )
}
