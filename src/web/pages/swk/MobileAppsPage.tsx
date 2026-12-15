import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Fingerprint,
  Image as ImageIcon,
  MapPin,
  MessageSquare,
  PhoneCall,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react'
import { useToast } from '../../lib/toast'
import { getApiBaseUrl, resolveApiUrl } from '../../lib/api'
import { SwissHeroHeader } from '../../components/ui/SwissPrimitives'
import { GlossyBlackCard, ShineButton } from '../../components/ui/PremiumPrimitives'
import { SWK_COMPANY_NAME, SWK_RERA_ORN } from '@shared/corporate-footer'
import { BRAND } from '@/lib/brand'
import { SwkLogo } from '../../components/SwkBrand'
import { IphoneInstallSteps } from '../../components/InstallGuide'
import { Animated3dAppIcon } from '../../components/Animated3dAppIcon'
import AndroidDownloadButton from '../../components/AndroidDownloadButton'

type MobileReleaseInfo = {
  available: boolean
  tag?: string
  title?: string
  version?: string | null
  buildNumber?: number | null
  build?: string
  published_at?: string
  assets?: {
    androidApk?: { name: string; size: number; updatedAt?: string; downloadPath: string } | null
    androidAab?: { name: string; size: number; updatedAt?: string; downloadPath: string } | null
  }
}

const fmtMb = (bytes?: number) => (bytes ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : '')

const fmtVersionBadge = (rel: MobileReleaseInfo | null, includeSha = false) => {
  if (!rel?.available) return 'Latest Build'
  const parts: string[] = []
  if (rel.version) parts.push(`v${rel.version}`)
  if (rel.buildNumber != null) parts.push(`Build ${rel.buildNumber}`)
  if (includeSha && rel.build) parts.push(rel.build)
  return parts.length ? parts.join(' · ') : 'Latest Build'
}

const fmtUpdatedDate = (rel: MobileReleaseInfo | null) => {
  const iso = rel?.assets?.androidApk?.updatedAt || rel?.published_at || ''
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Dubai',
  }).format(d)
}

