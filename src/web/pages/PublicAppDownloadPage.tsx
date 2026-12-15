import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Download, Loader2, QrCode, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react'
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

type ReleasePayload = {
  available: boolean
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
 * Public, login-free SWK Properties app page (/get-app, /download-app, /app), encoded in reception posters.
 * Android: downloads the official APK. iPhone: the web app is installed from Safari (Add to Home Screen).
 * Never shows third-party repository or developer URLs.
 */
export default function PublicAppDownloadPage() {
  const [platform] = useState<PlatformKind>(detectPlatform)
  const [stage, setStage] = useState<DownloadStage>('checking')
  const [release, setRelease] = useState<ReleasePayload | null>(null)
  const [pct, setPct] = useState(0)
  const [loadedBytes, setLoadedBytes] = useState(0)
  const [totalBytes, setTotalBytes] = useState(0)
  const [statusLine, setStatusLine] = useState('Checking for the latest version…')
  const [errorMsg, setErrorMsg] = useState('')

  const releaseRef = useRef<ReleasePayload | null>(null)
  const readyBlobRef = useRef<{ blob: Blob; filename: string } | null>(null)
  const autoStartedRef = useRef(false)
  const autoTimerRef = useRef<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const startStreamDownload = useCallback(async (relOverride?: ReleasePayload | null) => {
    const rel = relOverride ?? releaseRef.current
    const asset = rel?.assets?.androidApk
    const downloadPath = asset?.downloadPath || '/api/public/app/android.apk'
    const filename = 'SWK-Properties-Android.apk'
    const mime = 'application/vnd.android.package-archive'

    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl

    setErrorMsg('')
    setPct(0)
    setLoadedBytes(0)
    setTotalBytes(asset?.size || 0)
    setStage('preparing')
    setStatusLine('Preparing the Android app…')

    try {
      const res = await fetch(resolveApiUrl(downloadPath), { signal: ctrl.signal })
      if (!res.ok || !res.body) {
        const msg = await res.json().then((j: any) => j?.error || j?.message).catch(() => null)
        throw new Error(msg || 'The app is being updated. Please try again in a few minutes.')
      }
      const headerTotal = Number(res.headers.get('content-length')) || asset?.size || 0
      setTotalBytes(headerTotal)
      setStage('downloading')
      setStatusLine('Downloading the Android app…')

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
      setStatusLine('Downloaded. Open it to install.')
      saveBlobNow(blob, filename)
    } catch (e: any) {
      if (e?.name === 'AbortError') return
      setStage('error')
      setErrorMsg(e?.message || 'The download stopped. Check your internet and try again.')
      setStatusLine('Download stopped')
    }
  }, [])

  const checkRelease = useCallback(async () => {
    setStage('checking')
    setErrorMsg('')
    setStatusLine('Checking for the latest version…')
    try {
      const res = await fetch(resolveApiUrl('/api/public/app/mobile-release.json'), { cache: 'no-store' })
      if (!res.ok) throw new Error('Could not reach SWK.')
      const data = (await res.json()) as ReleasePayload
      releaseRef.current = data
      setRelease(data)

      const hasAndroid = Boolean(data?.available && data?.assets?.androidApk)

      if (platform === 'android' && hasAndroid && !autoStartedRef.current) {
        autoStartedRef.current = true
        setStatusLine('Latest version found. Starting download…')
        autoTimerRef.current = window.setTimeout(() => {
          void startStreamDownload(data)
        }, 450)
        return
      }
      if (platform === 'android' && !hasAndroid) {
        setStage('unavailable')
        setStatusLine('The Android app is being updated')
        return
      }

      setStage('idle')
      setStatusLine(platform === 'ios' ? 'Install SWK OS on your iPhone' : 'Get SWK OS on your phone')
    } catch {
      setStage(platform === 'ios' ? 'idle' : 'unavailable')
      setStatusLine(platform === 'ios' ? 'Install SWK OS on your iPhone' : 'The Android app is being updated')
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
    void startStreamDownload()
  }

  const isLoading = stage === 'checking' || stage === 'preparing' || stage === 'downloading'
  const apkMeta = release?.assets?.androidApk || null
  const showIphone = platform === 'ios' || platform === 'desktop'
  const showAndroid = (platform === 'android' || platform === 'desktop') && Boolean(apkMeta)

  return (
    <div className="swk-getapp">
      <div className="swk-getapp-card">
        <div className="swk-getapp-head">
          <img src={BRAND.logoLight} alt="SWK Properties LLC" className="h-8 w-auto object-contain" />
          <span className="swk-getapp-badge"><ShieldCheck size={12} /> Official app</span>
        </div>

        <div className="swk-getapp-main">
          <Animated3dAppIcon size={84} loading={isLoading} priority alt="SWK OS app icon" />
          <div className="text-center">
            <h1 className="swk-getapp-title">SWK OS</h1>
            {(release?.version || release?.buildNumber != null) && (
              <div className="mt-1 inline-flex items-center rounded-full bg-[var(--soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--primary)]">
                {[release?.version ? `v${release.version}` : '', release?.buildNumber != null ? `Build ${release.buildNumber}` : ''].filter(Boolean).join(' · ')}
              </div>
            )}
            <p className="swk-getapp-status" role="status" aria-live="polite">{statusLine}</p>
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
                  <li>Open <b>SWK-Properties-Android.apk</b> from your notifications or Downloads.</li>
                  <li>If your phone asks, tap <b>Settings</b>, allow <b>Install unknown apps</b> for your browser, then go back.</li>
                  <li>Tap <b>Install</b>, then <b>Open</b>, and sign in with your work email.</li>
                </ol>
              </div>
              <button type="button" onClick={triggerReadySave} className="swk-getapp-btn primary"><Download size={16} /> Save again</button>
              <a href={resolveApiUrl('/api/public/app/android.apk')} download="SWK-Properties-Android.apk" className="swk-getapp-link">Download did not start? Tap here</a>
            </div>
          )}

          {stage === 'error' && (
            <div className="w-full grid gap-3">
              <div className="swk-getapp-panel bad">{errorMsg}</div>
              <button type="button" onClick={() => void startStreamDownload()} className="swk-getapp-btn primary"><RefreshCw size={15} /> Try again</button>
              <a href={resolveApiUrl('/api/public/app/android.apk')} download="SWK-Properties-Android.apk" className="swk-getapp-btn outline"><Download size={15} /> Download with the browser</a>
            </div>
          )}

          {stage === 'idle' && (
            <div className="w-full grid gap-3 text-left">
              {showAndroid && (
                <section className="swk-getapp-panel">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]"><Smartphone size={16} className="text-[var(--primary)]" /> Android phone</span>
                    {apkMeta && <span className="text-xs text-[var(--muted)]">{fmtMb(apkMeta.size)}</span>}
                  </div>
                  <p className="m-0 text-[13px] text-[var(--body)] leading-relaxed">Check-in, tasks, leads, chat and calls, with notifications even when the app is closed.</p>
                  <button type="button" onClick={() => void startStreamDownload()} className="swk-getapp-btn primary"><Download size={15} /> Download for Android</button>
                </section>
              )}
              {showIphone && (
                <section className="swk-getapp-panel">
                  <span className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]"><Smartphone size={16} className="text-[var(--primary)]" /> iPhone or iPad</span>
                  <p className="m-0 text-[13px] text-[var(--body)] leading-relaxed">No download needed. Add SWK OS to your Home Screen in four taps:</p>
                  <IphoneInstallSteps appName="SWK OS" compact />
                  <Link to="/login" className="swk-getapp-btn primary">Open SWK OS <ArrowRight size={15} /></Link>
                </section>
              )}
            </div>
          )}

          {stage === 'unavailable' && (
            <div className="w-full grid gap-3">
              <div className="swk-getapp-panel warn">The Android app is being updated. Try again in a few minutes, or sign in on the web below.</div>
              <button type="button" onClick={() => void checkRelease()} className="swk-getapp-btn primary"><RefreshCw size={15} /> Check again</button>
            </div>
          )}

          <div className="swk-getapp-links">
            <Link to="/reception-qr" className="swk-getapp-btn outline"><QrCode size={15} /> Office check-in</Link>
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
