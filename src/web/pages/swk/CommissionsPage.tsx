import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { Banknote, Plus, Printer, Search, Wallet } from 'lucide-react'
import { get, post } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { cls, fmtMoney, todayIso } from '../../lib/format'
import { EntityFormModal } from '../../components/EntityForm'
import { ErrorBox, Modal } from '../../ui/kit'
import { COMMISSION_PAYMENT_METHODS } from '@shared/entities/swk-extras'
import { printRoot } from '../../lib/printRoot'

/**
 * Agent commissions: what each agent has earned (50/50 of the net pool after any A2A share), what has been paid,
 * and every payment record. Recording a payment that completes the agent share marks the commission as Paid.
 */
interface Commission {
  id: number; commission_no: string; agent_id: number; agent_name: string | null; source_type: string; gross_commission: number; third_party_a2a_share: number
  company_net_pool: number; brokerage_share: number; agent_share: number; agent_split_pct: number; transaction_date: string | null; due_date: string | null
  status: string; holdback_amount: number | null; holdback_released: boolean; paid_date: string | null; notes: string | null; _labels?: Record<string, string>
}
interface Payment { id: number; payment_no: string; commission_id: number; agent_id: number; amount: number; payment_date: string; method: string; reference: string | null; paid_from_bank: string | null; agent_iban: string | null; status: string; notes: string | null; _labels?: Record<string, string> }

const live = (p: Payment) => p.status !== 'Bounced' && p.status !== 'Reversed'
const aed = (n: number) => `AED ${fmtMoney(n, 2)}`

