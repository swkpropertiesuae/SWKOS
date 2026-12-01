import { useEffect, useState } from 'react'
import { BRAND } from '@/lib/brand'

/**
 * Zero-Latency Institutional SWK Launch Veil.
 * Dismisses the instant workspace metadata is ready.
 */
export function BrandSplashScreen({
  ready,
  onDone,
}: {
  ready: boolean
  onDone: () => void
}) {
  const [exiting, setExiting] = useState(false)

  useEffect(() => {
    let innerTimer: number | null = null
    if (!ready) {
      const safety = window.setTimeout(() => {
        setExiting(true)
        innerTimer = window.setTimeout(onDone, 140)
      }, 1400)
      return () => {
        clearTimeout(safety)
        if (innerTimer !== null) clearTimeout(innerTimer)
      }
    }
    setExiting(true)
    const t = window.setTimeout(onDone, 140)
    return () => clearTimeout(t)
  }, [ready, onDone])

  return (
    <div
      role="status"
      aria-label="Opening SWK Properties OS"
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center px-6 transition-opacity duration-150 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{ background: '#f5f6f8' }}
    >
      <div className="relative z-10 flex w-full max-w-[340px] flex-col items-center rounded-[12px] border border-[#e2e6ec] bg-white px-8 py-8 text-center shadow-[0_6px_24px_-8px_rgba(15,42,51,0.12)]">
        <img
          src={BRAND.logoLight}
          alt="SWK Properties"
          className="h-16 w-auto object-contain"
        />
        <div className="mt-4 inline-flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#64748b]">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#166534]" />
          <span>Dubai Real Estate Operating System</span>
        </div>
        <div className="mt-5 h-[2px] w-full overflow-hidden rounded-full bg-[#e2e6ec]">
          <div className="h-full w-full bg-[#101823]" />
        </div>
      </div>
    </div>
  )
}
