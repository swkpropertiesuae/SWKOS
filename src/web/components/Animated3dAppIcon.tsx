import { useRef, useState, type MouseEvent } from 'react'
import { BRAND } from '@/lib/brand'

export interface Animated3dAppIconProps {
  /** Pixel size of the square 3D app icon tile. */
  size?: number
  /** Accessible alt label. */
  alt?: string
  /** Additional wrapper classes. */
  className?: string
  /** Enable mouse/pointer 3D perspective tilt + dynamic light flare (default true). */
  interactive?: boolean
  /** Continuous subtle 3D levitation & orbital sheen animation (default true). */
  animate?: boolean
  /** Show luminous sapphire ambient glow behind the icon (default true). */
  glow?: boolean
  /** Show crisp orbital specular ring for splash / download loading states. */
  loading?: boolean
  /** Mark image fetchPriority="high" for hero/above-the-fold icons. */
  priority?: boolean
  /** Optional custom icon asset src (defaults to official SWK 3D app icon). */
  src?: string
}

/**
 * World-Class GPU-Accelerated Animated 3D SWK OS App Icon.
 * Combines studio-lit obsidian-sapphire sculpted artwork with true CSS 3D perspective tilt,
 * multi-layer depth extrusion, dynamic pointer-tracked specular glare, and a continuous
 * liquid-glass light sweep — composited strictly on the GPU for zero-jank 60–120fps motion.
 */
