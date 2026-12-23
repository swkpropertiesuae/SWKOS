import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Download, Loader2, QrCode, RefreshCw, Smartphone } from 'lucide-react'
import { resolveApiUrl } from '../lib/api'
import { saveBlobNow } from '../lib/previewGate'
import { useMeta } from '../lib/meta'
import { BRAND } from '@/lib/brand'
import {
  IosPwaQuickInstallCard,
  LatestAppDeploymentCard,
  type LatestReleaseManifest,
} from '../components/LatestAppDeploymentCard'
import { ActionButton, CorporateFooterBar } from '../ui/kit'

type AssetInfo = {
  name: string
  size: number
  updatedAt?: string
  downloadPath: string
}

type ReleasePayload = {
  available?: boolean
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

type DownloadStage = 'idle' | 'downloading' | 'ready' | 'error'

function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  return /android/i.test(navigator.userAgent || '')
}

/**
 * Public, login-free SWK Properties app page (/get-app, /download-app, /app), encoded in reception posters.
 * Uses Betterway OS executive deployment layout in SWK Midnight Navy & Institutional Sapphire, with instant
 * Android APK auto-streaming when scanned from an Android handset.
 */
export function PublicAppDownloadPage() {
  const { me } = useMeta()
  const authenticated = Boolean(me?.id)
  const [manifest, setManifest] = useState<LatestReleaseManifest | null>(null)
  const [stage, setStage] = useState<DownloadStage>('idle')
  const [pct, setPct] = useState(0)
  const [errorMsg, setErrorMsg] = useState('')
  const readyBlobRef = useRef<{ blob: Blob; filename: string } | null>(null)
  const autoStartedRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)

  const startAndroidStream = useCallback(async (downloadPath: string, filename: string, fallbackSize = 0) => {
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setStage('downloading')
    setErrorMsg('')
    setPct(10)
    try {
      const res = await fetch(resolveApiUrl(downloadPath), { signal: ctrl.signal })
      if (!res.ok || !res.body) throw new Error('The Android installer is updating. Tap Download APK below in a moment.')
      const total = Number(res.headers.get('content-length')) || fallbackSize || 0
      const reader = res.body.getReader()
      const parts: BlobPart[] = []
      let got = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          parts.push(value)
          got += value.length
          if (total > 0) setPct(Math.min(100, Math.round((got / total) * 100)))
        }
      }
      const blob = new Blob(parts, { type: 'application/vnd.android.package-archive' })
      readyBlobRef.current = { blob, filename }
      setPct(100)
      setStage('ready')
      saveBlobNow(blob, filename)
    } catch (e: any) {
      if (e?.name === 'AbortError') return
      setStage('error')
      setErrorMsg(e?.message || 'Download paused — tap Download Latest APK below.')
    }
  }, [])

  useEffect(() => {
    let active = true
    let timer: number | null = null
    fetch(resolveApiUrl('/api/public/app/mobile-release.json'), { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ReleasePayload | null) => {
        if (!active || !data) return
        const apk = data.assets?.androidApk
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://os.swk.properties'
        const apkPath = apk?.downloadPath || '/api/public/app/android.apk'
        const apkName = apk?.name || 'SWK-Properties-Android.apk'
        setManifest({
          ok: Boolean(data.available),
          appName: 'SWK Properties OS',
          packageId: 'com.swkproperties.os',
          iconUrl: BRAND.icon,
          version: data.version || undefined,
          build: typeof data.buildNumber === 'number' ? data.buildNumber : undefined,
          publishedAt: data.published_at || apk?.updatedAt || null,
          apkSizeBytes: apk?.size ?? null,
          apkFileName: apkName,
          androidApkUrl: apkPath.startsWith('http') ? apkPath : `${origin}${apkPath}`,
          downloadUrl: `${origin}/get-app`,
        })
        if (isAndroidDevice() && data.available && apk && !autoStartedRef.current) {
          autoStartedRef.current = true
          timer = window.setTimeout(() => {
            void startAndroidStream(apkPath, apkName, apk.size)
          }, 250)
        }
      })
      .catch(() => undefined)
    return () => {
      active = false
      if (timer) clearTimeout(timer)
      abortRef.current?.abort()
    }
  }, [startAndroidStream])

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[var(--bwos-bg,#eef3f7)] text-[var(--bwos-ink,#2f5f8f)] p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 max-w-[200px] sm:max-w-none flex items-center gap-2.5">
            <img src={BRAND.logoLight} alt="SWK Properties LLC" className="h-8 w-auto object-contain dark:hidden" />
            <img src={BRAND.logoDark} alt="SWK Properties LLC" className="h-8 w-auto object-contain hidden dark:block" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/reception-qr" className="no-underline">
              <ActionButton variant="secondary" size="sm" icon={<QrCode className="w-3.5 h-3.5" />}>
                Office Check-In
              </ActionButton>
            </Link>
            <Link to="/get-inside" className="no-underline">
              <ActionButton variant="secondary" size="sm" icon={<Smartphone className="w-3.5 h-3.5" />}>
                SWK Inside
              </ActionButton>
            </Link>
            {authenticated ? (
              <Link to="/home" className="no-underline">
                <ActionButton variant="primary" size="sm" icon={<ArrowLeft className="w-3.5 h-3.5" />}>
                  Back to OS
                </ActionButton>
              </Link>
            ) : (
              <Link to="/login" className="no-underline">
                <ActionButton variant="primary" size="sm">Sign In</ActionButton>
              </Link>
            )}
          </div>
        </div>

        {stage === 'downloading' && (
          <div role="status" aria-live="polite" className="rounded-2xl border border-[#108cce]/35 bg-[#2f5f8f] text-white p-4 space-y-2.5 shadow-md">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#c9e9fb]" />
                Downloading Official SWK OS Android APK…
              </span>
              <span className="font-mono text-[#e7f5fe]">{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full rounded-full bg-[#35aded] transition-all duration-200" style={{ width: `${Math.max(pct, 12)}%` }} />
            </div>
          </div>
        )}

        {stage === 'ready' && (
          <div role="status" aria-live="polite" className="rounded-2xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/35 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4" /> Installer Ready — SWK-Properties-Android.apk
              </div>
              <ActionButton
                variant="secondary"
                size="sm"
                icon={<Download className="w-3.5 h-3.5" />}
                onClick={() => {
                  if (readyBlobRef.current) saveBlobNow(readyBlobRef.current.blob, readyBlobRef.current.filename)
                }}
              >
                Save Again
              </ActionButton>
            </div>
            <ol className="m-0 pl-5 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
              <li>Open <strong>SWK-Properties-Android.apk</strong> from your notifications or Downloads.</li>
              <li>If prompted, allow <strong>Install unknown apps</strong> for your browser, then tap <strong>Install</strong>.</li>
            </ol>
          </div>
        )}

        {stage === 'error' && (
          <div className="rounded-2xl border border-rose-400/40 bg-rose-50 dark:bg-rose-950/30 p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200">
            <span>{errorMsg}</span>
            <ActionButton
              variant="secondary"
              size="sm"
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => void startAndroidStream('/api/public/app/android.apk', 'SWK-Properties-Android.apk')}
            >
              Retry Download
            </ActionButton>
          </div>
        )}

        <LatestAppDeploymentCard
          channel="mobile"
          manifest={manifest}
          subtitle="Official Android app for SWK Properties LLC (RERA ORN 51517 · DET #1511391) — RERA pipeline, Social Media Hub, QR attendance, field viewings, expense claims & Owner approvals."
          fallbackIcon={BRAND.icon}
          fallbackVersion="4.4.0"
          fallbackBuild={56}
          fallbackApkPath="/api/public/app/android.apk"
        />

        <IosPwaQuickInstallCard />

        <CorporateFooterBar />
      </div>
    </div>
  )
}

export default PublicAppDownloadPage
