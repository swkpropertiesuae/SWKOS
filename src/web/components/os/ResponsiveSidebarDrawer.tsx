import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ArrowLeft, ExternalLink, Maximize2, Minimize2, X } from 'lucide-react'

/**
 * Fit-to-Screen Sidebar Drawer:
 * - Always fits cleanly inside `100dvh` with safe-area padding and pinned header/footer.
 * - Always shows a high-contrast `Back` button at the top-left.
 * - Supports 1-click Full Screen mode and optional link to a dedicated page.
 * - Closes on backdrop click or Escape key.
 */
export function ResponsiveSidebarDrawer({
  open,
  onClose,
  ariaLabel,
  title,
  eyebrow,
  subtitle,
  badge,
  headerActions,
  subHeader,
  footer,
  maxWidthClass = 'max-w-[540px]',
  zIndexClass = 'z-[185]',
  headerTone = 'emerald',
  dedicatedHref,
  dedicatedLabel = 'Dedicated Page',
  backLabel = 'Back',
  children,
}: {
  open: boolean
  onClose: () => void
  ariaLabel: string
  title: React.ReactNode
  eyebrow?: React.ReactNode
  subtitle?: React.ReactNode
  badge?: React.ReactNode
  headerActions?: React.ReactNode
  subHeader?: React.ReactNode
  footer?: React.ReactNode
  maxWidthClass?: string
  zIndexClass?: string
  headerTone?: 'navy' | 'emerald' | 'light'
  dedicatedHref?: string
  dedicatedLabel?: string
  backLabel?: string
  children: React.ReactNode
}) {
  const [fullScreen, setFullScreen] = useState(false)

  useEffect(() => {
    if (!open) {
      setFullScreen(false)
      return
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const isDarkHeader = headerTone !== 'light'
  const headerBg =
    headerTone === 'emerald'
      ? 'bg-[linear-gradient(135deg,#061428_0%,#0c284e_52%,#144272_100%)] text-white border-b border-[#5e9ed2]/42'
      : headerTone === 'light'
        ? 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-b border-[var(--bw-line)]'
        : 'bg-[#061428] text-white border-b border-[#5e9ed2]/35'

  const ctrlBtn = isDarkHeader
    ? 'inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-white px-2.5 h-8 text-[11px] font-bold cursor-pointer shrink-0 transition'
    : 'inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] hover:border-[var(--bw-primary)] text-[var(--bw-ink)] px-2.5 h-8 text-[11px] font-bold cursor-pointer shrink-0 transition'

  const iconBtn = isDarkHeader
    ? 'grid size-8 place-items-center rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0 transition'
    : 'grid size-8 place-items-center rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] hover:border-[var(--bw-primary)] text-[var(--bw-ink)] cursor-pointer shrink-0 transition'

  const node = (
    <div
      className={`fixed inset-0 ${zIndexClass} flex justify-end overflow-hidden no-print`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      {!fullScreen && (
        <div
          className="flex-1 bg-[#061428]/50 backdrop-blur-[2px] cursor-pointer"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`h-[100dvh] max-h-[100dvh] w-full ${fullScreen ? 'max-w-none' : maxWidthClass} bg-[var(--bw-card)] border-s border-[var(--bw-line-strong)] shadow-2xl flex flex-col overflow-hidden`}
        style={{
          paddingTop: 'var(--swk-safe-top, env(safe-area-inset-top, 0px))',
          paddingBottom: 'var(--swk-safe-bottom, env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className={`shrink-0 px-4 py-3 sm:px-5 sm:py-3.5 ${headerBg}`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <button
              type="button"
              onClick={onClose}
              className={ctrlBtn}
              aria-label={`${backLabel} and close ${ariaLabel}`}
            >
              <ArrowLeft size={13} />
              <span>{backLabel}</span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {headerActions}
              {dedicatedHref && (
                <Link
                  to={dedicatedHref}
                  onClick={onClose}
                  className={`${ctrlBtn} no-underline`}
                  title={`Open as ${dedicatedLabel}`}
                >
                  <ExternalLink size={12} />
                  <span className="hidden sm:inline">{dedicatedLabel}</span>
                </Link>
              )}
              <button
                type="button"
                onClick={() => setFullScreen((v) => !v)}
                className={iconBtn}
                title={fullScreen ? 'Fit as side panel' : 'Expand to full screen'}
                aria-label={fullScreen ? 'Fit as side panel' : 'Expand to full screen'}
              >
                {fullScreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <button
                type="button"
                onClick={onClose}
                className={iconBtn}
                aria-label={`Close ${ariaLabel}`}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div className="min-w-0 space-y-0.5">
            {eyebrow && (
              <div
                className={`text-[10px] font-extrabold uppercase tracking-[0.14em] flex items-center gap-1.5 flex-wrap ${
                  isDarkHeader ? 'text-[#b8d8f4]' : 'text-[var(--bw-primary)]'
                }`}
              >
                {eyebrow}
              </div>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                className={`m-0 font-display text-[15px] sm:text-base font-extrabold leading-snug truncate ${
                  isDarkHeader ? 'text-white' : 'text-[var(--bw-ink)]'
                }`}
              >
                {title}
              </h2>
              {badge}
            </div>
            {subtitle && (
              <div className={`text-[11px] leading-snug ${isDarkHeader ? 'text-slate-300' : 'text-[var(--bw-muted)]'}`}>
                {subtitle}
              </div>
            )}
          </div>
        </div>

        {subHeader && <div className="shrink-0">{subHeader}</div>}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <div className="shrink-0">{footer}</div>}
      </aside>
    </div>
  )
  return typeof document !== 'undefined' ? createPortal(node, document.body) : node
}
