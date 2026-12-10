import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileText,
  Monitor,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Timer,
  Wifi,
} from 'lucide-react'
import { get, post } from '../lib/api'
import { PageHeader, ErrorBox, useDialogs } from '../ui/kit'
import { useToast } from '../lib/toast'
import { qrLink } from '@shared/qr-payload'
import { ReceptionDuplexPoster } from '../components/ReceptionDuplexPoster'

type Tok = {
  token: string
  expires_in: number
  step_s?: number
  max_ttl_s?: number
  mode: 'fixed' | 'rotating'
  office_name?: string
  require_live_camera?: boolean
}

type WifiInfo = {
  ssid?: string
  office_ip_locked?: boolean
  ip_matches_office?: boolean
}

type ViewTab = 'poster' | 'screen'
type SideFilter = 'both' | 'front' | 'back'

/**
 * Reception check-in monitor display & 2-sided A4 printable duplex reception poster.
 * - Monitor mode: short-TTL AES-256-GCM rotating QR (20s cycle) or fixed wall code.
 * - Poster mode: exact 2-sided A4 printable asset (Side 1: Fixed Attendance QR + Sign-In + Do's/Don'ts;
 *   Side 2: How to Use SWK OS + Clean Mobile App Download QR pointing to /get-app with zero GitHub links).
 */
