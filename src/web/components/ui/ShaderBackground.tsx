// Clean zero-GPU enterprise workspace backdrop (replaces heavy WebGL shader & radial glow blobs)

export function ShaderBackground({ className }: { className?: string }) {
  return <div aria-hidden="true" className={className} style={{ backgroundColor: 'var(--bg)' }} />
}

/** Zero-GPU clean recessed workspace ground matching Odoo/Zoho enterprise surfaces */
export function SwissAtmosphereBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 no-print swk-atmosphere"
      style={{ backgroundColor: 'var(--bg)' }}
    />
  )
}
