import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, PhoneCall, Plus, Search, UserPlus } from 'lucide-react'
import { COLD_CALL_STATUSES } from '@shared/entities/crm'
import { get, post, put } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { PageHeader } from '../../ui/kit'

/**
 * Cold Calling Sheet + Follow-Ups (from BETTERWAYOS). Paste numbers, call down the list,
 * pick an outcome, write remarks, set a follow-up and turn interested people into leads.
 * Rows live in the `cold_calls` entity, so the generic list, export and audit trail still work.
 */
type Row = {
  id: number
  phone: string
  contact_name?: string
  list_name?: string
  department_division?: string
  status: string
  remarks?: string
  follow_up_date?: string
  follow_up_time?: string
  attempts?: number
  lead_id?: number | null
  _labels?: Record<string, string>
}
type LeadRow = { id: number; lead_no?: string; company?: string; phone?: string; status?: string; next_follow_up?: string; remarks?: string; source?: string }

const DEPTS = ['Sales of Off-Plan Projects', 'Secondary Projects', 'Leasing']
const CLOSED = new Set(['Interested - Lead Generated', 'Not Interested / DNC', 'Cancelled'])
const today = () => new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10) // Dubai date
const tone: Record<string, string> = {
  New: 'bg-soft text-body',
  'Interested - Lead Generated': 'bg-emerald-50 text-emerald-800',
  'Follow-Up Required': 'bg-amber-50 text-amber-800',
  'Callback Later': 'bg-sky-50 text-sky-800',
  'No Answer': 'bg-soft text-muted',
  'Not Interested / DNC': 'bg-rose-50 text-rose-800',
  Cancelled: 'bg-soft text-muted',
}

/** "0501234567, Ahmed" or "Ahmed 0501234567" per line. */
export function parseCallLines(text: string): { phone: string; contact_name: string }[] {
  const out: { phone: string; contact_name: string }[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/\+?\d[\d\s-]{6,}\d/)
    if (!m) continue
    const phone = m[0].replace(/[\s-]/g, '')
    const contact_name = line.replace(m[0], '').replace(/[,;\t|]+/g, ' ').trim()
    out.push({ phone, contact_name })
  }
  return out
}

function dueClass(date?: string) {
  if (!date) return ''
  const t = today()
  return date < t ? 'border-l-4 border-l-rose-500 bg-rose-50/60' : date === t ? 'border-l-4 border-l-amber-500 bg-amber-50/60' : ''
}

