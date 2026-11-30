import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'motion/react'
import { cls } from '../lib/format'

/**
 * Phone tab bar. Pattern from 21st.dev "Animated Tabs" (ibelick): one shared-layout
 * highlight that springs from tab to tab. Locked to the bottom edge of the screen.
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
  const spring = reduce ? { duration: 0 } : { type: 'spring' as const, bounce: 0.22, duration: 0.42 }

  return (
    <nav className="swk-tabbar no-print" aria-label={label}>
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
    </nav>
  )
}
