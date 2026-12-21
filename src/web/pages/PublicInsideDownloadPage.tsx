import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, PhoneCall, Smartphone } from 'lucide-react'
import { resolveApiUrl } from '../lib/api'
import { useMeta } from '../lib/meta'
import { BRAND } from '@/lib/brand'
import {
  IosPwaQuickInstallCard,
  LatestAppDeploymentCard,
  type LatestReleaseManifest,
} from '../components/LatestAppDeploymentCard'
import { ActionButton, CorporateFooterBar } from '../ui/kit'
import { CorporateActionButton } from '../components/ui/CorporatePrimitives21'

type AssetInfo = {
  name: string
  size: number
  updatedAt?: string
  downloadPath: string
}

type InsideReleasePayload = {
  available?: boolean
  version?: string | null
  buildNumber?: number | null
  published_at?: string
  assets?: {
    androidApk?: AssetInfo | null
  }
}

/**
 * Public, login-free Standalone SWK Inside App download & install page (/get-inside, /download-inside, /inside-app).
 * Uses Betterway OS executive deployment layout in SWK Midnight Navy & Institutional Sapphire.
 */
export function PublicInsideDownloadPage() {
  const { me } = useMeta()
  const authenticated = Boolean(me?.id)
  const [manifest, setManifest] = useState<LatestReleaseManifest | null>(null)

  useEffect(() => {
    let active = true
    fetch(resolveApiUrl('/api/public/app/inside-release.json'), { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: InsideReleasePayload | null) => {
        if (!active || !data) return
        const apk = data.assets?.androidApk
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://os.swk.properties'
        const apkPath = apk?.downloadPath || '/api/public/app/inside-android.apk'
        setManifest({
          ok: Boolean(data.available),
          appName: 'SWK Inside',
          packageId: 'com.swkproperties.inside',
          iconUrl: BRAND.insideIcon,
          version: data.version || undefined,
          build: typeof data.buildNumber === 'number' ? data.buildNumber : undefined,
          publishedAt: data.published_at || apk?.updatedAt || null,
          apkSizeBytes: apk?.size ?? null,
          apkFileName: apk?.name || 'SWK-Inside-Android.apk',
          androidApkUrl: apkPath.startsWith('http') ? apkPath : `${origin}${apkPath}`,
          downloadUrl: `${origin}/get-inside`,
        })
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[var(--bwos-bg,#EEF2F7)] text-[var(--bwos-ink,#061428)] p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 max-w-[200px] sm:max-w-none flex items-center gap-2.5">
            <img src={BRAND.logoLight} alt="SWK Properties LLC" className="h-8 w-auto object-contain dark:hidden" />
            <img src={BRAND.logoDark} alt="SWK Properties LLC" className="h-8 w-auto object-contain hidden dark:block" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/get-app" className="no-underline">
              <ActionButton variant="secondary" size="sm" icon={<Smartphone className="w-3.5 h-3.5" />}>
                SWK OS App
              </ActionButton>
            </Link>
            {authenticated ? (
              <Link to="/inside?tab=chat" className="no-underline">
                <ActionButton variant="primary" size="sm" icon={<PhoneCall className="w-3.5 h-3.5" />}>
                  Launch SWK Inside
                </ActionButton>
              </Link>
            ) : (
              <Link to="/login" className="no-underline">
                <ActionButton variant="primary" size="sm" icon={<ArrowLeft className="w-3.5 h-3.5" />}>
                  Sign In
                </ActionButton>
              </Link>
            )}
          </div>
        </div>

        <LatestAppDeploymentCard
          channel="inside"
          manifest={manifest}
          subtitle="Standalone live calling desk, Cloud PBX WebRTC & LiveKit HD voice/video, FLAG_SECURE Private Leads Vault, WhatsApp & always-on team messenger."
          fallbackIcon={BRAND.insideIcon}
          fallbackVersion="1.3.2"
          fallbackBuild={9}
          fallbackApkPath="/api/public/app/inside-android.apk"
          iconAlt="SWK Inside Standalone App Icon"
          secondaryAction={
            <Link to="/inside?tab=chat" className="no-underline">
              <CorporateActionButton variant="gold" size="md" icon={<PhoneCall className="w-3.5 h-3.5" />}>
                Open /inside Web Desk
              </CorporateActionButton>
            </Link>
          }
        />

        <IosPwaQuickInstallCard />

        <CorporateFooterBar />
      </div>
    </div>
  )
}

export default PublicInsideDownloadPage
