import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Copy,
  Download,
  Fingerprint,
  Image as ImageIcon,
  MapPin,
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

export default function MobileAppsPage() {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<number | null>(null)
  useEffect(() => () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current) }, [])
  const appUrl = getApiBaseUrl() || (typeof window !== 'undefined' && !/^https?:\/\/localhost/i.test(window.location.origin) && !window.location.origin.startsWith('capacitor://') ? window.location.origin : 'https://os.swk.properties')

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
        eyebrow="Native Android · Native iOS · Instant Mobile Web App"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0a0b0e] border border-[#d4a955]/45 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#ebc97c]">
            <Smartphone size={12} /> Capacitor Native Ready
          </span>
        }
        title="SWK OS Mobile Apps"
        subtitle="Use SWK Properties OS on Android phones, iPhones, and iPads with full native GPS field visits, Office QR check-in, SIP Softphone calling, push notifications, biometric screen lock, and the new 8K SWK Properties icon."
        actions={
          <ShineButton variant="gold" size="sm" onClick={() => void copyLink()}>
            <Copy size={14} /> {copied ? 'Link Copied!' : 'Copy Mobile App Link'}
          </ShineButton>
        }
      />

      {/* Android & iOS Glossy Floating Cards */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Android App Card */}
        <GlossyBlackCard accent="emerald" className="p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={BRAND.appIcon}
                  alt="SWK OS Android App Icon"
                  className="size-14 rounded-2xl border border-[#235576]/55 bg-[#101823] object-cover shadow-[0_10px_24px_rgba(0,0,0,0.5)]"
                />
                <div>
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#7bb5db]">Android App (APK &amp; Play Store AAB)</div>
                  <h2 className="m-0 font-display text-xl font-bold text-white">SWK OS for Android</h2>
                </div>
              </div>
              <span className="rounded-full bg-[#235576] px-3 py-1 text-[10.5px] font-bold text-white">Native v4</span>
            </div>

            <p className="m-0 text-xs text-white/75 leading-relaxed">
              Native Android app packaged for direct team install and Google Play, featuring the official SWK Properties launcher icon and splash screen.
            </p>

            <div className="grid grid-cols-2 gap-2.5 text-xs text-white/85">
              {[
                [QrCode, 'Camera QR Attendance'],
                [MapPin, 'Live Field Duty GPS'],
                [PhoneCall, 'WebRTC SIP Dialer'],
                [Fingerprint, 'Biometric & PIN Lock'],
              ].map(([Icon, txt]: any) => (
                <div key={txt} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2">
                  <Icon size={14} className="text-[#ebc97c] shrink-0" />
                  <span>{txt}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 border-t border-white/12 pt-4">
            <div className="text-[11px] font-semibold text-white/75">Quick Install Options:</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex items-center gap-2 rounded-full bg-[#1e6b43] px-4 py-2 text-xs font-bold text-white border-0 cursor-pointer hover:bg-[#15803d]"
              >
                <Sparkles size={13} className="text-[#ebc97c]" /> Copy Chrome Install Link
              </button>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-[11px] text-white/80">
                Direct APK distributed via IT Administration
              </span>
            </div>
          </div>
        </GlossyBlackCard>

        {/* iOS App Card */}
        <GlossyBlackCard accent="gold" className="p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/apple-touch-icon.png?v=swk-brand-v4"
                  alt="SWK OS iOS App Icon"
                  className="size-14 rounded-2xl border border-[#235576]/55 object-cover shadow-[0_10px_24px_rgba(0,0,0,0.5)]"
                />
                <div>
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#7bb5db]">iOS App (iPhone &amp; iPad)</div>
                  <h2 className="m-0 font-display text-xl font-bold text-white">SWK OS for iOS</h2>
                </div>
              </div>
              <span className="rounded-full bg-[#235576] px-3 py-1 text-[10.5px] font-bold text-white">App Store / PWA</span>
            </div>

            <p className="m-0 text-xs text-white/75 leading-relaxed">
              Native iOS app and instant Safari Home Screen mode with Face ID lock, safe-area navigation dock, and live notifications.
            </p>

            <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-4 space-y-2 text-xs text-white/85">
              <div className="font-bold text-[#7bb5db]">Instant iPhone Install (10 Seconds, No App Store Wait):</div>
              <ol className="m-0 pl-4 space-y-1 text-white/80">
                <li>Open <code className="text-[#7bb5db]">{appUrl}</code> in <b>Safari</b> on iPhone or iPad.</li>
                <li>Tap the <b>Share</b> icon (square with arrow) at the bottom of Safari.</li>
                <li>Tap <b>Add to Home Screen</b> → <b>Add</b>. The SWK Midnight Navy icon appears immediately.</li>
              </ol>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/12 pt-4">
            <button
              type="button"
              onClick={() => void copyLink()}
              className="inline-flex items-center gap-2 rounded-full bg-[#235576] px-4 py-2 text-xs font-bold text-white border-0 cursor-pointer hover:bg-[#295673]"
            >
              <Copy size={13} /> Copy Safari Install URL
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-[11px] text-white/80">
              Managed TestFlight / IPA via IT Administration
            </span>
          </div>
        </GlossyBlackCard>
      </div>

      {/* Official SWK Brand, Watermark & Favicon Asset Kit */}
      <section className="card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#235576]">
              <ImageIcon size={13} /> Official SWK Brand Assets
            </div>
            <h3 className="m-0 mt-1 font-display text-xl font-bold text-[#101823]">
              Official Logo, Standalone Icon, Favicon &amp; Watermark Kit
            </h3>
            <p className="m-0 mt-1 text-xs text-muted">
              {SWK_COMPANY_NAME} (RERA ORN {SWK_RERA_ORN}) — Midnight Navy (#101823) &amp; Architectural Blue (#235576) verified on both Pure White and Dark Surfaces.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={resolveApiUrl('/brand/swk-emblem-8k-transparent.png?v=swk-brand-v4')} download="SWK-Icon-Transparent-2048px.png" target="_blank" rel="noopener noreferrer" className="btn green sm no-underline">
              <Download size={13} /> Icon PNG (2048px)
            </a>
            <a href={resolveApiUrl('/brand/swk-wordmark-8k-transparent.png?v=swk-brand-v4')} download="SWK-Logo-Horizontal-4K.png" target="_blank" rel="noopener noreferrer" className="btn outline sm no-underline">
              <Download size={13} /> 4K Horizontal Logo PNG
            </a>
            <a href="/favicon/favicon.svg?v=swk-brand-v4" download="swk-favicon.svg" className="btn outline sm no-underline">
              <Download size={13} /> Favicon SVG
            </a>
            <a href="/brand/letterhead/watermark.png?v=swk-brand-v4" download="swk-watermark.png" className="btn outline sm no-underline">
              <Download size={13} /> Watermark PNG
            </a>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-[#d6dee6] bg-white p-6 flex flex-col items-center justify-center gap-3">
            <img src={BRAND.logoLight} alt="SWK Properties Horizontal Logo on Pure White" className="h-14 w-auto object-contain" />
            <div className="text-xs font-bold text-[#101823]">Light Surface (#FFFFFF)</div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#235576]"><CheckCircle2 size={12} /> Midnight Navy · Steel Blue</span>
          </div>

          <div className="rounded-2xl border border-[#235576]/40 bg-[#101823] p-6 flex flex-col items-center justify-center gap-3">
            <img src={BRAND.logoDark} alt="SWK Properties Horizontal Logo on Midnight Navy" className="h-14 w-auto object-contain" />
            <div className="text-xs font-bold text-white">Dark Surface (#101823)</div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7bb5db]"><ShieldCheck size={12} /> Primary White · Steel Accent</span>
          </div>

          <div className="rounded-2xl border border-[#d6dee6] bg-[#f4f7fa] p-6 flex flex-col items-center justify-center gap-4">
            <div className="flex items-end gap-4">
              <img src="/favicon/favicon-16.png?v=swk-brand-v4" alt="16px" className="size-4" />
              <img src="/favicon/favicon-32.png?v=swk-brand-v4" alt="32px" className="size-8" />
              <img src="/favicon/favicon-64.png?v=swk-brand-v4" alt="64px" className="size-12" />
              <img src="/favicon/favicon-192.png?v=swk-brand-v4" alt="192px" className="size-16 rounded-xl" />
            </div>
            <div className="text-xs font-bold text-[#101823]">Official Favicons &amp; App Icons</div>
            <span className="text-[11px] text-muted">16px · 32px · 48px · 64px · 180px · 192px · 512px · ICO · SVG</span>
          </div>
        </div>
      </section>
    </div>
  )
}