export default function CommissionsPage() {
  const { can } = useMeta()
  const qc = useQueryClient(); const nav = useNavigate()
  const cq = useQuery({ queryKey: ['commissions'], queryFn: () => get<{ rows: Commission[] }>('/api/e/agent_commissions', { pageSize: 200, sort: 'transaction_date', dir: 'desc' }) })
  const pq = useQuery({ queryKey: ['commission-payments'], queryFn: () => get<{ rows: Payment[] }>('/api/e/commission_payments', { pageSize: 200, sort: 'payment_date', dir: 'desc' }) })
  const [tab, setTab] = useState<'commissions' | 'payments' | 'agents'>('commissions')
  const [status, setStatus] = useState('open')
  const [search, setSearch] = useState('')
  const [paying, setPaying] = useState<Commission | null>(null)
  const [detail, setDetail] = useState<Commission | null>(null)
  const [creating, setCreating] = useState(false)
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['commissions'] }); void qc.invalidateQueries({ queryKey: ['commission-payments'] }) }

  const commissions = cq.data?.rows ?? [], payments = pq.data?.rows ?? []
  const paidOf = (id: number) => payments.filter(p => p.commission_id === id && live(p)).reduce((s, p) => s + p.amount, 0)
  const agentName = (c: Commission) => c._labels?.agent_id || c.agent_name || `Agent #${c.agent_id}`
  const rows = useMemo(() => commissions.filter(c =>
    (status === 'all' || (status === 'open' ? !['Paid', 'Cancelled'].includes(c.status) : c.status === status)) &&
    (!search.trim() || `${c.commission_no} ${agentName(c)} ${c.source_type}`.toLowerCase().includes(search.trim().toLowerCase()))), [commissions, status, search, payments])
  const active = commissions.filter(c => c.status !== 'Cancelled')
  const earned = active.reduce((s, c) => s + (c.agent_share || 0), 0)
  const paidTotal = payments.filter(live).reduce((s, p) => s + p.amount, 0)
  const companyTotal = active.reduce((s, c) => s + (c.brokerage_share || 0), 0)
  const agents = useMemo(() => {
    const m = new Map<string, { name: string; deals: number; gross: number; earned: number; paid: number }>()
    for (const c of active) {
      const k = agentName(c); const a = m.get(k) ?? { name: k, deals: 0, gross: 0, earned: 0, paid: 0 }
      a.deals++; a.gross += c.gross_commission || 0; a.earned += c.agent_share || 0; a.paid += paidOf(c.id); m.set(k, a)
    }
    return [...m.values()].sort((a, b) => b.earned - a.earned)
  }, [commissions, payments])

  const canPay = can('finance', 'create')
  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="cbx-faint m-0 text-[12.5px] font-semibold">Accounts</p>
          <h1 className="cbx-title">Agent commissions</h1>
          <p className="cbx-muted m-0 mt-1 max-w-2xl text-[13.5px]">Net pool = gross commission (excl. VAT) − 3rd-party A2A share, split between SWK and the agent. Every payment to an agent is recorded here; paying the full agent share closes the commission.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/e/commission_payments" className="btn outline no-underline">Payments table</Link>
          {can('finance', 'create') && <button type="button" className="btn" onClick={() => setCreating(true)}><Plus size={15} /> New commission</button>}
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Commission figures">
        {[
          { label: 'Agents earned', value: earned, tone: 'sky', hint: `${active.length} commissions` },
          { label: 'Paid to agents', value: paidTotal, tone: 'mint', hint: `${payments.filter(live).length} payments` },
          { label: 'Still to pay', value: Math.max(0, earned - paidTotal), tone: 'coral', hint: 'Agent share not yet paid' },
          { label: 'SWK company share', value: companyTotal, tone: 'lemon', hint: 'After A2A and agent split' },
        ].map((s, i) => (
          <motion.div key={s.label} className={`cbx-tile ${s.tone} grid gap-1 p-4`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.05 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}>
            <span className="text-[12.5px] font-semibold opacity-75">{s.label}</span>
            <span className="cbx-num">AED {fmtMoney(s.value, 0)}</span>
            <span className="text-[12px] opacity-70">{s.hint}</span>
          </motion.div>
        ))}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div className="cbx-seg" role="tablist" aria-label="View">
          {([['commissions', 'Commissions'], ['payments', 'Payment records'], ['agents', 'By agent']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        {tab === 'commissions' && (
          <div className="cbx-seg" role="group" aria-label="Status">
            {[['open', 'Open'], ['Paid', 'Paid'], ['Disputed', 'Disputed'], ['all', 'All']].map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}>{l}</button>)}
          </div>
        )}
        <label className="relative ml-auto min-w-[220px] flex-1 sm:max-w-[320px]">
          <span className="sr-only">Search</span>
          <Search size={15} className="cbx-faint pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input rounded-full pl-9" placeholder="Commission no., agent or source" value={search} onChange={e => setSearch(e.target.value)} />
        </label>
      </div>

      {cq.error ? <ErrorBox error={cq.error} onRetry={() => cq.refetch()} /> : cq.isLoading ? <div className="cbx-pane p-6 text-sm cbx-muted">Loading commissions…</div> : tab === 'agents' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {agents.length === 0 && <div className="cbx-pane p-6 text-sm cbx-muted">No commissions yet.</div>}
          {agents.map(a => {
            const pct = a.earned ? Math.min(1, a.paid / a.earned) : 0
            return (
              <div key={a.name} className="cbx-pane grid gap-2.5 p-4">
                <div className="flex items-center gap-2.5"><span className="cbx-ink grid h-9 w-9 place-items-center rounded-full text-[12px] font-bold">{a.name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span><b className="text-[14px]">{a.name}</b><span className="cbx-chip ml-auto">{a.deals} deal{a.deals === 1 ? '' : 's'}</span></div>
                <dl className="m-0 grid grid-cols-3 gap-2 text-[12px]">
                  <div><dt className="cbx-faint">Earned</dt><dd className="m-0 font-bold">{fmtMoney(a.earned, 0)}</dd></div>
                  <div><dt className="cbx-faint">Paid</dt><dd className="m-0 font-bold">{fmtMoney(a.paid, 0)}</dd></div>
                  <div><dt className="cbx-faint">Owed</dt><dd className="m-0 font-bold">{fmtMoney(Math.max(0, a.earned - a.paid), 0)}</dd></div>
                </dl>
                <div className="cbx-well h-2 overflow-hidden rounded-full" role="img" aria-label={`${Math.round(pct * 100)}% paid`}><motion.span className="block h-full origin-left rounded-full" style={{ background: 'var(--cb-pill)' }} initial={{ scaleX: 0 }} animate={{ scaleX: pct }} transition={{ duration: 0.8 }} /></div>
              </div>
            )
          })}
        </div>
      ) : tab === 'payments' ? (
        <div className="cbx-pane overflow-hidden">
          <div className="table-wrap"><table className="grid">
            <thead><tr><th>Payment</th><th>Date</th><th>Agent</th><th>Commission</th><th>Method</th><th>Reference</th><th>Status</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {payments.filter(p => !search.trim() || `${p.payment_no} ${p._labels?.agent_id ?? ''} ${p.reference ?? ''}`.toLowerCase().includes(search.toLowerCase())).map(p => (
                <tr key={p.id} className="clickable" onClick={() => nav(`/e/commission_payments/${p.id}`)}>
                  <td><b>{p.payment_no}</b></td><td>{p.payment_date}</td><td>{p._labels?.agent_id ?? '—'}</td><td>{p._labels?.commission_id ?? p.commission_id}</td>
                  <td>{p.method}</td><td>{p.reference ?? '—'}</td><td><span className={cls('cbx-chip', live(p) ? 'up' : 'down')}>{p.status}</span></td><td className="num">{fmtMoney(p.amount)}</td>
                </tr>
              ))}
              {payments.length === 0 && <tr><td colSpan={8} className="cbx-faint p-6 text-center">No payments recorded yet. Use "Pay" on a commission.</td></tr>}
            </tbody>
          </table></div>
        </div>
      ) : (
        <div className="cbx-pane overflow-hidden">
          <div className="table-wrap"><table className="grid">
            <thead><tr><th>Commission</th><th>Agent</th><th>Source</th><th>Date</th><th className="num">Gross</th><th className="num">A2A</th><th className="num">Agent share</th><th className="num">Paid</th><th className="num">To pay</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map(c => {
                const paid = paidOf(c.id), due = Math.max(0, (c.agent_share || 0) - paid)
                return (
                  <tr key={c.id} className="clickable" onClick={() => setDetail(c)}>
                    <td><b>{c.commission_no}</b></td><td>{agentName(c)}</td><td>{c.source_type}</td><td>{c.transaction_date ?? '—'}</td>
                    <td className="num">{fmtMoney(c.gross_commission)}</td><td className="num">{fmtMoney(c.third_party_a2a_share || 0)}</td><td className="num"><b>{fmtMoney(c.agent_share)}</b></td>
                    <td className="num">{fmtMoney(paid)}</td><td className="num">{fmtMoney(due)}</td>
                    <td><span className={cls('cbx-chip', c.status === 'Paid' ? 'up' : c.status === 'Disputed' || c.status === 'Cancelled' ? 'down' : 'warn')}>{c.status}</span></td>
                    <td onClick={e => e.stopPropagation()}>{canPay && due > 0.009 && !['Cancelled', 'Disputed'].includes(c.status) && <button type="button" className="btn sm" onClick={() => setPaying(c)}><Banknote size={13} /> Pay</button>}</td>
                  </tr>
                )
              })}
              {rows.length === 0 && <tr><td colSpan={11} className="cbx-faint p-6 text-center">No commissions in this view.</td></tr>}
            </tbody>
          </table></div>
        </div>
      )}

      {paying && <PayModal c={paying} agent={agentName(paying)} already={paidOf(paying.id)} onClose={() => setPaying(null)} onSaved={() => { setPaying(null); refresh() }} />}
      {detail && (
        <Modal open onClose={() => setDetail(null)} title={`${detail.commission_no} · ${agentName(detail)}`} width={640} footer={<>
          <Link to={`/e/agent_commissions/${detail.id}`} className="btn outline no-underline">Open record</Link>
          <button type="button" className="btn outline" onClick={printRoot}><Printer size={14} /> Print</button>
          {canPay && (detail.agent_share - paidOf(detail.id)) > 0.009 && !['Cancelled', 'Disputed'].includes(detail.status) && <button type="button" className="btn" onClick={() => { setPaying(detail); setDetail(null) }}><Banknote size={14} /> Record payment</button>}
        </>}>
          <div data-print-root className="bg-[var(--cb-float)] p-1"><CommissionDetail c={detail} payments={payments.filter(p => p.commission_id === detail.id)} /></div>
        </Modal>
      )}
      {creating && <EntityFormModal entity="agent_commissions" onClose={() => setCreating(false)} onSaved={() => { setCreating(false); refresh() }} />}
    </div>
  )
}

