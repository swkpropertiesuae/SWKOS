import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Eye, EyeOff, Lock, Mail, MapPin, QrCode, ShieldCheck } from 'lucide-react'
import { SWK_TEAM_PROFILES } from '@shared/swk-team-profiles'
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
import { BracketButton, LiveStatusDot, SectionEyebrow } from '../components/ui/SwissPrimitives'
import { BRAND } from '@/lib/brand'

const WEBSITE_TEAM = SWK_TEAM_PROFILES.filter(m => m.onWebsite && m.photo)

/**
 * SWK Properties OS Institutional Corporate Sign-In.
 * Clean enterprise workspace aesthetic: Deep Navy Ink (#0A192F), Architectural Cerulean (#2C74B3),
 * crisp hairline cards, Switzer typography, and RERA ORN 51517 / DET Licence 1511391 credentials.
 */
export function Login() {
  const { reload } = useMeta()
  const qc = useQueryClient()
  const nav = useNavigate()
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

  useEffect(() => { void get<any>('/api/demo/status').then(setDemo).catch(() => {}) }, [])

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
    <div
      className="relative flex min-h-svh w-full flex-col overflow-x-clip bg-[#f2f2f7] text-[#0a192f]"
      style={{
        backgroundImage:
          'radial-gradient(960px 480px at 8% -10%, rgba(114, 191, 232, 0.18), transparent 62%), radial-gradient(840px 440px at 96% 4%, rgba(20, 66, 114, 0.1), transparent 60%)',
      }}
    >
      {/* iOS 26 Liquid Glass Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-[#0A192F]/[0.08] bg-white/75 backdrop-blur-2xl">
        <div className="mx-auto flex h-[64px] max-w-[1260px] items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <a
              href="https://www.swkpropertiesuae.com"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex shrink-0 items-center gap-2.5 rounded-2xl px-1.5 py-1 no-underline transition-colors hover:bg-[#0A192F]/[0.04]"
              aria-label="SWK Properties Dubai"
            >
              <img
                src={BRAND.logoLight}
                width={184}
                height={52}
                alt="SWK Properties"
                className="h-8 sm:h-9 w-auto object-contain"
              />
            </a>
            <span className="hidden h-5 w-px bg-[#0A192F]/12 sm:inline-block" aria-hidden />
            <span className="hidden rounded-full border border-white/20 bg-gradient-to-b from-[#132d52] to-[#0A192F] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white shadow-sm sm:inline-flex">
              SWK OS
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <Link
              to="/reception-qr"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0A192F]/10 bg-white/80 px-3 py-1.5 text-[12px] font-semibold text-[#0a192f] no-underline transition-all hover:bg-white hover:shadow-sm"
            >
              <QrCode size={14} className="text-[#16a34a]" aria-hidden />
              <span>Reception QR</span>
            </Link>
            <a
              href="https://www.swkpropertiesuae.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1.5 rounded-full border border-[#0A192F]/10 bg-white/80 px-3 py-1.5 text-[12px] font-semibold text-[#0a192f] no-underline transition-all hover:bg-white hover:shadow-sm md:inline-flex"
            >
              <span>swkpropertiesuae.com</span>
              <ArrowUpRight size={13} aria-hidden />
            </a>
            <div className="hidden items-center gap-2 rounded-full border border-[#0A192F]/10 bg-white/75 px-3.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] lg:inline-flex">
              <LiveStatusDot />
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#0a192f]">
                RERA ORN {SWK_RERA_ORN} · LICENCE {SWK_TRADE_LICENSE}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Split Liquid Glass Workspace */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1260px] flex-1 items-center px-4 py-8 sm:px-8 lg:py-10">
        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* iOS 26 Glass Sign-In Sheet (shown first on mobile, right column on desktop) */}
          <div className="order-1 lg:order-2 lg:col-span-5">
            <div className="relative rounded-[28px] border border-white/80 bg-white/88 p-6 shadow-[0_24px_60px_-18px_rgba(10,25,47,0.18),0_2px_8px_rgba(10,25,47,0.05),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-2xl sm:p-8">
              <div className="mb-6">
                <SectionEyebrow>Staff Sign-In</SectionEyebrow>
                <h1 className="mt-2 m-0 text-[28px] font-bold leading-[1.1] tracking-[-0.032em] text-[#0a192f] sm:text-[32px]">
                  Sign in to SWK OS
                </h1>
                <p className="mt-1.5 mb-0 text-[13.5px] leading-relaxed text-[#475569]">
                  Access your Dubai brokerage, live website sync, CRM, and RERA compliance desk.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 rounded-2xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-3 text-[13px] font-medium text-[#9f1239]"
                >
                  {error}
                </div>
              )}

              <form onSubmit={onSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-email" className="mb-1.5 block text-[12px] font-semibold text-[#334155]">
                    Work email
                  </label>
                  <div className="relative">
                    <Mail size={15} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748b]" />
                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="you@swk.properties"
                      className="h-11 w-full rounded-[14px] border border-[#cbd5e1] bg-white pl-10 pr-4 text-[14.5px] text-[#0a192f] outline-none no-focus-outline transition-all placeholder:text-[#94a3b8] focus:border-[#144272] focus:ring-4 focus:ring-[#144272]/14"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor="login-password" className="block text-[12px] font-semibold text-[#334155]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => nav('/accept-invite')}
                      className="cursor-pointer border-0 bg-transparent p-0 text-[12px] font-semibold text-[#144272] hover:text-[#0a192f] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock size={15} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748b]" />
                    <input
                      id="login-password"
                      name="password"
                      type={showPw ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="h-11 w-full rounded-[14px] border border-[#cbd5e1] bg-white pl-10 pr-11 text-[14.5px] text-[#0a192f] outline-none no-focus-outline transition-all placeholder:text-[#94a3b8] focus:border-[#144272] focus:ring-4 focus:ring-[#144272]/14"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(v => !v)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0a192f]"
                    >
                      {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                {needTotp && (
                  <div>
                    <label htmlFor="login-totp" className="mb-1.5 block text-[12px] font-semibold text-[#334155]">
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
                      className="h-11 w-full rounded-[14px] border border-[#cbd5e1] bg-white px-4 text-center font-mono text-[16px] tracking-[0.35em] text-[#0a192f] outline-none no-focus-outline focus:border-[#144272] focus:ring-4 focus:ring-[#144272]/14"
                    />
                    <p className="mt-1.5 text-[12px] text-[#64748b]">
                      Open your authenticator app and enter the 6-digit code for SWK OS.
                    </p>
                  </div>
                )}

                <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[13px] text-[#475569]">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={e => setRemember(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#0a192f]"
                  />
                  <span>Remember my email on this device</span>
                </label>

                <div className="pt-1.5">
                  <BracketButton type="submit" disabled={busy} variant="dark" size="lg" className="w-full">
                    {busy ? 'Signing in…' : 'Sign in'}
                  </BracketButton>
                </div>

                {demo?.enabled && (
                  <button
                    type="button"
                    disabled={demoBusy}
                    onClick={async () => {
                      setDemoBusy(true); setError('')
                      try { await signIn(demo.email, demo.password) } catch (err: any) { setError(err?.message || 'Demo sign-in unavailable.'); setDemoBusy(false) }
                    }}
                    className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[#cbd5e1] bg-white px-5 text-[13px] font-semibold text-[#0a192f] transition-all hover:border-[#0a192f] hover:bg-[#f8f9fb] active:scale-[0.98] disabled:opacity-55"
                  >
                    {demoBusy ? 'Opening demo…' : 'Explore the demo workspace'}
                  </button>
                )}
              </form>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#0A192F]/[0.08] pt-4 text-[11.5px] text-[#64748b]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-[#16a34a]" aria-hidden />
                  Encrypted session · Activity audited
                </span>
                <Link to="/reception-qr" className="font-semibold text-[#0a192f] no-underline hover:text-[#144272]">
                  Office QR check-in →
                </Link>
              </div>
            </div>
          </div>

          {/* Institutional Dubai Showcase (left column on desktop, below form on mobile) */}
          <div className="order-2 flex flex-col gap-5 lg:order-1 lg:col-span-7">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/80 px-3.5 py-1.5 shadow-sm backdrop-blur-md">
                <LiveStatusDot />
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#0a192f]">
                  SWK PROPERTIES · SHEIKH ZAYED ROAD HQ
                </span>
              </div>

              <h2 className="mt-3.5 m-0 text-[32px] font-bold leading-[1.06] tracking-[-0.036em] text-[#0a192f] sm:text-[42px] xl:text-[48px]">
                Dubai brokerage operations, unified in one desk.
              </h2>
              <p className="mt-3 mb-0 max-w-[560px] text-[14.5px] leading-[1.6] text-[#475569]">
                Every enquiry, verified listing synced live with swkpropertiesuae.com, RERA contract, Mortgage Desk workflow, Document Studio template, and handover ledger governed under one roof.
              </p>
            </div>

            {/* Flagship Dubai Skyline Frame */}
            <div className="relative overflow-hidden rounded-[26px] border border-white/70 bg-[#0a192f] shadow-[0_24px_54px_-18px_rgba(10,25,47,0.3)]">
              <img
                src="/brand/web/uae-skyline-flagship.webp"
                alt="Dubai architectural skyline — SWK Properties LLC, Sheikh Zayed Road"
                className="h-[250px] w-full object-cover sm:h-[276px]"
              />
              <div
                aria-hidden
                className="absolute inset-0"
                style={{ background: 'linear-gradient(180deg, rgba(10,25,47,0.2) 0%, rgba(10,25,47,0.08) 45%, rgba(10,25,47,0.92) 100%)' }}
              />

              <div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#0A192F]/78 px-3.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-xl">
                <MapPin size={12} className="text-[#72bfe8]" aria-hidden />
                <span>25th Floor · Al Saqr Business Tower · Sheikh Zayed Road</span>
              </div>

              <div className="absolute inset-x-4 bottom-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { v: '18+', l: 'Years UAE Advisory' },
                  { v: SWK_RERA_ORN, l: 'RERA Licensed ORN' },
                  { v: SWK_TRADE_LICENSE, l: 'DET Trade Licence' },
                  { v: `${WEBSITE_TEAM.length}`, l: 'Advisory Specialists' },
                ].map(s => (
                  <div key={s.l} className="rounded-2xl border border-white/18 bg-[#0A192F]/76 px-3.5 py-2.5 text-white backdrop-blur-xl">
                    <div className="font-mono text-[16px] font-bold leading-none tracking-[-0.02em] text-[#72bfe8] tabular-nums">{s.v}</div>
                    <div className="mt-1 text-[10.5px] font-medium text-white/80">{s.l}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Synced Advisory Team Strip (All 11 Website Portraits) */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-white/80 bg-white/85 px-4 py-3.5 shadow-[0_8px_24px_-12px_rgba(10,25,47,0.12)] backdrop-blur-xl">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center -space-x-2">
                  {WEBSITE_TEAM.map(member => (
                    <div
                      key={member.slug}
                      title={`${member.name} — ${member.title}`}
                      className="h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white bg-[#eef3f8] shadow-sm transition-transform hover:z-10 hover:scale-110"
                    >
                      <img src={member.photo} alt={member.name} className="h-full w-full object-cover object-top" />
                    </div>
                  ))}
                </div>
                <div>
                  <SectionEyebrow accent="emerald">Our Dubai Advisory Team ({WEBSITE_TEAM.length})</SectionEyebrow>
                  <p className="m-0 mt-0.5 text-[12.5px] font-semibold text-[#0A192F]">
                    Synced with swkpropertiesuae.com · Off-Plan · Luxury Villas · Leasing · Mortgage
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-[#f2f2f7] px-3 py-1 text-[11px] font-mono font-medium text-[#475569]">{SWK_COMPANY_HOURS}</span>
            </div>
          </div>
        </div>
      </main>

      {/* SWK Midnight Navy Corporate Footer Band */}
      <footer className="relative z-10 mt-auto border-t border-[#144272]/40 bg-[#0A192F] text-white">
        <div className="mx-auto flex max-w-[1260px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 text-[11.5px] text-white/75 sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <img src={BRAND.logoDark} alt={SWK_COMPANY_NAME} className="h-7 w-auto object-contain" />
            <span className="hidden text-white/25 sm:inline" aria-hidden>|</span>
            <span>
              © {new Date().getFullYear()} {SWK_COMPANY_NAME} · RERA ORN <strong className="text-[#7bb5db]">{SWK_RERA_ORN}</strong> · DET Licence <strong className="text-white">{SWK_TRADE_LICENSE}</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-white/70">
            <span>{SWK_COMPANY_ADDRESS}</span>
            <a href={`tel:${SWK_COMPANY_PHONE.replace(/\s+/g, '')}`} className="text-white/85 no-underline hover:text-[#7bb5db]">{SWK_COMPANY_PHONE}</a>
            <a href={`mailto:${SWK_COMPANY_EMAIL}`} className="text-white/85 no-underline hover:text-[#7bb5db]">{SWK_COMPANY_EMAIL}</a>
            <a href="https://www.swkpropertiesuae.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#7bb5db] no-underline hover:underline">
              www.swkpropertiesuae.com
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
