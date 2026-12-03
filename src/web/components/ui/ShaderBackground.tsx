// Restrained Corporate Architectural Ambient Backdrop (warm limestone & subtle slate/bronze depth)

export function ShaderBackground({ className }: { className?: string }) {
  return <div aria-hidden="true" className={className} style={{ backgroundColor: 'var(--bg)' }} />
}

/** Subtle architectural backdrop — ultra-clean warm stone & micro-bronze depth without saturated blue halos */
export function SwissAtmosphereBackdrop({ variant = 'os', enabled = true }: { variant?: 'os' | 'login'; enabled?: boolean }) {
  const isAuth = variant === 'login'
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
              top: '-14%',
              left: '-8%',
              width: isAuth ? '38vw' : '28vw',
              height: isAuth ? '38vw' : '28vw',
              maxWidth: 520,
              maxHeight: 520,
              background: isAuth
                ? 'radial-gradient(circle, rgba(154, 123, 79, 0.14) 0%, rgba(154, 123, 79, 0.04) 55%, transparent 74%)'
                : 'radial-gradient(circle, rgba(154, 123, 79, 0.07) 0%, transparent 70%)',
            }}
          />
          <div
            className="swk-float-orb swk-float-orb-2"
            style={{
              top: '16%',
              right: '-10%',
              width: isAuth ? '34vw' : '24vw',
              height: isAuth ? '34vw' : '24vw',
              maxWidth: 460,
              maxHeight: 460,
              background: isAuth
                ? 'radial-gradient(circle, rgba(17, 24, 36, 0.07) 0%, rgba(30, 58, 95, 0.035) 54%, transparent 72%)'
                : 'radial-gradient(circle, rgba(17, 24, 36, 0.04) 0%, transparent 68%)',
            }}
          />
          {isAuth && (
            <div
              className="swk-float-orb swk-float-orb-3"
              style={{
                bottom: '-14%',
                left: '36%',
                width: '30vw',
                height: '30vw',
                maxWidth: 420,
                maxHeight: 420,
                background: 'radial-gradient(circle, rgba(154, 123, 79, 0.10) 0%, rgba(17, 24, 36, 0.03) 56%, transparent 74%)',
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}

