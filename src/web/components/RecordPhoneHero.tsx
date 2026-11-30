import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'

/**
 * Phone header for a record: petrol card with the record type, name, status and last update,
 * key facts as tiles that rise in, and the record's actions as one swipeable row
 * (Edit first, Delete last). Desktop keeps PageHeader (pages/EntityPages.tsx).
 */
export function RecordPhoneHero({ icon, eyebrow, title, badges, updated, facts, actions }: {
  icon: ReactNode
  eyebrow: string
  title: ReactNode
  badges?: ReactNode
  updated: string
  facts: { key: string; label: string; value: ReactNode }[]
  actions: ReactNode
}) {
  const reduce = useReducedMotion()
  const ease = [0.16, 1, 0.3, 1] as const
  return (
    <div className="swk-rphone">
      <motion.div className="swk-rphone-hero" initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
        <div className="swk-rphone-top">
          <span className="swk-rphone-icon">{icon}</span>
          <span className="swk-rphone-eyebrow">{eyebrow}</span>
        </div>
        <h1 className="swk-rphone-title">{title}</h1>
        {badges && <div className="swk-rphone-badges">{badges}</div>}
        <div className="swk-rphone-updated">Updated {updated}</div>
      </motion.div>
      <div className="swk-rphone-actions" role="toolbar" aria-label="Record actions">{actions}</div>
      {facts.length > 0 && (
        <div className="swk-rphone-facts">
          {facts.map((f, i) => (
            <motion.div key={f.key} className="swk-rphone-fact" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.36, delay: reduce ? 0 : 0.08 + i * 0.05, ease }}>
              <div className="swk-rphone-fact-label">{f.label}</div>
              <div className="swk-rphone-fact-value">{f.value}</div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  )
}
