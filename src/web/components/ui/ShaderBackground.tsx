// Clean GPU-light SWK Architectural Blue ambient backdrop (toggleable via Customise UI)

export function ShaderBackground({ className }: { className?: string }) {
  return <div aria-hidden="true" className={className} style={{ backgroundColor: 'var(--bg)' }} />
}

/** Subtle frosted architectural ambient background using SWK Navy & Sky Blue tones */
export function SwissAtmosphereBackdrop({ variant = 'os', enabled = true }: { variant?: 'os' | 'login'; enabled?: boolean }) {
  const loginBoost = variant === 'login'
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden no-print swk-atmosphere"
      style={{ backgroundColor: 'var(--bg)' }}
    >
      {enabled && (
        <div className="swk-logo-ambient absolute inset-0 overflow-hidden">
          <div
            className="swk-float-orb swk-float-orb-1"
            style={{
              top: '-12%',
              left: '-6%',
              width: loginBoost ? '42vw' : '34vw',
              height: loginBoost ? '42vw' : '34vw',
              maxWidth: 560,
              maxHeight: 560,
              background: loginBoost
                ? 'radial-gradient(circle, rgba(114, 191, 232, 0.34) 0%, rgba(47, 109, 150, 0.12) 55%, transparent 74%)'
                : 'radial-gradient(circle, rgba(114, 191, 232, 0.22) 0%, rgba(20, 66, 114, 0.08) 55%, transparent 74%)',
            }}
          />
          <div
            className="swk-float-orb swk-float-orb-2"
            style={{
              top: '18%',
              right: '-8%',
              width: loginBoost ? '38vw' : '30vw',
              height: loginBoost ? '38vw' : '30vw',
              maxWidth: 520,
              maxHeight: 520,
              background: loginBoost
                ? 'radial-gradient(circle, rgba(20, 66, 114, 0.22) 0%, rgba(114, 191, 232, 0.14) 52%, transparent 72%)'
                : 'radial-gradient(circle, rgba(20, 66, 114, 0.15) 0%, rgba(114, 191, 232, 0.08) 52%, transparent 72%)',
            }}
          />
          <div
            className="swk-float-orb swk-float-orb-3"
            style={{
              bottom: '-14%',
              left: '34%',
              width: loginBoost ? '36vw' : '28vw',
              height: loginBoost ? '36vw' : '28vw',
              maxWidth: 480,
              maxHeight: 480,
              background: loginBoost
                ? 'radial-gradient(circle, rgba(47, 109, 150, 0.20) 0%, rgba(114, 191, 232, 0.10) 55%, transparent 74%)'
                : 'radial-gradient(circle, rgba(47, 109, 150, 0.13) 0%, rgba(114, 191, 232, 0.06) 55%, transparent 74%)',
            }}
          />
        </div>
      )}
    </div>
  )
}

