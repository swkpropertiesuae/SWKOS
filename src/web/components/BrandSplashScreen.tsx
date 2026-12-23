import { useEffect, useState } from 'react'
import { Animated3dAppIcon } from './Animated3dAppIcon'

/**
 * Zero-Latency Obsidian-Sapphire SWK Launch Veil featuring the Animated 3D App Icon.
 * Dismisses the instant workspace metadata hydrates (80ms fade).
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
        innerTimer = window.setTimeout(onDone, 90)
      }, 1100)
      return () => {
        clearTimeout(safety)
        if (innerTimer !== null) clearTimeout(innerTimer)
      }
    }
    setExiting(true)
    const t = window.setTimeout(onDone, 90)
    return () => clearTimeout(t)
  }, [ready, onDone])

  return (
    <div
      role="status"
      aria-label="Opening SWK Properties OS"
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center px-6 transition-opacity duration-100 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 38%, rgba(41, 75, 103, 0.28) 0%, rgba(18, 37, 53, 0.96) 58%, #0a74b0 100%)',
      }}
    >
      <div className="relative z-10 flex w-full max-w-[340px] flex-col items-center text-center">
        <Animated3dAppIcon size={92} loading interactive={false} priority />
        <div className="mt-6 font-display text-[18px] font-bold tracking-[-0.02em] text-white">
          SWK Properties OS
        </div>
        <div className="mt-1.5 inline-flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#98d5f6]">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#35aded] shadow-[0_0_8px_#35aded]" />
          <span>Dubai Real Estate Operating System</span>
        </div>
        <div className="mt-5 h-[2px] w-40 overflow-hidden rounded-full bg-white/12">
          <div className="swk-splash-bar h-full w-1/2 rounded-full bg-gradient-to-r from-[#108cce] via-[#daeffd] to-[#35aded]" />
        </div>
      </div>
    </div>
  )
}
