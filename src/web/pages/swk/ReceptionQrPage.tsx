import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { canPrintReceptionQr } from '@shared/swk-staff-access'
import { qrCodeFrom } from '@shared/qr-payload'
import jsQR from 'jsqr'
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  MapPinned,
  ScanLine,
  ShieldAlert,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { get, post } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { signProof } from '../../lib/deviceKey'
import { ensureNativeCameraPermission } from '../../lib/mobileBridge'
import { BRAND } from '@/lib/brand'
import { SwissAtmosphereBackdrop } from '../../components/ui/ShaderBackground'
import {
  CorporateActionButton,
  InteractiveField,
  SpotlightSurface,
} from '../../components/ui/CorporatePrimitives21'

async function ensureLiveCameraPermission(): Promise<boolean> {
  return ensureNativeCameraPermission()
}

type Net = {
  ssid: string
  detected_client_ip: string
  ip_matches_office: boolean
  office_ip_locked?: boolean
  qr_mode?: 'rotating' | 'fixed'
  qr_step_s?: number
  qr_require_live_camera?: boolean
}
type Step = 'scan' | 'signin' | 'done'

/**
 * Office check-in terminal.
 * Check-in works only on the locked office Wi-Fi, scanning the rotating short-TTL code
 * on the reception display with the live browser camera from this person's own registered device.
 */
