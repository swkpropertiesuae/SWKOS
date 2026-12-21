import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { useToast } from '../../lib/toast'
import { getApiBaseUrl, resolveApiUrl } from '../../lib/api'
import { ActionButton, PageHeader, SectionCard } from '../../ui/kit'
import { CorporatePageTransition } from '../../components/ui/CorporatePrimitives21'
import {
  IosPwaQuickInstallCard,
  LatestAppDeploymentCard,
  type LatestReleaseManifest,
} from '../../components/LatestAppDeploymentCard'
import { SWK_COMPANY_NAME, SWK_RERA_ORN } from '@shared/corporate-footer'
import { BRAND } from '@/lib/brand'
import { SwkLogo } from '../../components/SwkBrand'

type MobileReleaseInfo = {
  available?: boolean
  tag?: string
  title?: string
  version?: string | null
  buildNumber?: number | null
  build?: string
  published_at?: string
  notes?: string
  assets?: {
    androidApk?: { name: string; size: number; updatedAt?: string; downloadPath: string } | null
    androidAab?: { name: string; size: number; updatedAt?: string; downloadPath: string } | null
  }
}

export default function MobileAppsPage() {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const [release, setRelease] = useState<MobileReleaseInfo | null>(null)
  const [insideRelease, setInsideRelease] = useState<MobileReleaseInfo | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  const appUrl =
    getApiBaseUrl() ||
    (typeof window !== 'undefined' &&
    !/^https?:\/\/localhost/i.test(window.location.origin) &&
    !window.location.origin.startsWith('capacitor://')
      ? window.location.origin
      : 'https://os.swk.properties')

  const getAppUrl = `${appUrl.replace(/\/$/, '')}/get-app`
  const getInsideUrl = `${appUrl.replace(/\/$/, '')}/get-inside`

  useEffect(() => {
    let alive = true
    fetch(resolveApiUrl('/api/public/app/mobile-release.json'), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d) setRelease(d) })
      .catch(() => {})
    fetch(resolveApiUrl('/api/public/app/inside-release.json'), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d) setInsideRelease(d) })
      .catch(() => {})
    return () => {
      alive = false
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const osManifest = useMemo<LatestReleaseManifest | null>(() => {
    if (!release) return null
    return {
      ok: Boolean(release.available),
      appName: 'SWK Properties OS',
      packageId: 'com.swkproperties.os',
      iconUrl: BRAND.appIcon,
      version: release.version || '2.0.0',
      build: Number(release.buildNumber || 1),
      commitSha: release.build || null,
      apkSizeBytes: release.assets?.androidApk?.size ?? null,
      publishedAt: release.assets?.androidApk?.updatedAt || release.published_at || null,
      downloadUrl: getAppUrl,
      androidApkUrl: release.assets?.androidApk?.downloadPath
        ? resolveApiUrl(release.assets.androidApk.downloadPath)
        : resolveApiUrl('/api/public/app/android.apk'),
      release: { notes: release.notes || 'Frosted Siren UI, Al Saqr QR attendance check-in, 12-stage deals pipeline, Owner approvals, and biometric sign-off.' },
    }
  }, [release, getAppUrl])

  const insideManifest = useMemo<LatestReleaseManifest | null>(() => {
    if (!insideRelease) return null
    return {
      ok: Boolean(insideRelease.available),
      appName: 'SWK Inside',
      packageId: 'com.swkproperties.inside',
      iconUrl: BRAND.insideIcon,
      version: insideRelease.version || '2.0.0',
      build: Number(insideRelease.buildNumber || 1),
      commitSha: insideRelease.build || null,
      apkSizeBytes: insideRelease.assets?.androidApk?.size ?? null,
      publishedAt: insideRelease.assets?.androidApk?.updatedAt || insideRelease.published_at || null,
      downloadUrl: getInsideUrl,
      androidApkUrl: insideRelease.assets?.androidApk?.downloadPath
        ? resolveApiUrl(insideRelease.assets.androidApk.downloadPath)
        : resolveApiUrl('/api/public/app/inside-android.apk'),
      release: { notes: insideRelease.notes || 'Standalone team messenger, WhatsApp Business desk, masked Leads Vault, and SWK Cloud PBX HD voice & video calls.' },
    }
  }, [insideRelease, getInsideUrl])

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(getAppUrl)
      setCopied(true)
      toast.ok('Direct download link copied — open on Android or iPhone')
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2500)
    } catch {
      toast.error('Could not copy link')
    }
  }

  return (
    <CorporatePageTransition className="space-y-6 pb-10">
      <PageHeader
        eyebrow="Android APK · iPhone Safari PWA · Official Brand Kit"
        title="SWK Properties Mobile Apps"
        subtitle="Install the latest verified SWK Properties OS and SWK Inside builds on staff phones. Every QR code and link serves the newest signed production release automatically."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton variant="secondary" size="sm" icon={<Copy className="w-3.5 h-3.5" />} onClick={() => void copyLink()}>
              {copied ? 'Link Copied' : 'Copy /get-app Link'}
            </ActionButton>
            <Link to="/get-app" className="no-underline">
              <ActionButton variant="primary" size="sm" icon={<Smartphone className="w-3.5 h-3.5" />}>
                Public Install Page
              </ActionButton>
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <LatestAppDeploymentCard
          channel="mobile"
          manifest={osManifest}
          subtitle="Full real estate OS for brokers, operations & leadership: Al Saqr QR attendance, 12-stage deals, tasks, and Owner sign-offs."
          fallbackIcon={BRAND.appIcon}
          fallbackVersion="2.0.0"
          fallbackBuild={1}
          fallbackApkPath="/api/public/app/android.apk"
          secondaryAction={
            release?.assets?.androidAab ? (
              <a
                href={resolveApiUrl(release.assets.androidAab.downloadPath)}
                download="SWK-Properties-Android.aab"
                className="no-underline"
              >
                <ActionButton variant="secondary" size="md" icon={<Download className="w-3.5 h-3.5" />}>
                  Play Store AAB
                </ActionButton>
              </a>
            ) : undefined
          }
        />

        <LatestAppDeploymentCard
          channel="inside"
          manifest={insideManifest}
          subtitle="Dedicated team messenger, WhatsApp inbox, Sales Desk, masked Leads Vault, and Cloud PBX HD calls. Installs side-by-side."
          fallbackIcon={BRAND.insideIcon}
          fallbackVersion="2.0.0"
          fallbackBuild={1}
          fallbackApkPath="/api/public/app/inside-android.apk"
          secondaryAction={
            <a href="/inside?tab=chat" target="_blank" rel="noopener noreferrer" className="no-underline">
              <ActionButton variant="secondary" size="md" icon={<ExternalLink className="w-3.5 h-3.5" />}>
                Launch Web Inside
              </ActionButton>
            </a>
          }
        />
      </div>

      <IosPwaQuickInstallCard />

      {/* Official SWK Brand, Watermark & Favicon Asset Kit */}
      <SectionCard
        title={
          <span className="inline-flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#144272] dark:text-[#5e9ed2]" />
            Official SWK Logo, Standalone Icon, Favicon &amp; Watermark Kit
          </span>
        }
        subtitle={`${SWK_COMPANY_NAME} (RERA ORN ${SWK_RERA_ORN}) — Midnight Navy (#061428), Institutional Sapphire (#144272) & Glacial Chrome (#5E9ED2)`}
        actions={
          <div className="flex flex-wrap gap-1.5">
            <a href={resolveApiUrl('/brand/web/swk-logo-desktop-light.svg?v=swk-brand-v10')} download="SWK-Properties-Logo-Vector-Light.svg" target="_blank" rel="noopener noreferrer" className="no-underline">
              <ActionButton variant="primary" size="sm" icon={<Download className="w-3.5 h-3.5" />}>Vector SVG</ActionButton>
            </a>
            <a href={resolveApiUrl('/brand/swk-emblem-8k-transparent.png?v=swk-brand-v10')} download="SWK-Icon-8K-Transparent.png" target="_blank" rel="noopener noreferrer" className="no-underline">
              <ActionButton variant="secondary" size="sm" icon={<Download className="w-3.5 h-3.5" />}>8K Icon PNG</ActionButton>
            </a>
            <a href="/favicon.svg?v=swk-brand-v10" download="swk-favicon-transparent.svg" className="no-underline">
              <ActionButton variant="secondary" size="sm" icon={<Download className="w-3.5 h-3.5" />}>Favicon SVG</ActionButton>
            </a>
            <a href="/brand/web/swk-watermark-dual-100.png?v=swk-brand-v10" download="swk-watermark.png" className="no-underline">
              <ActionButton variant="secondary" size="sm" icon={<Download className="w-3.5 h-3.5" />}>Watermark PNG</ActionButton>
            </a>
          </div>
        }
      >
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-[#d6e0ec] p-6 flex flex-col items-center justify-center gap-3 bg-white">
            <SwkLogo tone="light" variant="master" label="SWK Properties Official Logo on Pure White" className="h-[88px] sm:h-[104px] w-auto" />
            <div className="text-xs font-bold text-[#061428]">Light Surface · Official Website Lockup</div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#144272]">
              <CheckCircle2 size={12} /> Navy #061428 · Sapphire #144272
            </span>
          </div>

          <div className="rounded-2xl border border-[#5e9ed2]/40 p-6 flex flex-col items-center justify-center gap-3 bg-[#061428]">
            <SwkLogo tone="dark" variant="master" label="SWK Properties Official Logo on Midnight Navy" className="h-[88px] sm:h-[104px] w-auto" />
            <div className="text-xs font-bold text-white">Dark Surface · Official Website Lockup</div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b8d8f4]">
              <ShieldCheck size={12} /> Pure White · Glacial Chrome #5E9ED2
            </span>
          </div>

          <div className="rounded-2xl border border-[#d6e0ec] p-6 flex flex-col items-center justify-center gap-4 bg-white">
            <div className="flex items-end gap-4">
              <img src="/favicon-16x16.png?v=swk-brand-v10" alt="16px transparent favicon" className="size-4 object-contain" />
              <img src="/favicon-32x32.png?v=swk-brand-v10" alt="32px transparent favicon" className="size-8 object-contain" />
              <img src="/favicon-96x96.png?v=swk-brand-v10" alt="96px transparent favicon" className="size-12 object-contain" />
              <img src={BRAND.iconSquare} alt="Official Standalone Icon" className="size-16 object-contain" />
            </div>
            <div className="text-xs font-bold text-[#061428]">Darkened Transparent Favicons &amp; Icon</div>
            <span className="text-[11px] text-center text-[#50647e]">Zero-background darkened ICO/SVG/PNG · Exact website emblem</span>
          </div>
        </div>
      </SectionCard>
    </CorporatePageTransition>
  )
}
