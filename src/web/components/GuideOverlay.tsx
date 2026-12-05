import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowLeft, ArrowRight, HelpCircle, Lightbulb, MousePointerClick, Pause, Play, X } from 'lucide-react'
import { VISUAL_SPECS, getPageGuide, resolveBoxGuide, setGuideMode, toggleGuideMode, useGuideMode, type GuideEntry } from '../lib/guide'
import { cls } from '../lib/format'

/**
 * SWK OS Visual Guide.
 * - GuideSwitch: the Guide ON/OFF switch in the top bar.
 * - PageGuideBar: one plain-English line at the top of every page, with How it works / ? on boxes / Next.
 * - GuideLayer: while the guide is ON, puts a "?" on every box; "?" opens What / Why, and that opens the walkthrough.
 */

const BOX_SELECTOR = ['[data-guide]', '.swk-gloss-black', '.swk-tint-panel', '.cbx-pane', '.card', '.swk-card', '.page-header', '.swk-workflow-bar', '[role="tablist"]', 'section[aria-label]'].join(', ')
const GOLD = '#c8a870', NAVY = '#071324'

export function GuideSwitch() {
  const on = useGuideMode()
  return (
    <button type="button" role="switch" aria-checked={on} onClick={toggleGuideMode} title="Visual Guide: explains every box on the page"
      className={cls('swk-tbtn swk-hide-sm !inline-flex items-center !w-auto px-2.5 gap-1.5', on && '!bg-[#071324] !text-white !border-[#c8a870]')}>
      <HelpCircle size={15} />
      <span className="text-[11.5px] font-semibold">Guide</span>
      <span aria-hidden className={cls('relative h-4 w-7 rounded-full transition', on ? 'bg-[#c8a870]' : 'bg-black/15 dark:bg-white/20')}>
        <span className={cls('absolute top-0.5 size-3 rounded-full bg-white shadow transition-all', on ? 'left-3.5' : 'left-0.5')} />
      </span>
      <span className="hidden xl:inline text-[10px] font-bold">{on ? 'ON' : 'OFF'}</span>
    </button>
  )
}

export function PageGuideBar() {
  const loc = useLocation()
  const on = useGuideMode()
  const [modal, setModal] = useState<GuideEntry | null>(null)
  const info = useMemo(() => getPageGuide(loc.pathname, loc.search), [loc.pathname, loc.search])
  if (!info) return null
  return (
    <>
      <div data-guide-ignore="1" className="swk-guide-strip no-print mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-line bg-card px-3.5 py-2">
        <p className="m-0 flex min-w-0 flex-1 basis-full md:basis-0 items-center gap-2 text-[12.5px] leading-snug">
          <span className="grid size-6 flex-none place-items-center rounded-full bg-[#c8a870]/18 text-[#9a7b4f]"><Lightbulb size={13} /></span>
          <span className="min-w-0"><b>{info.title}:</b> <span className="text-muted">{info.summary}</span><span className="hidden xl:inline text-[11.5px] text-muted"> · For: {info.whoUsesIt}</span></span>
        </p>
        <span className="flex flex-wrap items-center gap-1.5">
          <button type="button" className="swk-guide-chip" onClick={() => setModal({ id: `page:${loc.pathname}`, title: info.title, whatItIs: info.summary, whyUsed: info.whyUsed, whoUsesIt: info.whoUsesIt, visual: info.visual })}>
            <Play size={11} /> How it works
          </button>
          <button type="button" className={cls('swk-guide-chip', on && 'is-on')} aria-pressed={on} onClick={toggleGuideMode}>
            <HelpCircle size={11} /> {on ? '? on boxes: ON' : 'Show ? on boxes'}
          </button>
        </span>
      </div>
      {modal && <VisualUsageModal entry={modal} onClose={() => setModal(null)} />}
    </>
  )
}

interface Box { id: string; el: HTMLElement; top: number; left: number; entry: GuideEntry }

