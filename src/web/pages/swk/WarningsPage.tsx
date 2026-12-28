import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { Lock, Plus, Printer, Search, TriangleAlert } from 'lucide-react'
import { get } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { cls, fmtIsoStamp } from '../../lib/format'
import { EntityFormModal } from '../../components/EntityForm'
import { ErrorBox, Modal } from '../../ui/kit'
import { WARNING_LEVELS } from '@shared/entities/swk-extras'
import { printRoot } from '../../lib/printRoot'
import { Letterhead } from '../../print/PrintPage'
import { CorporateFooter } from '../../components/CorporateFooter'

/**
 * Warning register: warnings the Owner issues to staff, each with its reason, what must change and the consequence.
 * Only the Owner can issue, change or withdraw a warning (enforced on the server); HR and management can read it.
 */
interface Warning {
  id: number; warning_no: string; employee_id: number | null; employee_name: string; designation: string | null; department: string | null
  level: string; category: string; incident_date: string | null; issue_date: string; description: string; policy_reference: string | null
  expected_improvement: string | null; consequence: string | null; review_date: string | null; status: string; acknowledged_at: string | null
  employee_response: string | null; issued_by_name: string | null; owner_notes: string | null
}
const LEVEL_TONE = (l: string) => /final|suspension|show-cause/i.test(l) ? 'down' : /second/i.test(l) ? 'warn' : ''

