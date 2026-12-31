import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface ShowcaseDialogProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
}

/**
 * Accessible native `<dialog closedby="any">` modal following Modern Web Guidance:
 * - Uses native `showModal()` for top-layer focus trapping & Escape handling
 * - Uses declarative `closedby="any"` light-dismiss + Safari bounding-box backdrop fallback
 * - Always exposes a high-contrast close button and `aria-labelledby`
 */
export function ShowcaseDialog({ open, onClose, title, subtitle, children }: ShowcaseDialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null)
  const titleId = `sc-dlg-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    if (open) {
      if (!dlg.open) {
        try {
          dlg.showModal()
        } catch {
          dlg.setAttribute('open', '')
        }
      }
    } else if (dlg.open) {
      dlg.close()
    }
  }, [open])

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    const handleClose = () => onClose()
    dlg.addEventListener('close', handleClose)

    // Safari fallback for browsers without native `closedBy` support
    const supportsClosedBy = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dlg) return
      const rect = dlg.getBoundingClientRect()
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width
      if (!inside) dlg.close()
    }
    if (!supportsClosedBy) {
      dlg.addEventListener('click', handleBackdropClick)
    }
    return () => {
      dlg.removeEventListener('close', handleClose)
      if (!supportsClosedBy) dlg.removeEventListener('click', handleBackdropClick)
    }
  }, [onClose])

  return (
    <dialog
      ref={ref}
      className="swk-sc-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-[#0c1622]">
        <div className="min-w-0">
          <h3 id={titleId} className="swk-sc-serif text-xl font-semibold text-white truncate">
            {title}
          </h3>
          {subtitle ? <p className="text-xs text-[#8997A4] truncate mt-0.5">{subtitle}</p> : null}
        </div>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Close dialog"
          className="shrink-0 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="max-h-[calc(90dvh-70px)] overflow-y-auto">{children}</div>
    </dialog>
  )
}
