import React from 'react'

/**
 * SWK Properties Corporate Al Saqr Ambient Architectural Background.
 * Logo-matched Midnight Navy, Institutional Sapphire & Glacial Chrome accents.
 * Pure GPU-composited transforms (translate3d / scale / rotate), pointer-events-none,
 * automatically suppressed for print and prefers-reduced-motion.
 */
export function LogoAmbientBackground({
  variant = 'os',
  enabled = true,
}: {
  variant?: 'os' | 'login'
  enabled?: boolean
}) {
  if (!enabled) return null

  if (variant === 'login') {
    return (
      <div
        aria-hidden="true"
        className="bw-login-ambient no-print pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(125% 95% at 14% 8%, #144272 0%, #09203f 44%, #040e1e 100%)',
          }}
        />
        <div
          className="bw-sovereign-orb bw-sovereign-drift-a"
          style={{
            width: '54vmax',
            height: '54vmax',
            top: '-18vmax',
            left: '-14vmax',
            background:
              'radial-gradient(circle at 42% 42%, rgba(36, 96, 144, 0.36) 0%, rgba(20, 66, 114, 0.18) 44%, rgba(6, 20, 40, 0) 72%)',
          }}
        />
        <div
          className="bw-sovereign-orb bw-sovereign-drift-b"
          style={{
            width: '48vmax',
            height: '48vmax',
            top: '-14vmax',
            right: '-12vmax',
            background:
              'radial-gradient(circle at 54% 46%, rgba(94, 158, 210, 0.28) 0%, rgba(30, 84, 140, 0.14) 48%, rgba(6, 20, 40, 0) 74%)',
          }}
        />
        <div
          className="bw-sovereign-orb bw-sovereign-drift-c"
          style={{
            width: '52vmax',
            height: '46vmax',
            bottom: '-22vmax',
            left: '26%',
            background:
              'radial-gradient(circle at 50% 50%, rgba(20, 66, 114, 0.30) 0%, rgba(94, 158, 210, 0.14) 46%, rgba(4, 14, 30, 0) 75%)',
          }}
        />
        <div className="bw-sovereign-beam bw-sovereign-beam-1" />
        <div className="bw-sovereign-beam bw-sovereign-beam-2" />
        <svg
          className="bw-sovereign-arcs absolute -right-[14vmax] -bottom-[18vmax] w-[62vmax] h-[62vmax] opacity-[0.16]"
          viewBox="0 0 600 600"
          fill="none"
        >
          <circle cx="300" cy="300" r="260" stroke="#5e9ed2" strokeWidth="0.9" strokeDasharray="4 10" />
          <circle cx="300" cy="300" r="205" stroke="#246090" strokeWidth="0.8" strokeDasharray="2 8" />
          <circle cx="300" cy="300" r="145" stroke="#b8d8f4" strokeWidth="0.7" opacity="0.65" />
          <path d="M40 300 H560 M300 40 V560" stroke="#5e9ed2" strokeWidth="0.5" opacity="0.35" />
        </svg>
        <svg
          className="bw-sovereign-arcs-rev absolute -left-[16vmax] top-[12vh] w-[46vmax] h-[46vmax] opacity-[0.12]"
          viewBox="0 0 500 500"
          fill="none"
        >
          <circle cx="250" cy="250" r="210" stroke="#246090" strokeWidth="0.9" strokeDasharray="6 14" />
          <circle cx="250" cy="250" r="150" stroke="#b8d8f4" strokeWidth="0.75" opacity="0.7" />
        </svg>
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className="bw-logo-ambient no-print pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      <div
        className="bw-sovereign-orb bw-sovereign-drift-a"
        style={{
          width: '44vmax',
          height: '44vmax',
          top: '-18vmax',
          left: '-12vmax',
          background:
            'radial-gradient(circle at 40% 40%, rgba(20, 66, 114, 0.12) 0%, rgba(36, 96, 144, 0.06) 46%, rgba(20, 66, 114, 0) 74%)',
        }}
      />
      <div
        className="bw-sovereign-orb bw-sovereign-drift-b"
        style={{
          width: '40vmax',
          height: '40vmax',
          top: '-14vmax',
          right: '-10vmax',
          background:
            'radial-gradient(circle at 55% 42%, rgba(94, 158, 210, 0.14) 0%, rgba(184, 216, 244, 0.07) 48%, rgba(20, 66, 114, 0) 74%)',
        }}
      />
      <div
        className="bw-sovereign-orb bw-sovereign-drift-c"
        style={{
          width: '42vmax',
          height: '38vmax',
          bottom: '-18vmax',
          left: '30%',
          background:
            'radial-gradient(circle at 50% 50%, rgba(20, 66, 114, 0.09) 0%, rgba(94, 158, 210, 0.06) 46%, rgba(6, 20, 40, 0) 75%)',
        }}
      />
    </div>
  )
}
