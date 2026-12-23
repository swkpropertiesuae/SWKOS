import { Suspense, lazy, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Maximize2, Palette, Save, Undo2, X } from 'lucide-react'
import { useUiCustomization } from '../lib/uiCustomization'

const CustomiseUiControls = lazy(() =>
  import('./CustomiseUiControls').then(m => ({ default: m.CustomiseUiControls })),
)

/**
 * Live Slide-Over Customise UI Drawer.
 * Opens right beside the active screen (Dashboard, Home, Shabib's Workspace, Pipeline)
 * so every color, font, size, highlight & pin updates live in real time.
 */
export function CustomiseUiDrawer() {
  const ui = useUiCustomization()

  useEffect(() => {
    if (!ui.drawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') ui.closeDrawer()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ui.drawerOpen, ui.closeDrawer])

  return (
    <AnimatePresence>
      {ui.drawerOpen && (
        <>
          {/* Light click-away scrim (subtle so user sees live UI changes underneath!) */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={ui.closeDrawer}
            className="swk-customise-drawer no-print fixed inset-0 z-[94] bg-black/20"
          />

          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Customise UI Studio"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="swk-customise-drawer swk-customise-studio-panel no-print fixed right-0 top-0 bottom-0 z-[95] flex w-full max-w-[432px] flex-col border-l border-[#e4e9ea] bg-white text-[#16393D] shadow-[-12px_0_40px_rgba(27,53,56,0.16)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#64abb4]/40 bg-[linear-gradient(135deg,#113236_0%,#12363b_55%,#1d5057_100%)] px-4 py-3 text-white shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="grid size-8 place-items-center rounded-xl bg-white/10 text-[#c3e4e9] border border-[#64abb4]/45 shrink-0">
                  <Palette size={16} />
                </span>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold tracking-[-0.015em] text-white leading-tight">Customise UI</div>
                  <div className="text-[11px] text-[#acd3d8] truncate">SWK Studio · Colors, Patterns, Fonts &amp; Pins</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Link
                  to="/customise-ui"
                  onClick={ui.closeDrawer}
                  title="Open Full Customise UI Studio"
                  aria-label="Open Full Customise UI Studio"
                  className="grid size-8 place-items-center rounded-full border border-white/20 bg-white/10 text-white no-underline hover:bg-[#64abb4] hover:text-[#113236] transition"
                >
                  <Maximize2 size={14} />
                </Link>
                <button
                  type="button"
                  onClick={ui.closeDrawer}
                  aria-label="Close Customise UI"
                  className="grid size-8 place-items-center rounded-full border border-white/20 bg-white/10 text-white cursor-pointer hover:bg-white/20 transition"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Scrollable 6-Tab Controls */}
            <div className="flex-1 overflow-y-auto p-4">
              <Suspense fallback={<div className="p-6 text-center text-xs text-muted">Loading Customise UI…</div>}>
                <CustomiseUiControls compact />
              </Suspense>
            </div>

            {/* Sticky Action Footer */}
            <div className="flex items-center justify-between gap-2 border-t border-[#dae6e8] bg-[#f8fbfb] px-4 py-3 shrink-0">
              <button
                type="button"
                disabled={!ui.canUndo}
                onClick={ui.undoTheme}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#c3d7d9] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#113236] cursor-pointer disabled:opacity-40"
              >
                <Undo2 size={13} /> Undo
              </button>
              <button
                type="button"
                onClick={() => void ui.saveNow()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#113236] px-4 py-1.5 text-xs font-bold text-[#c3e4e9] border border-[#64abb4]/45 cursor-pointer hover:bg-[#1d5057] transition"
              >
                <Save size={13} /> {ui.saving ? 'Saving…' : 'Save & Sync'}
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
