import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { MotionConfig, motion } from 'motion/react'
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react'
import {
  SWK_COMPANY_ADDRESS,
  SWK_COMPANY_NAME,
  SWK_RERA_ORN,
} from '@shared/corporate-footer'
import { post } from '../lib/api'
import { BRAND } from '@/lib/brand'
import { SwissAtmosphereBackdrop } from '../components/ui/ShaderBackground'
import {
  CorporateActionButton,
  InteractiveField,
  PasswordStrengthMeter,
  SpotlightSurface,
} from '../components/ui/CorporatePrimitives21'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const EASE_OUT = [0.22, 1, 0.36, 1] as const

/**
 * Public page for invitation and password-reset links.
 * With ?token it sets a new password; without one it requests a password reset email.
 */
export function AcceptInvite() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') || '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [focused, setFocused] = useState<null | 'email' | 'password' | 'confirm'>(null)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [shakeCount, setShakeCount] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (window.location.search.includes('token=')) {
      window.history.replaceState({}, '', '/accept-invite')
    }
  }, [])

  const triggerError = (text: string) => {
    setErr(text)
    setShakeCount(c => c + 1)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr('')
    if (token) {
      if (password.length < 10) {
        triggerError('Password must be at least 10 characters.')
        return
      }
      if (password !== confirmPassword) {
        triggerError('Passwords do not match.')
        return
      }
    } else if (!EMAIL_RE.test(email.trim())) {
      triggerError('Enter a valid SWK work email address.')
      return
    }
    setBusy(true)
    try {
      if (token) {
        await post('/api/public/invite/accept', { token, password })
        setPassword('')
        setConfirmPassword('')
        setMsg('Your password has been saved. You can sign in to SWK OS immediately.')
      } else {
        await post('/api/public/invite/forgot', { email: email.trim() })
        setMsg('If that work email belongs to an active SWK OS account, a secure reset link is on its way. No email after 5 minutes? Ask the Admin to reset it for you.')
      }
    } catch (x: any) {
      triggerError(x?.message || 'Something went wrong. Please request a fresh link.')
    } finally {
      setBusy(false)
    }
  }

  const passwordsMatch = password.length >= 10 && password === confirmPassword

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-[100dvh] flex flex-col items-center justify-center bg-[#eef3f7] text-[#1d2932] px-4 py-10 overflow-x-hidden">
        <SwissAtmosphereBackdrop variant="login" enabled />

        <motion.main
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: EASE_OUT }}
          className="relative z-10 w-full max-w-[480px]"
        >
          <SpotlightSurface
            beam
            beamDuration={14}
            spotlightColor="rgba(16, 140, 206, 0.11)"
            className="rounded-[18px] bg-white border border-[#d3e4f0] shadow-[0_28px_64px_-28px_rgba(29,41,50,0.22)] overflow-hidden"
          >
            {/* Top Architectural Suite Banner */}
            <div className="relative h-32 w-full overflow-hidden border-b border-[#e5e2da]">
              <img
                src={BRAND.hqSuite}
                alt="SWK Properties Al Saqr Executive Suite"
                className="absolute inset-0 size-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(29, 41, 50, 0.36) 0%, rgba(29, 41, 50, 0.86) 100%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                style={{
                  background: 'linear-gradient(90deg, #35658f 0%, #35658f 65%, #35658f 65%, #35aded 100%)',
                }}
              />
              <div className="relative z-10 h-full px-6 py-4 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-[6px] bg-[#2f5f8f]/75 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#e7f5fe]">
                    <img src={BRAND.monoWhite} alt="" aria-hidden className="h-3.5 w-auto" />
                    SWK Security Desk
                  </span>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1 rounded-[6px] bg-white/12 hover:bg-white/20 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-white no-underline transition"
                  >
                    <ArrowLeft size={12} /> Sign in
                  </Link>
                </div>
                <div className="text-white">
                  <h1 className="m-0 font-display text-[22px] font-extrabold tracking-[-0.03em] leading-tight !text-white">
                    {token ? 'Set your SWK OS password' : 'Reset your password'}
                  </h1>
                  <p className="m-0 mt-0.5 text-[12px] text-white/85">
                    {token
                      ? 'Create a strong corporate password to activate your brokerage workspace.'
                      : 'Enter your work email and we will send a time-limited security reset link.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ece9e1]">
                <img src={BRAND.logoLight} alt={SWK_COMPANY_NAME} className="h-14 w-auto object-contain" />
                <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#f7f3eb] border border-[#e3d9c6] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#7a5f39]">
                  <KeyRound size={11} className="text-[#096ca3]" />
                  {token ? 'Account Activation' : 'Password Recovery'}
                </span>
              </div>

              {msg ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.28, ease: EASE_OUT }}
                  className="rounded-[12px] border border-[#bbf7d0] bg-[#ecfdf5] p-5 space-y-4 text-center"
                >
                  <div className="mx-auto grid size-12 place-items-center rounded-full bg-[#166534] text-white shadow-sm">
                    <CheckCircle2 size={24} />
                  </div>
                  <div className="space-y-1">
                    <div className="font-display text-[17px] font-bold text-[#1d2932]">
                      {token ? 'Password Updated' : 'Reset Link Requested'}
                    </div>
                    <p className="m-0 text-[13px] text-[#303c45] leading-relaxed">{msg}</p>
                  </div>
                  <Link
                    to="/login"
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[9px] bg-[#35658f] px-5 text-[13px] font-semibold text-white no-underline hover:bg-[#2f5f8f] transition"
                  >
                    Continue to Sign In
                  </Link>
                </motion.div>
              ) : (
                <form onSubmit={submit} className="space-y-4" noValidate>
                  {err && (
                    <div
                      key={shakeCount}
                      role="alert"
                      className="swk-shake rounded-[10px] border border-[#fecdd3] bg-[#fff1f2] px-3.5 py-2.5 text-[12.5px] font-medium text-[#9f1239]"
                    >
                      {err}
                    </div>
                  )}

                  {token ? (
                    <>
                      <InteractiveField
                        id="invite-password"
                        label="New password"
                        icon={<Lock size={14} />}
                        focused={focused === 'password'}
                        valid={password.length >= 10}
                        invalid={Boolean(err && password.length < 10)}
                        capsLock={capsLock}
                        trailingOffset
                      >
                        <input
                          id="invite-password"
                          type={showPw ? 'text' : 'password'}
                          required
                          minLength={10}
                          autoComplete="new-password"
                          placeholder="Minimum 10 characters"
                          value={password}
                          onFocus={() => setFocused('password')}
                          onBlur={() => {
                            setFocused(f => (f === 'password' ? null : f))
                            setCapsLock(false)
                          }}
                          onKeyUp={e => setCapsLock(e.getModifierState('CapsLock'))}
                          onKeyDown={e => setCapsLock(e.getModifierState('CapsLock'))}
                          onChange={e => {
                            setPassword(e.target.value)
                            if (err) setErr('')
                          }}
                          className="h-11 w-full rounded-[9px] border border-[#d4d1c9] bg-[#fdfcfa] pl-10 pr-16 text-[13.5px] text-[#1d2932] outline-none no-focus-outline transition placeholder:text-[#91999f] focus:border-[#35658f] focus:bg-white focus:ring-4 focus:ring-[#35658f]/14"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPw(v => !v)}
                          aria-label={showPw ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[7px] border-0 bg-transparent text-[#6b7280] hover:bg-[#f0eee8] hover:text-[#1d2932]"
                        >
                          {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </InteractiveField>

                      <InteractiveField
                        id="invite-confirm"
                        label="Confirm new password"
                        icon={<Lock size={14} />}
                        focused={focused === 'confirm'}
                        valid={passwordsMatch}
                        invalid={Boolean(confirmPassword && confirmPassword !== password)}
                        trailingOffset
                      >
                        <input
                          id="invite-confirm"
                          type={showConfirm ? 'text' : 'password'}
                          required
                          minLength={10}
                          autoComplete="new-password"
                          placeholder="Re-enter your new password"
                          value={confirmPassword}
                          onFocus={() => setFocused('confirm')}
                          onBlur={() => setFocused(f => (f === 'confirm' ? null : f))}
                          onChange={e => {
                            setConfirmPassword(e.target.value)
                            if (err) setErr('')
                          }}
                          className="h-11 w-full rounded-[9px] border border-[#d4d1c9] bg-[#fdfcfa] pl-10 pr-16 text-[13.5px] text-[#1d2932] outline-none no-focus-outline transition placeholder:text-[#91999f] focus:border-[#35658f] focus:bg-white focus:ring-4 focus:ring-[#35658f]/14"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirm(v => !v)}
                          aria-label={showConfirm ? 'Hide confirmation password' : 'Show confirmation password'}
                          className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[7px] border-0 bg-transparent text-[#6b7280] hover:bg-[#f0eee8] hover:text-[#1d2932]"
                        >
                          {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </InteractiveField>

                      <PasswordStrengthMeter
                        password={password}
                        confirmPassword={confirmPassword}
                        showMatch
                      />
                    </>
                  ) : (
                    <InteractiveField
                      id="reset-email"
                      label="Work email"
                      icon={<Mail size={14} />}
                      focused={focused === 'email'}
                      valid={EMAIL_RE.test(email.trim())}
                      invalid={Boolean(err)}
                      hint="Use the email address registered with SWK Properties IT Administration."
                    >
                      <input
                        id="reset-email"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="you@swk.properties"
                        value={email}
                        onFocus={() => setFocused('email')}
                        onBlur={() => setFocused(f => (f === 'email' ? null : f))}
                        onChange={e => {
                          setEmail(e.target.value)
                          if (err) setErr('')
                        }}
                        className="h-11 w-full rounded-[9px] border border-[#d4d1c9] bg-[#fdfcfa] pl-10 pr-9 text-[13.5px] text-[#1d2932] outline-none no-focus-outline transition placeholder:text-[#91999f] focus:border-[#35658f] focus:bg-white focus:ring-4 focus:ring-[#35658f]/14"
                      />
                    </InteractiveField>
                  )}

                  <CorporateActionButton type="submit" disabled={busy} className="w-full">
                    {busy
                      ? token
                        ? 'Saving password…'
                        : 'Sending reset link…'
                      : token
                        ? 'Save password'
                        : 'Email me a reset link'}
                  </CorporateActionButton>

                  <div className="text-center pt-1">
                    <Link
                      to="/login"
                      className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#3c4b57] hover:text-[#1d2932] no-underline"
                    >
                      <ArrowLeft size={13} /> Back to staff sign in
                    </Link>
                  </div>
                </form>
              )}

              <div className="pt-3 border-t border-[#ece9e1] flex items-center justify-between gap-2 text-[11px] text-[#6b7280]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-[#166534] shrink-0" />
                  RERA ORN {SWK_RERA_ORN} · Encrypted reset token
                </span>
                <span className="truncate max-w-[170px]">{SWK_COMPANY_ADDRESS.split(',')[0]}</span>
              </div>
            </div>
          </SpotlightSurface>
        </motion.main>
      </div>
    </MotionConfig>
  )
}