export default function WarningsPage() {
  const { meta } = useMeta()
  const owner = !!meta?.canCustomise
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['warnings'], queryFn: () => get<{ rows: Warning[] }>('/api/e/employee_warnings', { pageSize: 200, sort: 'issue_date', dir: 'desc' }) })
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<'active' | 'all'>('active')
  const [issuing, setIssuing] = useState<{ id?: number } | null>(null)
  const [letter, setLetter] = useState<Warning | null>(null)
  const rows = q.data?.rows ?? []
  const shown = rows.filter(w => (open === 'all' || !/closed|withdrawn/i.test(w.status)) && (!search.trim() || `${w.warning_no} ${w.employee_name} ${w.category} ${w.level}`.toLowerCase().includes(search.trim().toLowerCase())))
  const perPerson = useMemo(() => {
    const m = new Map<string, Warning[]>()
    for (const w of rows.filter(x => x.status !== 'Withdrawn')) m.set(w.employee_name, [...(m.get(w.employee_name) ?? []), w])
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length)
  }, [rows])
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['warnings'] }) }

  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="cbx-faint m-0 text-[12.5px] font-semibold">People</p>
          <h1 className="cbx-title">Warning register</h1>
          <p className="cbx-muted m-0 mt-1 max-w-2xl text-[13.5px]">Formal warnings issued by the Owner to staff, with the full reason, the improvement expected and the consequence if repeated. Every change is kept in the audit log.</p>
        </div>
        {owner ? <button type="button" className="btn" onClick={() => setIssuing({})}><Plus size={15} /> Issue a warning</button>
          : <span className="cbx-chip"><Lock size={12} /> Only the Owner can issue warnings</span>}
      </header>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Warning figures">
        {[
          { label: 'Active warnings', value: rows.filter(w => !/closed|withdrawn/i.test(w.status)).length, tone: 'coral' },
          { label: 'Final warnings', value: rows.filter(w => /final/i.test(w.level) && !/withdrawn/i.test(w.status)).length, tone: 'lemon' },
          { label: 'Awaiting acknowledgement', value: rows.filter(w => w.status === 'Issued').length, tone: 'sky' },
          { label: 'People with a warning', value: perPerson.length, tone: 'mint' },
        ].map((s, i) => (
          <motion.div key={s.label} className={`cbx-tile ${s.tone} grid gap-1 p-4`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.05 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}>
            <span className="text-[12.5px] font-semibold opacity-75">{s.label}</span><span className="cbx-num">{s.value}</span>
          </motion.div>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid content-start gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="cbx-seg" role="group" aria-label="Show">
              <button type="button" aria-pressed={open === 'active'} onClick={() => setOpen('active')}>Active</button>
              <button type="button" aria-pressed={open === 'all'} onClick={() => setOpen('all')}>All</button>
            </div>
            <label className="relative ml-auto min-w-[220px] flex-1 sm:max-w-[320px]"><span className="sr-only">Search</span><Search size={15} className="cbx-faint pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" /><input className="input rounded-full pl-9" placeholder="Name, number or reason" value={search} onChange={e => setSearch(e.target.value)} /></label>
          </div>
          {q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <div className="cbx-pane p-6 text-sm cbx-muted">Loading…</div> : (
            <div className="cbx-pane overflow-hidden">
              <div className="table-wrap"><table className="grid">
                <thead><tr><th>Warning</th><th>Employee</th><th>Level</th><th>Reason</th><th>Issued</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {shown.map(w => (
                    <tr key={w.id} className="clickable" onClick={() => setLetter(w)}>
                      <td><b>{w.warning_no}</b></td>
                      <td><b>{w.employee_name}</b><small className="cbx-faint block">{[w.designation, w.department].filter(Boolean).join(' · ')}</small></td>
                      <td><span className={cls('cbx-chip', LEVEL_TONE(w.level))}>{w.level}</span></td>
                      <td className="max-w-[260px]"><span className="block truncate">{w.category}</span><small className="cbx-faint block truncate">{w.description}</small></td>
                      <td>{w.issue_date}</td>
                      <td><span className={cls('cbx-chip', /closed/i.test(w.status) ? 'up' : /withdrawn/i.test(w.status) ? '' : 'warn')}>{w.status}</span></td>
                      <td onClick={e => e.stopPropagation()} className="whitespace-nowrap">
                        <button type="button" className="btn outline sm" onClick={() => setLetter(w)}><Printer size={13} /> Letter</button>
                        {owner && <button type="button" className="btn outline sm ml-1" onClick={() => setIssuing({ id: w.id })}>Edit</button>}
                      </td>
                    </tr>
                  ))}
                  {shown.length === 0 && <tr><td colSpan={7} className="cbx-faint p-6 text-center">No warnings in this view.</td></tr>}
                </tbody>
              </table></div>
            </div>
          )}
        </div>
        <aside className="cbx-pane grid content-start gap-2 p-4" aria-label="Warnings per person">
          <h2 className="cbx-h2 flex items-center gap-2"><TriangleAlert size={15} /> Per person</h2>
          {perPerson.length === 0 ? <p className="cbx-faint m-0 text-sm">Nobody has a warning.</p> : perPerson.map(([name, ws]) => (
            <div key={name} className="grid gap-1 rounded-[14px] bg-[var(--cb-glass-2)] p-2.5 shadow-[inset_0_0_0_1px_var(--cb-line)]">
              <span className="flex items-center gap-2"><b className="text-[13px]">{name}</b><span className="cbx-chip ml-auto">{ws.length}</span></span>
              <span className="flex flex-wrap gap-1">{ws.slice(0, 4).map(w => <span key={w.id} className={cls('cbx-chip', LEVEL_TONE(w.level))} title={`${w.warning_no} · ${w.issue_date}`}>{w.level.replace(' warning', '').replace(' (recorded)', '')}</span>)}</span>
            </div>
          ))}
          <p className="cbx-faint m-0 mt-1 text-[11.5px]">Levels: {WARNING_LEVELS.join(' → ')}.</p>
          <Link to="/e/employee_warnings" className="btn outline sm no-underline mt-1">Full table &amp; export</Link>
        </aside>
      </div>

      {issuing && <EntityFormModal entity="employee_warnings" id={issuing.id} title={issuing.id ? 'Change warning' : 'Issue a warning'} onClose={() => setIssuing(null)} onSaved={() => { setIssuing(null); refresh() }} />}
      {letter && <WarningLetter w={letter} onClose={() => setLetter(null)} />}
    </div>
  )
}

function WarningLetter({ w, onClose }: { w: Warning; onClose: () => void }) {
  const { meta } = useMeta()
  const s = meta?.settings ?? {}
  return (
    <Modal open onClose={onClose} title={`${w.warning_no} · ${w.level}`} width={880} footer={<><Link to={`/e/employee_warnings/${w.id}`} className="btn outline no-underline">Open record</Link><button type="button" className="btn" onClick={printRoot}><Printer size={14} /> Print / save PDF</button></>}>
      <div className="overflow-x-auto"><article data-print-root className="print-sheet print-document relative mx-auto grid content-start gap-3 bg-white text-[13px] leading-relaxed text-[#162b3d]" style={{ minHeight: '297mm' }}>
        <Letterhead />
        <p className="m-0 flex justify-between text-[12px] font-semibold"><span>Ref: SWK/DXB/{w.issue_date.slice(0, 4)}/{w.warning_no}</span><span>Date: {w.issue_date}</span></p>
        <h2 className="m-0 text-center text-[17px] font-bold uppercase tracking-[0.06em]">{w.level}</h2>
        <p className="m-0">To: <b>{w.employee_name}</b>{w.designation ? `, ${w.designation}` : ''}{w.department ? ` (${w.department})` : ''}</p>
        <p className="m-0">Subject: <b>{w.category}</b>{w.incident_date ? ` — incident on ${w.incident_date}` : ''}</p>
        <section><b>What happened</b><p className="m-0 whitespace-pre-wrap">{w.description}</p></section>
        {w.policy_reference && <section><b>Policy / contract clause</b><p className="m-0 whitespace-pre-wrap">{w.policy_reference}</p></section>}
        {w.expected_improvement && <section><b>What must change</b><p className="m-0 whitespace-pre-wrap">{w.expected_improvement}</p></section>}
        {w.consequence && <section><b>If this happens again</b><p className="m-0 whitespace-pre-wrap">{w.consequence}</p></section>}
        {w.review_date && <p className="m-0">This warning will be reviewed on <b>{w.review_date}</b>.</p>}
        <p className="m-0 text-[12px] opacity-75">This letter is issued under the UAE Labour Law (Federal Decree-Law No. 33 of 2021) and the company's disciplinary rules. You may reply in writing within 5 working days.</p>
        <footer className="mt-4 grid grid-cols-2 gap-6 text-[12.5px]">
          <div className="border-t border-black/30 pt-1.5">Issued by: <b>{w.issued_by_name ?? 'Owner'}</b><br />Owner &amp; Managing Director</div>
          <div className="border-t border-black/30 pt-1.5">Received by employee: <b>{w.employee_name}</b><br />{w.acknowledged_at ? `Acknowledged ${fmtIsoStamp(w.acknowledged_at)}` : 'Signature & date'}</div>
        </footer>
        {w.employee_response && <section className="rounded-[12px] bg-black/[0.04] p-3"><b>Employee response</b><p className="m-0 whitespace-pre-wrap">{w.employee_response}</p></section>}
      <CorporateFooter /></article></div>
    </Modal>
  )
}
