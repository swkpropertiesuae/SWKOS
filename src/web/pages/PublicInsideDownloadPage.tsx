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
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { resolveApiUrl } from '../lib/api'
import { saveBlobNow } from '../lib/previewGate'
import { BRAND } from '@/lib/brand'
import { Animated3dAppIcon } from '../components/Animated3dAppIcon'
import { IphoneInstallSteps } from '../components/InstallGuide'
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
  version?: string | null
  buildNumber?: number | null
  build?: string
  published_at?: string
  assets?: {
    androidApk?: AssetInfo | null
    androidAab?: AssetInfo | null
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
  const [statusLine, setStatusLine] = useState('Checking for the latest version…')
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
    setStatusLine('Checking for the latest version…')
    try {
      const res = await fetch(resolveApiUrl('/api/public/app/inside-release.json'), { cache: 'no-store' })
      if (!res.ok) throw new Error('Could not reach SWK.')
      const data = (await res.json()) as InsideReleasePayload
      releaseRef.current = data
      setRelease(data)

      const hasApk = Boolean(data?.available && data?.assets?.androidApk)
      if (platform === 'android' && hasApk && !autoStartedRef.current) {
        autoStartedRef.current = true
        setStatusLine('Latest version found. Starting download…')
        autoTimerRef.current = window.setTimeout(() => {
          void startApkDownload(data)
        }, 450)
        return
      }

      setStage('idle')
      setStatusLine(platform === 'ios' ? 'Install SWK Inside on your iPhone' : 'Chat, calls and leads for the SWK team')
    } catch {
      setStage('idle')
      setStatusLine('Chat, calls and leads for the SWK team')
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
    <div className="swk-getapp">
      <div className="swk-getapp-card">
        <div className="swk-getapp-head">
          <img src={BRAND.logoLight} alt={SWK_COMPANY_NAME} className="h-8 w-auto object-contain" />
          <span className="swk-getapp-badge"><ShieldCheck size={12} /> Official app</span>
        </div>

        <div className="swk-getapp-main">
          <Animated3dAppIcon src={BRAND.insideIcon} size={84} loading={isLoading} priority alt="SWK Inside app icon" />
          <div className="text-center">
            <h1 className="swk-getapp-title">SWK Inside</h1>
            {(release?.version || release?.buildNumber != null) && (
              <div className="mt-1 inline-flex items-center rounded-full bg-[var(--soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--primary)]">
                {[release?.version ? `v${release.version}` : '', release?.buildNumber != null ? `Build ${release.buildNumber}` : ''].filter(Boolean).join(' · ')}
              </div>
            )}
            <p className="swk-getapp-status" role="status" aria-live="polite">{statusLine}</p>
          </div>

          <div className="grid grid-cols-3 gap-2 w-full text-[12px] font-semibold text-[var(--ink)]">
            <div className="swk-getapp-panel !gap-1 !p-2.5 justify-items-center"><MessageSquare size={15} className="text-[var(--primary)]" /><span>Chat</span></div>
            <div className="swk-getapp-panel !gap-1 !p-2.5 justify-items-center"><PhoneCall size={15} className="text-[var(--primary)]" /><span>Calls</span></div>
            <div className="swk-getapp-panel !gap-1 !p-2.5 justify-items-center"><Lock size={15} className="text-[var(--primary)]" /><span>My leads</span></div>
          </div>

          {isLoading && (
            <div className="swk-getapp-panel">
              <div className="flex items-center justify-center gap-2 text-sm font-semibold text-[var(--ink)]">
                <Loader2 size={16} className="animate-spin text-[var(--primary)]" />
                <span>{stage === 'checking' ? 'Checking…' : stage === 'preparing' ? 'Preparing…' : pct > 0 ? `Downloading… ${pct}%` : 'Downloading…'}</span>
              </div>
              <div className="swk-getapp-bar"><div style={{ width: `${stage === 'downloading' ? Math.max(pct, 8) : stage === 'preparing' ? 22 : 14}%` }} /></div>
              <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                <span>From SWK directly</span>
                <span>{loadedBytes > 0 && totalBytes > 0 ? `${fmtMb(loadedBytes)} of ${fmtMb(totalBytes)}` : totalBytes > 0 ? fmtMb(totalBytes) : 'One moment…'}</span>
              </div>
            </div>
          )}

          {stage === 'ready' && (
            <div className="w-full grid gap-3">
              <div className="swk-getapp-panel ok">
                <div className="flex items-center gap-2 text-sm font-bold text-[#166534]"><CheckCircle2 size={17} /> Downloaded</div>
                <ol className="swk-getapp-list">
                  <li>Open <b>SWK-Inside-Android.apk</b> from your notifications or Downloads.</li>
                  <li>If your phone asks, allow <b>Install unknown apps</b> for your browser, then go back.</li>
                  <li>Tap <b>Install</b>, then <b>Open</b>, sign in, and allow notifications.</li>
                </ol>
                <p className="text-xs text-slate-600 mt-2">
                  If the phone says <b>App not installed</b>, uninstall the old SWK Inside first (press and hold its icon, then Uninstall), then open the file again. This is needed only once. Your chats are kept on SWK OS.
                </p>
              </div>
              <button type="button" onClick={triggerReadySave} className="swk-getapp-btn primary"><Download size={16} /> Save again</button>
            </div>
          )}

          {stage === 'error' && (
            <div className="w-full grid gap-3">
              <div className="swk-getapp-panel bad">{errorMsg}</div>
              <button type="button" onClick={() => void startApkDownload()} className="swk-getapp-btn primary"><RefreshCw size={15} /> Try again</button>
            </div>
          )}

          {installedPwa && (
            <div className="swk-getapp-panel ok"><span className="flex items-center gap-2 font-bold text-[#166534]"><CheckCircle2 size={16} /> SWK Inside is installed.</span></div>
          )}

          {!isLoading && (
            <div className="w-full grid gap-3 text-left">
              {platform !== 'ios' && (
                <section className="swk-getapp-panel">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]"><Smartphone size={16} className="text-[var(--primary)]" /> {platform === 'android' ? 'Android phone' : 'Android or computer'}</span>
                    {apkMeta && <span className="text-xs text-[var(--muted)]">{fmtMb(apkMeta.size)}</span>}
                  </div>
                  <p className="m-0 text-[13px] text-[var(--body)] leading-relaxed">Messages and calls ring even when the app is closed, like WhatsApp.</p>
                  {apkMeta && (
                    <button type="button" onClick={() => void startApkDownload()} className="swk-getapp-btn primary"><Download size={15} /> Download for Android</button>
                  )}
                  {installPrompt ? (
                    <button type="button" onClick={() => void triggerPwaInstall()} className="swk-getapp-btn outline"><Download size={15} /> Install on this device</button>
                  ) : (
                    <a href="/inside?tab=chat" className="swk-getapp-btn outline"><ExternalLink size={15} /> Open SWK Inside</a>
                  )}
                </section>
              )}

              {(platform === 'ios' || platform === 'desktop') && (
                <section className="swk-getapp-panel">
                  <span className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]"><Smartphone size={16} className="text-[var(--primary)]" /> iPhone or iPad</span>
                  <p className="m-0 text-[13px] text-[var(--body)] leading-relaxed">No download needed. Add SWK Inside to your Home Screen:</p>
                  <IphoneInstallSteps appName="SWK Inside" compact />
                  <a href="/inside?tab=chat" className="swk-getapp-btn primary">Open SWK Inside <ArrowRight size={15} /></a>
                </section>
              )}

              {platform === 'desktop' && (
                <section className="swk-getapp-panel">
                  <button type="button" onClick={() => setShowQr(s => !s)} className="w-full flex items-center justify-between text-sm font-bold text-[var(--ink)] bg-transparent border-0 cursor-pointer p-0">
                    <span className="inline-flex items-center gap-2"><QrCode size={15} className="text-[var(--primary)]" /> Open on your phone</span>
                    <span className="text-xs text-[var(--muted)]">{showQr ? 'Hide' : 'Show QR code'}</span>
                  </button>
                  {showQr && qrUrl && (
                    <div className="flex items-center gap-3 pt-2">
                      <img src={qrUrl} alt="QR code for SWK Inside" className="size-24 block rounded-md border border-[var(--line)] bg-white p-1 shrink-0" />
                      <span className="text-[13px] text-[var(--body)]">Point your phone camera at this code to open <b>{pageUrl.replace(/^https?:\/\//, '')}</b>.</span>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          <div className="swk-getapp-links">
            <Link to="/get-app" className="swk-getapp-btn outline"><Smartphone size={15} /> SWK OS app</Link>
            <Link to="/login" className="swk-getapp-btn outline">Sign in <ArrowRight size={14} /></Link>
          </div>
        </div>

        <div className="swk-getapp-foot">
          <div className="font-semibold text-[var(--body)]">{SWK_COMPANY_NAME} · RERA ORN {SWK_RERA_ORN}</div>
          <div>{SWK_COMPANY_ADDRESS}</div>
          <div><a href="/privacy" className="underline">Privacy policy</a></div>
        </div>
      </div>
    </div>
  )
}