export default function ReceptionQrPage() {
  const { me: ctxMe, setMe } = useMeta()
  const [localMe, setLocalMe] = useState<typeof ctxMe>(ctxMe)
  const me = ctxMe ?? localMe
  const [net, setNet] = useState<Net | null>(null)
  const [step, setStep] = useState<Step>('scan')
  const [payload, setPayload] = useState('')
  const [captureSource, setCaptureSource] = useState<'live_camera' | 'link_hash'>('live_camera')
  const [capturedAt, setCapturedAt] = useState('')
  const [camErr, setCamErr] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totp, setTotp] = useState('')
  const [needTotp, setNeedTotp] = useState(false)
  const [show, setShow] = useState(false)
  const [focusedField, setFocusedField] = useState<null | 'email' | 'pw'>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shakeCount, setShakeCount] = useState(0)
  const [result, setResult] = useState<any>(null)
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const canSetup = canPrintReceptionQr(me)

  // Standalone /reception-qr skips MetaProvider auth preload so unauthenticated scans load instantly.
  // Silently check existing cookie session via raw fetch (never triggers 401 redirect) so signed-in
  // staff opening /reception-qr directly get 1-tap Wi-Fi check-in and auto-submit on Fixed QR scans.
  useEffect(() => {
    if (ctxMe) {
      setLocalMe(ctxMe)
      return
    }
    let alive = true
    void fetch('/api/auth/me', { credentials: 'include', headers: { Accept: 'application/json' } })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((m) => {
        if (!alive || !m?.id) return
        setLocalMe(m)
        setMe?.(m)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [ctxMe, setMe])

  // Opened from a phone camera link (#c=…): extract code and strip hash from URL immediately
  useEffect(() => {
    const code = qrCodeFrom(window.location.hash)
    if (code) {
      setPayload(code)
      setCaptureSource('link_hash')
      setCapturedAt(new Date().toISOString())
      setStep('signin')
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  const loadNet = useCallback(() => {
    void get<Net>('/api/public/reception-qr/wifi-config').then(setNet).catch(() => {})
  }, [])
  useEffect(loadNet, [loadNet])

  // Signed in already on this phone: check in as soon as the live code is read and office Wi-Fi is confirmed
  const autoTried = useRef(false)
  useEffect(() => {
    const camOk = net?.qr_mode !== 'rotating' || !net?.qr_require_live_camera || captureSource === 'live_camera'
    if (step === 'signin' && me && !me.party_id && payload && net?.office_ip_locked && net.ip_matches_office && camOk && !autoTried.current) {
      autoTried.current = true
      void submit()
    }
  }, [step, me, payload, net, captureSource]) // eslint-disable-line react-hooks/exhaustive-deps

  // Live camera only: frames go straight from the video element to jsQR, nothing is saved or uploaded
  useEffect(() => {
    if (step !== 'scan') return
    let stream: MediaStream | null = null
    let raf = 0
    let stopped = false
    const start = async () => {
      const permOk = await ensureLiveCameraPermission()
      if (stopped) return
      if (!permOk) {
        setCamErr('Camera permission is required in the SWK Mobile app. Enable Camera in device settings and retry.')
        return
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamErr('This browser has no camera access. Open this page in Chrome or Safari over https.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 960 } },
          audio: false,
        })
        if (stopped) return stream.getTracks().forEach((t) => t.stop())
        const v = video.current
        if (!v) return stream.getTracks().forEach((t) => t.stop())
        v.srcObject = stream
        v.setAttribute('playsinline', 'true')
        await v.play()
        if (stopped || !video.current || !canvas.current) return
        const c = canvas.current
        const ctx = c.getContext('2d', { willReadFrequently: true })
        if (!ctx) return
        const tick = () => {
          if (stopped || !video.current || !canvas.current) return
          if (v.readyState >= 2 && v.videoWidth) {
            const k = Math.min(1, 640 / v.videoWidth)
            c.width = Math.round(v.videoWidth * k)
            c.height = Math.round(v.videoHeight * k)
            ctx.drawImage(v, 0, 0, c.width, c.height)
            const img = ctx.getImageData(0, 0, c.width, c.height)
            const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
            const code = hit ? qrCodeFrom(hit.data) : ''
            if (code) {
              setPayload(code)
              setCaptureSource('live_camera')
              setCapturedAt(new Date().toISOString())
              setStep('signin')
              return
            }
          }
          raf = window.setTimeout(tick, 120)
        }
        tick()
      } catch {
        setCamErr('Allow the camera for this page. Check-in only works with the live browser camera.')
      }
    }
    void start()
    return () => {
      stopped = true
      clearTimeout(raf)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [step])

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setError('')
    setBusy(true)
    try {
      const { challenge } = await get<{ challenge: string }>('/api/public/reception-qr/challenge')
      const proof = await signProof(`${challenge}.${payload}`)
      const r = await post<any>(
        me && !me.party_id ? '/api/attendance/qr-checkin' : '/api/public/reception-qr/scan-login-checkin',
        {
          email: me ? undefined : email.trim(),
          password: me ? undefined : password,
          totp: needTotp ? totp : undefined,
          qr_payload: payload,
          capture_source: captureSource,
          captured_at: capturedAt || new Date().toISOString(),
          challenge,
          device_pub: proof.pub,
          device_sig: proof.sig,
          device_name: navigator.platform || 'Phone',
        },
      )
      if (r.needsTotp) {
        setNeedTotp(true)
        return
      }
      setPassword('')
      setTotp('')
      setResult(r)
      setStep('done')
    } catch (err: any) {
      const msg = err?.message || 'Check-in failed.'
      setError(msg)
      setShakeCount(c => c + 1)
      autoTried.current = false
      if (/scan|expired|code|older|used|camera/i.test(msg)) {
        setPayload('')
        setPassword('')
        setTotp('')
        setStep('scan')
      }
    } finally {
      setBusy(false)
    }
  }

  const submitWifiCheckIn = async () => {
    setError('')
    setBusy(true)
    try {
      const { challenge } = await get<{ challenge: string }>('/api/public/reception-qr/challenge')
      const proof = await signProof(`${challenge}.WIFI_CHECKIN`)
      const r = await post<any>('/api/attendance/wifi-checkin', {
        challenge,
        device_pub: proof.pub,
        device_sig: proof.sig,
        device_name: navigator.platform || 'Phone',
        wifi_ssid: net?.ssid || undefined,
      })
      setResult(r)
      setStep('done')
    } catch (err: any) {
      setError(err?.message || 'Office Wi-Fi check-in failed.')
      setShakeCount(c => c + 1)
    } finally {
      setBusy(false)
    }
  }

  const onOffice = Boolean(net?.office_ip_locked && net?.ip_matches_office)
  const linkBlockedInRotating = net?.qr_mode === 'rotating' && net?.qr_require_live_camera !== false && captureSource !== 'live_camera'
  const stepS = net?.qr_step_s ?? 20

  const steps = [
    { id: 'wifi', label: 'Office Wi-Fi', done: onOffice, active: !onOffice },
    { id: 'scan', label: 'Wi-Fi / QR', done: step !== 'scan', active: step === 'scan' && onOffice },
    { id: 'verify', label: 'Verify', done: step === 'done', active: step === 'signin' },
    { id: 'done', label: 'Checked In', done: step === 'done', active: step === 'done' },
  ]

  return (
    <div className="relative min-h-[100dvh] bg-[#f5f4f0] text-[#111824] flex items-center justify-center p-4 overflow-x-hidden">
      <SwissAtmosphereBackdrop variant="login" enabled />

      <SpotlightSurface
        beam
        beamDuration={14}
        spotlightColor="rgba(154, 123, 79, 0.10)"
        className="relative z-10 w-full max-w-[448px] rounded-[18px] bg-white border border-[#dfdcd4] shadow-[0_28px_64px_-28px_rgba(17,24,36,0.22)] overflow-hidden"
      >
        {/* Top Architectural Reception Strip */}
        <div className="relative h-24 w-full overflow-hidden border-b border-[#e5e2da]">
          <img
            src={BRAND.hqReception}
            alt="SWK Properties Reception"
            className="absolute inset-0 size-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ background: 'linear-gradient(180deg, rgba(17,24,36,0.34) 0%, rgba(17,24,36,0.88) 100%)' }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
            style={{ background: 'linear-gradient(90deg, #121c2b 0%, #121c2b 65%, #144272 65%, #5e9ed2 100%)' }}
          />
          <div className="relative z-10 h-full px-5 py-3 flex flex-col justify-between text-white">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#111824]/75 backdrop-blur-md border border-white/14 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#e6d5b8]">
                <img src={BRAND.monoWhite} alt="" aria-hidden className="h-3 w-auto" />
                Al Saqr Reception Desk
              </span>
              <Link
                to={me ? '/home' : '/login'}
                className="inline-flex items-center gap-1 rounded-[6px] bg-white/12 hover:bg-white/22 px-2 py-0.5 text-[11px] font-semibold text-white no-underline transition"
              >
                <ArrowLeft size={11} /> {me ? 'Home' : 'Sign in'}
              </Link>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <h1 className="font-display font-extrabold text-[19px] m-0 tracking-[-0.02em] !text-white">
                {step === 'done' ? 'Attendance Confirmed' : 'Office Check-In'}
              </h1>
              <span className="text-[10.5px] font-mono-num text-[#e6d5b8]">
                {net?.qr_mode === 'rotating' ? `${stepS}s Rotating QR` : 'Live Camera'}
              </span>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ece9e1]">
            <img src={BRAND.logoLight} alt="SWK Properties OS" className="h-14 w-auto object-contain" />
            <span className="text-[10.5px] font-semibold text-[#525b66]">
              {net?.qr_mode === 'rotating' ? `Anti-spoof ${stepS}s TTL` : 'Office Attendance'}
            </span>
          </div>

          {/* 4-Step Corporate Check-In Progress Strip */}
          <div className="grid grid-cols-4 gap-1.5" aria-label="Check-in progress">
            {steps.map((s, idx) => (
              <div
                key={s.id}
                className={`rounded-[8px] border px-2 py-1.5 text-center transition-colors ${
                  s.done
                    ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#166534]'
                    : s.active
                      ? 'bg-[#121c2b] border-[#121c2b] text-white'
                      : 'bg-[#faf9f6] border-[#e4e1d8] text-[#6b7280]'
                }`}
              >
                <div className="flex items-center justify-center gap-1 text-[10px] font-bold">
                  {s.done ? <Check size={10} /> : <span className="font-mono-num">{idx + 1}.</span>}
                  <span className="truncate">{s.label}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Office Network Status Banner */}
          <div
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] border text-[12.5px] ${
              onOffice ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#166534]' : 'bg-[#fff1f2] border-[#fecdd3] text-[#9f1239]'
            }`}
          >
            {onOffice ? <Wifi size={16} className="shrink-0" /> : <WifiOff size={16} className="shrink-0" />}
            <div className="leading-snug">
              {!net ? (
                'Checking your network…'
              ) : !net.office_ip_locked ? (
                'Check-in is not set up yet. The Admin must lock the office network.'
              ) : onOffice ? (
                <>
                  Connected to office network{net.ssid ? <> (<b>{net.ssid}</b>)</> : ''}
                </>
              ) : (
                <>
                  Not on the office Wi-Fi. Connect to {net.ssid ? <b>{net.ssid}</b> : 'the office Wi-Fi'} to check in. Mobile data is not accepted.
                </>
              )}
            </div>
          </div>

          {error && (
            <div
              key={shakeCount}
              role="alert"
              className="swk-shake px-3.5 py-2.5 rounded-[10px] bg-[#fff1f2] border border-[#fecdd3] text-[#9f1239] text-xs font-medium"
            >
              {error}
            </div>
          )}

          {step === 'scan' && (
            <div className="space-y-3">
              {me && !me.party_id && (
                <div className="rounded-[12px] border border-[#bbf7d0] bg-[#ecfdf5] p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <Wifi size={17} className="shrink-0 text-[#166534] mt-0.5" />
                    <div className="min-w-0 flex-1 text-left">
                      <div className="text-[12.5px] font-bold text-[#14532d]">
                        Instant Office Wi-Fi Check-In (No Manager Approval Needed)
                      </div>
                      <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-[#166534]">
                        {onOffice
                          ? `Signed in as ${me.name} on ${net?.ssid || 'Office Wi-Fi'}. Tap below to check in immediately — bypasses indoor GPS drift.`
                          : `Connect to ${net?.ssid || 'the office Wi-Fi'} to unlock instant 1-tap check-in.`}
                      </p>
                    </div>
                  </div>
                  <CorporateActionButton
                    type="button"
                    disabled={busy || !onOffice}
                    onClick={() => void submitWifiCheckIn()}
                    className="w-full"
                    data-testid="wifi-checkin-btn"
                  >
                    {busy ? (
                      <>
                        <Loader2 size={16} className="animate-spin" /> Recording Attendance…
                      </>
                    ) : (
                      <>
                        <Wifi size={15} /> Check In Now on Office Wi-Fi
                      </>
                    )}
                  </CorporateActionButton>
                </div>
              )}

              <div className="relative rounded-[14px] overflow-hidden bg-[#0e1116] aspect-square border border-[#2b303a]">
                <video ref={video} muted playsInline className="w-full h-full object-cover" />
                <canvas ref={canvas} className="hidden" />
                {/* Architectural bronze corner viewfinder + active scan sweep */}
                <div className="absolute inset-6 rounded-[12px] border border-[#5e9ed2]/60 pointer-events-none overflow-hidden">
                  <div
                    className="absolute inset-x-0 top-0 h-0.5"
                    style={{
                      background: 'linear-gradient(90deg, transparent, #5e9ed2, transparent)',
                      boxShadow: '0 0 12px 2px rgba(200, 168, 112, 0.65)',
                      animation: 'swkScanSweep 2.4s ease-in-out infinite',
                    }}
                  />
                </div>
                <ScanLine className="absolute left-1/2 top-3 -translate-x-1/2 text-[#5e9ed2]" size={18} />
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-[7px] bg-[#111824]/85 border border-white/14 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Camera size={12} className="text-[#5e9ed2]" /> Live Browser Camera Only
                </div>
              </div>
              <p className="text-xs text-[#525b66] m-0 leading-relaxed">
                {camErr ||
                  (net?.qr_mode === 'fixed'
                    ? 'Or point your camera at the fixed reception QR poster at the front desk while connected to the office Wi-Fi.'
                    : `Or point your live camera at the rotating ${stepS}s reception display. Screenshots, gallery uploads, and forwarded links are blocked.`)}
              </p>
            </div>
          )}

          {step === 'signin' && linkBlockedInRotating && (
            <div className="px-3.5 py-3 rounded-[10px] bg-[#fffbeb] border border-[#fde68a] text-[#92400e] text-xs space-y-2.5">
              <div className="flex items-start gap-2">
                <ShieldAlert size={16} className="shrink-0 mt-0.5 text-[#b45309]" />
                <span>
                  <b>Live camera required:</b> Rotating anti-spoof mode blocks forwarded links and screenshots. Scan the reception monitor directly using the camera below.
                </span>
              </div>
              <CorporateActionButton
                type="button"
                onClick={() => {
                  autoTried.current = false
                  setPayload('')
                  setCaptureSource('live_camera')
                  setStep('scan')
                }}
                className="w-full min-h-[38px] text-xs"
              >
                <Camera size={14} /> Open Live Camera Scanner
              </CorporateActionButton>
            </div>
          )}

          {step === 'signin' && me && !me.party_id && (
            <div className="space-y-3.5 text-center">
              <p className="m-0 text-sm text-[#525b66]">
                Signed in as <b className="text-[#111824]">{me.name}</b>
              </p>
              <CorporateActionButton
                type="button"
                disabled={busy || !onOffice || linkBlockedInRotating}
                onClick={() => void submit()}
                className="w-full"
              >
                {busy ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Checking you in…
                  </>
                ) : (
                  'Check in now'
                )}
              </CorporateActionButton>
            </div>
          )}

          {step === 'signin' && !(me && !me.party_id) && (
            <form onSubmit={(e) => void submit(e)} className="space-y-3.5">
              <p className="text-xs font-medium text-[#7a5f39] bg-[#f7f3eb] border border-[#e3d9c6] rounded-[8px] px-3 py-2 m-0">
                {net?.qr_mode === 'fixed'
                  ? 'Code read (fixed reception poster). Sign in with your work email and password to record attendance.'
                  : `Code read (${captureSource === 'live_camera' ? 'live camera verified' : 'link capture'}). Sign in within ${stepS * 2} seconds.`}
              </p>
              <InteractiveField
                id="qr-email"
                label="Work email"
                icon={<Mail size={14} />}
                focused={focusedField === 'email'}
                valid={/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}
              >
                <input
                  id="qr-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(f => (f === 'email' ? null : f))}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@swk.properties"
                  className="w-full h-11 pl-10 pr-9 rounded-[9px] bg-[#fdfcfa] border border-[#d4d1c9] text-[#111824] text-sm outline-none focus:border-[#121c2b] focus:bg-white focus:ring-4 focus:ring-[#144272]/14"
                />
              </InteractiveField>

              <InteractiveField
                id="qr-pw"
                label="Password"
                icon={<Lock size={14} />}
                focused={focusedField === 'pw'}
              >
                <input
                  id="qr-pw"
                  type={show ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onFocus={() => setFocusedField('pw')}
                  onBlur={() => setFocusedField(f => (f === 'pw' ? null : f))}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 pl-10 pr-10 rounded-[9px] bg-[#fdfcfa] border border-[#d4d1c9] text-[#111824] text-sm outline-none focus:border-[#121c2b] focus:bg-white focus:ring-4 focus:ring-[#144272]/14"
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-transparent border-0 text-[#6b7280] hover:text-[#111824] cursor-pointer"
                >
                  {show ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </InteractiveField>

              {needTotp && (
                <input
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="one-time-code"
                  placeholder="6-digit authenticator code"
                  value={totp}
                  onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
                  className="w-full h-11 px-3 rounded-[9px] bg-white border border-[#d4d1c9] text-center font-mono tracking-[0.35em] text-[#111824] text-sm outline-none focus:border-[#121c2b]"
                />
              )}
              <CorporateActionButton
                type="submit"
                disabled={busy || !onOffice || linkBlockedInRotating}
                className="w-full"
              >
                {busy ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Checking…
                  </>
                ) : (
                  'Check in'
                )}
              </CorporateActionButton>
              <button
                type="button"
                onClick={() => {
                  autoTried.current = false
                  setPayload('')
                  setCaptureSource('live_camera')
                  setStep('scan')
                }}
                className="w-full bg-transparent border-0 text-xs font-semibold text-[#525b66] hover:text-[#111824] underline cursor-pointer"
              >
                Scan again
              </button>
            </form>
          )}

          {step === 'done' && result && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2 text-[#166534] font-bold">
                <CheckCircle2 size={20} />
                {result.already_checked_in ? 'You were already checked in today.' : 'You are checked in.'}
              </div>
              <div className="rounded-[12px] bg-[#faf9f6] border border-[#e4e1d8] p-3.5 space-y-1.5 text-[13px]">
                <Row k="Name" v={result.employee?.name} />
                <Row k="Time" v={String(result.verification_summary?.timestamp_gst || '').slice(0, 16).replace('T', ' ')} />
                <Row
                  k="Status"
                  v={result.verification_summary?.is_late ? `Late (+${result.verification_summary.late_minutes} min)` : 'On time'}
                />
                <Row
                  k="Network"
                  v={`${result.verification_summary?.office_wifi_ssid} · ${result.verification_summary?.client_ip}`}
                />
              </div>
              <a
                href="/home"
                className="mt-2 flex h-11 w-full items-center justify-center rounded-[9px] bg-[#121c2b] text-[12.5px] font-semibold text-white no-underline hover:bg-[#1e2e45] transition"
              >
                Continue to SWK OS
              </a>
              <a
                href="/field-duty"
                className="flex h-10 w-full items-center justify-center gap-2 rounded-[9px] border border-[#d6d3cb] bg-white text-[12px] font-semibold text-[#111824] no-underline hover:border-[#144272] hover:bg-[#faf9f6] transition"
              >
                <MapPinned size={15} className="text-[#144272]" /> Switch to Field Duty GPS
              </a>
            </div>
          )}

          {step !== 'done' && me && !me.party_id && (
            <div className="pt-3 border-t border-[#ece9e1] text-center">
              <Link to="/field-duty" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7a5f39] hover:text-[#111824] no-underline hover:underline">
                <MapPinned size={14} /> Out on a viewing? Switch to Field Duty GPS
              </Link>
            </div>
          )}

          {canSetup && <SetupPanel onChange={loadNet} />}
        </div>
      </SpotlightSurface>
    </div>
  )
}

const Row = ({ k, v }: { k: string; v: any }) => (
  <div className="flex justify-between gap-3">
    <span className="text-[#6b767c]">{k}</span>
    <span className="font-semibold text-right">{v}</span>
  </div>
)

function SetupPanel({ onChange }: { onChange: () => void }) {
  const [msg, setMsg] = useState('')
  const [control, setControl] = useState<{ devices: any[] } | null>(null)
  const load = () => {
    void get<any>('/api/swk-ops/attendance-control').then(setControl).catch(() => {})
  }
  useEffect(load, [])
  const decide = async (id: number, approve: boolean) => {
    try {
      setControl(await post<any>(`/api/swk-ops/attendance-control/device/${id}`, { approve }))
      onChange()
    } catch (e: any) {
      setMsg(e?.message || 'Could not save.')
    }
  }
  return (
    <div className="mt-4 rounded-[12px] border border-[#e4e1d8] bg-[#faf9f6] p-3.5 text-xs text-[#525b66] space-y-2">
      <div className="font-semibold text-[#111824]">Attendance control (Owner / Manager / Office Admin)</div>
      <div>
        The office network is locked by the Admin in Settings, Attendance Wi-Fi. New personal staff phones auto-register on first check-in with no manager approval required — use Block below only for a lost or unauthorized phone.
      </div>
      {msg && <div>{msg}</div>}
      <a href="/reception-display" className="inline-block font-semibold text-[#7a5f39] hover:text-[#111824] underline">
        Open the reception code screen
      </a>
      {!!control?.devices.length && (
        <div className="space-y-1.5 pt-1">
          <div className="font-semibold text-[#111824]">Devices</div>
          {control.devices.map((d) => (
            <div key={d.id} className="flex items-center gap-2">
              <span className="flex-1">
                {d.name} · {String(d.label || 'phone').slice(0, 24)} · <b>{d.status}</b>
              </span>
              {d.status !== 'Approved' && (
                <button
                  type="button"
                  className="px-2.5 py-1 rounded-[6px] bg-[#166534] text-white border-0 cursor-pointer font-semibold"
                  onClick={() => void decide(d.id, true)}
                >
                  Approve
                </button>
              )}
              {d.status !== 'Blocked' && (
                <button
                  type="button"
                  className="px-2.5 py-1 rounded-[6px] bg-white text-[#111824] border border-[#d6d3cb] hover:border-[#111824] cursor-pointer font-semibold"
                  onClick={() => void decide(d.id, false)}
                >
                  Block
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
