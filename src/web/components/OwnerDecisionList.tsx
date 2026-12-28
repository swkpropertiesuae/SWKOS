import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Check, ExternalLink, X } from 'lucide-react'
import { post } from '../lib/api'
import { useToast } from '../lib/toast'
import { Modal } from '../ui/kit'
import { dubaiDay, dubaiTime } from '@shared/dates'

export interface OwnerDecisionItem {
  kind: 'seal' | 'withdrawal' | 'delete' | 'admin_decision' | 'master_log'
  id: number
  kind_label: string
  title: string
  detail: string
  requested_by: string | null
  requested_at: string | null
  amount_aed: number | null
  open_link: string
}

/**
 * Each queue keeps its own endpoint (and with it its rules, notifications and audit trail).
 * This maps a plain approve / reject to the body each endpoint expects.
 */
function decideRequest(item: OwnerDecisionItem, approve: boolean, note: string): [string, Record<string, unknown>] {
  switch (item.kind) {
    case 'seal': return [`/api/seal-approvals/${item.id}/decide`, { decision: approve ? 'Approved' : 'Rejected', note: note || undefined }]
    case 'withdrawal': return [`/api/swk-ops/withdrawals/${item.id}/owner-approve`, { decision: approve ? 'approve' : 'reject', notes: note || undefined }]
    case 'delete': return [`/api/swk-ops/recycle-bin/${item.id}/decide`, { decision: approve ? 'approve' : 'reject', owner_notes: note || undefined }]
    case 'admin_decision': return [`/api/swk-ops/admin-decisions/${item.id}/owner-decide`, { decision: approve ? 'approve' : 'reject', comment: note || undefined }]
    case 'master_log': return [`/api/core-masters/change-requests/${item.id}/decide`, { decision: approve ? 'approve' : 'reject', note: note || undefined }]
  }
}

/** What approving does, said plainly before the Owner confirms. */
const APPROVE_MEANS: Record<OwnerDecisionItem['kind'], string> = {
  seal: 'The requester can print this document with the company seal or your signature.',
  withdrawal: 'The refund shown is approved and the linked deal is cancelled.',
  delete: 'The record is deleted permanently.',
  admin_decision: 'The Manager’s request is approved.',
  master_log: 'The change is applied to the company records.',
}

const when = (iso: string | null) => {
  if (!iso) return ''
  const days = (Date.parse(dubaiDay()) - Date.parse(dubaiTime(iso).slice(0, 10))) / 86400000
  if (Number.isNaN(days)) return ''
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

export function OwnerDecisionList({ items, limit, queryKeys = [['owner-home']] }: { items: OwnerDecisionItem[]; limit?: number; queryKeys?: unknown[][] }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [acting, setActing] = useState<{ item: OwnerDecisionItem; approve: boolean } | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const shown = limit ? items.slice(0, limit) : items

  const confirm = async () => {
    if (!acting) return
    if (!acting.approve && !note.trim()) { toast.error('Give a reason for rejecting, so the requester knows why.'); return }
    setBusy(true)
    try {
      const [path, body] = decideRequest(acting.item, acting.approve, note.trim())
      await post(path, body)
      toast.ok(`${acting.approve ? 'Approved' : 'Rejected'}: ${acting.item.title}`)
      setActing(null); setNote('')
      for (const k of [...queryKeys, ['launcher-dash'], ['dashboard']]) void qc.invalidateQueries({ queryKey: k })
    } catch (e: any) {
      toast.error(e.message)
    } finally { setBusy(false) }
  }

  if (!items.length) return <p className="m-0 py-6 text-center text-sm text-muted" data-testid="decisions-empty">Nothing is waiting for your decision.</p>

  return (
    <>
      <ul className="m-0 list-none divide-y divide-line p-0" data-testid="decision-list">
        {shown.map(item => (
          <li key={`${item.kind}-${item.id}`} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-[5px] bg-soft px-1.5 py-0.5 text-[11px] font-semibold text-body">{item.kind_label}</span>
                <span className="text-[13.5px] font-semibold text-ink">{item.title}</span>
              </div>
              {item.detail && <div className="mt-0.5 line-clamp-2 text-[12.5px] text-body">{item.detail}</div>}
              <div className="mt-0.5 text-[11.5px] text-muted">{[item.requested_by && `Asked by ${item.requested_by}`, when(item.requested_at)].filter(Boolean).join(' · ')}</div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Link to={item.open_link} className="btn outline sm no-underline" aria-label={`Open details: ${item.title}`}><ExternalLink size={13} /> Details</Link>
              <button type="button" className="btn outline sm" onClick={() => { setActing({ item, approve: false }); setNote('') }}><X size={13} /> Reject</button>
              <button type="button" className="btn primary sm" onClick={() => { setActing({ item, approve: true }); setNote('') }}><Check size={13} /> Approve</button>
            </div>
          </li>
        ))}
      </ul>
      {limit && items.length > limit && <div className="pt-2 text-right"><Link to="/decisions" className="text-sm font-semibold">See all {items.length} decisions</Link></div>}

      <Modal
        open={!!acting}
        onClose={() => !busy && setActing(null)}
        title={acting?.approve ? 'Approve?' : 'Reject?'}
        footer={<><button type="button" className="btn outline" disabled={busy} onClick={() => setActing(null)}>Cancel</button><button type="button" className={`btn ${acting?.approve ? 'primary' : 'danger'}`} disabled={busy} onClick={confirm}>{busy ? 'Saving…' : acting?.approve ? 'Approve' : 'Reject'}</button></>}
      >
        {acting && (
          <div className="space-y-3 text-sm">
            <p className="m-0"><b>{acting.item.title}</b></p>
            {acting.approve && <p className="m-0 text-body">{APPROVE_MEANS[acting.item.kind]}</p>}
            <label className="block">
              <span className="mb-1 block font-medium">{acting.approve ? 'Note (optional)' : 'Reason (required)'}</span>
              <textarea className="input w-full" rows={3} value={note} onChange={e => setNote(e.target.value)} maxLength={500} autoFocus />
            </label>
          </div>
        )}
      </Modal>
    </>
  )
}
