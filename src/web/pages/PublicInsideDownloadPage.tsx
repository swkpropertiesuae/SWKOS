import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import {
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  MessageSquare,
  PhoneCall,
  QrCode,
  RefreshCw,
  Share,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { resolveApiUrl } from '../lib/api'
import { saveBlobNow } from '../lib/previewGate'
import { BRAND } from '@/lib/brand'
import { Animated3dAppIcon } from '../components/Animated3dAppIcon'
import { SWK_COMPANY_ADDRESS, SWK_COMPANY_NAME, SWK_RERA_ORN } from '@shared/corporate-footer'

type AssetInfo = {
  name: string
  size: number
  updatedAt?: string
  downloadPath: string
}

type InsideReleasePayload = {
  available: boolean
  pwaAvailable?: boolean
  launchPath?: string
  title?: string
  build?: string
  published_at?: string
  assets?: {
    androidApk?: AssetInfo | null
    androidAab?: AssetInfo | null
    iosIpa?: AssetInfo | null
  }
}

type PlatformKind = 'android' | 'ios' | 'desktop'
type DownloadStage = 'checking' | 'preparing' | 'downloading' | 'ready' | 'idle' | 'error'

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
 * Public, login-free Standalone SWK Inside App download & install page (/get-inside, /download-inside, /inside-app).
 * Serves both the dedicated standalone Android APK (/api/public/app/inside-android.apk) and 1-tap standalone
 * PWA installation for Desktop, Android & iPhone with zero third-party or developer links exposed.
 */
export default function PublicInsideDownloadPage() {
  const [platform] = useState<PlatformKind>(detectPlatform)
  const [stage, setStage] = useState<DownloadStage>('checking')
  const [release, setRelease] = useState<InsideReleasePayload | null>(null)
  const [pct, setPct] = useState(0)
  const [loadedBytes, setLoadedBytes] = useState(0)
  const [totalBytes, setTotalBytes] = useState(0)
  const [statusLine, setStatusLine] = useState('Connecting to SWK Inside App Server…')
  const [errorMsg, setErrorMsg] = useState('')
  const [installPrompt, setInstallPrompt] = useState<any>(null)
  const [installedPwa, setInstalledPwa] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [qrUrl, setQrUrl] = useState('')

  const releaseRef = useRef<InsideReleasePayload | null>(null)
  const readyBlobRef = useRef<{ blob: Blob; filename: string } | null>(null)
  const autoStartedRef = useRef(false)
  const autoTimerRef = useRef<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const origin =
    typeof window !== 'undefined' &&
    !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(window.location.origin) &&
    !window.location.origin.startsWith('capacitor://')
      ? window.location.origin
      : 'https://os.swk.properties'
  const pageUrl = `${origin.replace(/\/$/, '')}/get-inside`

  useEffect(() => {
    const onBip = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e)
    }
    const onInstalled = () => {
      setInstalledPwa(true)
      setInstallPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', onBip)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBip)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  useEffect(() => {
    if (!showQr || qrUrl) return
    void QRCode.toDataURL(pageUrl, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: 'Q',
      color: { dark: '#071726', light: '#ffffff' },
    })
      .then(setQrUrl)
      .catch(() => {})
  }, [showQr, qrUrl, pageUrl])

  const startApkDownload = useCallback(async (relOverride?: InsideReleasePayload | null) => {
    const rel = relOverride ?? releaseRef.current
    const asset = rel?.assets?.androidApk
    const downloadPath = asset?.downloadPath || '/api/public/app/inside-android.apk'
    const filename = 'SWK-Inside-Android.apk'

    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl

    setErrorMsg('')
    setPct(0)
    setLoadedBytes(0)
    setTotalBytes(asset?.size || 0)
    setStage('preparing')
    setStatusLine('Preparing Standalone SWK Inside for Android…')

    try {
      const res = await fetch(resolveApiUrl(downloadPath), { signal: ctrl.signal })
      if (!res.ok || !res.body) {
        const msg = await res.json().then((j: any) => j?.error || j?.message).catch(() => null)
        throw new Error(msg || 'Standalone APK is still preparing — use Instant Standalone Install below right now.')
      }
      const headerTotal = Number(res.headers.get('content-length')) || asset?.size || 0
      setTotalBytes(headerTotal)
      setStage('downloading')
      setStatusLine('Downloading official SWK Inside Android APK…')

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
          if (headerTotal > 0) setPct(Math.min(100, Math.round((got / headerTotal) * 100)))
        }
      }

      const blob = new Blob(parts, { type: 'application/vnd.android.package-archive' })
      readyBlobRef.current = { blob, filename }
      setPct(100)
      setStage('ready')
      setStatusLine(`Ready — ${filename} downloaded`)
      saveBlobNow(blob, filename)
    } catch (e: any) {
      if (e?.name === 'AbortError') return
      setStage('error')
      setErrorMsg(e?.message || 'Unable to download the standalone APK right now.')
      setStatusLine('APK download interrupted')
    }
  }, [])

  const checkRelease = useCallback(async () => {
    setStage('checking')
    setErrorMsg('')
    setStatusLine('Connecting to SWK Inside App Server…')
    try {
      const res = await fetch(resolveApiUrl('/api/public/app/inside-release.json'), { cache: 'no-store' })
      if (!res.ok) throw new Error('Unable to reach SWK Inside App Server.')
      const data = (await res.json()) as InsideReleasePayload
      releaseRef.current = data
      setRelease(data)

      const hasApk = Boolean(data?.available && data?.assets?.androidApk)
      if (platform === 'android' && hasApk && !autoStartedRef.current) {
        autoStartedRef.current = true
        setStatusLine('Standalone Android APK verified — starting download…')
        autoTimerRef.current = window.setTimeout(() => {
          void startApkDownload(data)
        }, 450)
        return
      }

      setStage('idle')
      setStatusLine(
        platform === 'ios'
          ? 'Standalone SWK Inside for iPhone & iPad'
          : 'Official Standalone SWK Inside Communications App',
      )
    } catch {
      setStage('idle')
      setStatusLine('Official Standalone SWK Inside Communications App')
    }
  }, [platform, startApkDownload])

  useEffect(() => {
    void checkRelease()
    return () => {
      if (autoTimerRef.current) clearTimeout(autoTimerRef.current)
      abortRef.current?.abort()
    }
  }, [checkRelease])

  const triggerPwaInstall = async () => {
    if (!installPrompt) return
    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice?.outcome === 'accepted') setInstalledPwa(true)
    } finally {
      setInstallPrompt(null)
    }
  }

  const triggerReadySave = () => {
    if (readyBlobRef.current) {
      saveBlobNow(readyBlobRef.current.blob, readyBlobRef.current.filename)
      return
    }
    void startApkDownload()
  }

  const isLoading = stage === 'checking' || stage === 'preparing' || stage === 'downloading'
  const apkMeta = release?.assets?.androidApk || null

  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 py-8 text-white"
      style={{
        background:
          'radial-gradient(circle at 20% 10%, rgba(200, 168, 112, 0.20), transparent 42%), radial-gradient(circle at 82% 85%, rgba(16, 185, 129, 0.16), transparent 44%), linear-gradient(160deg, #050E1B 0%, #0A192F 54%, #0E2642 100%)',
      }}
    >
      <div className="w-full max-w-[476px] rounded-[24px] border border-[#c8a870]/28 bg-[#071526]/92 shadow-[0_32px_90px_-24px_rgba(0,0,0,0.82)] overflow-hidden backdrop-blur-xl">
        {/* Top Metallic Gold-Sapphire Accent Bar */}
        <div
          aria-hidden="true"
          className="h-[4px] w-full"
          style={{ background: 'linear-gradient(90deg, #0A192F 0%, #144272 32%, #C8A870 72%, #22C55E 100%)' }}
        />

        {/* Header */}
        <div className="px-6 pt-5 pb-4 flex items-center justify-between gap-3 border-b border-white/10">
          <img
            src={BRAND.logoDark}
            alt={SWK_COMPANY_NAME}
            className="h-9 w-auto object-contain"
          />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c8a870]/45 bg-[#c8a870]/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f5dfb4]">
            <ShieldCheck size={12} /> Standalone App
          </span>
        </div>

        {/* Main Content */}
        <div className="px-6 py-7 flex flex-col items-center text-center gap-5">
          {/* Dedicated Sculpted 3D SWK Inside App Icon */}
          <div className="relative flex items-center justify-center py-1">
            <Animated3dAppIcon
              src={BRAND.insideIcon}
              size={98}
              loading={isLoading}
              priority
              alt="SWK Inside Standalone App Icon"
            />
          </div>

          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#c8a870]">
              Unified Communications · Direct SWK Delivery
            </div>
            <h1 className="m-0 font-display text-[24px] font-extrabold tracking-[-0.025em] text-white">
              SWK Inside
            </h1>
            <p className="m-0 text-xs font-medium text-[#b9d4ec]" role="status" aria-live="polite">
              {statusLine}
            </p>
          </div>

          {/* Capability Chips */}
          <div className="grid grid-cols-3 gap-2 w-full text-[11px] font-semibold text-white/90">
            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 flex flex-col items-center gap-1">
              <MessageSquare size={14} className="text-[#c8a870]" />
              <span>Team Chat</span>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 flex flex-col items-center gap-1">
              <PhoneCall size={14} className="text-emerald-400" />
              <span>Cloud PBX</span>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 flex flex-col items-center gap-1">
              <Lock size={14} className="text-[#72bfe8]" />
              <span>Leads Vault</span>
            </div>
          </div>

          {/* Active Loading / Downloading Panel */}
          {isLoading && (
            <div className="w-full rounded-2xl border border-white/12 bg-white/[0.05] p-4 space-y-3">
              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-white">
                <Loader2 size={15} className="animate-spin text-[#c8a870]" />
                <span>
                  {stage === 'checking'
                    ? 'Verifying official SWK Inside build…'
                    : stage === 'preparing'
                      ? 'Preparing standalone Android installer…'
                      : pct > 0
                        ? `Downloading… ${pct}%`
                        : 'Downloading SWK Inside APK…'}
                </span>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full rounded-full transition-[width] duration-200"
                  style={{
                    width: `${stage === 'downloading' ? Math.max(pct, 8) : stage === 'preparing' ? 22 : 14}%`,
                    background: 'linear-gradient(90deg, #C8A870 0%, #34D399 65%, #72BFE8 100%)',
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

          {/* APK Downloaded & Ready */}
          {stage === 'ready' && (
            <div className="w-full space-y-3.5">
              <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/12 p-4 text-left space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <CheckCircle2 size={17} className="shrink-0" />
                  <span>SWK Inside Installer Ready</span>
                </div>
                <ol className="m-0 pl-4 space-y-1.5 text-xs text-white/85 leading-relaxed">
                  <li>Open <b>SWK-Inside-Android.apk</b> from your browser Downloads bar.</li>
                  <li>Tap <b>Install</b> (if asked, enable <b>Allow from this source</b>).</li>
                  <li>Launch <b>SWK Inside</b> from your home screen and sign in with your company email.</li>
                </ol>
              </div>
              <button
                type="button"
                onClick={triggerReadySave}
                className="w-full h-11 rounded-xl border-0 bg-[#166534] hover:bg-[#15803d] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-lg"
              >
                <Download size={16} /> Save SWK-Inside-Android.apk Again
              </button>
            </div>
          )}

          {/* Error Notice */}
          {stage === 'error' && (
            <div className="w-full rounded-2xl border border-amber-400/35 bg-amber-500/12 p-3.5 text-left text-xs text-amber-100 space-y-2">
              <div className="font-bold text-amber-200">{errorMsg}</div>
              <button
                type="button"
                onClick={() => void checkRelease()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
              >
                <RefreshCw size={12} /> Check Again
              </button>
            </div>
          )}

          {/* Installed Confirmation */}
          {installedPwa && (
            <div className="w-full rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-200 flex items-center justify-center gap-2">
              <CheckCircle2 size={16} /> SWK Inside is now installed on your device!
            </div>
          )}

          {/* Action Cards (Android APK + 1-Tap Standalone Install + iOS Safari) */}
          {!isLoading && (
            <div className="w-full space-y-3 text-left">
              {/* Primary 1-Tap Standalone Install (Desktop & Android Chrome/Edge) */}
              {platform !== 'ios' && (
                <div className="rounded-2xl border border-[#c8a870]/35 bg-white/[0.05] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                      <Smartphone size={14} className="text-[#c8a870]" />
                      {platform === 'android' ? 'Android Standalone App' : 'Desktop & Android Standalone App'}
                    </span>
                    <span className="rounded-full bg-[#c8a870]/20 border border-[#c8a870]/40 px-2 py-0.5 text-[10px] font-bold text-[#f5dfb4]">
                      {apkMeta ? `APK · ${fmtMb(apkMeta.size)}` : 'Instant Install'}
                    </span>
                  </div>

                  <p className="m-0 text-[11.5px] text-white/75 leading-relaxed">
                    Installs <b>SWK Inside</b> as its own standalone app with the 3D icon, separate window, live chat, Cloud PBX softphone, and Leads Vault — works side-by-side with SWK OS.
                  </p>

                  <div className="flex flex-col gap-2">
                    {apkMeta && (
                      <button
                        type="button"
                        onClick={() => void startApkDownload()}
                        className="w-full h-11 rounded-xl border-0 bg-[#166534] hover:bg-[#15803d] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-md"
                      >
                        <Download size={15} /> Download SWK Inside Android APK ({fmtMb(apkMeta.size)})
                      </button>
                    )}

                    {installPrompt ? (
                      <button
                        type="button"
                        onClick={() => void triggerPwaInstall()}
                        className="w-full h-11 rounded-xl border-0 bg-[#C8A870] hover:bg-[#d8bb86] text-[#071726] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-md"
                      >
                        <Download size={15} /> Install Standalone SWK Inside Now
                      </button>
                    ) : (
                      <a
                        href="/inside?tab=chat"
                        className="w-full h-11 rounded-xl border-0 bg-[#C8A870] hover:bg-[#d8bb86] text-[#071726] text-xs font-extrabold inline-flex items-center justify-center gap-2 no-underline transition shadow-md"
                      >
                        <ExternalLink size={15} /> Open &amp; Install SWK Inside App
                      </a>
                    )}
                  </div>

                  {!installPrompt && !apkMeta && (
                    <div className="text-[11px] text-white/65 leading-relaxed">
                      In Chrome or Edge: open the link above, then click the <b>Install</b> icon in the address bar (Desktop) or tap <b>⋮ → Install app</b> (Android).
                    </div>
                  )}
                </div>
              )}

              {/* iPhone & iPad Standalone Install Card */}
              <div className="rounded-2xl border border-white/14 bg-white/[0.04] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <Smartphone size={14} className="text-[#72bfe8]" /> iPhone &amp; iPad (Safari)
                  </span>
                  <span className="rounded-full bg-[#144272]/60 border border-[#5e9ed2]/35 px-2 py-0.5 text-[10px] font-bold text-[#c7e3fa]">
                    3D Home Icon
                  </span>
                </div>
                <ol className="m-0 pl-4 space-y-1 text-[11.5px] text-white/80 leading-relaxed">
                  <li>Open <b>SWK Inside</b> in <b>Safari</b> using the button below.</li>
                  <li>Tap the <Share size={11} className="inline -mt-0.5 text-[#72bfe8]" /> <b>Share</b> button at the bottom of Safari.</li>
                  <li>Tap <b>Add to Home Screen</b> → <b>Add</b> for a full-screen standalone app.</li>
                </ol>
                <a
                  href="/inside?tab=chat"
                  className="mt-1 w-full h-10 rounded-xl bg-[#144272] hover:bg-[#1a528a] border border-[#5e9ed2]/40 text-white text-xs font-bold inline-flex items-center justify-center gap-2 no-underline transition"
                >
                  Open SWK Inside in Safari <ArrowRight size={14} />
                </a>
              </div>

              {/* Phone QR Toggle (helpful when viewing on desktop) */}
              {platform === 'desktop' && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                  <button
                    type="button"
                    onClick={() => setShowQr(s => !s)}
                    className="w-full flex items-center justify-between text-xs font-bold text-[#c7e3fa] bg-transparent border-0 cursor-pointer px-1"
                  >
                    <span className="inline-flex items-center gap-2">
                      <QrCode size={14} className="text-[#c8a870]" /> Scan QR on Your Phone
                    </span>
                    <span className="text-[11px] text-white/55">{showQr ? 'Hide' : 'Show QR'}</span>
                  </button>
                  {showQr && qrUrl && (
                    <div className="mt-3 flex items-center gap-3.5 pt-3 border-t border-white/10">
                      <div className="rounded-xl bg-white p-2 shrink-0">
                        <img src={qrUrl} alt="Scan to get SWK Inside App" className="size-24 block rounded-md" />
                      </div>
                      <div className="text-[11px] text-white/75 leading-relaxed">
                        Point any Android or iPhone camera at this QR code to open{' '}
                        <code className="font-mono text-[#f5dfb4]">{pageUrl.replace(/^https?:\/\//, '')}</code> directly.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Quick Footer Links */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  to="/get-app"
                  className="h-9 rounded-xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] text-white/85 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 no-underline transition"
                >
                  <Smartphone size={13} className="text-[#72bfe8]" /> Full SWK OS App
                </Link>
                <Link
                  to="/login"
                  className="h-9 rounded-xl border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] text-white/85 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 no-underline transition"
                >
                  Sign In to OS <ArrowRight size={13} className="text-[#c8a870]" />
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Clean Corporate Footer (zero third-party links) */}
        <div className="px-6 py-3.5 border-t border-white/10 bg-black/25 text-center text-[10.5px] text-white/55 leading-relaxed">
          <div className="font-semibold text-white/75">
            {SWK_COMPANY_NAME} · RERA ORN {SWK_RERA_ORN}
          </div>
          <div>{SWK_COMPANY_ADDRESS}</div>
        </div>
      </div>
    </div>
  )
}
