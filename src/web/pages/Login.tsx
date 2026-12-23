import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  FileCheck2,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  QrCode,
  Scale,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react'
import {
  SWK_COMPANY_ADDRESS,
  SWK_COMPANY_NAME,
  SWK_COMPANY_PHONE,
  SWK_RERA_ORN,
  SWK_TRADE_LICENSE,
} from '@shared/corporate-footer'
import { get, post } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useUiCustomization } from '../lib/uiCustomization'
import { clearMobileSession, getMobileDeviceAuthPayload, isNativeMobile, setMobileSession } from '../lib/mobileBridge'
import { clearFastQueryCache } from '../lib/prefetch'
import { BRAND } from '@/lib/brand'
import { SwkEmblem, SwkLogo } from '../components/SwkBrand'
import { BoxReveal, TechOrbitDisplay, type OrbitIconSpec } from '../components/os/ModernAnimatedSignIn'
import {
  AnimatedTabRail,
  BorderBeam,
  CorporateActionButton,
  InteractiveField,
  SpotlightSurface,
  SWK_EASE,
} from '../components/ui/CorporatePrimitives21'
import { QrDeskSignIn } from '../components/QrDeskSignIn'

/**
 * SWK Properties OS — Split Architectural Sign-In.
 * Matches Betterway OS's exact 49% dark left orbital hero + right vaulted sign-in panel
 * in SWK's Midnight Navy (#113236), Institutional Sapphire (#1d5057), and Glacial Chrome (#64ABB4).
 */
