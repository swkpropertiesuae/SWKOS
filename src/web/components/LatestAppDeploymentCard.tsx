import React, { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react'
import { CorporateActionButton, SpotlightSurface } from './ui/CorporatePrimitives21'
import { StatusPill } from './os/UiKit'
import { BRAND } from '../lib/brand'

export interface LatestReleaseManifest {
  ok?: boolean
  currentLatestOnly?: boolean
  appName?: string
  packageId?: string
  iconUrl?: string
  version?: string
  build?: number
  apkSizeBytes?: number | null
  apkFileName?: string | null
  publishedAt?: string | null
  releaseUrl?: string | null
  downloadUrl?: string
  androidApkUrl?: string
  release?: {
    version?: string
    build?: number
    tag?: string
    title?: string
    notes?: string
    publishedAt?: string
    apkSizeBytes?: number
  }
}

function formatApkSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return 'Signed Release APK'
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatReleaseDate(iso?: string | null): string {
  if (!iso) return 'Current Production Build'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function LatestAppDeploymentCard({
  channel,
  manifest,
  subtitle,
  fallbackIcon,
  fallbackVersion,
  fallbackBuild,
  fallbackApkPath,
  secondaryAction,
  iconAlt,
}: {
  channel: 'mobile' | 'inside'
  manifest: LatestReleaseManifest | null
  subtitle: string
  fallbackIcon: string
  fallbackVersion: string
  fallbackBuild: number
  fallbackApkPath: string
  secondaryAction?: React.ReactNode
  iconAlt?: string
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [copied, setCopied] = useState(false)

  const appName = manifest?.appName || (channel === 'inside' ? 'SWK Inside' : 'SWK Properties OS')
  const iconUrl = manifest?.iconUrl || fallbackIcon
  const version = manifest?.version || manifest?.release?.version || fallbackVersion
  const build = manifest?.build || manifest?.release?.build || fallbackBuild
  const apkSizeBytes = manifest?.apkSizeBytes ?? manifest?.release?.apkSizeBytes ?? null
  const publishedAt = manifest?.publishedAt || manifest?.release?.publishedAt || null
  const notes = manifest?.release?.notes || ''
  const packageId = manifest?.packageId || (channel === 'inside' ? 'com.swkproperties.inside' : 'com.swkproperties.os')
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://os.swk.properties'
  const apkUrl = manifest?.androidApkUrl || `${origin}${fallbackApkPath}`
  const installLink = manifest?.downloadUrl || apkUrl

  useEffect(() => {
    let active = true
    QRCode.toDataURL(apkUrl, {
      margin: 1,
      width: 220,
      color: { dark: '#2f5f8f', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url)
      })
      .catch(() => {
        if (active) setQrDataUrl('')
      })
    return () => {
      active = false
    }
  }, [apkUrl])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(installLink)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <SpotlightSurface lift className="rounded-2xl border border-[var(--bwos-border,#d4e4ee)] bg-[var(--bwos-surface,#FFFFFF)] p-5 shadow-sm">
      <div className="space-y-4">
        {/* Top Row: 3D App Icon + Title + Latest-Only Badge */}
        <div className="flex items-start gap-4 min-w-0">
          <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-[22px] overflow-hidden border border-[#35aded]/45 shadow-[0_14px_28px_-12px_rgba(18,37,53,0.55)] bg-[#2f5f8f]">
            <img
              src={iconUrl}
              alt={iconAlt || `${appName} 3D App Icon`}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill label="Current Latest Deployment Only" tone="emerald" />
              <StatusPill label={`v${version} · Build ${build}`} tone="gold" />
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[var(--bwos-ink,#2f5f8f)] leading-tight truncate m-0">
              {appName}
            </h2>
            <p className="text-xs text-[var(--bwos-muted,#445461)] leading-relaxed m-0">{subtitle}</p>
            <div className="text-[11px] font-mono text-[var(--bwos-muted,#445461)] truncate">{packageId}</div>
          </div>
        </div>

        {/* Exact Deployment Metadata Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-[var(--bwos-surface-2,#e5f0f7)] border border-[var(--bwos-border,#d4e4ee)] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--bwos-muted,#445461)]">Version</div>
            <div className="text-xs font-bold font-mono text-[var(--bwos-ink,#2f5f8f)] mt-0.5">v{version} (b{build})</div>
          </div>
          <div className="rounded-xl bg-[var(--bwos-surface-2,#e5f0f7)] border border-[var(--bwos-border,#d4e4ee)] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--bwos-muted,#445461)]">APK Size</div>
            <div className="text-xs font-bold font-mono text-[var(--bwos-ink,#2f5f8f)] mt-0.5">{formatApkSize(apkSizeBytes)}</div>
          </div>
          <div className="rounded-xl bg-[var(--bwos-surface-2,#e5f0f7)] border border-[var(--bwos-border,#d4e4ee)] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--bwos-muted,#445461)]">Published</div>
            <div className="text-xs font-bold text-[var(--bwos-ink,#2f5f8f)] mt-0.5 truncate">{formatReleaseDate(publishedAt)}</div>
          </div>
          <div className="rounded-xl bg-[var(--bwos-surface-2,#e5f0f7)] border border-[var(--bwos-border,#d4e4ee)] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--bwos-muted,#445461)]">Signed by</div>
            <div className="text-xs font-bold text-[var(--bwos-ink,#2f5f8f)] mt-0.5 truncate">SWK Properties</div>
          </div>
        </div>

        {/* QR Code + Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
          <div className="sm:col-span-4 rounded-xl bg-[var(--bwos-surface-2,#e5f0f7)] border border-[var(--bwos-border,#d4e4ee)] p-3 text-center space-y-1.5">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Scan to download ${appName} latest APK`}
                className="w-32 h-32 mx-auto rounded-lg bg-white p-1.5 border border-black/5"
              />
            ) : (
              <div className="w-32 h-32 mx-auto rounded-lg bg-white flex items-center justify-center">
                <QrCode className="w-10 h-10 text-[#096ca3] opacity-70" />
              </div>
            )}
            <div className="text-[11px] font-bold text-[var(--bwos-ink,#2f5f8f)]">Scan for Latest APK</div>
          </div>

          <div className="sm:col-span-8 space-y-3 min-w-0">
            {notes && (
              <p className="text-xs text-[var(--bwos-muted,#445461)] leading-relaxed line-clamp-3 m-0">{notes}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <a href={apkUrl} target="_blank" rel="noreferrer" className="no-underline">
                <CorporateActionButton
                  variant={channel === 'mobile' ? 'primary' : 'dark'}
                  size="md"
                  icon={<Download className="w-4 h-4" />}
                >
                  Download Latest APK (v{version})
                </CorporateActionButton>
              </a>
              <CorporateActionButton
                variant="outline"
                size="md"
                onClick={() => void handleCopy()}
                icon={copied ? <Check className="w-3.5 h-3.5 text-[#096ca3]" /> : <Copy className="w-3.5 h-3.5" />}
              >
                {copied ? 'Link Copied' : 'Copy Install Link'}
              </CorporateActionButton>
              {secondaryAction}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#096ca3] dark:text-[#4ab1ed] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Signed SWK Properties Corporate Release · Zero legacy builds listed</span>
              {manifest?.releaseUrl && (
                <a
                  href={manifest.releaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline hover:opacity-80"
                >
                  Release Notes <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </SpotlightSurface>
  )
}

export function IosPwaQuickInstallCard() {
  return (
    <SpotlightSurface lift className="rounded-2xl border border-[#35aded]/35 bg-[linear-gradient(135deg,#2f5f8f,#35658f)] text-white p-5 shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2 max-w-2xl min-w-0">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[#35aded]/20 text-[#e7f5fe] text-[11px] font-bold uppercase tracking-wider border border-[#35aded]/35">
            <Smartphone className="w-3.5 h-3.5" />
            iPhone &amp; iPad Safari PWA Quick-Install
          </div>
          <h3 className="text-base sm:text-lg font-bold m-0 text-white">
            Install SWK Properties OS &amp; SWK Inside on iOS in 15 Seconds
          </h3>
          <ol className="text-xs sm:text-sm text-white/80 space-y-1 list-decimal list-inside m-0 p-0">
            <li>Open <span className="font-mono text-[#e7f5fe]">https://os.swk.properties</span> (or <span className="font-mono text-[#e7f5fe]">/inside</span>) in Apple Safari.</li>
            <li>Tap the <strong>Share</strong> icon in the bottom Safari toolbar.</li>
            <li>Select <strong>Add to Home Screen</strong> to install the full-screen 3D icon app with live push updates.</li>
          </ol>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <img
            src={BRAND.appIcon}
            alt="SWK OS 3D Icon"
            className="w-14 h-14 rounded-2xl border border-[#35aded]/45 shadow-lg"
          />
          <img
            src={BRAND.insideIcon}
            alt="SWK Inside 3D Icon"
            className="w-14 h-14 rounded-2xl border border-[#35aded]/45 shadow-lg"
          />
        </div>
      </div>
    </SpotlightSurface>
  )
}