function headingOf(el: HTMLElement): string {
  const h = el.querySelector<HTMLElement>('h1, h2, h3, h4, [data-guide-title]')
  const txt = (n?: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim()
  return el.getAttribute('data-guide') && el.getAttribute('data-guide') !== '1' ? el.getAttribute('data-guide')! : txt(h) || el.getAttribute('aria-label') || txt(el.querySelector('b, strong'))
}

export function GuideLayer({ children }: { children: ReactNode }) {
  const on = useGuideMode()
  const loc = useLocation()
  const host = useRef<HTMLDivElement | null>(null)
  const [boxes, setBoxes] = useState<Box[]>([])
  const [pop, setPop] = useState<{ box: Box; rect: DOMRect } | null>(null)
  const [modal, setModal] = useState<{ entry: GuideEntry; el: HTMLElement } | null>(null)

  useEffect(() => { setPop(null); setModal(null) }, [loc.pathname, loc.search, on])

  const scan = useCallback(() => {
    const root = host.current
    if (!root || !on) { setBoxes([]); return }
    const page = getPageGuide(loc.pathname, loc.search)
    const hr = root.getBoundingClientRect()
    const els = Array.from(root.querySelectorAll<HTMLElement>(BOX_SELECTOR))
      .sort((a, b) => (a.hasAttribute('data-guide') ? 0 : 1) - (b.hasAttribute('data-guide') ? 0 : 1) || (a.contains(b) ? 1 : b.contains(a) ? -1 : 0))
    const out: Box[] = [], seen = new Map<string, number>()
    for (const el of els) {
      if (el.closest('[data-guide-ignore], [role="dialog"], .fixed')) continue
      const r = el.getBoundingClientRect()
      if (r.width < 110 || r.height < 40 || getComputedStyle(el).visibility === 'hidden') continue
      const top = Math.round(r.top - hr.top - 10)
      let left = Math.min(Math.max(4, Math.round(r.right - hr.left - 18)), Math.round(hr.width - 26))
      const hit = (t: number, l: number) => out.some(p => Math.abs(p.top - t) < 30 && Math.abs(p.left - l) < 30)
      if (hit(top, left)) { if (left - 32 >= 6 && !hit(top, left - 32)) left -= 32; else continue }
      const entry = resolveBoxGuide({ heading: headingOf(el), hasForm: !!el.querySelector('form, input, textarea, select'), hasTable: !!el.querySelector('table'), isTabBar: el.getAttribute('role') === 'tablist' || el.classList.contains('swk-workflow-bar'), page })
      const n = (seen.get(entry.id) ?? 0) + 1; seen.set(entry.id, n)
      out.push({ id: n > 1 ? `${entry.id}#${n}` : entry.id, el, top, left, entry })
      if (out.length >= 40) break
    }
    setBoxes(out)
  }, [on, loc.pathname, loc.search])

  useEffect(() => {
    if (!on) { setBoxes([]); return }
    const root = host.current
    if (!root) return
    let raf = 0
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(scan) }
    schedule()
    const t = window.setTimeout(schedule, 400)
    const mo = new MutationObserver(schedule)
    mo.observe(root, { childList: true, subtree: true })
    const ro = new ResizeObserver(schedule); ro.observe(root)
    window.addEventListener('resize', schedule)
    return () => { cancelAnimationFrame(raf); clearTimeout(t); mo.disconnect(); ro.disconnect(); window.removeEventListener('resize', schedule) }
  }, [on, scan])

  useEffect(() => {
    if (!pop) return
    const close = () => setPop(null)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', key); window.addEventListener('scroll', close, true)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('scroll', close, true) }
  }, [pop])

  const popStyle = useMemo<CSSProperties | undefined>(() => {
    if (!pop) return undefined
    const w = Math.min(340, window.innerWidth - 24), h = 270
    const left = Math.min(Math.max(12, pop.rect.right - w), window.innerWidth - w - 12)
    let top = pop.rect.bottom + 8
    if (top + h > window.innerHeight - 12) top = Math.max(66, pop.rect.top - h - 8)
    return { top, left, width: w }
  }, [pop])

  const spotlight = (el: HTMLElement) => {
    setModal(null)
    if (!el.isConnected) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.dataset.guideSpotlight = '1'
    window.setTimeout(() => { delete el.dataset.guideSpotlight }, 2400)
  }

  return (
    <div className="relative" ref={host}>
      {on && (
        <div data-guide-ignore="1" className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border px-3.5 py-2.5 text-[12.5px] text-white shadow-md" style={{ background: NAVY, borderColor: `${GOLD}99` }}>
          <span className="flex items-center gap-2">
            <span className="grid size-6 flex-none place-items-center rounded-full text-[12px] font-extrabold" style={{ background: GOLD, color: NAVY }}>?</span>
            <span><b style={{ color: '#e6d5b8' }}>Visual Guide is ON</b> — click any <b style={{ color: '#e6d5b8' }}>?</b> to see what a box is and why it is used. Then click the answer to see how to use it, step by step.</span>
          </span>
          <button type="button" onClick={() => setGuideMode(false)} className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11.5px] font-bold text-white hover:bg-white/20 cursor-pointer"><X size={12} /> Turn Guide off</button>
        </div>
      )}
      {children}
      {on && boxes.length > 0 && (
        <div data-guide-ignore="1" className="pointer-events-none absolute inset-0 z-[35] no-print">
          {boxes.map(b => {
            const open = pop?.box.id === b.id
            return (
              <button key={b.id} type="button" aria-label={`Explain ${b.entry.title}`} aria-expanded={open} style={{ top: b.top, left: b.left }}
                onMouseEnter={() => { b.el.dataset.guideHover = '1' }} onMouseLeave={() => { delete b.el.dataset.guideHover }}
                onClick={e => { e.preventDefault(); e.stopPropagation(); const rect = e.currentTarget.getBoundingClientRect(); setPop(p => (p?.box.id === b.id ? null : { box: b, rect })) }}
                className={cls('swk-guide-q pointer-events-auto absolute grid size-6 place-items-center rounded-full text-[12px] font-extrabold cursor-pointer transition', open && 'is-open')}>?</button>
            )
          })}
        </div>
      )}
      {pop && popStyle && (
        <>
          <div data-guide-ignore="1" className="fixed inset-0 z-[115]" onClick={() => setPop(null)} />
          <div role="dialog" aria-label={`About ${pop.box.entry.title}`} data-guide-ignore="1" style={{ ...popStyle, borderColor: GOLD }}
            className="fixed z-[120] overflow-hidden rounded-[16px] border-2 bg-card shadow-[0_24px_56px_-14px_rgba(7,19,36,0.45)] no-print">
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-white" style={{ background: NAVY }}>
              <span className="min-w-0">
                <b className="block truncate text-[13px]">{pop.box.entry.title}</b>
                <span className="block truncate text-[10.5px]" style={{ color: '#e6d5b8' }}>Used by: {pop.box.entry.whoUsesIt}</span>
              </span>
              <button type="button" aria-label="Close" onClick={() => setPop(null)} className="grid size-6 flex-none place-items-center rounded-full border border-white/20 bg-white/10 text-white cursor-pointer"><X size={12} /></button>
            </div>
            <button type="button" onClick={() => { const b = pop.box; setPop(null); setModal({ entry: b.entry, el: b.el }) }}
              className="block w-full cursor-pointer space-y-2.5 border-0 bg-transparent p-3.5 text-left hover:bg-black/[0.03]">
              <span className="block"><b className="block text-[10.5px] uppercase tracking-wider text-[#9a7b4f]">What is this?</b><span className="mt-0.5 block text-[12.5px] leading-relaxed text-ink">{pop.box.entry.whatItIs}</span></span>
              <span className="block"><b className="block text-[10.5px] uppercase tracking-wider text-[#9a7b4f]">Why is it used?</b><span className="mt-0.5 block text-[12.5px] leading-relaxed text-ink">{pop.box.entry.whyUsed}</span></span>
              <span className="flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[12px] font-bold text-white" style={{ background: NAVY }}>
                <span className="inline-flex items-center gap-1.5"><MousePointerClick size={13} style={{ color: GOLD }} /> Show me how to use it</span><ArrowRight size={13} />
              </span>
            </button>
          </div>
        </>
      )}
      {modal && <VisualUsageModal entry={modal.entry} onClose={() => setModal(null)} onSpotlight={() => spotlight(modal.el)} />}
    </div>
  )
}

