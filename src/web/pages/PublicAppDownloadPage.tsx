import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Loader2,
  QrCode,
  RefreshCw,
  Share,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { resolveApiUrl } from '../lib/api'
import { saveBlobNow } from '../lib/previewGate'
import { BRAND } from '@/lib/brand'
import { SWK_COMPANY_ADDRESS, SWK_COMPANY_NAME, SWK_RERA_ORN } from '@shared/corporate-footer'

type AssetInfo = {
  name: string
  size: number
  updatedAt?: string
  downloadPath: string
}

type ReleasePayload = {
  available: boolean
  title?: string
  build?: string
  published_at?: string
  assets?: {
    androidApk?: AssetInfo | null
    androidAab?: AssetInfo | null
    iosIpa?: AssetInfo | null
    iosSim?: AssetInfo | null
  }
}

type PlatformKind = 'android' | 'ios' | 'desktop'
type DownloadStage = 'checking' | 'preparing' | 'downloading' | 'ready' | 'idle' | 'unavailable' | 'error'

function detectPlatform(): PlatformKind {
  if (typeof navigator === 'undefined') return 'desktop'
  const ua = navigator.userAgent || ''
  if (/android/i.test(ua)) return 'android'
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios'
  return 'desktop'
}

function fmtMb(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return ''
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Public, login-free SWK Properties Mobile App download page (/get-app, /download-app, /app).
 * Encoded in reception posters so staff see only SWK OS branding and a clean loading screen —
 * never any third-party repository or developer URLs.
 */
export default function PublicAppDownloadPage() {
  const [platform] = useState<PlatformKind>(detectPlatform)
  const [stage, setStage] = useState<DownloadStage>('checking')
  const [release, setRelease] = useState<ReleasePayload | null>(null)
  const [pct, setPct] = useState(0)
  const [loadedBytes, setLoadedBytes] = useState(0)
  const [totalBytes, setTotalBytes] = useState(0)
  const [statusLine, setStatusLine] = useState('Connecting to SWK Properties App Server…')
  const [errorMsg, setErrorMsg] = useState('')
  const [activeTarget, setActiveTarget] = useState<'android' | 'ios'>('android')

  const releaseRef = useRef<ReleasePayload | null>(null)
  const readyBlobRef = useRef<{ blob: Blob; filename: string } | null>(null)
  const autoStartedRef = useRef(false)
  const autoTimerRef = useRef<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const startStreamDownload = useCallback(async (target: 'android' | 'ios', relOverride?: ReleasePayload | null) => {
    const rel = relOverride ?? releaseRef.current
    const asset = target === 'android' ? rel?.assets?.androidApk : rel?.assets?.iosIpa
    const downloadPath = asset?.downloadPath || (target === 'android' ? '/api/public/app/android.apk' : '/api/public/app/ios.ipa')
    const filename = target === 'android' ? 'SWK-Properties-Android.apk' : 'SWK-Properties-iOS.ipa'
    const mime = target === 'android' ? 'application/vnd.android.package-archive' : 'application/octet-stream'

    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl

    setActiveTarget(target)
    setErrorMsg('')
    setPct(0)
    setLoadedBytes(0)
    setTotalBytes(asset?.size || 0)
    setStage('preparing')
    setStatusLine(target === 'android' ? 'Preparing SWK Properties for Android…' : 'Preparing SWK Properties for iOS…')

    try {
      const res = await fetch(resolveApiUrl(downloadPath), { signal: ctrl.signal })
      if (!res.ok || !res.body) {
        const msg = await res.json().then((j: any) => j?.error || j?.message).catch(() => null)
        throw new Error(msg || 'The official app package is being prepared. Please try again shortly.')
      }
      const headerTotal = Number(res.headers.get('content-length')) || asset?.size || 0
      setTotalBytes(headerTotal)
      setStage('downloading')
      setStatusLine(target === 'android' ? 'Downloading official Android installer…' : 'Downloading official iOS package…')

      const reader = res.body.getReader()
      const parts: BlobPart[] = []
      let got = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          parts.push(value)
          got += value.length
          setLoadedBytes(got)
          if (headerTotal > 0) {
            setPct(Math.min(100, Math.round((got / headerTotal) * 100)))
          }
        }
      }

      const blob = new Blob(parts, { type: mime })
      readyBlobRef.current = { blob, filename }
      setPct(100)
      setStage('ready')
      setStatusLine(`Ready — ${filename} downloaded`)
      saveBlobNow(blob, filename)
    } catch (e: any) {
      if (e?.name === 'AbortError') return
      setStage('error')
      setErrorMsg(e?.message || 'Unable to prepare the app installer right now. Please try again.')
      setStatusLine('Download interrupted')
    }
  }, [])

  const checkRelease = useCallback(async () => {
    setStage('checking')
    setErrorMsg('')
    setStatusLine('Connecting to SWK Properties App Server…')
    try {
      const res = await fetch(resolveApiUrl('/api/public/app/mobile-release.json'), { cache: 'no-store' })
      if (!res.ok) throw new Error('Unable to reach SWK Properties App Server.')
      const data = (await res.json()) as ReleasePayload
      releaseRef.current = data
      setRelease(data)

      const hasAndroid = Boolean(data?.available && data?.assets?.androidApk)
      const hasIos = Boolean(data?.available && data?.assets?.iosIpa)

      if (!hasAndroid && !hasIos) {
        setStage('unavailable')
        setStatusLine('Official mobile package is currently updating')
        return
      }

      if (platform === 'android' && hasAndroid && !autoStartedRef.current) {
        autoStartedRef.current = true
        setStatusLine('Latest Android build verified — starting download…')
        autoTimerRef.current = window.setTimeout(() => {
          void startStreamDownload('android', data)
        }, 450)
        return
      }

      setStage('idle')
      setStatusLine(platform === 'ios' ? 'SWK Properties OS for iPhone & iPad' : 'Official SWK Properties OS Mobile App')
    } catch {
      setStage('unavailable')
      setStatusLine('Official mobile package is currently updating')
    }
  }, [platform, startStreamDownload])

  useEffect(() => {
    void checkRelease()
    return () => {
      if (autoTimerRef.current) clearTimeout(autoTimerRef.current)
      abortRef.current?.abort()
    }
  }, [checkRelease])

  const triggerReadySave = () => {
    if (readyBlobRef.current) {
      saveBlobNow(readyBlobRef.current.blob, readyBlobRef.current.filename)
      return
    }
    void startStreamDownload(activeTarget)
  }

  const isLoading = stage === 'checking' || stage === 'preparing' || stage === 'downloading'
  const apkMeta = release?.assets?.androidApk || null
  const ipaMeta = release?.assets?.iosIpa || null

  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 py-8 text-white"
      style={{
        background:
          'radial-gradient(circle at 18% 12%, rgba(43, 133, 190, 0.24), transparent 44%), radial-gradient(circle at 86% 88%, rgba(200, 168, 112, 0.14), transparent 42%), linear-gradient(160deg, #061322 0%, #0A192F 54%, #0E223D 100%)',
      }}
    >
      <div className="w-full max-w-[460px] rounded-[22px] border border-white/14 bg-[#081627]/92 shadow-[0_32px_90px_-24px_rgba(0,0,0,0.75)] overflow-hidden backdrop-blur-xl">
        {/* Top Brand Accent Bar */}
        <div
          aria-hidden="true"
          className="h-[4px] w-full"
          style={{ background: 'linear-gradient(90deg, #0A192F 0%, #144272 55%, #2B85BE 82%, #C8A870 100%)' }}
        />

        {/* Header */}
        <div className="px-6 pt-6 pb-4 flex items-center justify-between gap-3 border-b border-white/10">
          <img
            src={BRAND.logoDark}
            alt="SWK Properties LLC"
            className="h-9 w-auto object-contain"
          />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#5e9ed2]/40 bg-[#144272]/45 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#c7e3fa]">
            <ShieldCheck size={12} /> Official App
          </span>
        </div>

        {/* Main Content */}
        <div className="px-6 py-7 flex flex-col items-center text-center gap-5">
          {/* App Icon + Pulse Ring while Loading */}
          <div className="relative flex items-center justify-center">
            {isLoading && (
              <span
                aria-hidden="true"
                className="absolute -inset-2.5 rounded-[28px] border border-[#5e9ed2]/45 animate-pulse"
              />
            )}
            <img
              src={BRAND.appIcon}
              alt="SWK Properties OS App Icon"
              className={`size-24 object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)] ${isLoading ? 'animate-pulse' : ''}`}
            />
          </div>

          <div className="space-y-1.5">
            <h1 className="m-0 font-display text-[22px] font-extrabold tracking-[-0.02em] text-white">
              SWK Properties OS
            </h1>
            <p className="m-0 text-xs font-medium text-[#b9d4ec]" role="status" aria-live="polite">
              {statusLine}
            </p>
          </div>

          {/* Active Loading / Preparing / Downloading Progress Panel */}
          {isLoading && (
            <div className="w-full rounded-2xl border border-white/12 bg-white/[0.05] p-4 space-y-3">
              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-white">
                <Loader2 size={15} className="animate-spin text-[#72bfe8]" />
                <span>
                  {stage === 'checking'
                    ? 'Verifying official SWK Properties release…'
                    : stage === 'preparing'
                      ? 'Preparing secure download…'
                      : pct > 0
                        ? `Downloading… ${pct}%`
                        : 'Downloading official installer…'}
                </span>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full rounded-full transition-[width] duration-200"
                  style={{
                    width: `${stage === 'downloading' ? Math.max(pct, 8) : stage === 'preparing' ? 22 : 14}%`,
                    background: 'linear-gradient(90deg, #2B85BE 0%, #72BFE8 65%, #C8A870 100%)',
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-white/60">
                <span>Direct SWK OS Delivery</span>
                <span>
                  {loadedBytes > 0 && totalBytes > 0
                    ? `${fmtMb(loadedBytes)} / ${fmtMb(totalBytes)}`
                    : totalBytes > 0
                      ? fmtMb(totalBytes)
                      : 'Please wait a moment…'}
                </span>
              </div>
            </div>
          )}

          {/* Download Ready State */}
          {stage === 'ready' && (
            <div className="w-full space-y-4">
              <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/12 p-4 text-left space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <CheckCircle2 size={17} className="shrink-0" />
                  <span>Installer Ready</span>
                </div>
                <ol className="m-0 pl-4 space-y-1.5 text-xs text-white/85 leading-relaxed">
                  <li>Open <b>{readyBlobRef.current?.filename || 'SWK-Properties-Android.apk'}</b> from your browser Downloads bar.</li>
                  <li>If prompted, tap <b>Settings → Allow from this source</b>, then tap <b>Install</b>.</li>
                  <li>Launch <b>SWK Properties OS</b> and sign in with your <code>@swk.properties</code> email.</li>
                </ol>
              </div>

              <button
                type="button"
                onClick={triggerReadySave}
                className="w-full h-12 rounded-xl border-0 bg-[#166534] hover:bg-[#15803d] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-lg"
              >
                <Download size={16} /> Save Installer Again
              </button>

              <a
                href={resolveApiUrl(activeTarget === 'android' ? '/api/public/app/android.apk' : '/api/public/app/ios.ipa')}
                download={activeTarget === 'android' ? 'SWK-Properties-Android.apk' : 'SWK-Properties-iOS.ipa'}
                className="block text-[11.5px] font-semibold text-[#9ec5e6] hover:text-white underline"
              >
                Didn&apos;t start? Tap for direct browser download
              </a>
            </div>
          )}

          {/* Error State */}
          {stage === 'error' && (
            <div className="w-full space-y-3">
              <div className="rounded-2xl border border-rose-400/30 bg-rose-500/12 p-4 text-xs text-rose-100 leading-relaxed">
                {errorMsg}
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void startStreamDownload(activeTarget)}
                  className="w-full h-11 rounded-xl border-0 bg-[#144272] hover:bg-[#1c5691] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <RefreshCw size={14} /> Retry Download
                </button>
                <a
                  href={resolveApiUrl(activeTarget === 'android' ? '/api/public/app/android.apk' : '/api/public/app/ios.ipa')}
                  download={activeTarget === 'android' ? 'SWK-Properties-Android.apk' : 'SWK-Properties-iOS.ipa'}
                  className="w-full h-10 rounded-xl border border-white/18 bg-white/[0.07] hover:bg-white/[0.12] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 no-underline transition"
                >
                  <Download size={14} /> Direct Browser Download
                </a>
              </div>
            </div>
          )}

          {/* Idle / Platform-specific Action Cards (iOS, Desktop, or Manual Android) */}
          {stage === 'idle' && (
            <div className="w-full space-y-3.5 text-left">
              {(platform === 'android' || platform === 'desktop') && apkMeta && (
                <div className="rounded-2xl border border-white/14 bg-white/[0.05] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Smartphone size={16} className="text-[#72bfe8]" />
                      <span className="text-sm font-bold text-white">Android App</span>
                    </div>
                    <span className="rounded-full bg-[#166534]/40 border border-emerald-400/35 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                      {fmtMb(apkMeta.size) || 'Official APK'}
                    </span>
                  </div>
                  <p className="m-0 text-[11.5px] text-white/75 leading-relaxed">
                    Direct official installer for Android phones with live QR Check-In, Inside Chat, Voice Calls, and Field Duty GPS.
                  </p>
                  <button
                    type="button"
                    onClick={() => void startStreamDownload('android')}
                    className="w-full h-11 rounded-xl border-0 bg-[#166534] hover:bg-[#15803d] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-md"
                  >
                    <Download size={15} /> Download SWK OS for Android
                  </button>
                </div>
              )}

              {(platform === 'ios' || platform === 'desktop') && (
                <div className="rounded-2xl border border-white/14 bg-white/[0.05] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Smartphone size={16} className="text-[#c8a870]" />
                      <span className="text-sm font-bold text-white">iPhone &amp; iPad (iOS)</span>
                    </div>
                    <span className="rounded-full bg-[#c8a870]/20 border border-[#c8a870]/40 px-2.5 py-0.5 text-[10px] font-bold text-[#f0dab0]">
                      Instant Install
                    </span>
                  </div>
                  <ol className="m-0 pl-4 space-y-1.5 text-[11.5px] text-white/80 leading-relaxed">
                    <li>Open SWK OS in <b>Safari</b> using the button below.</li>
                    <li>
                      Tap the <b>Share</b> button (<Share size={11} className="inline -mt-0.5 text-[#72bfe8]" />) at the bottom of Safari.
                    </li>
                    <li>
                      Choose <b>Add to Home Screen</b> → tap <b>Add</b> for full-screen app access.
                    </li>
                  </ol>
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <Link
                      to="/login"
                      className="flex-1 min-w-[140px] h-10 rounded-xl bg-[#144272] hover:bg-[#1b5288] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 no-underline transition"
                    >
                      Open SWK OS <ArrowRight size={14} />
                    </Link>
                    {ipaMeta && (
                      <button
                        type="button"
                        onClick={() => void startStreamDownload('ios')}
                        className="h-10 px-3.5 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        <Download size={13} /> iOS IPA ({fmtMb(ipaMeta.size)})
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Temporarily Unavailable Fallback (Never mentions external repositories) */}
          {stage === 'unavailable' && (
            <div className="w-full space-y-3">
              <div className="rounded-2xl border border-[#c8a870]/35 bg-[#c8a870]/10 p-4 text-xs text-[#f5e6c8] leading-relaxed">
                The latest SWK Properties Mobile App installer is currently updating. Tap <b>Retry</b> in a moment, or sign in immediately via SWK OS Web below.
              </div>
              <button
                type="button"
                onClick={() => void checkRelease()}
                className="w-full h-11 rounded-xl border-0 bg-[#144272] hover:bg-[#1b5288] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <RefreshCw size={14} /> Check Again
              </button>
            </div>
          )}

          {/* Always-Available Quick Links */}
          <div className="w-full pt-3 border-t border-white/10 grid grid-cols-2 gap-2.5">
            <Link
              to="/reception-qr"
              className="h-10 rounded-xl border border-white/16 bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 no-underline transition"
            >
              <QrCode size={14} className="text-[#72bfe8]" /> Office Check-In
            </Link>
            <Link
              to="/login"
              className="h-10 rounded-xl border border-white/16 bg-white/[0.06] hover:bg-white/[0.12] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 no-underline transition"
            >
              Sign In to OS <ArrowRight size={13} className="text-[#c8a870]" />
            </Link>
          </div>
        </div>

        {/* Corporate Footer */}
        <div className="px-6 py-3.5 bg-[#050f1c] border-t border-white/8 text-center text-[10.5px] text-white/55 space-y-0.5">
          <div className="font-semibold text-white/75">
            {SWK_COMPANY_NAME} · RERA ORN {SWK_RERA_ORN}
          </div>
          <div>{SWK_COMPANY_ADDRESS}</div>
        </div>
      </div>
    </div>
  )
}