function CommissionDetail({ c, payments }: { c: Commission; payments: Payment[] }) {
  const paid = payments.filter(live).reduce((s, p) => s + p.amount, 0)
  const lines: [string, number, boolean?][] = [
    ['Gross commission (excl. VAT)', c.gross_commission],
    ['Less: 3rd-party agent (A2A) share', -(c.third_party_a2a_share || 0)],
    ['Company net pool', c.company_net_pool, true],
    [`SWK company share (${100 - (c.agent_split_pct ?? 50)}%)`, c.brokerage_share],
    [`Agent share (${c.agent_split_pct ?? 50}%)`, c.agent_share, true],
    ...(c.holdback_amount ? [[`Held back${c.holdback_released ? ' (released)' : ''}`, -(c.holdback_amount || 0)] as [string, number]] : []),
    ['Paid so far', -paid],
    ['Still to pay', Math.max(0, c.agent_share - paid), true],
  ]
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-1.5 text-[12px]"><span className="cbx-chip">{c.source_type}</span>{c.transaction_date && <span className="cbx-chip">Deal date {c.transaction_date}</span>}{c.due_date && <span className="cbx-chip warn">Due {c.due_date}</span>}<span className={cls('cbx-chip', c.status === 'Paid' ? 'up' : 'warn')}>{c.status}</span></div>
      <dl className="m-0 grid gap-1.5 text-[13.5px]">
        {lines.map(([l, v, strong]) => <div key={l} className={cls('flex justify-between gap-3', strong && 'border-t border-dashed border-[var(--cb-line-2)] pt-1.5 font-bold')}><dt>{l}</dt><dd className="m-0 tabular-nums">{aed(v)}</dd></div>)}
      </dl>
      <section className="grid gap-2">
        <h3 className="cbx-h2 flex items-center gap-2"><Wallet size={15} /> Payment records</h3>
        {payments.length === 0 ? <p className="cbx-faint m-0 text-sm">No payments yet.</p> : (
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {payments.map(p => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-[14px] bg-[var(--cb-glass-2)] px-3 py-2 shadow-[inset_0_0_0_1px_var(--cb-line)]">
                <b className="text-[13px]">{p.payment_no}</b><span className="cbx-faint text-[12px]">{p.payment_date} · {p.method}{p.reference ? ` · ${p.reference}` : ''}</span>
                <span className={cls('cbx-chip ml-auto', live(p) ? 'up' : 'down')}>{p.status}</span><b className="tabular-nums">{aed(p.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </section>
      {c.notes && <p className="cbx-muted m-0 whitespace-pre-wrap text-[13px]">{c.notes}</p>}
    </div>
  )
}

function PayModal({ c, agent, already, onClose, onSaved }: { c: Commission; agent: string; already: number; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const due = Math.max(0, Math.round(((c.agent_share || 0) - already) * 100) / 100)
  const [f, setF] = useState({ amount: String(due), payment_date: todayIso(), method: COMMISSION_PAYMENT_METHODS[0] as string, reference: '', paid_from_bank: '', notes: '' })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await post('/api/e/commission_payments', { commission_id: c.id, amount: Number(f.amount), payment_date: f.payment_date, method: f.method, reference: f.reference || null, paid_from_bank: f.paid_from_bank || null, notes: f.notes || null, status: 'Recorded' })
      toast.ok(Number(f.amount) >= due - 0.009 ? `Paid in full — ${c.commission_no} is now Paid` : 'Payment recorded')
      onSaved()
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal open onClose={onClose} title={`Pay ${agent} · ${c.commission_no}`} width={520} footer={<><button type="button" className="btn outline" onClick={onClose}>Cancel</button><button type="button" className="btn" disabled={busy || !(Number(f.amount) > 0)} onClick={() => void save()}>{busy ? 'Saving…' : 'Record payment'}</button></>}>
      <div className="grid gap-3">
        <p className="cbx-muted m-0 text-[13px]">Agent share {aed(c.agent_share)} · already paid {aed(already)} · <b>to pay {aed(due)}</b>. Pay only from the SWK company account to the agent's own IBAN or by company cheque.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1"><span className="label">Amount (AED)</span><input className="input" type="number" min={0} step="0.01" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
          <label className="grid gap-1"><span className="label">Payment date</span><input className="input" type="date" value={f.payment_date} onChange={e => setF({ ...f, payment_date: e.target.value })} /></label>
          <label className="grid gap-1 sm:col-span-2"><span className="label">Method</span><select className="select" value={f.method} onChange={e => setF({ ...f, method: e.target.value })}>{COMMISSION_PAYMENT_METHODS.map(m => <option key={m}>{m}</option>)}</select></label>
          <label className="grid gap-1"><span className="label">Bank / cheque reference</span><input className="input" value={f.reference} onChange={e => setF({ ...f, reference: e.target.value })} /></label>
          <label className="grid gap-1"><span className="label">Paid from (company bank)</span><input className="input" value={f.paid_from_bank} placeholder="e.g. ENBD current account" onChange={e => setF({ ...f, paid_from_bank: e.target.value })} /></label>
          <label className="grid gap-1 sm:col-span-2"><span className="label">Notes</span><textarea className="textarea" rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
        </div>
      </div>
    </Modal>
  )
}
