import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'motion/react'
import { cls } from '../lib/format'

/**
 * Floating phone tab bar. Pattern from 21st.dev "Animated Tabs" (ibelick): one shared-layout
 * highlight that springs from tab to tab. Slides away while scrolling down a long page and
 * comes back on the first scroll up, so content is never hidden behind it.
 */
export type MobileTab = {
  key: string
  label: string
  icon: ReactNode
  to?: string
  onClick?: () => void
  active: boolean
  badge?: number
  dot?: 'green' | 'gold' | null
  ariaLabel?: string
}

export function MobileTabBar({ tabs, label }: { tabs: MobileTab[]; label: string }) {
  const reduce = useReducedMotion()
  const loc = useLocation()
  const [hidden, setHidden] = useState(false)
  const lastY = useRef(0)

  useEffect(() => {
    lastY.current = window.scrollY
    setHidden(false)
  }, [loc.pathname])

  useEffect(() => {
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const y = window.scrollY
        const dy = y - lastY.current
        if (y < 80 || dy < -6) setHidden(false)
        else if (dy > 10) setHidden(true)
        if (Math.abs(dy) > 6) lastY.current = y
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  const spring = reduce ? { duration: 0 } : { type: 'spring' as const, bounce: 0.22, duration: 0.42 }

  return (
    <motion.nav
      className="swk-tabbar no-print"
      aria-label={label}
      initial={false}
      animate={{ y: hidden ? 'calc(100% + 24px)' : 0, opacity: hidden ? 0 : 1 }}
      transition={reduce ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.32 }}
    >
      <div className="swk-tabbar-inner" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(tab => {
          const body = (
            <>
              {tab.active && <motion.span layoutId="swk-tabbar-pill" className="swk-tabbar-pill" transition={spring} />}
              <motion.span
                className="swk-tabbar-icon"
                animate={tab.active && !reduce ? { y: -1, scale: 1.08 } : { y: 0, scale: 1 }}
                transition={spring}
              >
                {tab.icon}
                <AnimatePresence>
                  {!!tab.badge && tab.badge > 0 && (
                    <motion.span
                      key="badge"
                      className="swk-tabbar-badge"
                      initial={reduce ? false : { scale: 0 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                      transition={spring}
                    >
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </motion.span>
                  )}
                </AnimatePresence>
                {tab.dot && <span className={cls('swk-tabbar-dot', tab.dot)} />}
              </motion.span>
              <span className="swk-tabbar-label">{tab.label}</span>
            </>
          )
          const className = cls('swk-tabbar-item', tab.active && 'active')
          return tab.to ? (
            <NavLink key={tab.key} to={tab.to} className={className} aria-label={tab.ariaLabel} aria-current={tab.active ? 'page' : undefined}>
              {body}
            </NavLink>
          ) : (
            <button key={tab.key} type="button" className={className} onClick={tab.onClick} aria-label={tab.ariaLabel} aria-expanded={tab.active}>
              {body}
            </button>
          )
        })}
      </div>
    </motion.nav>
  )
}
