import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { ArrowUpRight, QrCode, Smartphone } from 'lucide-react'
import { BRAND } from '@/lib/brand'
import AndroidDownloadButton from './AndroidDownloadButton'

/**
 * Clean Mobile App Download Card for the OS Home screen (/home), matching Betterway OS's Home download card.
 * Uses only official SWK OS delivery (/get-app & /api/public/app/android.apk) with zero GitHub links.
 */
export function MobileAppHomeCard() {
  const [showQr, setShowQr] = useState(false)
  const [qrUrl, setQrUrl] = useState('')

  const origin =
    typeof window !== 'undefined' &&
    !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(window.location.origin) &&
    !window.location.origin.startsWith('capacitor://')
      ? window.location.origin
      : 'https://os.swk.properties'

  const getAppUrl = `${origin.replace(/\/$/, '')}/get-app`

  useEffect(() => {
    if (!showQr || qrUrl) return
    void QRCode.toDataURL(getAppUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'Q',
      color: { dark: '#071726', light: '#ffffff' },
    })
      .then(setQrUrl)
      .catch(() => {})
  }, [showQr, qrUrl, getAppUrl])

  return (
    <section
      aria-label="SWK Properties Mobile App Download"
      className="rounded-[18px] border border-[#134A6E]/25 bg-gradient-to-br from-[#071726] via-[#0c2440] to-[#134A6E] p-4 sm:p-5 text-white shadow-[0_16px_40px_-20px_rgba(7,23,38,0.45)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <img
            src={BRAND.appIcon}
            alt="SWK Properties Mobile App"
            className="size-14 shrink-0 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.5)]"
          />
          <div className="min-w-0 space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#c8a870]">
              <Smartphone size={12} /> SWK Properties Mobile App · Android &amp; iPhone
            </div>
            <h3 className="m-0 font-display text-base font-extrabold text-white">
              Install SWK OS on Your Phone
            </h3>
            <p className="m-0 text-xs text-[#c7e2f7] leading-relaxed">
              1-tap Office Wi-Fi check-in, live Inside chat push alerts, HD voice &amp; video calls, and Field Duty GPS.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <AndroidDownloadButton />
          <button
            type="button"
            onClick={() => setShowQr(s => !s)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/22 bg-white/10 hover:bg-white/18 px-3.5 py-2 text-xs font-bold text-white cursor-pointer transition"
          >
            <QrCode size={13} /> {showQr ? 'Hide QR' : 'Scan Phone QR'}
          </button>
          <Link
            to="/get-app"
            className="inline-flex items-center gap-1 rounded-full border border-[#c8a870]/45 bg-[#c8a870]/15 hover:bg-[#c8a870]/28 px-3.5 py-2 text-xs font-bold text-[#f3dfb8] no-underline transition"
          >
            App Page <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>

      {showQr && qrUrl && (
        <div className="mt-4 pt-4 border-t border-white/12 flex flex-wrap items-center gap-4">
          <div className="rounded-xl bg-white p-2 shrink-0">
            <img src={qrUrl} alt="Scan to download SWK Properties Mobile App" className="size-28 block rounded-md" />
          </div>
          <div className="text-xs text-[#d6e9f8] space-y-1 max-w-md">
            <div className="font-bold text-white">Scan with Android or iPhone Camera</div>
            <div>
              Opens <code className="font-mono text-[#f3dfb8]">{getAppUrl.replace(/^https?:\/\//, '')}</code> directly with a clean SWK OS loading bar — no login or external developer links required.
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
