import { Suspense, lazy, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { useMeta } from '../lib/meta'

const CustomiseScreenDrawer = lazy(() => import('./CustomiseScreenDrawer'))

/** "Customise" button shown only to the Owner, on every list and form. Opens the screen customiser. */
export function OwnerCustomiseButton({ entity, compact = false }: { entity: string; compact?: boolean }) {
  const { meta } = useMeta()
  const [open, setOpen] = useState(false)
  if (!meta?.canCustomise) return null
  return (
    <>
      <button type="button" className={compact ? 'btn ghost sm' : 'btn outline'} onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true) }} title="Owner only: add or change fields, columns and sections on this screen">
        <SlidersHorizontal size={compact ? 13 : 15} /> {compact ? 'Customise' : 'Customise screen'}
      </button>
      {open && <Suspense fallback={null}><CustomiseScreenDrawer entity={entity} onClose={() => setOpen(false)} /></Suspense>}
    </>
  )
}
