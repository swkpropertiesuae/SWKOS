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

const WEBSITE_TEAM = SWK_TEAM_PROFILES.filter(m => m.onWebsite && m.photo)

/**
 * SWK Properties OS Institutional Corporate Sign-In.
 * Clean enterprise workspace aesthetic: Deep SWK Petrol (#0F2A33), Burnished Brass (#9A7228),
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
    <div className="relative flex min-h-svh w-full flex-col overflow-x-clip bg-[#f5f6f8] text-[#0f2a33]">
      {/* Clean Enterprise Corporate Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-[#e2e6ec] bg-white">
        <div className="mx-auto flex h-[60px] max-w-[1260px] items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <a
              href="https://www.swkpropertiesuae.com"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex shrink-0 items-center gap-2.5 rounded-lg px-1 py-1 no-underline transition-colors hover:bg-[#f5f6f8]"
              aria-label="SWK Properties Dubai"
            >
              <img
                src="/brand/web/swk-icon-192.webp?v=swk-8k-v2"
                width={34}
                height={34}
                alt="SWK Properties Emblem"
                className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 object-contain"
              />
              <img
                src="/brand/web/swk-logo-light.webp?v=swk-8k-v2"
                width={120}
                height={52}
                alt="SWK Properties"
                className="h-7 sm:h-8 w-auto object-contain"
              />
            </a>
            <span className="hidden h-5 w-px bg-[#e2e6ec] sm:inline-block" aria-hidden />
            <span className="hidden rounded-[5px] border border-[#0f2a33]/15 bg-[#0f2a33] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d4a752] sm:inline-flex">
              OS Workspace
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/reception-qr"
              className="inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[12px] font-medium text-[#334155] no-underline transition-colors hover:bg-[#f1f5f9] hover:text-[#0f2a33]"
            >
              <QrCode size={14} className="text-[#166534]" aria-hidden />
              <span>Reception QR</span>
            </Link>
            <a
              href="https://www.swkpropertiesuae.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[12px] font-medium text-[#334155] no-underline transition-colors hover:bg-[#f1f5f9] hover:text-[#0f2a33] md:inline-flex"
            >
              <span>Main Website</span>
              <ArrowUpRight size={13} aria-hidden />
            </a>
            <div className="hidden items-center gap-2 rounded-[6px] border border-[#e2e6ec] bg-[#f8f9fb] px-3 py-1 lg:inline-flex">
              <LiveStatusDot />
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#0f2a33]">
                RERA ORN {SWK_RERA_ORN} · LICENCE {SWK_TRADE_LICENSE}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Split Institutional Workspace */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1260px] flex-1 items-center px-4 py-8 sm:px-8 lg:py-10">
        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Sign-In Card (shown first on mobile, right column on desktop) */}
          <div className="order-1 lg:order-2 lg:col-span-5">
            <div className="relative rounded-[12px] border border-[#e2e6ec] bg-white p-6 shadow-[0_6px_24px_-8px_rgba(15,42,51,0.1)] sm:p-8">
              <div className="mb-6">
                <SectionEyebrow>Staff Sign-In</SectionEyebrow>
                <h1 className="mt-2 m-0 text-[26px] font-semibold leading-[1.12] tracking-[-0.03em] text-[#0f2a33] sm:text-[30px]">
                  Sign in to SWK OS
                </h1>
                <p className="mt-1.5 mb-0 text-[13.5px] leading-relaxed text-[#475569]">
                  Access your corporate real-estate brokerage, CRM, and compliance desk.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 rounded-[8px] border border-[#fecdd3] bg-[#fff1f2] px-3.5 py-2.5 text-[13px] font-medium text-[#9f1239]"
                >
                  {error}
                </div>
              )}

              <form onSubmit={onSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-email" className="mb-1.5 block text-[11.5px] font-semibold text-[#334155]">
                    Work email
                  </label>
                  <div className="relative">
                    <Mail size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748b]" />
                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="you@swk.properties"
                      className="h-10 w-full rounded-[7px] border border-[#cbd5e1] bg-white pl-9 pr-3.5 text-[14px] text-[#0f2a33] outline-none no-focus-outline transition-colors placeholder:text-[#94a3b8] focus:border-[#0f2a33] focus:ring-2 focus:ring-[#0f2a33]/15"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor="login-password" className="block text-[11.5px] font-semibold text-[#334155]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => nav('/accept-invite')}
                      className="cursor-pointer border-0 bg-transparent p-0 text-[12px] font-medium text-[#8a621c] hover:text-[#0f2a33] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748b]" />
                    <input
                      id="login-password"
                      name="password"
                      type={showPw ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="h-10 w-full rounded-[7px] border border-[#cbd5e1] bg-white pl-9 pr-10 text-[14px] text-[#0f2a33] outline-none no-focus-outline transition-colors placeholder:text-[#94a3b8] focus:border-[#0f2a33] focus:ring-2 focus:ring-[#0f2a33]/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(v => !v)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f2a33]"
                    >
                      {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                {needTotp && (
                  <div>
                    <label htmlFor="login-totp" className="mb-1.5 block text-[11.5px] font-semibold text-[#334155]">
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
                      className="h-10 w-full rounded-[7px] border border-[#cbd5e1] bg-white px-4 text-center font-mono text-[16px] tracking-[0.35em] text-[#0f2a33] outline-none no-focus-outline focus:border-[#0f2a33] focus:ring-2 focus:ring-[#0f2a33]/15"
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
                    className="h-4 w-4 rounded accent-[#0f2a33]"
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
                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[7px] border border-[#cbd5e1] bg-white px-4 text-[12.5px] font-semibold text-[#0f2a33] transition-colors hover:border-[#0f2a33] hover:bg-[#f8f9fb] disabled:opacity-55"
                  >
                    {demoBusy ? 'Opening demo…' : 'Explore the demo workspace'}
                  </button>
                )}
              </form>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#e2e6ec] pt-4 text-[11.5px] text-[#64748b]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-[#166534]" aria-hidden />
                  Encrypted session · Activity audited
                </span>
                <Link to="/reception-qr" className="font-semibold text-[#0f2a33] no-underline hover:text-[#8a621c]">
                  Office QR check-in →
                </Link>
              </div>
            </div>
          </div>

          {/* Institutional Dubai Showcase (left column on desktop, below form on mobile) */}
          <div className="order-2 flex flex-col gap-5 lg:order-1 lg:col-span-7">
            <div>
              <div className="inline-flex items-center gap-2 rounded-[6px] border border-[#e2e6ec] bg-white px-3 py-1">
                <LiveStatusDot />
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#0f2a33]">
                  SWK PROPERTIES · SHEIKH ZAYED ROAD HQ
                </span>
              </div>

              <h2 className="mt-3.5 m-0 text-[32px] font-semibold leading-[1.06] tracking-[-0.035em] text-[#0f2a33] sm:text-[42px] xl:text-[48px]">
                Dubai brokerage operations, unified in one desk.
              </h2>
              <p className="mt-3 mb-0 max-w-[560px] text-[14.5px] leading-[1.6] text-[#475569]">
                Every enquiry, verified listing, RERA contract, Mortgage Desk workflow, Document Studio template, and handover ledger governed under one institutional roof.
              </p>
            </div>

            {/* Flagship Dubai Skyline Frame */}
            <div className="relative overflow-hidden rounded-[12px] border border-[#e2e6ec] bg-[#0f2a33] shadow-[0_6px_24px_-8px_rgba(15,42,51,0.14)]">
              <img
                src="/brand/web/uae-skyline-flagship.webp"
                alt="Dubai architectural skyline — SWK Properties LLC, Sheikh Zayed Road"
                className="h-[250px] w-full object-cover sm:h-[276px]"
              />
              <div
                aria-hidden
                className="absolute inset-0"
                style={{ background: 'linear-gradient(180deg, rgba(15,42,51,0.22) 0%, rgba(15,42,51,0.1) 45%, rgba(15,42,51,0.92) 100%)' }}
              />

              <div className="absolute left-3.5 top-3.5 inline-flex items-center gap-2 rounded-[6px] border border-white/15 bg-[#0f2a33]/90 px-3 py-1 text-[10.5px] font-medium text-white">
                <MapPin size={12} className="text-[#d4a752]" aria-hidden />
                <span>25th Floor · Al Saqr Building · Sheikh Zayed Road</span>
              </div>

              <div className="absolute inset-x-3.5 bottom-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { v: '18+', l: 'Years UAE Advisory' },
                  { v: SWK_RERA_ORN, l: 'RERA Licensed ORN' },
                  { v: SWK_TRADE_LICENSE, l: 'DET Trade Licence' },
                  { v: '5', l: 'UAE Emirates' },
                ].map(s => (
                  <div key={s.l} className="rounded-[7px] border border-white/15 bg-[#0f2a33]/92 px-3 py-2 text-white">
                    <div className="font-mono text-[16px] font-semibold leading-none tracking-[-0.02em] text-[#d4a752] tabular-nums">{s.v}</div>
                    <div className="mt-1 text-[10px] font-medium text-white/75">{s.l}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Advisory Team Strip */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-[#e2e6ec] bg-white px-4 py-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center -space-x-2">
                  {WEBSITE_TEAM.slice(0, 8).map(member => (
                    <div
                      key={member.slug}
                      title={`${member.name} — ${member.title}`}
                      className="h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-white bg-[#f1f5f9] sm:h-9 sm:w-9"
                    >
                      <img src={member.photo} alt={member.name} className="h-full w-full object-cover object-top" />
                    </div>
                  ))}
                </div>
                <div>
                  <SectionEyebrow accent="emerald">Our Dubai Team</SectionEyebrow>
                  <p className="m-0 mt-0.5 text-[12.5px] font-semibold text-[#0f2a33]">
                    Leads · Listings · Leasing · Mortgage · Document Studio
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-[#64748b]">{SWK_COMPANY_HOURS}</span>
            </div>
          </div>
        </div>
      </main>

      {/* Matte Deep SWK Petrol Corporate Footer Band */}
      <footer className="relative z-10 mt-auto border-t border-[#1e424f] bg-[#0f2a33] text-white">
        <div className="mx-auto flex max-w-[1260px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 text-[11.5px] text-white/75 sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2">
              <img src="/brand/web/swk-icon-192.webp?v=swk-8k-v2" alt="" className="h-6 w-6 object-contain" />
              <img src="/brand/web/swk-logo-dark.webp?v=swk-8k-v2" alt={SWK_COMPANY_NAME} className="h-6 w-auto object-contain" />
            </span>
            <span className="hidden text-white/25 sm:inline" aria-hidden>|</span>
            <span>
              © {new Date().getFullYear()} {SWK_COMPANY_NAME} · RERA ORN <strong className="text-[#d4a752]">{SWK_RERA_ORN}</strong> · DET Licence <strong className="text-white">{SWK_TRADE_LICENSE}</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-white/70">
            <span>{SWK_COMPANY_ADDRESS}</span>
            <a href={`tel:${SWK_COMPANY_PHONE.replace(/\s+/g, '')}`} className="text-white/85 no-underline hover:text-[#d4a752]">{SWK_COMPANY_PHONE}</a>
            <a href={`mailto:${SWK_COMPANY_EMAIL}`} className="text-white/85 no-underline hover:text-[#d4a752]">{SWK_COMPANY_EMAIL}</a>
            <a href="https://www.swkpropertiesuae.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#d4a752] no-underline hover:underline">
              www.swkpropertiesuae.com
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
