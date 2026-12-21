import { Link } from 'react-router-dom'
import { PhoneCall, QrCode, Smartphone } from 'lucide-react'
import { SectionCard } from '../ui/kit'

/**
 * Compact Mobile & Companion Apps card matching Betterway OS's Launcher bottom row
 * in SWK Midnight Navy · Institutional Sapphire · Glacial Chrome.
 */
export function MobileAppHomeCard() {
  return (
    <section aria-label="SWK Properties Mobile App Download">
      <SectionCard
        title="Mobile & Companion Apps"
        subtitle="SWK OS APK, iPhone PWA & Standalone SWK Inside Dialer"
        actions={
          <Link to="/mobile-apps" className="text-xs font-semibold text-[#144272] dark:text-[#5e9ed2] hover:underline no-underline">
            Install Center →
          </Link>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-2.5">
          <Link
            to="/get-app"
            className="p-3 rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] hover:border-[#144272]/45 border border-[var(--bwos-border,#d6e0ec)] flex items-center gap-2.5 transition-colors no-underline text-[var(--bwos-ink,#061428)]"
          >
            <Smartphone className="w-5 h-5 text-[#144272] dark:text-[#5e9ed2] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">SWK OS App</div>
              <div className="text-[10px] text-[var(--bwos-muted,#50647e)] truncate">Android APK &amp; PWA</div>
            </div>
          </Link>
          <section aria-label="SWK Inside app" className="min-w-0">
            <Link
              to="/get-inside"
              className="h-full p-3 rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] hover:border-[#144272]/45 border border-[var(--bwos-border,#d6e0ec)] flex items-center gap-2.5 transition-colors no-underline text-[var(--bwos-ink,#061428)]"
            >
              <PhoneCall className="w-5 h-5 text-[#5e9ed2] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">SWK Inside</div>
                <div className="text-[10px] text-[var(--bwos-muted,#50647e)] truncate">Chat, Leads &amp; PBX</div>
              </div>
            </Link>
          </section>
          <Link
            to="/reception-qr"
            className="p-3 rounded-xl bg-[var(--bwos-surface-2,#e6edf6)] hover:border-[#144272]/45 border border-[var(--bwos-border,#d6e0ec)] flex items-center gap-2.5 transition-colors no-underline text-[var(--bwos-ink,#061428)]"
          >
            <QrCode className="w-5 h-5 text-[#144272] dark:text-[#5e9ed2] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">Reception QR</div>
              <div className="text-[10px] text-[var(--bwos-muted,#50647e)] truncate">Al Saqr Check-In</div>
            </div>
          </Link>
        </div>
      </SectionCard>
    </section>
  )
}
