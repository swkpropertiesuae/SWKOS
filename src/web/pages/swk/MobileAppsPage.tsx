import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Copy,
  Download,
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
import AndroidDownloadButton from '../../components/AndroidDownloadButton'

type MobileReleaseInfo = {
  available: boolean
  tag?: string
  title?: string
  build?: string
  published_at?: string
  release_url?: string
  assets?: {
    androidApk?: { name: string; size: number; downloadPath: string } | null
    androidAab?: { name: string; size: number; downloadPath: string } | null
    iosIpa?: { name: string; size: number; downloadPath: string } | null
    iosSim?: { name: string; size: number; downloadPath: string } | null
  }
}

const fmtMb = (bytes?: number) => (bytes ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : '')

export default function MobileAppsPage() {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const [release, setRelease] = useState<MobileReleaseInfo | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    let alive = true
    fetch(resolveApiUrl('/api/public/app/mobile-release.json'))
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d) setRelease(d) })
      .catch(() => {})
    return () => {
      alive = false
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const appUrl =
    getApiBaseUrl() ||
    (typeof window !== 'undefined' &&
    !/^https?:\/\/localhost/i.test(window.location.origin) &&
    !window.location.origin.startsWith('capacitor://')
      ? window.location.origin
      : 'https://os.swk.properties')

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(appUrl)
      setCopied(true)
      toast.ok('App link copied — open on Android or iPhone')
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2500)
    } catch {
      toast.error('Could not copy link')
    }
  }

  return (
    <div className="mx-auto max-w-[1340px] space-y-6 pb-12">
      <SwissHeroHeader
        eyebrow="Native React Native (Expo 58) · Android APK/AAB · iOS IPA & Simulator"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#061428] border border-[#5e9ed2]/55 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#b8d8f4]">
            <Smartphone size={12} /> Native v4.0.0 {release?.build ? `· ${release.build}` : ''}
          </span>
        }
        title="SWK OS Native Mobile Apps"
        subtitle="Full native iOS & Android app matching SWK OS workflows: WhatsApp-style Inside chat with voice notes, native ringing calls (CallKit / LiveKit), Face ID & Fingerprint approvals, Al Saqr Tower QR + geofenced check-in, 12-stage deals board, field duty GPS & SOS, scan-to-PDF, and corporate letterhead reports."
        actions={
          <ShineButton variant="gold" size="sm" onClick={() => void copyLink()}>
            <Copy size={14} /> {copied ? 'Link Copied!' : 'Copy Mobile App Link'}
          </ShineButton>
        }
      />

      {/* Native Android & iOS Download Cards */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Android App Card */}
        <GlossyBlackCard accent="emerald" className="p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={BRAND.appIcon}
                  alt="SWK OS Android App Icon"
                  className="size-14 rounded-2xl border border-[#5e9ed2]/55 bg-[#061428] object-cover shadow-[0_10px_24px_rgba(0,0,0,0.5)]"
                />
                <div>
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#9ec5e6]">
                    Native Android App (APK &amp; Play Store AAB)
                  </div>
                  <h2 className="m-0 font-display text-xl font-bold text-white">SWK Properties for Android</h2>
                </div>
              </div>
              <span className="rounded-full bg-[#144272] border border-[#5e9ed2]/45 px-3 py-1 text-[10.5px] font-bold text-white">
                Native v4.0.0
              </span>
            </div>

            <p className="m-0 text-xs text-white/80 leading-relaxed">
              Full React Native (Expo 58) Android app packaged as a signed direct-install APK and Google Play AAB, styled in SWK Midnight Navy &amp; Institutional Sapphire.
            </p>

            <div className="grid grid-cols-2 gap-2.5 text-xs text-white/90">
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
            <div className="text-[11px] font-semibold text-[#b8d8f4]">Direct Android Install &amp; Play Bundle:</div>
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

        {/* iOS App Card */}
        <GlossyBlackCard accent="gold" className="p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/apple-touch-icon.png?v=swk-brand-v9"
                  alt="SWK OS 3D iOS App Icon"
                  className="size-14 rounded-2xl border border-[#5AC3FD]/55 object-cover shadow-[0_10px_24px_rgba(0,0,0,0.5)]"
                />
                <div>
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#9ec5e6]">
                    Native iOS App (iPhone &amp; iPad IPA)
                  </div>
                  <h2 className="m-0 font-display text-xl font-bold text-white">SWK Properties for iOS</h2>
                </div>
              </div>
              <span className="rounded-full bg-[#144272] border border-[#5e9ed2]/45 px-3 py-1 text-[10.5px] font-bold text-white">
                IPA · Simulator
              </span>
            </div>

            <p className="m-0 text-xs text-white/80 leading-relaxed">
              Native iOS React Native (Expo 58) build with CallKit native ringing, Face ID vault lock, GPS field duty &amp; SOS, scan-to-PDF, and instant Safari Home Screen access.
            </p>

            <div className="grid grid-cols-2 gap-2.5 text-xs text-white/90">
              {[
                [MapPin, 'Live GPS Field Duty & SOS'],
                [Fingerprint, 'Face ID Owner Sign-Offs'],
                [PhoneCall, 'CallKit Native Incoming Ring'],
                [ShieldCheck, 'Multi-Origin Server Switcher'],
              ].map(([Icon, txt]: any) => (
                <div key={txt} className="flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2">
                  <Icon size={14} className="text-[#9ec5e6] shrink-0" />
                  <span>{txt}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 border-t border-white/12 pt-4">
            <div className="text-[11px] font-semibold text-[#b8d8f4]">iOS Native Packages &amp; Safari Install:</div>
            <div className="flex flex-wrap items-center gap-2">
              {release?.assets?.iosIpa ? (
                <a
                  href={resolveApiUrl(release.assets.iosIpa.downloadPath)}
                  download="SWK-Properties-iOS.ipa"
                  className="inline-flex items-center gap-2 rounded-full bg-[#144272] border border-[#5e9ed2]/55 px-4 py-2 text-xs font-bold text-white no-underline hover:bg-[#1b5288]"
                >
                  <Download size={13} className="text-[#b8d8f4]" />
                  Download iOS IPA ({fmtMb(release.assets.iosIpa.size)})
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-[11px] text-white/80">
                  iOS IPA building in GitHub Actions…
                </span>
              )}
              {release?.assets?.iosSim && (
                <a
                  href={resolveApiUrl(release.assets.iosSim.downloadPath)}
                  download="SWK-Properties-iOS-Simulator.app.zip"
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white no-underline hover:bg-white/15"
                >
                  <Download size={13} /> Simulator ({fmtMb(release.assets.iosSim.size)})
                </a>
              )}
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white cursor-pointer hover:bg-white/15"
              >
                <Copy size={13} /> Safari URL
              </button>
            </div>
          </div>
        </GlossyBlackCard>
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
              {SWK_COMPANY_NAME} (RERA ORN {SWK_RERA_ORN}) — Midnight Navy (#0B2545), Corporate Cobalt (#1074CA), Coastal Sky (#5AC3FD) &amp; Platinum (#8896A3).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={resolveApiUrl('/brand/master/swk-logo-light.svg?v=swk-brand-v9')} download="SWK-Properties-Logo-Vector-Light.svg" target="_blank" rel="noopener noreferrer" className="btn primary sm no-underline">
              <Download size={13} /> Master Vector SVG
            </a>
            <a href={resolveApiUrl('/brand/swk-emblem-8k-transparent.png?v=swk-brand-v9')} download="SWK-Icon-8K-Transparent.png" target="_blank" rel="noopener noreferrer" className="btn outline sm no-underline">
              <Download size={13} /> 8K Icon PNG (7680px)
            </a>
            <a href={resolveApiUrl('/brand/swk-app-icon.png?v=swk-brand-v9')} download="SWK-3D-App-Icon-1024.png" target="_blank" rel="noopener noreferrer" className="btn outline sm no-underline">
              <Download size={13} /> 3D App Icon (1024px)
            </a>
            <a href="/favicon/favicon.svg?v=swk-brand-v9" download="swk-favicon-transparent.svg" className="btn outline sm no-underline">
              <Download size={13} /> Transparent Favicon SVG
            </a>
            <a href="/brand/web/swk-watermark-dual-100.png?v=swk-brand-v9" download="swk-watermark.png" className="btn outline sm no-underline">
              <Download size={13} /> Watermark PNG
            </a>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div
            className="rounded-2xl border border-[#d6e0ec] p-6 flex flex-col items-center justify-center gap-3"
            style={{ backgroundColor: '#FFFFFF' }}
          >
            <SwkLogo tone="light" variant="master" label="SWK Properties Master Vector Logo on Pure White" className="h-[88px] sm:h-[104px] w-auto" />
            <div className="text-xs font-bold" style={{ color: '#0B2545' }}>Light Surface · Precision Vector SVG</div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: '#1074CA' }}><CheckCircle2 size={12} /> Navy #0B2545 · Cobalt #1074CA</span>
          </div>

          <div
            className="rounded-2xl border border-[#5AC3FD]/40 p-6 flex flex-col items-center justify-center gap-3"
            style={{ backgroundColor: '#081B36' }}
          >
            <SwkLogo tone="dark" variant="master" label="SWK Properties Master Vector Logo on Midnight Navy" className="h-[88px] sm:h-[104px] w-auto" />
            <div className="text-xs font-bold" style={{ color: '#FFFFFF' }}>Dark Surface · Reversed Vector SVG</div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: '#5AC3FD' }}><ShieldCheck size={12} /> Pure White · Coastal Sky #5AC3FD</span>
          </div>

          <div
            className="rounded-2xl border border-[#d6e0ec] p-6 flex flex-col items-center justify-center gap-4"
            style={{ backgroundColor: '#FFFFFF' }}
          >
            <div className="flex items-end gap-4">
              <img src="/favicon/favicon-16.png?v=swk-brand-v9" alt="16px transparent favicon" className="size-4 object-contain" />
              <img src="/favicon/favicon-32.png?v=swk-brand-v9" alt="32px transparent favicon" className="size-8 object-contain" />
              <img src="/favicon/favicon-64.png?v=swk-brand-v9" alt="64px transparent favicon" className="size-12 object-contain" />
              <img src={BRAND.appIcon} alt="3D Sculpted App Icon" className="size-16 rounded-2xl shadow-md object-cover" />
            </div>
            <div className="text-xs font-bold" style={{ color: '#0B2545' }}>Transparent Bold Favicons &amp; 3D App Icon</div>
            <span className="text-[11px] text-center" style={{ color: '#475569' }}>Zero-background dark bold ICO/SVG/PNG · Sculpted 3D iOS/Android icon</span>
          </div>
        </div>
      </section>
    </div>
  )
}