export function Animated3dAppIcon({
  size = 64,
  alt = 'SWK Properties OS',
  className = '',
  interactive = true,
  animate = true,
  glow = true,
  loading = false,
  priority = false,
  src = BRAND.appIcon,
}: Animated3dAppIconProps) {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [tilt, setTilt] = useState<{ rx: number; ry: number; gx: number; gy: number; active: boolean }>({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 24,
    active: false,
  })

  const radius = Math.round(size * 0.23)

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!interactive || !stageRef.current) return
    const rect = stageRef.current.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    const ry = (px - 0.5) * 24
    const rx = (0.5 - py) * 24
    setTilt({
      rx,
      ry,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      active: true,
    })
  }

  const handleMouseLeave = () => {
    if (!interactive) return
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 24, active: false })
  }

  return (
    <div
      ref={stageRef}
      onMouseMove={interactive ? handleMouseMove : undefined}
      onMouseLeave={interactive ? handleMouseLeave : undefined}
      className={`swk-3d-icon-stage relative inline-flex shrink-0 select-none items-center justify-center ${
        animate ? 'swk-3d-icon-animated' : ''
      } ${tilt.active ? 'is-tilting' : ''} ${className}`}
      style={{
        width: size,
        height: size,
        perspective: `${Math.max(480, size * 9)}px`,
      }}
    >
      {/* Ambient Breathing Sapphire-Chrome Studio Glow */}
      {glow && (
        <span
          aria-hidden="true"
          className="swk-3d-icon-halo pointer-events-none absolute -inset-[14%] rounded-full"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(100, 171, 180, 0.44) 0%, rgba(29, 80, 87, 0.26) 44%, transparent 72%)',
            filter: `blur(${Math.max(8, Math.round(size * 0.16))}px)`,
          }}
        />
      )}

      {/* Optional Kinetic Orbital Loading Halo */}
      {loading && (
        <span
          aria-hidden="true"
          className="swk-3d-icon-orbit pointer-events-none absolute -inset-[11%]"
          style={{ borderRadius: radius + 8 }}
        />
      )}

      {/* 3D Rotatable Chassis */}
      <div
        className="swk-3d-icon-body relative size-full"
        style={{
          transformStyle: 'preserve-3d',
          transform: tilt.active
            ? `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) scale3d(1.045, 1.045, 1.045)`
            : undefined,
          transition: tilt.active
            ? 'transform 90ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Back Extrusion Chassis Plate for True 3D Depth Thickness */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[2%] block"
          style={{
            borderRadius: radius,
            background: 'linear-gradient(155deg, #23585f 0%, #123034 52%, #081c1e 100%)',
            transform: 'translateZ(-7px) translateY(3px)',
            boxShadow:
              '0 18px 34px -10px rgba(11, 33, 36, 0.72), 0 4px 12px -2px rgba(29, 80, 87, 0.42)',
          }}
        />

        {/* Sculpted Obsidian-Sapphire Liquid-Glass Face */}
        <div
          className="relative size-full overflow-hidden"
          style={{
            borderRadius: radius,
            transform: 'translateZ(4px)',
            boxShadow:
              'inset 0 1px 0 rgba(255, 255, 255, 0.38), inset 0 -1px 0 rgba(100, 171, 180, 0.28), 0 10px 24px -10px rgba(13, 40, 44, 0.58)',
          }}
        >
          <img
            src={src}
            alt={alt}
            width={size}
            height={size}
            decoding="async"
            fetchPriority={priority ? 'high' : 'auto'}
            draggable={false}
            className="block size-full object-cover"
          />

          {/* Continuous Diagonal Liquid-Glass Specular Sweep */}
          {animate && <span aria-hidden="true" className="swk-3d-icon-sheen pointer-events-none absolute inset-0" />}

          {/* Live Pointer-Tracked Optical Crystal Glare */}
          {interactive && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 transition-opacity duration-200"
              style={{
                opacity: tilt.active ? 0.92 : 0.28,
                background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255, 255, 255, 0.42) 0%, rgba(195, 228, 233, 0.16) 28%, transparent 62%)`,
                mixBlendMode: 'screen',
              }}
            />
          )}

          {/* Razor-Crisp Top Fresnel Rim Bevel */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              borderRadius: radius,
              border: '1px solid rgba(219, 243, 246, 0.24)',
              background:
                'linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.02) 26%, transparent 52%, rgba(100, 171, 180, 0.08) 100%)',
            }}
          />
        </div>
      </div>
    </div>
  )
}

const TILE_ACCENT_CLASSES: Record<string, string> = {
  sapphire: 'from-[#1d5057] to-[#0e2e32] text-white shadow-[#113236]/25 border-[#64abb4]/30',
  emerald: 'from-[#0d6b56] to-[#074235] text-white shadow-emerald-950/25 border-[#64abb4]/25',
  gold: 'from-[#64abb4] to-[#31757e] text-white shadow-[#1d5057]/25 border-white/30',
  chrome: 'from-[#64abb4] to-[#31757e] text-white shadow-[#1d5057]/25 border-white/30',
  navy: 'from-[#112e32] to-[#113236] text-[#c3e4e9] shadow-slate-950/30 border-[#64abb4]/35',
  amber: 'from-amber-500 to-amber-700 text-white shadow-amber-950/20 border-white/20',
  crimson: 'from-rose-600 to-rose-800 text-white shadow-rose-950/20 border-white/20',
  slate: 'from-slate-600 to-slate-800 text-white shadow-slate-950/20 border-white/20',
}

export function AppTileIcon3d({
  icon,
  accent = 'sapphire',
  size = 'md',
  animated = false,
}: {
  icon: React.ReactNode
  accent?: string
  size?: 'sm' | 'md' | 'lg'
  animated?: boolean
}) {
  const dims = size === 'sm' ? 'w-8 h-8 rounded-xl' : size === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-10 h-10 rounded-xl'
  return (
    <div className={`swk-3d-icon-stage ${animated ? 'swk-3d-icon-animated' : ''} relative shrink-0`}>
      <div
        className={`swk-3d-icon-body swk-3d-icon-sheen relative flex items-center justify-center bg-gradient-to-br ${
          TILE_ACCENT_CLASSES[accent] || TILE_ACCENT_CLASSES.sapphire
        } ${dims} shadow-md border transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-0.5 group-hover:scale-[1.03]`}
      >
        <div className="absolute inset-0 rounded-[inherit] bg-gradient-to-t from-transparent to-white/20 pointer-events-none" />
        <span className="relative z-10 inline-flex items-center justify-center">{icon}</span>
      </div>
    </div>
  )
}

export default Animated3dAppIcon
