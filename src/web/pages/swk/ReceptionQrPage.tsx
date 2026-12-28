import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { canPrintReceptionQr } from '@shared/access'
import { canAddInventory } from '@shared/os-menu'
import { qrCodeFrom } from '@shared/qr-payload'
import jsQR from 'jsqr'
import {
  ArrowLeft,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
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
import { ensureNativeCameraPermission, getVerifiedDeviceFix } from '../../lib/mobileBridge'
import { CheckInPhoto, type Shot } from '../../components/CheckInPhoto'
import { onMobileData } from '../../components/OfficeWifi'
import { showDates } from '@shared/dates'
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
type Today = { state: 'waiting' | 'refused' | 'done'; field: boolean; time: string; late_minutes: number; place: string; answer: string } | null

/** The place goes with every check-in. Without it the server lets the Manager decide. */
async function spot(): Promise<Record<string, unknown>> {
  const fix = await getVerifiedDeviceFix(15_000)
  return { ...(fix ? { gps_lat: fix.lat, gps_lng: fix.lng, gps_accuracy_m: fix.accuracy_m, mocked: fix.is_mock || undefined } : {}), connection: onMobileData() ? 'cellular' : undefined }
}
const phoneName = () => (navigator.userAgent.match(/iPhone|iPad|Android[^;)]*(?:; [^;)]+)?|Windows|Macintosh/)?.[0] ?? 'Phone').slice(0, 80)