export function ReceptionDisplayPage() {
  const dlg = useDialogs()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState<ViewTab>(() => (searchParams.get('view') === 'screen' ? 'screen' : 'poster'))
  const [sideFilter, setSideFilter] = useState<SideFilter>('both')
  const [img, setImg] = useState('')
  const [posterQr, setPosterQr] = useState('')
  const [appQr, setAppQr] = useState('')
  const [wifiSsid, setWifiSsid] = useState('XAVIER BUSINESS')
  const [tokInfo, setTokInfo] = useState<Tok | null>(null)
  const [mode, setMode] = useState<Tok['mode']>('rotating')
  const [left, setLeft] = useState(0)
  const [err, setErr] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stopRef = useRef(false)
  const loadRef = useRef<() => Promise<void>>(async () => {})

  const origin =
    typeof window !== 'undefined' &&
    !/^https?:\/\/localhost/i.test(window.location.origin) &&
    !window.location.origin.startsWith('capacitor://')
      ? window.location.origin
      : typeof window !== 'undefined'
        ? window.location.origin
        : 'https://os.swk.properties'

  const publicOrigin =
    typeof window !== 'undefined' &&
    !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(window.location.origin) &&
    !window.location.origin.startsWith('capacitor://')
      ? window.location.origin
      : 'https://os.swk.properties'

  const appDownloadUrl = `${publicOrigin.replace(/\/$/, '')}/get-app`
  const appDisplayUrl = appDownloadUrl.replace(/^https?:\/\//, '')
  const osDisplayUrl = publicOrigin.replace(/^https?:\/\//, '').replace(/\/$/, '')

  useEffect(() => {
    let alive = true
    void get<WifiInfo>('/api/public/reception-qr/wifi-config')
      .then((w) => {
        if (alive && w?.ssid) setWifiSsid(w.ssid)
      })
      .catch(() => {})
    void QRCode.toDataURL(appDownloadUrl, {
      width: 680,
      margin: 2,
      errorCorrectionLevel: 'Q',
      color: { dark: '#071726', light: '#ffffff' },
    })
      .then((url) => {
        if (alive) setAppQr(url)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [appDownloadUrl])

  const scheduleNext = useCallback((delayMs: number) => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (stopRef.current) return
    timerRef.current = setTimeout(() => {
      void loadRef.current()
    }, delayMs)
  }, [])

  const show = useCallback(
    async (t: Tok) => {
      const link = qrLink(origin, t.token)
      const [screenData, printData] = await Promise.all([
        QRCode.toDataURL(link, {
          width: 520,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#0A192F', light: '#ffffff' },
        }),
        QRCode.toDataURL(link, {
          width: 760,
          margin: 2,
          errorCorrectionLevel: 'Q',
          color: { dark: '#071726', light: '#ffffff' },
        }),
      ])
      if (stopRef.current) return
      setImg(screenData)
      setPosterQr(printData)
      setTokInfo(t)
      setMode(t.mode)
      setLeft(t.expires_in)
      setErr(null)
      const nextDelaySec = t.mode === 'rotating' ? Math.max(2, t.expires_in - 1) : Math.max(15, t.expires_in - 5)
      scheduleNext(nextDelaySec * 1000)
    },
    [origin, scheduleNext],
  )

  useEffect(() => {
    stopRef.current = false
    const load = async () => {
      try {
        const t = await get<Tok>('/api/swk-ops/reception-token')
        if (stopRef.current) return
        await show(t)
      } catch (e: any) {
        if (!stopRef.current) {
          setErr(e)
          scheduleNext(10_000)
        }
      }
    }
    loadRef.current = load
    void load()
    const tick = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000)
    return () => {
      stopRef.current = true
      if (timerRef.current) clearTimeout(timerRef.current)
      clearInterval(tick)
    }
  }, [show, scheduleNext])

  const act = async (path: string, body?: unknown, ask?: string) => {
    if (ask && !(await dlg.confirm({ title: 'Confirm reception QR change', message: ask, ok: 'Confirm' }))) return
    setBusy(true)
    try {
      await show(await post<Tok>(path, body))
    } catch (e: any) {
      setErr(e)
    } finally {
      setBusy(false)
    }
  }

  const switchTab = (next: ViewTab) => {
    setTab(next)
    setSearchParams(next === 'screen' ? { view: 'screen' } : {}, { replace: true })
  }

  const printDuplexPoster = async () => {
    if (mode !== 'fixed') {
      const ok = await dlg.confirm({
        title: 'Switch to Fixed Wall QR Mode first?',
        message:
          'Rotating reception codes expire every 20–40 seconds and will not work on paper. Switch to Fixed Wall QR Mode now so the printed reception poster stays active?',
        ok: 'Switch to Fixed Mode & Print',
      })
      if (!ok) return
      setBusy(true)
      try {
        await show(await post<Tok>('/api/swk-ops/reception-token/mode', { mode: 'fixed' }))
      } catch (e: any) {
        setErr(e)
        setBusy(false)
        return
      }
      setBusy(false)
    }
    setTab('poster')
    setSideFilter('both')
    window.setTimeout(() => window.print(), 180)
  }

  const copyAppLink = async () => {
    try {
      await navigator.clipboard.writeText(appDownloadUrl)
      toast.ok(`Copied ${appDisplayUrl}`)
    } catch {
      toast.error('Could not copy link')
    }
  }

  const stepS = tokInfo?.step_s || 20
  const maxTtlS = tokInfo?.max_ttl_s || stepS * 2
  const pct = mode === 'rotating' ? Math.max(0, Math.min(100, Math.round((left / stepS) * 100))) : 100

  return (
    <div className="space-y-4">
      <div className="swk-poster-screen-only print:hidden space-y-4">
        <PageHeader
          icon={<QrCode size={22} />}
          title="Reception check-in display & duplex poster"
          subtitle={
            mode === 'fixed'
              ? 'Fixed wall QR mode is active. Print the 2-sided A4 reception poster below (Side 1: Attendance QR & Rules · Side 2: SWK OS Guide & Mobile App QR).'
              : `Anti-spoof short-TTL rotating QR (${stepS}s cycle) is active for live screens. Switch to Fixed mode to print the permanent reception poster.`
          }
        />
        {err && <ErrorBox error={err} />}

        {/* View Switcher + Mode Controls Toolbar */}
        <div className="swk-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--soft)] p-1 gap-1">
            <button
              type="button"
              onClick={() => switchTab('poster')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold border-0 cursor-pointer transition ${
                tab === 'poster'
                  ? 'bg-[#071726] text-white shadow-xs'
                  : 'bg-transparent text-ink hover:bg-white/70 dark:hover:bg-white/10'
              }`}
            >
              <FileText size={14} /> 2-Sided Printable Poster (A4 Duplex)
            </button>
            <button
              type="button"
              onClick={() => switchTab('screen')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold border-0 cursor-pointer transition ${
                tab === 'screen'
                  ? 'bg-[#071726] text-white shadow-xs'
                  : 'bg-transparent text-ink hover:bg-white/70 dark:hover:bg-white/10'
              }`}
            >
              <Monitor size={14} /> Live Monitor Display
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn outline"
              disabled={busy}
              onClick={() => void get<Tok>('/api/swk-ops/reception-token').then(show).catch(setErr)}
            >
              <RefreshCw size={14} /> Refresh
            </button>
            <button
              type="button"
              className="btn outline"
              onClick={() => void copyAppLink()}
            >
              <Copy size={14} /> Copy App QR Link
            </button>
            {mode === 'fixed' && (
              <button
                type="button"
                className="btn outline"
                disabled={busy}
                onClick={() =>
                  void act(
                    '/api/swk-ops/reception-token/regenerate',
                    undefined,
                    'Generate a NEW fixed code? Every printed copy of the previous code will stop working immediately and must be reprinted.',
                  )
                }
              >
                Regenerate Fixed Code
              </button>
            )}
            <button
              type="button"
              className="btn outline"
              disabled={busy}
              onClick={() =>
                void act(
                  '/api/swk-ops/reception-token/mode',
                  { mode: mode === 'fixed' ? 'rotating' : 'fixed' },
                  mode === 'fixed'
                    ? `Switch to short-TTL rotating mode (${stepS}s cycle)? Printed static posters will stop working immediately.`
                    : 'Switch to Fixed Wall QR mode so the printed 2-sided reception poster stays active permanently (until regenerated)?',
                )
              }
            >
              {mode === 'fixed' ? 'Switch to Rotating Mode' : 'Activate Fixed Wall QR'}
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={busy || !posterQr}
              onClick={() => void printDuplexPoster()}
            >
              <Printer size={14} /> Print Both Sides (A4 Duplex)
            </button>
          </div>
        </div>
      </div>

      {/* ============================================================ TAB 1: 2-SIDED PRINTABLE POSTER */}
      {tab === 'poster' && (
        <div className="space-y-4">
          <div className="swk-poster-screen-only print:hidden space-y-3">
            {mode !== 'fixed' ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/35 dark:border-amber-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
                  <div>
                    <div className="font-bold">Rotating QR Mode is currently active ({stepS}s expiry)</div>
                    <div className="opacity-90 mt-0.5">
                      For a printed reception stand poster, activate <b>Fixed Wall QR Mode</b> first so the printed code stays valid permanently until regenerated.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      '/api/swk-ops/reception-token/mode',
                      { mode: 'fixed' },
                      'Activate Fixed Wall QR mode for your printed reception poster?',
                    )
                  }
                  className="btn primary shrink-0"
                >
                  Activate Fixed Wall QR Now
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/35 dark:border-emerald-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950 dark:text-emerald-200">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 size={16} className="shrink-0 text-emerald-700 dark:text-emerald-300" />
                  <span>
                    <b>Live Fixed Reception QR Active.</b> Duplex Print Settings: <b>A4 · Portrait · Margins: None · Background Graphics: ON · Two-Sided (Flip on Long Edge)</b>.
                  </span>
                </div>
                <div className="inline-flex rounded-lg border border-emerald-300/80 bg-white/80 dark:bg-black/25 p-0.5 gap-0.5">
                  {(
                    [
                      ['both', 'Both Sides'],
                      ['front', 'Side 1 (Front)'],
                      ['back', 'Side 2 (Back)'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setSideFilter(k)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold border-0 cursor-pointer transition ${
                        sideFilter === k
                          ? 'bg-[#071726] text-white'
                          : 'bg-transparent text-emerald-950 dark:text-emerald-100 hover:bg-emerald-100/70'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="swk-poster-stage overflow-x-auto rounded-2xl border border-[var(--line)] bg-[#e9e6de] dark:bg-[#0d121a] p-4 sm:p-6">
            <ReceptionDuplexPoster
              attendanceQrDataUrl={posterQr}
              mobileAppQrDataUrl={appQr}
              mobileAppDisplayUrl={appDisplayUrl}
              osDisplayUrl={osDisplayUrl}
              wifiSsid={wifiSsid}
              qrMode={mode}
              sideFilter={sideFilter}
              officeLabel={tokInfo?.office_name ? `${tokInfo.office_name} · Reception` : 'Al Saqr HQ · 25th Floor Reception'}
            />
          </div>
        </div>
      )}

      {/* ============================================================ TAB 2: LIVE MONITOR SCREEN */}
      {tab === 'screen' && (
        <div className="swk-card p-6 flex flex-col items-center gap-4">
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold border ${
                mode === 'rotating'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
              }`}
            >
              <ShieldCheck size={14} />
              {mode === 'rotating'
                ? `Rotating AES-256-GCM · ${stepS}s Refresh · Max ${maxTtlS}s TTL`
                : 'Fixed Wall QR Mode Active'}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold bg-slate-100 text-slate-800 border border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
              <Wifi size={14} />
              Office Wi-Fi Locked ({wifiSsid})
            </span>
          </div>

          <div className="relative p-3 rounded-2xl bg-white border border-slate-200 shadow-sm">
            {img ? (
              <img
                src={img}
                alt="Check-in QR code"
                style={{ width: 'min(62vh, 460px)', maxWidth: '100%', borderRadius: 12, background: '#fff', display: 'block' }}
              />
            ) : (
              <div className="w-[320px] h-[320px] grid place-items-center text-muted text-sm">Loading encrypted QR…</div>
            )}
          </div>

          {mode === 'rotating' && (
            <div className="w-full max-w-[460px] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs font-semibold text-ink">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Timer size={14} className="text-[#047857] shrink-0" />
                  Next code in <span className="font-mono font-bold">{left}s</span>
                </span>
                <span className="text-muted whitespace-nowrap">Max {maxTtlS}s TTL · Office Wi-Fi + Live Camera</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700 ease-linear"
                  style={{
                    width: `${pct}%`,
                    background: left <= 5 ? '#d97706' : '#047857',
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
