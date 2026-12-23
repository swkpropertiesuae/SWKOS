import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { HelpCircle, X } from 'lucide-react'
import { explainControl, explainPage, type ControlKind, type Explanation } from '@shared/button-guide'
import { guidePage, setGuideMode, toggleGuideMode, useGuideMode } from '../lib/guide'

/**
 * Button guide. While it is on, a click on any button, link, tab or box explains it instead of using it:
 * what it does, how to use it step by step, what to do in special cases and what happens after. "Use it now" does the click.
 */
const CONTROLS = 'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="switch"], summary, input, select, textarea, label'

export function GuideSwitch() {
  const on = useGuideMode()
  return (
    <button type="button" role="switch" aria-checked={on} data-guide-ignore="1" onClick={toggleGuideMode} title={on ? 'Guide is on. Click any button to learn it.' : 'Turn the guide on, then click any button to learn what it does'} className={`btn sm ${on ? '' : 'outline'}`}>
      <HelpCircle size={15} /> Guide {on ? 'on' : 'off'}
    </button>
  )
}

const text = (n?: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim()

/** The words a person would use for this control, and what kind of control it is. */
function describe(el: HTMLElement): { label: string; kind: ControlKind; hint?: string } {
  const field = el.matches('input, select, textarea') ? el : el.matches('label') ? el.querySelector<HTMLElement>('input, select, textarea') : null
  const type = field?.getAttribute('type')
  if (field && !['submit', 'button', 'checkbox', 'radio'].includes(type ?? '')) {
    const id = field.id && document.querySelector(`label[for="${CSS.escape(field.id)}"]`)
    const own = field.closest('label')?.cloneNode(true) as HTMLElement | undefined
    own?.querySelectorAll('input, select, textarea, option').forEach(x => x.remove())
    const near = field.parentElement?.querySelector('label')
    return { kind: 'field', label: field.getAttribute('aria-label') || text(id || null) || text(own) || text(near) || field.getAttribute('placeholder') || 'This box' }
  }
  const title = el.getAttribute('title') ?? ''
  const label = el.getAttribute('aria-label') || text(el.querySelector('b, h1, h2, h3, h4')) || text(el) || title || el.querySelector('img')?.alt || 'This button'
  return { label, kind: el.getAttribute('role') === 'tab' ? 'tab' : type === 'checkbox' || type === 'radio' ? 'choice' : el.matches('a') ? 'link' : 'button', hint: title && title !== label ? title : undefined }
}

export function GuideLayer() {
  const on = useGuideMode()
  const loc = useLocation()
  const [found, setFound] = useState<{ info: Explanation; el: HTMLElement | null } | null>(null)
  const pass = useRef(false)

  useEffect(() => { setFound(null) }, [loc.pathname, loc.search, on])
  useEffect(() => {
    if (!on) return
    document.documentElement.dataset.guide = 'on'
    const stop = (e: Event) => {
      if (pass.current) return
      const el = (e.target as Element | null)?.closest<HTMLElement>(CONTROLS)
      if (!el || el.closest('[data-guide-ignore]')) return
      e.preventDefault(); e.stopPropagation()
      if (e.type !== 'click') return
      const href = el.closest('a')?.getAttribute('href') ?? ''
      const url = href.startsWith('/') ? new URL(href, location.origin) : null
      setFound({ el, info: explainControl({ ...describe(el), page: guidePage(loc.pathname, loc.search), target: url && guidePage(url.pathname, url.search) }) })
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setFound(f => { if (!f) setGuideMode(false); return null }) }
    // mousedown too, because menus and select boxes open before the click.
    for (const t of ['click', 'mousedown', 'submit']) document.addEventListener(t, stop, true)
    document.addEventListener('keydown', key)
    return () => {
      delete document.documentElement.dataset.guide
      for (const t of ['click', 'mousedown', 'submit']) document.removeEventListener(t, stop, true)
      document.removeEventListener('keydown', key)
    }
  }, [on, loc.pathname, loc.search])

  if (!on) return null
  const page = guidePage(loc.pathname, loc.search)
  const useNow = () => {
    const el = found?.el
    setFound(null)
    if (!el?.isConnected) return
    pass.current = true
    if (el.matches('input, select, textarea')) el.focus(); else el.click()
    window.setTimeout(() => { pass.current = false }, 0)
  }
  return (
    <div data-guide-ignore="1" className="no-print">
      <div role="status" className="swk-guide-bar">
        <span><b>Guide is on.</b> Click any button, link or box to learn it. Nothing is opened or changed.</span>
        {page && <button type="button" className="btn outline sm" onClick={() => setFound({ el: null, info: explainPage(page) })}>About this page</button>}
        <button type="button" className="btn sm" onClick={() => setGuideMode(false)}><X size={14} /> Turn off</button>
      </div>
      {found && (
        <div className="fixed inset-0 z-[210] grid place-items-center bg-[#2f5f8f]/45 p-4" onClick={() => setFound(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="swk-guide-title" className="swk-guide-card" onClick={e => e.stopPropagation()}>
            <header>
              <h2 id="swk-guide-title">{found.info.title}</h2>
              <button type="button" className="btn outline sm" aria-label="Close" autoFocus onClick={() => setFound(null)}><X size={15} /></button>
            </header>
            <p>{found.info.what}</p>
            <h3>How to use it</h3>
            <ol>{found.info.steps.map(s => <li key={s}>{s}</li>)}</ol>
            <h3>What if</h3>
            <dl>{found.info.scenarios.map(s => <div key={s.when}><dt>{s.when}</dt><dd>{s.then}</dd></div>)}</dl>
            <h3>What happens after</h3>
            <p>{found.info.after}</p>
            {found.info.who && <p className="text-muted">Used by: {found.info.who}</p>}
            <footer>
              {found.el && <button type="button" className="btn" onClick={useNow}>Use it now</button>}
              <button type="button" className="btn outline" onClick={() => setFound(null)}>Got it</button>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}
