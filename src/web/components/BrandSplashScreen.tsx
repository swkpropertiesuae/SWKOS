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
      style={{ background: '#f5f4f0' }}
    >
      <div className="relative z-10 flex w-full max-w-[380px] flex-col items-center overflow-hidden rounded-[14px] border border-[#e4e2dc] bg-white px-8 py-9 text-center shadow-[0_14px_38px_-18px_rgba(17,24,36,0.18)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
          style={{ background: 'linear-gradient(90deg, #0B1E2E 0%, #215879 55%, #549ECB 100%)' }}
        />
        <img
          src={BRAND.logoLight}
          alt="SWK Properties"
          className="h-24 sm:h-28 w-auto object-contain"
        />
        <div className="mt-4 inline-flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#4b5d70]">
          <span className="inline-block h-1.5 w-1.5 rounded-[2px] bg-[#549ECB]" />
          <span>Dubai Real Estate Operating System</span>
        </div>
        <div className="mt-5 h-[2px] w-full overflow-hidden rounded-full bg-[#e2eaf2]">
          <div className="h-full w-full bg-[#0B1E2E]" />
        </div>
      </div>
    </div>
  )
}
