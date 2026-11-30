import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { ChevronRight } from 'lucide-react'
import type { FieldDef } from '@shared/types'
import { CellValue } from './Fields'
import { cls } from '../lib/format'

/**
 * Phone layout for record lists: one tappable card per record instead of a wide table that
 * scrolls sideways. Title (first list column) and status on top, the next key fields as
 * label / value pairs, amounts right-aligned. Cards rise in with a short stagger.
 */
export function MobileRecordList({
  rows,
  cols,
  statusField,
  hrefFor,
  onOpen,
  locked,
  renderExtra,
}: {
  rows: any[]
  cols: FieldDef[]
  statusField?: string
  hrefFor: (r: any) => string
  onOpen: (r: any) => void
  locked?: boolean
  renderExtra?: (r: any) => React.ReactNode
}) {
  const reduce = useReducedMotion()
  const [titleCol, ...rest] = cols
  const status = statusField ? cols.find(f => f.name === statusField) : undefined
  const detail = rest.filter(f => f.name !== statusField).slice(0, 4)
  if (!titleCol) return null
  return (
    <ul className="swk-rcards" role="list">
      {rows.map((r, i) => {
        const body = (
          <>
            <div className="swk-rcard-head">
              <span className="swk-rcard-title"><CellValue f={titleCol} rec={r} statusField={statusField} /></span>
              {status && r[status.name] != null && r[status.name] !== '' && <span className="swk-rcard-status"><CellValue f={status} rec={r} statusField={statusField} /></span>}
              {!locked && <ChevronRight size={16} className="swk-rcard-chev" aria-hidden="true" />}
            </div>
            {detail.length > 0 && (
              <dl className="swk-rcard-grid">
                {detail.map(f => (
                  <div key={f.name} className={cls('swk-rcard-field', ['money', 'number', 'int', 'percent'].includes(f.type) && 'num')}>
                    <dt>{f.label}</dt>
                    <dd><CellValue f={f} rec={r} statusField={statusField} /></dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        )
        return (
          <motion.li
            key={r.id}
            className="swk-rcard-li"
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: reduce ? 0 : Math.min(i, 12) * 0.03, ease: [0.16, 1, 0.3, 1] }}
          >
            {locked ? (
              <div className="swk-rcard">{body}</div>
            ) : (
              <Link to={hrefFor(r)} className="swk-rcard" onClick={e => { e.preventDefault(); onOpen(r) }}>
                {body}
              </Link>
            )}
            {renderExtra && <div className="swk-rcard-extra">{renderExtra(r)}</div>}
          </motion.li>
        )
      })}
    </ul>
  )
}