/** Step-by-step walkthrough: numbered boxes play one after another; each shows "What you do" and "What happens next". */
export function VisualUsageModal({ entry, onClose, onSpotlight }: { entry: GuideEntry; onClose: () => void; onSpotlight?: () => void }) {
  const spec = VISUAL_SPECS[entry.visual] ?? VISUAL_SPECS.home
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(true)
  const steps = spec.steps
  useEffect(() => {
    if (!playing) return
    const t = window.setInterval(() => setI(x => (x + 1) % steps.length), 3200)
    return () => window.clearInterval(t)
  }, [playing, steps.length])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  const step = steps[i]
  const go = (n: number) => { setPlaying(false); setI((n + steps.length) % steps.length) }
  return (
    <div className="fixed inset-0 z-[130] grid place-items-center bg-[#071324]/55 p-3 no-print" data-guide-ignore="1" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`How to use ${entry.title}`} onClick={e => e.stopPropagation()}
        className="flex max-h-[92vh] w-[min(760px,100%)] flex-col overflow-hidden rounded-[20px] border bg-card shadow-2xl" style={{ borderColor: `${GOLD}66` }}>
        <header className="flex items-start justify-between gap-3 px-5 py-4 text-white" style={{ background: NAVY }}>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.12em]" style={{ color: GOLD }}>
              <span className="rounded-full px-2 py-0.5" style={{ background: GOLD, color: NAVY }}>How it works</span>{spec.badge} · {entry.whoUsesIt}
            </span>
            <h2 className="m-0 mt-1.5 text-[20px] font-semibold tracking-[-0.02em] text-white">{entry.title}</h2>
          </span>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 flex-none place-items-center rounded-full border border-white/20 bg-white/10 text-white cursor-pointer"><X size={16} /></button>
        </header>
        <div className="grid gap-4 overflow-y-auto p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[14px] border border-line p-3.5"><b className="block text-[10.5px] uppercase tracking-wider text-[#9a7b4f]">What is this?</b><p className="m-0 mt-1 text-[13px] leading-relaxed">{entry.whatItIs}</p></div>
            <div className="rounded-[14px] border border-line p-3.5"><b className="block text-[10.5px] uppercase tracking-wider text-[#9a7b4f]">Why is it used?</b><p className="m-0 mt-1 text-[13px] leading-relaxed">{entry.whyUsed}</p></div>
          </div>
          <div className="grid gap-2 rounded-[16px] border border-line bg-black/[0.02] p-3.5 dark:bg-white/[0.03]">
            <div className="flex items-center justify-between gap-2">
              <span><span className="block text-[10.5px] font-bold uppercase tracking-wider text-muted">Click any numbered box</span><b className="text-[14px]">{spec.heading}</b></span>
              <button type="button" className="btn outline sm" onClick={() => setPlaying(p => !p)}>{playing ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Play</>}</button>
            </div>
            {steps.map((s, n) => (
              <button key={s.title} type="button" onClick={() => go(n)} aria-current={n === i ? 'step' : undefined}
                className={cls('flex items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left text-[13px] font-semibold cursor-pointer transition', n === i ? 'border-[#c8a870] bg-[#c8a870]/12 shadow-sm' : 'border-line bg-card hover:border-[#c8a870]/60')}>
                <span className={cls('grid size-6 flex-none place-items-center rounded-full text-[11px] font-bold', n === i ? 'bg-[#071324] text-[#e6d5b8]' : 'bg-black/[0.06] dark:bg-white/10')}>{n + 1}</span>{s.title}
              </button>
            ))}
          </div>
          <div className="rounded-[16px] border p-4" style={{ borderColor: `${GOLD}88` }}>
            <div className="flex items-center justify-between gap-2"><b className="flex items-center gap-2 text-[15px]"><span className="grid size-6 place-items-center rounded-full text-[12px]" style={{ background: GOLD, color: NAVY }}>{i + 1}</span>{step.title}</b><span className="font-mono text-[12px] text-muted">{i + 1} / {steps.length}</span></div>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              <span><b className="block text-[10.5px] uppercase tracking-wider text-muted">What you do</b><span className="text-[13px] leading-relaxed">{step.action}</span></span>
              <span><b className="block text-[10.5px] uppercase tracking-wider text-muted">What happens next</b><span className="text-[13px] leading-relaxed">{step.result}</span></span>
            </div>
          </div>
        </div>
        <footer className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
          <button type="button" className="btn outline sm" onClick={() => go(i - 1)}><ArrowLeft size={13} /> Back</button>
          <button type="button" className="btn sm" onClick={() => go(i + 1)}>Next step <ArrowRight size={13} /></button>
          <span className="flex-1" />
          {onSpotlight && <button type="button" className="btn outline sm" onClick={onSpotlight}>Show me on the page</button>}
          <button type="button" className="btn outline sm" onClick={onClose}>Got it</button>
        </footer>
      </div>
    </div>
  )
}
