import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, MessageSquareWarning, TriangleAlert } from 'lucide-react'
import { get, post } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { cls, fmtIsoStamp } from '../../lib/format'
import { ErrorBox } from '../../ui/kit'

/** A staff member's own warnings: read the full letter, acknowledge it, or dispute it with a written response. */
export interface MyWarning {
  id: number; warning_no: string; level: string; category: string; incident_date: string | null; issue_date: string; description: string
  policy_reference: string | null; expected_improvement: string | null; consequence: string | null; review_date: string | null; status: string
  acknowledged_at: string | null; employee_response: string | null; issued_by_name: string | null; employee_name: string
}

export const useMyWarnings = () => useQuery({ queryKey: ['my-warnings'], queryFn: () => get<{ warnings: MyWarning[] }>('/api/my/warnings'), staleTime: 60_000 })

/** Home reminder while a warning waits for acknowledgement. */
export function MyWarningsBanner() {
  const q = useMyWarnings()
  const pending = (q.data?.warnings ?? []).filter(w => w.status === 'Issued')
  if (!pending.length) return null
  return (
    <Link to="/my-warnings" className="cbx-pane flex items-center gap-3 p-4 text-inherit no-underline" style={{ boxShadow: 'inset 0 0 0 1.5px #e11d48' }}>
      <TriangleAlert size={20} className="text-[#e11d48] shrink-0" />
      <span className="min-w-0 flex-1"><b className="block">You have {pending.length === 1 ? 'a warning' : `${pending.length} warnings`} to read and acknowledge</b><small className="cbx-faint block truncate">{pending.map(w => `${w.warning_no} · ${w.level}`).join(' — ')}</small></span>
      <span className="btn sm shrink-0">Open</span>
    </Link>
  )
}

export default function MyWarningsPage() {
  const q = useMyWarnings()
  const qc = useQueryClient(); const toast = useToast()
  const [reply, setReply] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState<number | null>(null)
  const act = async (w: MyWarning, dispute: boolean) => {
    setBusy(w.id)
    try {
      const r = await post<{ warnings: MyWarning[] }>(`/api/my/warnings/${w.id}/acknowledge`, { response: reply[w.id] ?? '', dispute })
      qc.setQueryData(['my-warnings'], r)
      toast.ok(dispute ? 'Your response has been sent to the Owner' : 'Warning acknowledged')
    } catch (e: any) { toast.error(e.message) } finally { setBusy(null) }
  }
  return (
    <div className="mx-auto grid max-w-[880px] gap-4 pb-10">
      <header>
        <p className="cbx-faint m-0 text-[12.5px] font-semibold">My account</p>
        <h1 className="cbx-title">My warnings</h1>
        <p className="cbx-muted m-0 mt-1 text-[13.5px]">Warnings issued to you by the Owner. Read each one, then acknowledge it, or dispute it and explain why. Acknowledging means you have received it, not that you agree; you can still add your response.</p>
      </header>
      {q.error ? <ErrorBox error={q.error} /> : q.isLoading ? <div className="cbx-pane p-6 text-sm cbx-muted">Loading…</div> : (q.data?.warnings.length ?? 0) === 0 ? (
        <div className="cbx-pane grid place-items-center gap-2 p-10 text-center"><CheckCircle2 size={26} className="text-[var(--cb-up)]" /><b>You have no warnings.</b></div>
      ) : q.data!.warnings.map(w => (
        <article key={w.id} className="cbx-pane grid gap-3 p-5">
          <header className="flex flex-wrap items-center gap-2">
            <b className="text-[15px]">{w.warning_no}</b>
            <span className={cls('cbx-chip', /final|suspension|show-cause/i.test(w.level) ? 'down' : 'warn')}>{w.level}</span>
            <span className={cls('cbx-chip ml-auto', w.status === 'Issued' ? 'down' : w.status.includes('disputes') ? 'warn' : 'up')}>{w.status === 'Issued' ? 'Waiting for your acknowledgement' : w.status}</span>
          </header>
          <dl className="m-0 grid gap-2 text-[13.5px]">
            <div><dt className="cbx-faint text-[12px] font-semibold">Reason</dt><dd className="m-0">{w.category}{w.incident_date ? ` — incident on ${w.incident_date}` : ''} · issued {w.issue_date}{w.issued_by_name ? ` by ${w.issued_by_name}` : ''}</dd></div>
            <div><dt className="cbx-faint text-[12px] font-semibold">What happened</dt><dd className="m-0 whitespace-pre-wrap">{w.description}</dd></div>
            {w.policy_reference && <div><dt className="cbx-faint text-[12px] font-semibold">Policy / contract clause</dt><dd className="m-0 whitespace-pre-wrap">{w.policy_reference}</dd></div>}
            {w.expected_improvement && <div><dt className="cbx-faint text-[12px] font-semibold">What must change</dt><dd className="m-0 whitespace-pre-wrap">{w.expected_improvement}</dd></div>}
            {w.consequence && <div><dt className="cbx-faint text-[12px] font-semibold">If this happens again</dt><dd className="m-0 whitespace-pre-wrap">{w.consequence}</dd></div>}
            {w.review_date && <div><dt className="cbx-faint text-[12px] font-semibold">Review date</dt><dd className="m-0">{w.review_date}</dd></div>}
          </dl>
          {w.acknowledged_at && <p className="cbx-faint m-0 text-[12.5px]">You responded on {fmtIsoStamp(w.acknowledged_at)}.{w.employee_response ? ` Your response: “${w.employee_response}”` : ''}</p>}
          {w.status === 'Issued' && (
            <div className="grid gap-2 rounded-[16px] bg-[var(--cb-well)] p-3">
              <label className="grid gap-1"><span className="label flex items-center gap-1.5"><MessageSquareWarning size={14} /> Your response (optional when acknowledging, required to dispute)</span><textarea className="textarea" rows={3} maxLength={4000} value={reply[w.id] ?? ''} onChange={e => setReply(r => ({ ...r, [w.id]: e.target.value }))} /></label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn" disabled={busy === w.id} onClick={() => void act(w, false)}><CheckCircle2 size={14} /> I acknowledge receipt</button>
                <button type="button" className="btn outline" disabled={busy === w.id} onClick={() => void act(w, true)}>I dispute this warning</button>
              </div>
            </div>
          )}
        </article>
      ))}
    </div>
  )
}