export default function MobileAppsPage() {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const [release, setRelease] = useState<MobileReleaseInfo | null>(null)
  const [insideRelease, setInsideRelease] = useState<MobileReleaseInfo | null>(null)
  const [appQr, setAppQr] = useState('')
  const [insideQr, setInsideQr] = useState('')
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
    void QRCode.toDataURL(getAppUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'Q',
      color: { dark: '#071726', light: '#ffffff' },
    }).then(url => { if (alive) setAppQr(url) }).catch(() => {})
    void QRCode.toDataURL(getInsideUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'Q',
      color: { dark: '#071726', light: '#ffffff' },
    }).then(url => { if (alive) setInsideQr(url) }).catch(() => {})
    return () => {
      alive = false
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [getAppUrl, getInsideUrl])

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

  const osUpdated = fmtUpdatedDate(release)
  const insideUpdated = fmtUpdatedDate(insideRelease)

  return (
    <div className="mx-auto max-w-[1340px] space-y-6 pb-12">
      <SwissHeroHeader
        eyebrow="Android app · iPhone Home Screen app"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#061428] border border-[#5e9ed2]/55 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#b8d8f4]">
            <Smartphone size={12} /> {release ? `Native ${fmtVersionBadge(release, true)}` : 'Checking latest release…'}
          </span>
        }
        title="SWK OS Native Mobile Apps"
        subtitle="Install the latest verified SWK OS and SWK Inside builds on staff phones. Every download link below always serves the newest published release automatically."
        actions={
          <ShineButton variant="gold" size="sm" onClick={() => void copyLink()}>
            <Copy size={14} /> {copied ? 'Download Link Copied!' : 'Copy Direct App QR Link'}
          </ShineButton>
        }
      />

      {/* Standalone SWK Inside App (Android APK, iPhone Home Screen, QR) */}
      <GlossyBlackCard accent="gold" className="p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0 flex-1">
            <Animated3dAppIcon src={BRAND.insideIcon} size={68} priority alt="SWK Inside Standalone App Icon" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#C8A870]">
                  Android app · iPhone Home Screen
                </div>
                {insideRelease?.available && (
                  <span className="inline-flex items-center rounded-full bg-[#C8A870]/20 border border-[#C8A870]/50 px-2.5 py-0.5 text-[10.5px] font-bold text-[#f5dfb4]">
                    {fmtVersionBadge(insideRelease, true)}
                  </span>
                )}
              </div>
              <h2 className="m-0 mt-0.5 font-display text-xl font-bold text-white">
                SWK Inside · Internal Messenger, Leads Vault &amp; Cloud PBX
              </h2>
              <p className="m-0 mt-1 text-xs text-white/80 leading-relaxed max-w-2xl">
                Dedicated standalone communication app with its own sculpted 3D icon — uniting internal team messenger with original media viewing, hardcoded-masked Leads Vault, SWK Cloud PBX extensions with WebRTC calling &amp; recordings, Business SMS, WhatsApp Business, and corporate email. Installs side-by-side with SWK OS.
              </p>
              {(insideRelease?.assets?.androidApk || insideUpdated) && (
                <div className="mt-1.5 text-[11px] text-[#f5dfb4]/80">
                  Latest APK{insideRelease?.assets?.androidApk?.size ? ` · ${fmtMb(insideRelease.assets.androidApk.size)}` : ''}
                  {insideUpdated ? ` · Published ${insideUpdated} (Dubai)` : ''}
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  to="/get-inside"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#C8A870] px-4 text-xs font-extrabold text-[#0A192F] no-underline hover:bg-[#d8bb86]"
                >
                  <Download size={14} /> Download / Install SWK Inside
                </Link>
                {insideRelease?.assets?.androidApk && (
                  <a
                    href={resolveApiUrl(insideRelease.assets.androidApk.downloadPath)}
                    download="SWK-Inside-Android.apk"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#C8A870]/45 bg-[#C8A870]/15 px-3.5 text-xs font-bold text-[#f5dfb4] no-underline hover:bg-[#C8A870]/25"
                  >
                    <Download size={13} /> Direct APK ({fmtMb(insideRelease.assets.androidApk.size)})
                  </a>
                )}
                <a
                  href="/inside?tab=chat"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 text-xs font-bold text-white no-underline hover:bg-white/20"
                >
                  <ExternalLink size={13} /> Launch SWK Inside
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(getInsideUrl)
                    toast.ok('SWK Inside QR download link copied (/get-inside)')
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                >
                  <Copy size={13} /> Copy /get-inside Link
                </button>
              </div>
            </div>
          </div>
          {insideQr && (
            <div className="flex items-center gap-3 shrink-0 rounded-2xl border border-[#C8A870]/35 bg-white/[0.06] p-3">
              <div className="rounded-xl bg-white p-1.5 shadow-sm">
                <img src={insideQr} alt="Scan to download Standalone SWK Inside App" className="size-24 block rounded-md" />
              </div>
              <div className="text-[11px] text-white/80 max-w-[136px] leading-snug">
                <div className="font-bold text-[#f5dfb4]">Scan for SWK Inside</div>
                <div className="mt-0.5 text-white/65">Opens <code className="font-mono text-[10px] text-white">/get-inside</code> directly on phone.</div>
              </div>
            </div>
          )}
        </div>
      </GlossyBlackCard>

      {/* Instant QR Download Banner (Direct SWK OS Delivery, No External Links) */}
      <div className="card p-5 flex flex-col sm:flex-row items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <Animated3dAppIcon size={64} alt="SWK Properties OS App" />
          <div className="space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#134A6E] dark:text-[#72bfe8]">
              Scan with Phone Camera · Direct SWK OS Delivery
            </div>
            <h2 className="m-0 font-display text-lg font-bold text-ink">
              Instant Mobile App Download QR
            </h2>
            <p className="m-0 text-xs text-muted max-w-[540px] leading-relaxed">
              Point any Android or iPhone camera at this QR code to open the clean SWK OS loading &amp; installer screen directly at{' '}
              <code className="font-mono text-[11px] font-semibold text-ink">{getAppUrl.replace(/^https?:\/\//, '')}</code> — no login or external links shown.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {appQr && (
            <div className="rounded-xl border border-[#d6e0ec] bg-white p-2 shadow-sm">
              <img src={appQr} alt="Scan to download SWK Properties Mobile App" className="size-24 block rounded-lg" />
            </div>
          )}
        </div>
      </div>

      {/* Android download and iPhone Home Screen cards */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Android App Card */}
        <GlossyBlackCard accent="emerald" className="p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Animated3dAppIcon size={64} alt="SWK OS Android App Icon" />
                <div className="min-w-0">
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#9ec5e6]">
                    Native Android App (APK &amp; Play Store AAB)
                  </div>
                  <h2 className="m-0 font-display text-xl font-bold text-white">SWK Properties for Android</h2>
                </div>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-[#144272] border border-[#5e9ed2]/45 px-3 py-1 text-[10.5px] font-bold text-white">
                {release ? fmtVersionBadge(release) : 'Latest Build'}
              </span>
            </div>

            <p className="m-0 text-xs text-white/80 leading-relaxed">
              Full React Native (Expo 58) Android app packaged as a signed direct-install APK and Google Play AAB, styled in SWK Midnight Navy &amp; Institutional Sapphire.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-white/90">
              {[
                [MessageSquare, 'WhatsApp-Style Chat & Voice'],
                [PhoneCall, 'Native Ringing Voice/Video Calls'],
                [QrCode, 'Al Saqr QR & Geofence Check-In'],
                [Fingerprint, 'Biometric Face/Fingerprint Approvals'],
              ].map(([Icon, txt]: any) => (
                <div key={txt} className="flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2">
                  <Icon size={14} className="text-[#9ec5e6] shrink-0" />
                  <span>{txt}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 border-t border-white/12 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#b8d8f4]">
              <span>
                Direct Android Install &amp; Play Bundle
                {release?.assets?.androidApk?.size ? ` · APK ${fmtMb(release.assets.androidApk.size)}` : ''}
              </span>
              {osUpdated && <span className="text-white/65 font-normal">Published {osUpdated} (Dubai)</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <AndroidDownloadButton />
              {release?.assets?.androidAab && (
                <a
                  href={resolveApiUrl(release.assets.androidAab.downloadPath)}
                  download="SWK-Properties-Android.aab"
                  className="inline-flex items-center gap-2 rounded-full border border-[#5e9ed2]/55 bg-[#144272]/80 px-4 py-2 text-xs font-bold text-white no-underline hover:bg-[#1b5288]"
                >
                  <Download size={13} className="text-[#b8d8f4]" />
                  Play Store AAB ({fmtMb(release.assets.androidAab.size)})
                </a>
              )}
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white cursor-pointer hover:bg-white/15"
              >
                <Sparkles size={13} className="text-[#9ec5e6]" /> Copy Web Link
              </button>
            </div>
          </div>
        </GlossyBlackCard>

        {/* iPhone & iPad: installed from Safari (Add to Home Screen); there is no iPhone app file */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Animated3dAppIcon size={56} alt="SWK OS on iPhone" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">iPhone and iPad</div>
              <h2 className="m-0 font-display text-xl font-bold text-[var(--ink)]">Add SWK OS to the Home Screen</h2>
            </div>
          </div>
          <p className="m-0 text-sm text-[var(--body)] leading-relaxed">
            No download needed. The Home Screen app looks and works like the Android app, opens full screen, and gets message, call and lead notifications on iOS 16.4 or later.
          </p>
          <IphoneInstallSteps appName="SWK OS" />
          <button type="button" onClick={() => void copyLink()} className="btn outline self-start inline-flex items-center gap-2">
            <Copy size={14} /> Copy the link to send to an iPhone
          </button>
        </section>
      </div>

      {/* Official SWK Brand, Watermark & Favicon Asset Kit */}
      <section className="card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.18em] text-[var(--bw-primary)] dark:text-[#7EC4FA]">
              <ImageIcon size={13} /> Official SWK Brand Assets
            </div>
            <h3 className="m-0 mt-1 font-display text-xl font-bold text-[var(--bw-ink)]">
              Official Logo, Standalone Icon, Favicon &amp; Watermark Kit
            </h3>
            <p className="m-0 mt-1 text-xs text-muted">
              {SWK_COMPANY_NAME} (RERA ORN {SWK_RERA_ORN}) — Deep Midnight Navy (#071726), Architectural Cerulean (#134A6E), Coastal Sky (#2B85BE) &amp; Silver (#5A6B7C).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={resolveApiUrl('/brand/web/swk-logo-desktop-light.svg?v=swk-brand-v10')} download="SWK-Properties-Logo-Vector-Light.svg" target="_blank" rel="noopener noreferrer" className="btn primary sm no-underline">
              <Download size={13} /> Master Vector SVG
            </a>
            <a href={resolveApiUrl('/brand/swk-emblem-8k-transparent.png?v=swk-brand-v10')} download="SWK-Icon-8K-Transparent.png" target="_blank" rel="noopener noreferrer" className="btn outline sm no-underline">
              <Download size={13} /> 8K Icon PNG (7680px)
            </a>
            <a href={resolveApiUrl('/app-icon-1024.png?v=swk-brand-v10')} download="SWK-Icon-Transparent-1024.png" target="_blank" rel="noopener noreferrer" className="btn outline sm no-underline">
              <Download size={13} /> Standalone Icon (1024px)
            </a>
            <a href="/favicon.svg?v=swk-brand-v10" download="swk-favicon-transparent.svg" className="btn outline sm no-underline">
              <Download size={13} /> Transparent Favicon SVG
            </a>
            <a href="/brand/web/swk-watermark-dual-100.png?v=swk-brand-v10" download="swk-watermark.png" className="btn outline sm no-underline">
              <Download size={13} /> Watermark PNG
            </a>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div
            className="rounded-2xl border border-[#d6e0ec] p-6 flex flex-col items-center justify-center gap-3"
            style={{ backgroundColor: '#FFFFFF' }}
          >
            <SwkLogo tone="light" variant="master" label="SWK Properties Official Logo on Pure White" className="h-[88px] sm:h-[104px] w-auto" />
            <div className="text-xs font-bold" style={{ color: '#071726' }}>Light Surface · Official Website Lockup</div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: '#134A6E' }}><CheckCircle2 size={12} /> Navy #071726 · Cerulean #134A6E</span>
          </div>

          <div
            className="rounded-2xl border border-[#2B85BE]/40 p-6 flex flex-col items-center justify-center gap-3"
            style={{ backgroundColor: '#071726' }}
          >
            <SwkLogo tone="dark" variant="master" label="SWK Properties Official Logo on Midnight Navy" className="h-[88px] sm:h-[104px] w-auto" />
            <div className="text-xs font-bold" style={{ color: '#FFFFFF' }}>Dark Surface · Official Website Lockup</div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: '#6BCEFC' }}><ShieldCheck size={12} /> Pure White · Coastal Sky #2B85BE</span>
          </div>

          <div
            className="rounded-2xl border border-[#d6e0ec] p-6 flex flex-col items-center justify-center gap-4"
            style={{ backgroundColor: '#FFFFFF' }}
          >
            <div className="flex items-end gap-4">
              <img src="/favicon-16x16.png?v=swk-brand-v10" alt="16px transparent favicon" className="size-4 object-contain" />
              <img src="/favicon-32x32.png?v=swk-brand-v10" alt="32px transparent favicon" className="size-8 object-contain" />
              <img src="/favicon-96x96.png?v=swk-brand-v10" alt="96px transparent favicon" className="size-12 object-contain" />
              <img src={BRAND.iconSquare} alt="Official Standalone Icon" className="size-16 object-contain" />
            </div>
            <div className="text-xs font-bold" style={{ color: '#071726' }}>Darkened Transparent Favicons &amp; Icon</div>
            <span className="text-[11px] text-center" style={{ color: '#475569' }}>Zero-background darkened ICO/SVG/PNG · Exact website emblem</span>
          </div>
        </div>
      </section>
    </div>
  )
}