export default function ColdCallingPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<'sheet' | 'followups'>('sheet')
  const [statusFilter, setStatusFilter] = useState('')
  const [q, setQ] = useState('')
  const [paste, setPaste] = useState('')
  const [listName, setListName] = useState('')
  const [dept, setDept] = useState(DEPTS[0]!)
  const [adding, setAdding] = useState(false)

  const calls = useQuery({
    queryKey: ['cold-calls'],
    queryFn: () => get<{ rows: Row[]; total: number }>('/api/e/cold_calls', { pageSize: 200, sort: 'id', dir: 'desc' }),
  })
  const leads = useQuery({
    queryKey: ['lead-followups'],
    queryFn: () => get<{ rows: LeadRow[] }>('/api/e/leads', { pageSize: 200, filters: JSON.stringify([{ field: 'next_follow_up', op: 'notnull' }]), sort: 'next_follow_up', dir: 'asc' }),
    enabled: tab === 'followups',
  })
  const rows = calls.data?.rows ?? []
  const t = today()

  const kpi = useMemo(() => ({
    total: rows.length,
    fresh: rows.filter(r => r.status === 'New').length,
    leads: rows.filter(r => r.status === 'Interested - Lead Generated').length,
    due: rows.filter(r => r.follow_up_date && r.follow_up_date <= t && !CLOSED.has(r.status)).length,
    dnc: rows.filter(r => r.status === 'Not Interested / DNC' || r.status === 'Cancelled').length,
  }), [rows, t])

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return rows.filter(r =>
      (!statusFilter || (statusFilter === '__due' ? !!r.follow_up_date && r.follow_up_date <= t && !CLOSED.has(r.status) : r.status === statusFilter)) &&
      (!needle || [r.phone, r.contact_name, r.list_name, r.remarks].some(v => String(v || '').toLowerCase().includes(needle))))
  }, [rows, statusFilter, q, t])

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['cold-calls'] })
    void qc.invalidateQueries({ queryKey: ['lead-followups'] })
  }

  const save = async (r: Row, patch: Partial<Row>) => {
    try {
      await put(`/api/e/cold_calls/${r.id}`, patch)
      refresh()
    } catch (e: any) { toast.error(e.message || 'Could not save') }
  }

  const setStatus = (r: Row, status: string) =>
    save(r, { status, attempts: (r.attempts || 0) + 1, last_called_at: new Date().toISOString() } as any)

  const addRows = async () => {
    const parsed = parseCallLines(paste)
    if (!parsed.length) return toast.error('Paste at least one phone number (one per line)')
    setAdding(true)
    let ok = 0
    for (const p of parsed) {
      try { await post('/api/e/cold_calls', { ...p, list_name: listName || undefined, department_division: dept, status: 'New' }); ok++ } catch { /* keep going */ }
    }
    setAdding(false)
    setPaste('')
    toast.ok(`${ok} of ${parsed.length} numbers added`)
    refresh()
  }

  const makeLead = async (r: Row) => {
    try {
      const lead = await post<{ id: number; lead_no?: string }>('/api/e/leads', {
        company: r.contact_name || r.phone,
        contact_name: r.contact_name || undefined,
        phone: r.phone,
        source: 'Cold call',
        department_division: r.department_division || DEPTS[0],
        remarks: r.remarks || undefined,
        next_follow_up: r.follow_up_date || undefined,
        notes: r.list_name ? `From cold calling list: ${r.list_name}` : undefined,
      })
      await put(`/api/e/cold_calls/${r.id}`, { status: 'Interested - Lead Generated', lead_id: lead.id })
      toast.ok(`Lead ${lead.lead_no || `#${lead.id}`} created`)
      refresh()
    } catch (e: any) { toast.error(e.message || 'Could not create the lead') }
  }

  const followCalls = rows.filter(r => r.follow_up_date && !CLOSED.has(r.status)).sort((a, b) => String(a.follow_up_date).localeCompare(String(b.follow_up_date)))
  const followLeads = (leads.data?.rows ?? []).filter(l => l.status !== 'Converted' && l.status !== 'Unqualified')

  return (
    <div className="grid gap-4">
      <PageHeader
        icon={<PhoneCall size={18} />}
        title="Cold Calling Sheet"
        subtitle="Call down your list, save what each person said, set follow-ups and turn interested people into leads."
        actions={<Link to="/e/cold_calls" className="btn outline sm">Full table &amp; export</Link>}
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          ['Numbers', kpi.total, ''],
          ['Not called yet', kpi.fresh, 'New'],
          ['Leads made', kpi.leads, 'Interested - Lead Generated'],
          ['Follow-ups due', kpi.due, '__due'],
          ['Do not call', kpi.dnc, 'Not Interested / DNC'],
        ].map(([label, n, f]) => (
          <button key={String(label)} type="button" onClick={() => { setTab('sheet'); setStatusFilter(s => (s === f ? '' : String(f))) }}
            className={`card cursor-pointer p-3 text-left ${statusFilter === f && f ? 'ring-2 ring-[var(--ios-tint,#0a66d6)]' : ''}`}>
            <div className="text-[12px] text-muted">{label}</div>
            <div className={`text-[24px] font-semibold tabular-nums ${f === '__due' && Number(n) > 0 ? 'text-signal' : 'text-ink'}`}>{n}</div>
          </button>
        ))}
      </div>

      <div className="flex rounded-[12px] border border-line bg-soft p-0.5 justify-self-start" role="tablist">
        {(['sheet', 'followups'] as const).map(k => (
          <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)}
            className={`cursor-pointer rounded-[10px] border-0 px-4 py-1.5 text-[13px] font-medium ${tab === k ? 'bg-card text-ink shadow-sm' : 'bg-transparent text-muted'}`}>
            {k === 'sheet' ? 'Calling sheet' : <span className="inline-flex items-center gap-1.5"><BellRing size={13} /> Follow-ups{kpi.due ? ` (${kpi.due})` : ''}</span>}
          </button>
        ))}
      </div>

      {tab === 'sheet' ? (
        <>
          <details className="card p-4" open={!rows.length}>
            <summary className="cursor-pointer text-[14px] font-semibold text-ink"><Plus size={14} className="inline" /> Add numbers</summary>
            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_220px]">
              <textarea className="textarea min-h-[110px] font-mono text-[12.5px]" value={paste} onChange={e => setPaste(e.target.value)} placeholder={'One per line, e.g.\n0501234567, Ahmed\n+971 55 765 4321 Sara'} aria-label="Phone numbers" />
              <div className="grid content-start gap-2">
                <input className="input" value={listName} onChange={e => setListName(e.target.value)} placeholder="List name (e.g. JVC owners)" aria-label="List name" />
                <select className="select" value={dept} onChange={e => setDept(e.target.value)} aria-label="Department">{DEPTS.map(d => <option key={d}>{d}</option>)}</select>
                <button type="button" className="btn" disabled={adding} onClick={() => void addRows()}>{adding ? 'Adding…' : `Add ${parseCallLines(paste).length || ''} numbers`}</button>
              </div>
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input !pl-8" value={q} onChange={e => setQ(e.target.value)} placeholder="Search number, name, list or remarks" />
            </label>
            <select className="select max-w-[240px]" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Status filter">
              <option value="">All statuses</option>
              <option value="__due">Follow-ups due</option>
              {COLD_CALL_STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full min-w-[900px] text-[13px]">
              <thead className="text-left text-[11.5px] text-muted">
                <tr className="border-b border-line">
                  <th className="p-3 font-medium">Number</th><th className="p-3 font-medium">Name · list</th><th className="p-3 font-medium">Outcome</th>
                  <th className="p-3 font-medium">Remarks</th><th className="p-3 font-medium">Follow-up</th><th className="p-3 font-medium">Calls</th><th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id} className={`border-b border-line align-top ${CLOSED.has(r.status) ? '' : dueClass(r.follow_up_date)}`}>
                    <td className="p-3 font-mono"><a href={`tel:${r.phone}`} className="text-ink no-underline">{r.phone}</a></td>
                    <td className="p-3"><div className="text-ink">{r.contact_name || '—'}</div><div className="text-[11.5px] text-muted">{r.list_name || ''}</div></td>
                    <td className="p-3">
                      <select className={`select !h-8 !min-h-8 !text-[12px] ${tone[r.status] || ''}`} value={r.status} onChange={e => void setStatus(r, e.target.value)} aria-label={`Outcome for ${r.phone}`}>
                        {COLD_CALL_STATUSES.map(s => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="p-3"><textarea className="textarea !min-h-[34px] text-[12.5px]" rows={1} defaultValue={r.remarks || ''} onBlur={e => { if (e.target.value !== (r.remarks || '')) void save(r, { remarks: e.target.value }) }} aria-label={`Remarks for ${r.phone}`} /></td>
                    <td className="p-3"><input type="date" className="input !h-8 !min-h-8 !text-[12px]" defaultValue={r.follow_up_date || ''} onChange={e => void save(r, { follow_up_date: e.target.value || null } as any)} aria-label={`Follow-up for ${r.phone}`} /></td>
                    <td className="p-3 tabular-nums text-muted">{r.attempts || 0}</td>
                    <td className="p-3 text-right">
                      {r.lead_id
                        ? <Link to={`/e/leads/${r.lead_id}`} className="text-[12px]">{r._labels?.lead_id || 'Open lead'}</Link>
                        : r.status !== 'Not Interested / DNC' && <button type="button" className="btn outline sm" onClick={() => void makeLead(r)}><UserPlus size={13} /> Make lead</button>}
                    </td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={7} className="p-6 text-center text-muted">{calls.isLoading ? 'Loading…' : 'No numbers here yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <FollowList title="Cold calls to call back" empty="No cold-call follow-ups set.">
            {followCalls.map(r => (
              <li key={r.id} className={`flex items-start gap-3 rounded-[12px] border border-line p-3 ${dueClass(r.follow_up_date)}`}>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-medium text-ink">{r.contact_name || r.phone} <a href={`tel:${r.phone}`} className="ml-1 font-mono text-[12px] text-muted">{r.phone}</a></div>
                  <div className="text-[12px] text-muted">{r.status}{r.remarks ? ` · ${r.remarks}` : ''}</div>
                </div>
                <DueChip date={r.follow_up_date} time={r.follow_up_time} />
              </li>
            ))}
          </FollowList>
          <FollowList title="Leads to follow up" empty={leads.isLoading ? 'Loading…' : 'No lead follow-ups set. Add a “Next follow-up” date on a lead.'}>
            {followLeads.map(l => (
              <li key={l.id} className={`flex items-start gap-3 rounded-[12px] border border-line p-3 ${dueClass(l.next_follow_up)}`}>
                <div className="min-w-0 flex-1">
                  <Link to={`/e/leads/${l.id}`} className="text-[13.5px] font-medium text-ink no-underline">{l.company || l.lead_no}</Link>
                  <div className="text-[12px] text-muted">{[l.lead_no, l.source, l.status].filter(Boolean).join(' · ')}{l.remarks ? ` · ${l.remarks}` : ''}</div>
                </div>
                <DueChip date={l.next_follow_up} />
              </li>
            ))}
          </FollowList>
        </div>
      )}
    </div>
  )
}

function FollowList({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section className="card p-4">
      <h2 className="m-0 mb-3 text-[15px] font-semibold text-ink">{title}</h2>
      {children.length ? <ul className="m-0 grid list-none gap-2 p-0">{children}</ul> : <p className="m-0 text-[13px] text-muted">{empty}</p>}
    </section>
  )
}

function DueChip({ date, time }: { date?: string; time?: string }) {
  if (!date) return null
  const t = today()
  const label = date < t ? 'Overdue' : date === t ? 'Today' : date
  const cls = date < t ? 'bg-rose-600 text-white' : date === t ? 'bg-amber-500 text-white' : 'bg-soft text-body'
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${cls}`}>{label}{time ? ` ${time}` : ''}</span>
}