export function Login() {
  const { reload } = useMeta()
  const uiCustom = useUiCustomization()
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

  const [authTab, setAuthTab] = useState<'password' | 'qr'>('password')
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('swk.remember') || ''
    } catch {
      return ''
    }
  })
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [remember, setRemember] = useState(() => {
    try {
      return Boolean(localStorage.getItem('swk.remember'))
    } catch {
      return false
    }
  })
  const [needTotp, setNeedTotp] = useState(false)
  const [totp, setTotp] = useState('')
  const [busy, setBusy] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)
  const [error, setError] = useState('')
  const [demo, setDemo] = useState<{ enabled: boolean; email: string; password: string } | null>(null)

  useEffect(() => {
    void get<any>('/api/demo/status').then(setDemo).catch(() => {})
  }, [])

  const signIn = useCallback(
    async (loginEmail: string, loginPassword: string, code?: string) => {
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
    },
    [nav, postLoginDest, qc, reload],
  )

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
      try {
        if (remember) localStorage.setItem('swk.remember', trimmed)
        else localStorage.removeItem('swk.remember')
      } catch {
        /* ignore */
      }
    } catch (err: any) {
      setError(err?.message || 'Sign-in failed. Check your email and password.')
    } finally {
      setBusy(false)
    }
  }

  const onDemoSignIn = async () => {
    if (!demo?.enabled) return
    setError('')
    setDemoBusy(true)
    try {
      await signIn(demo.email, demo.password)
    } catch (err: any) {
      setError(err?.message || 'Demo sign-in failed.')
    } finally {
      setDemoBusy(false)
    }
  }

  const handleQrSignedIn = useCallback(async () => {
    clearFastQueryCache(qc)
    await reload()
    nav(postLoginDest, { replace: true })
  }, [nav, postLoginDest, qc, reload])

  const orbitPillars = useMemo<OrbitIconSpec[]>(
    () => [
      {
        id: 'rera',
        label: 'RERA ORN 51517 Compliance',
        icon: <Scale className="w-4 h-4" />,
        radius: 108,
        duration: 28,
        delay: 0,
      },
      {
        id: 'dld',
        label: 'DLD Title & Transfer Desk',
        icon: <Building2 className="w-4 h-4" />,
        radius: 108,
        duration: 28,
        delay: 14,
      },
      {
        id: 'ejari',
        label: 'Tenancy contracts, Ejari and rent cheques',
        icon: <FileCheck2 className="w-4 h-4" />,
        radius: 158,
        duration: 36,
        delay: 6,
        reverse: true,
      },
      {
        id: 'advisory',
        label: 'Al Saqr Tower Dubai HQ',
        icon: <Landmark className="w-4 h-4" />,
        radius: 158,
        duration: 36,
        delay: 24,
        reverse: true,
      },
    ],
    [],
  )

  return (
    <div className="relative min-h-[100dvh] w-full bg-[var(--bwos-bg,#f0f5f5)] dark:bg-[#0c2528] text-[var(--bwos-ink,#113236)] dark:text-[#f1f8f9] flex flex-col lg:flex-row overflow-x-hidden">
      {/* Left 49% — Al Saqr Architectural Hero with TechOrbitDisplay */}
      <div className="relative z-10 lg:w-[49%] bg-[#113236] text-white p-6 sm:p-10 lg:p-12 flex flex-col justify-between overflow-hidden border-b lg:border-b-0 lg:border-r border-[#64abb4]/25">
        <img
          src={BRAND.dubaiSkyline}
          alt="Dubai Sheikh Zayed Road Skyline"
          className="absolute inset-0 w-full h-full object-cover opacity-22 pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#113236]/95 via-[#113236]/90 to-[#1d5057]/70 pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between gap-2">
          <SwkLogo variant="master" className="h-9 w-auto" tone="dark" />
          <span className="px-3 py-1 rounded-full bg-[#64abb4]/18 border border-[#64abb4]/42 text-[#c3e4e9] text-[10px] font-bold uppercase tracking-[0.16em]">
            RERA ORN {SWK_RERA_ORN}
          </span>
        </div>

        {/* Interactive Orbital Dubai Real Estate Pillars */}
        <div className="relative z-10 my-8 lg:my-2 flex-1 flex flex-col justify-center">
          <div className="hidden sm:block relative h-[320px] w-full mb-4">
            <TechOrbitDisplay
              iconsArray={orbitPillars}
              centerContent={
                <div className="flex flex-col items-center gap-2.5">
                  <div className="w-16 h-16 rounded-2xl bg-[#113236]/92 border border-[#64abb4]/45 shadow-xl flex items-center justify-center p-2.5">
                    <SwkEmblem tone="dark" detail="master" className="w-full h-full" />
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#c3e4e9]">
                    RERA · DLD · EJARI · SZR HQ
                  </div>
                </div>
              }
            />
          </div>

          <div className="space-y-3 max-w-lg mx-auto lg:mx-0">
            <BoxReveal delay={0.04}>
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#64abb4]">
                Dubai Real Estate Brokerage Operating System
              </div>
            </BoxReveal>
            <BoxReveal delay={0.1}>
              <h1 className="m-0 text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight leading-[1.14] text-white">
                One place for every Dubai property.
              </h1>
            </BoxReveal>
            <BoxReveal delay={0.16} width="100%">
              <p className="m-0 text-xs sm:text-sm text-slate-300 leading-relaxed">
                Leads, listings, viewings, deals, tenancy contracts and RERA papers of {SWK_COMPANY_NAME}.
              </p>
            </BoxReveal>

            <div className="grid grid-cols-3 gap-2.5 pt-2">
              <div className="p-3 rounded-2xl bg-white/8 border border-white/12 backdrop-blur-xs">
                <div className="text-lg font-bold font-mono-num text-[#c3e4e9]">51517</div>
                <div className="text-[11px] text-slate-300">RERA ORN</div>
              </div>
              <div className="p-3 rounded-2xl bg-white/8 border border-white/12 backdrop-blur-xs">
                <div className="text-lg font-bold font-mono-num text-[#95dbe4]">12</div>
                <div className="text-[11px] text-slate-300">Deal Stages</div>
              </div>
              <div className="p-3 rounded-2xl bg-white/8 border border-white/12 backdrop-blur-xs">
                <div className="text-lg font-bold font-mono-num text-white">25F</div>
                <div className="text-[11px] text-slate-300">Al Saqr SZR</div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-[11px] text-slate-300 space-y-0.5 pt-4 border-t border-white/10">
          <div className="font-semibold text-white">{SWK_COMPANY_NAME}</div>
          <div>
            DET Licence #{SWK_TRADE_LICENSE} · RERA ORN {SWK_RERA_ORN} · {SWK_COMPANY_PHONE}
          </div>
          <div className="opacity-85">{SWK_COMPANY_ADDRESS}</div>
        </div>
      </div>

      {/* Right Sign-In Vault Panel */}
      <div className="relative z-10 flex-1 bg-[var(--bwos-bg,#f0f5f5)] dark:bg-[#0c2528] flex flex-col justify-center items-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="m-0 text-2xl font-bold tracking-tight text-[var(--bwos-ink,#113236)] dark:text-[#f1f8f9]">Sign in to SWK OS</h2>
              <p className="m-0 text-xs text-[var(--bwos-muted,#455d60)] dark:text-[#a8c4c7] mt-1">
                Authorized brokerage staff &amp; leadership access
              </p>
            </div>
            <button
              type="button"
              onClick={() => uiCustom.toggleDarkQuick()}
              className="px-2.5 py-1.5 rounded-xl bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#dae6e8)] text-xs font-semibold text-[var(--bwos-ink,#113236)] cursor-pointer hover:border-[#1d5057] transition-colors"
            >
              {uiCustom.darkMode ? 'Light' : 'Dark'}
            </button>
          </div>

          {/* Animated Password / QR Scan Tab Switch */}
          <AnimatedTabRail
            layoutId="swk-login-auth-tab"
            value={authTab}
            onChange={(next) => {
              setAuthTab(next)
              setError('')
            }}
            tabs={[
              { id: 'password', label: 'Password', icon: <Lock className="w-3.5 h-3.5" /> },
              { id: 'qr', label: 'QR Scan', icon: <QrCode className="w-3.5 h-3.5" /> },
            ]}
          />

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 p-3.5 text-xs font-semibold text-rose-800 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          {/* Spotlight Vault Card with Conic BorderBeam */}
          <div className="relative rounded-3xl">
            <BorderBeam className="opacity-55" />
            <SpotlightSurface
              lift={false}
              className="rounded-3xl bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#dae6e8)] p-6 shadow-md"
            >
              <AnimatePresence mode="wait" initial={false}>
                {authTab === 'password' ? (
                  <motion.form
                    key="password-form"
                    onSubmit={onSubmit}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: SWK_EASE }}
                    className="space-y-4"
                  >
                    <InteractiveField
                      label="Work Email"
                      htmlFor="swk-login-email"
                      icon={<Mail className="w-4 h-4" />}
                      required
                    >
                      <input
                        id="swk-login-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@swkpropertiesuae.com"
                        className="w-full h-10 pl-9 pr-3 rounded-xl text-sm bg-[var(--bwos-surface-2,#e9f2f3)] border border-[var(--bwos-border,#dae6e8)] text-[var(--bwos-ink,#113236)] focus:outline-none focus:border-[#1d5057] transition-colors"
                      />
                    </InteractiveField>

                    <InteractiveField
                      label="Password"
                      htmlFor="swk-login-password"
                      icon={<Lock className="w-4 h-4" />}
                      required
                      hint={capsLock ? 'Caps Lock is on' : undefined}
                    >
                      <div className="relative">
                        <input
                          id="swk-login-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          onKeyUp={(e) => setCapsLock(e.getModifierState?.('CapsLock') ?? false)}
                          placeholder="Enter your SWK OS password"
                          className="w-full h-10 pl-9 pr-10 rounded-xl text-sm bg-[var(--bwos-surface-2,#e9f2f3)] border border-[var(--bwos-border,#dae6e8)] text-[var(--bwos-ink,#113236)] focus:outline-none focus:border-[#1d5057] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(v => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--bwos-muted,#455d60)] hover:text-[#1d5057] bg-transparent border-0 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </InteractiveField>

                    {needTotp && (
                      <InteractiveField
                        label="Two-Factor Authenticator Code (6 digits)"
                        htmlFor="swk-login-totp"
                        icon={<KeyRound className="w-4 h-4 text-[#1d5057]" />}
                      >
                        <input
                          id="swk-login-totp"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={totp}
                          onChange={(e) => setTotp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="123456"
                          className="w-full h-10 pl-9 pr-3 rounded-xl text-sm font-mono-num bg-[var(--bwos-surface-2,#e9f2f3)] border border-[#1d5057] text-[var(--bwos-ink,#113236)] focus:outline-none"
                        />
                      </InteractiveField>
                    )}

                    <label className="flex items-center gap-2 text-xs text-[var(--bwos-muted,#455d60)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="accent-[#1d5057] rounded"
                      />
                      <span>Remember my work email on this browser</span>
                    </label>

                    <CorporateActionButton
                      type="submit"
                      variant="primary"
                      size="lg"
                      loading={busy}
                      className="w-full"
                      icon={<ArrowRight className="w-4 h-4" />}
                    >
                      Sign in
                    </CorporateActionButton>

                    {demo?.enabled && (
                      <div className="pt-3 border-t border-[var(--bwos-border,#dae6e8)] flex items-center justify-between gap-2 text-[11px] text-[var(--bwos-muted,#455d60)]">
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#1d5057] dark:text-[#64abb4]" />
                          Demo sandbox active
                        </span>
                        <button
                          type="button"
                          disabled={demoBusy}
                          onClick={() => void onDemoSignIn()}
                          className="font-semibold text-[#1d5057] dark:text-[#64abb4] hover:underline cursor-pointer bg-transparent border-0"
                        >
                          {demoBusy ? 'Signing in…' : 'Open Demo Workspace →'}
                        </button>
                      </div>
                    )}
                  </motion.form>
                ) : (
                  <motion.div
                    key="qr-login-panel"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: SWK_EASE }}
                  >
                    <QrDeskSignIn onSignedIn={handleQrSignedIn} />
                  </motion.div>
                )}
              </AnimatePresence>
            </SpotlightSurface>
          </div>

          {/* Companion Apps & Portal Links */}
          <div className="rounded-2xl bg-[var(--bwos-surface,#FFFFFF)] border border-[var(--bwos-border,#dae6e8)] px-4 py-3 text-[11px] text-[var(--bwos-muted,#455d60)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/get-app" className="inline-flex items-center gap-1 hover:text-[#1d5057] dark:hover:text-[#64abb4] no-underline">
                <Smartphone className="w-3.5 h-3.5" />
                Get SWK OS App
              </Link>
              <Link to="/get-inside" className="hover:text-[#1d5057] dark:hover:text-[#64abb4] no-underline">
                Get SWK Inside
              </Link>
              <Link to="/partners" className="hover:text-[#1d5057] dark:hover:text-[#64abb4] no-underline">
                Partner Agencies
              </Link>
            </div>
            <span className="inline-flex items-center gap-1 font-semibold text-[#1d5057] dark:text-[#64abb4]">
              <ShieldCheck className="w-3.5 h-3.5" />
              RERA 51517
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