/**
 * Check-in page. Signed in: one tap on the office Wi-Fi, or a field sign-in with photo, reason, place and live GPS.
 * Not signed in (reception code): code, work e-mail and password.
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
  const canSetup = canPrintReceptionQr(me), staff = !!me && !me.party_id
  const [shot, setShot] = useState<Shot | null>(null)
  const [where, setWhere] = useState<'office' | 'field'>('office')
  const [reason, setReason] = useState(''), [place, setPlace] = useState('')
  const [mine, setMine] = useState<{ today: Today; reasons: string[] } | null>(null)
  const [told, setTold] = useState('')
  const [again, setAgain] = useState(false) // checked in already: the camera stays off until the person wants to check in once more
  useEffect(() => { if (staff) void get<{ today: Today; reasons: string[] }>('/api/attendance/my-today').then(setMine).catch(() => setMine({ today: null, reasons: [] })) }, [staff, step])

  // Standalone /reception-qr skips MetaProvider auth preload so unauthenticated scans load instantly.
  // Silently check existing cookie session via raw fetch (never triggers 401 redirect) so signed-in
  // staff opening /reception-qr directly get the office and field buttons instead of the password form.
  const [known, setKnown] = useState(!!ctxMe) // the camera waits until it is clear who is here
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
      .finally(() => { if (alive) setKnown(true) })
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

  // Live camera only: frames go straight from the video element to jsQR, nothing is saved or uploaded
  useEffect(() => {
    if (step !== 'scan' || staff || !known) return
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
  }, [step, staff, known])

  const fail = (err: any) => {
    const why = err?.details?.reason
    setError(err?.message || 'Check-in failed.')
    setShakeCount(c => c + 1)
    if (why === 'photo') setShot(null)
    return why
  }

  /** Reception code, for a phone that is not signed in. */
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const at = await spot()
      const { challenge } = await get<{ challenge: string }>('/api/public/reception-qr/challenge')
      const proof = await signProof(`${challenge}.${payload}`)
      const r = await post<any>('/api/public/reception-qr/scan-login-checkin', {
        ...at,
        email: email.trim(),
        password,
        totp: needTotp ? totp : undefined,
        qr_payload: payload,
        capture_source: captureSource,
        captured_at: capturedAt || new Date().toISOString(),
        challenge,
        device_pub: proof.pub,
        device_sig: proof.sig,
        device_name: phoneName(),
      })
      if (r.needsTotp) {
        setNeedTotp(true)
        return
      }
      setPassword('')
      setTotp('')
      setResult(r)
      setStep('done')
    } catch (err: any) {
      if (!fail(err) && /scan|expired|code|older|used|camera/i.test(err?.message || '')) {
        setPayload('')
        setPassword('')
        setTotp('')
        setStep('scan')
      }
    } finally {
      setBusy(false)
    }
  }

  /** Signed in on this phone: at the office on its Wi-Fi, or from the field. */
  const checkIn = async (kind: 'wifi' | 'field') => {
    setError('')
    if (kind === 'field' && !shot) { setError('Take the photo first.'); return }
    setBusy(true)
    try {
      const at = await spot()
      const { challenge } = await get<{ challenge: string }>('/api/public/reception-qr/challenge')
      const proof = await signProof(`${challenge}.${kind.toUpperCase()}_CHECKIN`)
      const r = await post<any>(`/api/attendance/${kind}-checkin`, { ...at, challenge, device_pub: proof.pub, device_sig: proof.sig, device_name: phoneName(), ...(kind === 'field' ? { ...shot, reason, place } : {}) })
      setResult(r)
      setStep('done')
    } catch (err: any) {
      if (fail(err) === 'office_network') loadNet()
    } finally {
      setBusy(false)
    }
  }

  const reportWifi = async () => {
    setError('')
    setBusy(true)
    try {
      const r = await post<{ accepted: boolean }>('/api/attendance/report-wifi', await spot())
      loadNet()
      setTold(r.accepted ? 'This Wi-Fi is accepted. Check in now.' : 'The Owner and the Admin have been told. You get a message when they accept it. The time of this try counts, so you are not late because of the Wi-Fi.')
    } catch (err: any) { fail(err) } finally { setBusy(false) }
  }

  const onOffice = Boolean(net?.office_ip_locked && net?.ip_matches_office)
  const linkBlockedInRotating = net?.qr_mode === 'rotating' && net?.qr_require_live_camera !== false && captureSource !== 'live_camera'
  const stepS = net?.qr_step_s ?? 20

  const waiting = !!result?.waiting
  const open = known && step !== 'done' && (!staff || (!!mine && (!mine.today || mine.today.state === 'refused' || again)))
  const field = staff && where === 'field' // only a field sign-in needs a photo
  const steps = [
    ...(field ? [{ id: 'photo', label: 'Photo', done: !!shot || step === 'done', active: !shot }] : []),
    staff ? { id: 'place', label: field ? 'Place' : 'Office Wi-Fi', done: step === 'done', active: !field || !!shot } : { id: 'scan', label: 'Reception code', done: step !== 'scan', active: step === 'scan' },
    { id: 'done', label: waiting ? 'Approval' : 'Checked in', done: step === 'done' && !waiting, active: staff ? step === 'done' : step !== 'scan' },
  ]

  return (
    <div className="relative min-h-[100dvh] bg-[#eef3f7] text-[#1d2932] flex items-center justify-center p-4 overflow-x-hidden">
      <SwissAtmosphereBackdrop variant="login" enabled />

      <SpotlightSurface
        beam
        beamDuration={14}
        spotlightColor="rgba(16, 140, 206, 0.10)"
        className="relative z-10 w-full max-w-[448px] rounded-[18px] bg-white border border-[#d3e4f0] shadow-[0_28px_64px_-28px_rgba(29,41,50,0.22)] overflow-hidden"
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
            style={{ background: 'linear-gradient(180deg, rgba(29,41,50,0.34) 0%, rgba(29,41,50,0.88) 100%)' }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
            style={{ background: 'linear-gradient(90deg, #35658f 0%, #35658f 65%, #35658f 65%, #35aded 100%)' }}
          />
          <div className="relative z-10 h-full px-5 py-3 flex flex-col justify-between text-white">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#2f5f8f]/75 backdrop-blur-md border border-white/14 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#e7f5fe]">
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
                {step === 'done' ? (waiting ? 'Waiting for Approval' : 'Attendance Confirmed') : 'Check-In'}
              </h1>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ece9e1]">
            <img src={BRAND.logoLight} alt="SWK Properties OS" className="h-14 w-auto object-contain" />
            <span className="text-[12px] font-semibold text-[#3c4b57]">Late after 10:05</span>
          </div>

          <div className={`grid gap-1.5 ${field ? 'grid-cols-3' : 'grid-cols-2'}`} aria-label="Check-in progress">
            {steps.map((s, idx) => (
              <div
                key={s.id}
                className={`rounded-[8px] border px-2 py-1.5 text-center transition-colors ${
                  s.done
                    ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#166534]'
                    : s.active
                      ? 'bg-[#35658f] border-[#35658f] text-white'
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

          {staff && step !== 'done' && mine?.today && (
            <div className={`rounded-[10px] border px-3.5 py-2.5 text-[13.5px] ${mine.today.state === 'done' ? 'border-[#bbf7d0] bg-[#ecfdf5] text-[#166534]' : mine.today.state === 'waiting' ? 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]' : 'border-[#fecdd3] bg-[#fff1f2] text-[#9f1239]'}`}>
              {mine.today.state === 'done' ? <>You are checked in since <b>{mine.today.time}</b>{mine.today.field ? `, field: ${mine.today.place}` : ''}.</> : mine.today.state === 'waiting' ? <>Your {mine.today.field ? 'field sign-in' : 'check-in'} of <b>{mine.today.time}</b> waits for approval.</> : <>Your check-in of <b>{mine.today.time}</b> was not accepted. {mine.today.answer} Check in again.</>}
            </div>
          )}
          {staff && step !== 'done' && mine?.today && !open && <button type="button" onClick={() => { setWhere('office'); setAgain(true) }} className="min-h-11 w-full cursor-pointer rounded-[9px] border border-[#35658f] bg-white px-3 text-[13.5px] font-semibold text-[#35658f]">I am at the office now: check in there</button>}

          {staff && open && (
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Where do you start today?">
              {([['office', 'At the office', Building2], ['field', 'Outside the office', MapPinned]] as const).map(([k, label, Icon]) => (
                <button key={k} type="button" aria-pressed={where === k} onClick={() => { setWhere(k); setError('') }} className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border text-[13.5px] font-semibold ${where === k ? 'border-[#35658f] bg-[#35658f] text-white' : 'border-[#d3e4f0] bg-white text-[#1d2932]'}`}><Icon size={15} /> {label}</button>
              ))}
            </div>
          )}

          {/* Office network status: a field sign-in does not need it */}
          {open && !field && <div
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] border text-[13px] ${
              onOffice ? 'bg-[#ecfdf5] border-[#bbf7d0] text-[#166534]' : 'bg-[#fff1f2] border-[#fecdd3] text-[#9f1239]'
            }`}
          >
            {onOffice ? <Wifi size={16} className="shrink-0" /> : <WifiOff size={16} className="shrink-0" />}
            <div className="leading-snug">
              {!net ? (
                'Checking your network…'
              ) : !net.office_ip_locked ? (
                'The office Wi-Fi is not chosen yet. The Owner or the Admin chooses it on the Check-ins page.'
              ) : onOffice ? (
                <>
                  Connected to the office Wi-Fi{net.ssid ? <> (<b>{net.ssid}</b>)</> : ''}
                </>
              ) : (
                <>
                  Not on the office Wi-Fi. Connect to {net.ssid ? <b>{net.ssid}</b> : 'it'}. Mobile data does not count.
                </>
              )}
            </div>
          </div>}

          {error && (
            <div
              key={shakeCount}
              role="alert"
              className="swk-shake px-3.5 py-2.5 rounded-[10px] bg-[#fff1f2] border border-[#fecdd3] text-[#9f1239] text-xs font-medium"
            >
              {error}
            </div>
          )}

          {open && field && <CheckInPhoto shot={shot} onShot={setShot} />}

          {staff && open && where === 'office' && (
            <div className="grid gap-2.5">
              <CorporateActionButton type="button" disabled={busy || !onOffice} onClick={() => void checkIn('wifi')} className="w-full" data-testid="wifi-checkin-btn">
                {busy ? <><Loader2 size={16} className="animate-spin" /> Checking you in…</> : <><Wifi size={15} /> Check in at the office</>}
              </CorporateActionButton>
              <p className="m-0 text-[12.5px] leading-snug text-[#3c4b57]">Allow the location when the phone asks. Without it, the Manager must approve your check-in.</p>
              {net && !onOffice && (told
                ? <p role="status" className="m-0 rounded-[10px] border border-[#d3e4f0] bg-[#f4f9fd] p-3 text-[13px]">{told}</p>
                : <button type="button" disabled={busy} onClick={() => void reportWifi()} className="min-h-11 cursor-pointer rounded-[9px] border border-[#35658f] bg-white px-3 text-[13.5px] font-semibold text-[#35658f]">I am in the office, the Wi-Fi changed</button>)}
            </div>
          )}

          {open && field && (
            <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void checkIn('field') }}>
              <label className="grid gap-1 text-[13px] font-semibold">Why do you start outside?
                <select required value={reason} onChange={e => setReason(e.target.value)} className="h-11 rounded-[9px] border border-[#d4d1c9] bg-white px-3 text-[15px] font-normal"><option value="">Choose</option>{mine?.reasons.map(r => <option key={r}>{r}</option>)}</select>
              </label>
              <label className="grid gap-1 text-[13px] font-semibold">Building and area
                <input required minLength={5} maxLength={160} value={place} onChange={e => setPlace(e.target.value)} placeholder="Marina Gate 1, Dubai Marina" className="h-11 rounded-[9px] border border-[#d4d1c9] bg-white px-3 text-[15px] font-normal" />
              </label>
              <CorporateActionButton type="submit" disabled={busy || !shot} className="w-full" data-testid="field-checkin-btn">
                {busy ? <><Loader2 size={16} className="animate-spin" /> Reading your place…</> : <><MapPinned size={15} /> Send my field sign-in</>}
              </CorporateActionButton>
              <p className="m-0 text-[12.5px] leading-snug text-[#3c4b57]">The OS sends your photo, the time and your live GPS place. It counts when the Manager, Admin or Owner approves it.</p>
            </form>
          )}

          {step === 'scan' && !staff && known && (
            <div className="space-y-3">
              <div className="relative rounded-[14px] overflow-hidden bg-[#2f5f8f] aspect-square border border-[#242c33]">
                <video ref={video} muted playsInline className="w-full h-full object-cover" />
                <canvas ref={canvas} className="hidden" />
                {/* Architectural bronze corner viewfinder + active scan sweep */}
                <div className="absolute inset-6 rounded-[12px] border border-[#35aded]/60 pointer-events-none overflow-hidden">
                  <div
                    className="absolute inset-x-0 top-0 h-0.5"
                    style={{
                      background: 'linear-gradient(90deg, transparent, #35aded, transparent)',
                      boxShadow: '0 0 12px 2px rgba(53, 173, 237, 0.65)',
                      animation: 'swkScanSweep 2.4s ease-in-out infinite',
                    }}
                  />
                </div>
                <ScanLine className="absolute left-1/2 top-3 -translate-x-1/2 text-[#c9e9fb]" size={18} />
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-[7px] bg-[#2f5f8f]/85 border border-white/14 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Camera size={12} className="text-[#c9e9fb]" /> Live Browser Camera Only
                </div>
              </div>
              <p className="text-[13px] text-[#3c4b57] m-0 leading-relaxed">
                {camErr || (net?.qr_mode === 'fixed' ? 'Point the camera at the reception code.' : `Point the camera at the reception screen. The code changes every ${stepS} seconds; photos of it do not work.`)}
              </p>
            </div>
          )}

          {step === 'signin' && !staff && linkBlockedInRotating && (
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

          {step === 'signin' && !staff && (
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
                  className="w-full h-11 pl-10 pr-9 rounded-[9px] bg-[#fdfcfa] border border-[#d4d1c9] text-[#1d2932] text-sm outline-none focus:border-[#35658f] focus:bg-white focus:ring-4 focus:ring-[#35658f]/14"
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
                  className="w-full h-11 pl-10 pr-10 rounded-[9px] bg-[#fdfcfa] border border-[#d4d1c9] text-[#1d2932] text-sm outline-none focus:border-[#35658f] focus:bg-white focus:ring-4 focus:ring-[#35658f]/14"
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-transparent border-0 text-[#6b7280] hover:text-[#1d2932] cursor-pointer"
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
                  className="w-full h-11 px-3 rounded-[9px] bg-white border border-[#d4d1c9] text-center font-mono tracking-[0.35em] text-[#1d2932] text-sm outline-none focus:border-[#35658f]"
                />
              )}
              <CorporateActionButton
                type="submit"
                disabled={busy || !onOffice || !shot || linkBlockedInRotating}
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
                  setPayload('')
                  setCaptureSource('live_camera')
                  setStep('scan')
                }}
                className="w-full bg-transparent border-0 text-xs font-semibold text-[#3c4b57] hover:text-[#1d2932] underline cursor-pointer"
              >
                Scan again
              </button>
            </form>
          )}

          {step === 'done' && result && (
            <div className="space-y-3 text-sm">
              <div className={`flex items-start gap-2 text-[15px] font-bold ${waiting ? 'text-[#92400e]' : 'text-[#166534]'}`}>
                {waiting ? <Clock size={20} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={20} className="mt-0.5 shrink-0" />}
                {waiting ? 'Sent. It counts when the Manager, Admin or Owner approves it.' : result.already_checked_in ? 'You were already checked in today.' : 'You are checked in.'}
              </div>
              <div className="rounded-[12px] bg-[#f4f9fd] border border-[#d3e4f0] p-3.5 space-y-1.5 text-[13px]">
                <Row k="Name" v={result.employee?.name ?? result.name} />
                <Row k="Time" v={result.verification_summary ? showDates(String(result.verification_summary.timestamp_gst || '').slice(0, 16)) : result.time} />
                <Row k="Status" v={(result.verification_summary?.late_minutes ?? result.late_minutes) > 0 ? `Late (+${result.verification_summary?.late_minutes ?? result.late_minutes} min)` : 'On time'} />
                {result.verification_summary && <Row k="Wi-Fi" v={result.verification_summary.office_wifi_ssid} />}
                {place && !result.verification_summary && <Row k="Place" v={place} />}
              </div>
              {field && (
                <p className="m-0 text-[13px] text-[#1d2932]">
                  Your live location is on until you check out: the Owner and the Admin see it. Keep <Link to="/field-duty" className="font-semibold text-[#35658f]">Site visit</Link> open in this browser, or open Field visit in the SWK OS app, which shares it in the background, too.
                </p>
              )}
              <a
                href="/home"
                className="mt-2 flex h-11 w-full items-center justify-center rounded-[9px] bg-[#35658f] text-[12.5px] font-semibold text-white no-underline hover:bg-[#2f5f8f] transition"
              >
                Continue to SWK OS
              </a>
            </div>
          )}

          {canSetup && (
            <div className="grid gap-2 border-t border-[#d3e4f0] pt-3 text-[13.5px] font-semibold">
              {canAddInventory(me) && <Link to="/check-ins" className="text-[#35658f]">Check-ins today: approve, phones, office Wi-Fi</Link>}
              <Link to="/reception-display" className="text-[#35658f]">Open the reception code screen</Link>
            </div>
          )}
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
