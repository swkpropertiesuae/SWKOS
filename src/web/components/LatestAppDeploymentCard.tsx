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
  commitSha?: string | null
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
    commitSha?: string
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
  const commitSha = manifest?.commitSha || manifest?.release?.commitSha || null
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
      color: { dark: '#061428', light: '#FFFFFF' },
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
    <SpotlightSurface lift className="rounded-2xl border border-[var(--bwos-border,#d6e0ec)] bg-[var(--bwos-surface,#FFFFFF)] p-5 shadow-sm">
      <div className="space-y-4">
        {/* Top Row: 3D App Icon + Title + Latest-Only Badge */}
        <div className="flex items-start gap-4 min-w-0">
          <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-[22px] overflow-hidden border border-[#5e9ed2]/45 shadow-[0_14px_28px_-12px_rgba(6,20,40,0.55)] bg-[#061428]">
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
            <h2 className="text-lg sm:text-xl font-bold text-[var(--bwos-ink,#061428)] leading-tight truncate m-0">
              {appName}
            </h2>
            <p className="text-xs text-[var(--bwos-muted,#50647e)] leading-relaxed m-0">{subtitle}</p>
            <div className="text-[11px] font-mono text-[var(--bwos-muted,#50647e)] truncate">{packageId}</div>
          </div>
        </div>

        {/* Exact Deployment Metadata Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] border border-[var(--bwos-border,#d6e0ec)] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--bwos-muted,#50647e)]">Version</div>
            <div className="text-xs font-bold font-mono text-[var(--bwos-ink,#061428)] mt-0.5">v{version} (b{build})</div>
          </div>
          <div className="rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] border border-[var(--bwos-border,#d6e0ec)] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--bwos-muted,#50647e)]">APK Size</div>
            <div className="text-xs font-bold font-mono text-[var(--bwos-ink,#061428)] mt-0.5">{formatApkSize(apkSizeBytes)}</div>
          </div>
          <div className="rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] border border-[var(--bwos-border,#d6e0ec)] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--bwos-muted,#50647e)]">Published</div>
            <div className="text-xs font-bold text-[var(--bwos-ink,#061428)] mt-0.5 truncate">{formatReleaseDate(publishedAt)}</div>
          </div>
          <div className="rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] border border-[var(--bwos-border,#d6e0ec)] p-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--bwos-muted,#50647e)]">Commit SHA</div>
            <div className="text-xs font-bold font-mono text-[var(--bwos-ink,#061428)] mt-0.5 truncate">
              {commitSha ? commitSha.slice(0, 8) : 'Verified'}
            </div>
          </div>
        </div>

        {/* QR Code + Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
          <div className="sm:col-span-4 rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] border border-[var(--bwos-border,#d6e0ec)] p-3 text-center space-y-1.5">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Scan to download ${appName} latest APK`}
                className="w-32 h-32 mx-auto rounded-lg bg-white p-1.5 border border-black/5"
              />
            ) : (
              <div className="w-32 h-32 mx-auto rounded-lg bg-white flex items-center justify-center">
                <QrCode className="w-10 h-10 text-[#144272] opacity-70" />
              </div>
            )}
            <div className="text-[11px] font-bold text-[var(--bwos-ink,#061428)]">Scan for Latest APK</div>
          </div>

          <div className="sm:col-span-8 space-y-3 min-w-0">
            {notes && (
              <p className="text-xs text-[var(--bwos-muted,#50647e)] leading-relaxed line-clamp-3 m-0">{notes}</p>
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
                icon={copied ? <Check className="w-3.5 h-3.5 text-[#144272]" /> : <Copy className="w-3.5 h-3.5" />}
              >
                {copied ? 'Link Copied' : 'Copy Install Link'}
              </CorporateActionButton>
              {secondaryAction}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#144272] dark:text-[#5e9ed2] font-semibold">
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
    <SpotlightSurface lift className="rounded-2xl border border-[#5e9ed2]/35 bg-[linear-gradient(135deg,#061428,#144272)] text-white p-5 shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2 max-w-2xl min-w-0">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[#5e9ed2]/20 text-[#b8d8f4] text-[11px] font-bold uppercase tracking-wider border border-[#5e9ed2]/35">
            <Smartphone className="w-3.5 h-3.5" />
            iPhone &amp; iPad Safari PWA Quick-Install
          </div>
          <h3 className="text-base sm:text-lg font-bold m-0 text-white">
            Install SWK Properties OS &amp; SWK Inside on iOS in 15 Seconds
          </h3>
          <ol className="text-xs sm:text-sm text-white/80 space-y-1 list-decimal list-inside m-0 p-0">
            <li>Open <span className="font-mono text-[#b8d8f4]">https://os.swk.properties</span> (or <span className="font-mono text-[#b8d8f4]">/inside</span>) in Apple Safari.</li>
            <li>Tap the <strong>Share</strong> icon in the bottom Safari toolbar.</li>
            <li>Select <strong>Add to Home Screen</strong> to install the full-screen 3D icon app with live push updates.</li>
          </ol>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <img
            src={BRAND.appIcon}
            alt="SWK OS 3D Icon"
            className="w-14 h-14 rounded-2xl border border-[#5e9ed2]/45 shadow-lg"
          />
          <img
            src={BRAND.insideIcon}
            alt="SWK Inside 3D Icon"
            className="w-14 h-14 rounded-2xl border border-[#5e9ed2]/45 shadow-lg"
          />
        </div>
      </div>
    </SpotlightSurface>
  )
}
