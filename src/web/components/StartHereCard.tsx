import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, HelpCircle } from 'lucide-react'
import { useMeta } from '../lib/meta'
import { preloadRoute } from '../lib/prefetch'
import { findNav, isNavItemVisible } from '../swk/nav'
import { ROLE_LABEL, ROLE_MAIN_BUTTONS, toggleGuideMode, useGuideMode, type RoleProfile } from '../lib/guide'

/** Home: "Start here" — the four screens this role uses most, numbered in working order. */
export function StartHereCard({ role }: { role: RoleProfile }) {
  const { me, can } = useMeta()
  const guideOn = useGuideMode()
  const buttons = useMemo(() => ROLE_MAIN_BUTTONS[role].filter(b => {
    const here = findNav(b.to.split('?')[0])
    return !here || isNavItemVisible(here.item, can, me)
  }), [role, can, me])
  if (!buttons.length) return null
  return (
    <section aria-label="Your main buttons for today" data-guide="Your 4 main buttons" className="card grid gap-3 p-4 sm:p-5">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <span className="block text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#9a7b4f]">Start here · {ROLE_LABEL[role]}</span>
          <h2 className="m-0 mt-0.5 text-[18px] font-semibold tracking-[-0.02em]">Your {buttons.length} main buttons for today</h2>
        </div>
        <button type="button" onClick={toggleGuideMode} className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[12px] text-muted cursor-pointer hover:text-ink">
          <HelpCircle size={13} /> {guideOn ? 'Guide is ON — click any ? to learn a box' : 'Unsure about a box? Turn the Guide on'}
        </button>
      </header>
      <ol className="m-0 grid list-none gap-2.5 p-0 sm:grid-cols-2">
        {buttons.map((b, i) => (
          <li key={b.to}>
            <Link to={b.to} onMouseEnter={() => preloadRoute(b.to)} onFocus={() => preloadRoute(b.to)}
              className="group flex items-center gap-3 rounded-[14px] border border-line bg-card px-3.5 py-3 text-ink no-underline transition hover:border-[#c8a870] hover:shadow-sm">
              <span className="grid size-9 flex-none place-items-center rounded-full bg-[#071324] font-mono text-[12px] font-bold text-[#e6d5b8]">{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[14px] font-semibold">{b.title}</b>
                <small className="block truncate text-[12px] text-muted">{b.hint}</small>
              </span>
              <ArrowRight size={15} className="flex-none text-[#9a7b4f] transition group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}
