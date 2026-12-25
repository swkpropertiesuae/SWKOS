import { useCallback, useEffect, useMemo, useState } from 'react'
import { Briefcase, Building2, CalendarClock, FileCheck2, Plus, RefreshCw, Search, Trash2, UserPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BUSINESS_LINES, lineOf, type BusinessLine } from '@shared/business-lines'
import { del, get, patch, post } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Badge, Empty, ErrorBox, Kpi, Loading, Modal, PageHeader, Tabs } from '../../ui/kit'

type Kind = 'deal' | 'inventory' | 'viewing' | 'noc' | 'contact'

interface Entry {
  id: number
  kind: Kind
  user_id: number
  agent_name: string
  title: string
  purpose: string
  stage: string
  status: string
  contact_name: string
  contact_phone: string
  contact_email: string
  community: string
  project: string
  unit_ref: string
  property_type: string
  bedrooms: string
  size_sqft: number | null
  price_aed: number | null
  developer: string
  noc_type: string
  noc_ref: string
  scheduled_at: string | null
  context: string
  outcome: string
  next_step: string
  next_step_at: string | null
  created_at: string
  lost_reason?: string
  commission_aed?: number | null
  commission_from?: string
  commission_status?: string
  inventory_ref?: string
  extra?: Record<string, unknown>
}
interface Meta {
  kinds: { kind: Kind; label: string; plural: string; hint: string; statuses: string[]; defaultStatus: string }[]
  stages: { code: string; label: string; step: number; color: string }[]
  purposes: string[]
  property_types: string[]
  noc_types: string[]
  supervisor: boolean
  agents: { id: number; name: string }[]
  today: string
  line_stages: Record<BusinessLine, { code: string; label: string; step: number; gate: string }[]>
  commission_from: Record<BusinessLine, string[]>
  commission_statuses: string[]
  lost_reasons: string[]
}
interface Statement {
  name: string
  balance: number
  expected: number
  deals: { id: number; date: string; client: string; project: string; unit_ref: string; price_aed: number | null; payment_plan: string; cashback_aed: number; commission_aed: number; advisor_pct: number; advisor_aed: number; swk_aed: number; commission_status: string }[]
  lines: { date: string; deal_id: number; description: string; debit: number; credit: number; balance: number }[]
}
interface Today {
  day: string
  supervisor: boolean
  counts: Record<Kind, number>
  viewings_today: Entry[]
  due: Entry[]
  today_items: Entry[]
  board: { code: string; label: string; step: number; color: string; deals: Entry[] }[]
  open_deals: number
  pipeline_value_aed: number
  lost_deals: number
  commission_expected_aed: number
  commission_received_aed: number
  open_permits: number
  by_agent: ({ user_id: number; agent_name: string } & Record<Kind, number>)[]
}

const KIND_ICON: Record<Kind, typeof Briefcase> = { deal: Briefcase, inventory: Building2, viewing: CalendarClock, noc: FileCheck2, contact: UserPlus }
const aed = (n: number | null | undefined) => (n ? `AED ${Math.round(n).toLocaleString('en-AE')}` : '')
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
/** ISO <-> value of an <input type="datetime-local"> in Dubai time. */
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 4 * 3600_000).toISOString().slice(0, 16) : '')
const fromLocalInput = (v: string) => (v ? new Date(`${v}:00+04:00`).toISOString() : null)
const tone = (s: string): 'green' | 'red' | 'amber' | 'blue' =>
  /won|sold|rented|approved|done|qualified/i.test(s) ? 'green' : /lost|rejected|cancel|no-show|not interested|off market/i.test(s) ? 'red' : /hold|review|scheduled|reserved|applied|contacted/i.test(s) ? 'amber' : 'blue'

function EntryCard({ e, onOpen, showAgent }: { e: Entry; onOpen: (e: Entry) => void; showAgent: boolean }) {
  const Icon = KIND_ICON[e.kind]
  const sub = [e.contact_name, e.scheduled_at ? when(e.scheduled_at) : '', aed(e.price_aed), showAgent ? e.agent_name : ''].filter(Boolean).join(' · ')
  return (
    <button type="button" onClick={() => onOpen(e)} className="card w-full text-left flex items-center gap-4 p-4 hover:shadow-md transition-shadow">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e1f0fa] text-[#096ca3]"><Icon size={18} /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-[15px] text-ink truncate">{e.title}</span>
        {sub && <span className="block text-[13px] text-muted truncate mt-0.5">{sub}</span>}
      </span>
      <Badge value={e.status} tone={tone(e.status)} />
    </button>
  )
}

export default function SalesDeskPage() {
  const toast = useToast()
  const [tab, setTab] = useState<'today' | 'board' | Kind | 'team' | 'statement'>('today')
  const [line, setLine] = useState<BusinessLine | ''>('')
  const [statement, setStatement] = useState<Statement | null>(null)
  const [meta, setMeta] = useState<Meta | null>(null)
  const [today, setToday] = useState<Today | null>(null)
  const [list, setList] = useState<Entry[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [q, setQ] = useState('')
  const [agent, setAgent] = useState('')
  const [editing, setEditing] = useState<Partial<Entry> & { kind: Kind } | null>(null)
  const [busy, setBusy] = useState(false)

  const loadToday = useCallback(async () => {
    try {
      const [m, t] = await Promise.all([get<Meta>('/api/sales-desk/meta'), get<Today>('/api/sales-desk/today', { user_id: agent || undefined, line: line || undefined })])
      setMeta(m)
      setToday(t)
      setError(null)
    } catch (e) {
      setError(e)
    }
  }, [agent, line])
  const loadList = useCallback(async () => {
    if (!['deal', 'inventory', 'viewing', 'noc', 'contact'].includes(tab)) return
    try {
      const r = await get<{ rows: Entry[] }>('/api/sales-desk/entries', { kind: tab, q: q.trim() || undefined, user_id: agent || undefined, line: line || undefined })
      setList(r.rows)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }, [tab, q, agent, line, toast])

  useEffect(() => { void loadToday() }, [loadToday])
  useEffect(() => {
    if (tab !== 'statement') return
    get<Statement>('/api/sales-desk/statement', { user_id: agent || undefined }).then(setStatement, (err: Error) => toast.error(err.message))
  }, [tab, agent, toast])
  useEffect(() => { setList(null); void loadList() }, [loadList])

  const kindDef = (k: Kind) => meta?.kinds.find(d => d.kind === k)
  const supervisor = Boolean(meta?.supervisor)
  const open = (e: Entry) => setEditing({ ...e })
  const create = (kind: Kind) => setEditing({ kind, status: kindDef(kind)?.defaultStatus, stage: kind === 'deal' ? '03_lead' : '' })

  const save = async () => {
    if (!editing) return
    setBusy(true)
    const { id, kind, agent_name: _a, user_id: _u, created_at: _c, ...rest } = editing as Entry
    const body: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) body[k] = v
    for (const k of ['size_sqft', 'price_aed', 'commission_aed']) if (k in body) body[k] = body[k] === '' || body[k] === null ? null : Number(body[k])
    try {
      if (id) await patch(`/api/sales-desk/entries/${id}`, body)
      else await post('/api/sales-desk/entries', { kind, ...body })
      toast.ok('Saved')
      setEditing(null)
      void loadToday()
      void loadList()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!editing?.id || !window.confirm('Delete this entry?')) return
    try {
      await del(`/api/sales-desk/entries/${editing.id}`)
      setEditing(null)
      void loadToday()
      void loadList()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const tabs = useMemo(
    () => [
      { key: 'today', label: 'Today' },
      { key: 'board', label: 'Deal board' },
      ...(meta?.kinds.filter(k => k.kind !== 'deal').map(k => ({ key: k.kind, label: k.plural, count: today?.counts[k.kind] })) ?? []),
      { key: 'deal', label: 'All deals' },
      { key: 'statement', label: 'Commission statement' },
      ...(supervisor ? [{ key: 'team', label: 'Team' }] : []),
    ],
    [meta, today, supervisor],
  )

  if (error && !today) return <ErrorBox error={error} onRetry={() => void loadToday()} />
  if (!meta || !today) return <Loading />

  const set = (k: keyof Entry) => (ev: { target: { value: string } }) => setEditing(p => (p ? { ...p, [k]: ev.target.value } : p))
  const e = editing
  const def = e ? kindDef(e.kind) : undefined
  /** Deal Closed / inventory sheet details live in `extra`; numbers are stored as numbers, blank as null. */
  const NUM = ['advisor_pct', 'commission_pct', 'cashback_pct', 'client_paid_pct', 'closed_amount', 'original_price']
  const xs = (k: string) => (e?.extra?.[k] == null ? '' : String(e.extra[k]))
  const setX = (k: string, v: string | boolean) =>
    setEditing(p => (p ? { ...p, extra: { ...p.extra, [k]: typeof v === 'string' && NUM.includes(k) ? (v === '' ? null : Number(v)) : v } } : p))
  const xInput = (k: string, label: string, numeric = false, type = 'text') => (
    <label key={k}><span className="label">{label}</span><input className="input" type={type} inputMode={numeric ? 'decimal' : undefined} value={xs(k)} onChange={ev => setX(k, ev.target.value)} /></label>
  )
  const xSelect = (k: string, label: string, options: string[]) => (
    <label key={k}><span className="label">{label}</span><select className="input" value={xs(k)} onChange={ev => setX(k, ev.target.value)}><option value="">—</option>{options.map(o => <option key={o}>{o}</option>)}</select></label>
  )
  const xYesNo = (k: string, label: string) => (
    <label key={k}><span className="label">{label}</span><select className="input" value={e?.extra?.[k] == null ? '' : e.extra[k] ? 'Yes' : 'No'} onChange={ev => setX(k, ev.target.value === 'Yes')}><option value="">—</option><option>Yes</option><option>No</option></select></label>
  )

  return (
    <div className="max-w-[1200px] mx-auto px-1 sm:px-2 pb-16">
      <PageHeader
        icon={<Briefcase size={20} />}
        title="My desk"
        subtitle={`Your day in one place · ${today.day}. Deals, inventory, viewings, NOCs and new contacts.`}
        actions={
          <>
            <select className="input w-auto" value={line} onChange={ev => setLine(ev.target.value as BusinessLine | '')} aria-label="Business line">
              <option value="">All lines</option>
              {BUSINESS_LINES.map(l => <option key={l}>{l}</option>)}
            </select>
            <Link to="/available-inventory" className="btn outline no-underline">Available inventory</Link>
            {supervisor && (
              <select className="input w-auto" value={agent} onChange={ev => setAgent(ev.target.value)} aria-label="Agent">
                <option value="">Whole team</option>
                {meta.agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            )}
            <button className="btn outline" onClick={() => { void loadToday(); void loadList() }} aria-label="Refresh"><RefreshCw size={15} /></button>
          </>
        }
      />

      <div className="flex flex-wrap gap-2 mb-6">
        {meta.kinds.map(k => {
          const Icon = KIND_ICON[k.kind]
          return (
            <button key={k.kind} className="btn" onClick={() => create(k.kind)}>
              <Plus size={14} /> <Icon size={15} /> {k.kind === 'inventory' ? 'Listing' : k.kind === 'contact' ? 'New contact' : k.kind === 'noc' ? 'NOC applied' : k.label}
            </button>
          )
        })}
      </div>

      <Tabs tabs={tabs} value={tab} onChange={k => setTab(k as typeof tab)} />

      <div className="mt-6">
        {tab === 'today' && (
          <div className="grid gap-8">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <Kpi label="Open deals" value={today.open_deals} onClick={() => setTab('board')} />
              <Kpi label="Pipeline value" value={aed(today.pipeline_value_aed) || 'AED 0'} tone="green" />
              <Kpi label="Viewings today" value={today.viewings_today.length} onClick={() => setTab('viewing')} />
              <Kpi label="NOCs today" value={today.counts.noc} onClick={() => setTab('noc')} />
              <Kpi label="New contacts today" value={today.counts.contact} onClick={() => setTab('contact')} />
              <Kpi label="Commission due" value={aed(today.commission_expected_aed) || 'AED 0'} tone="amber" onClick={() => setTab('statement')} />
              <Kpi label="Commission received" value={aed(today.commission_received_aed) || 'AED 0'} tone="green" onClick={() => setTab('statement')} />
              <Kpi label="Open permits" value={today.open_permits} onClick={() => setTab('noc')} />
              <Kpi label="Lost deals" value={today.lost_deals} tone="red" />
            </div>
            <section className="grid lg:grid-cols-2 gap-8">
              <div>
                <h2 className="font-display font-bold text-lg mb-3">Viewings today</h2>
                <div className="grid gap-3">
                  {today.viewings_today.length ? today.viewings_today.map(x => <EntryCard key={x.id} e={x} onOpen={open} showAgent={supervisor} />) : <p className="text-muted text-sm">No viewings booked for today.</p>}
                </div>
              </div>
              <div>
                <h2 className="font-display font-bold text-lg mb-3">Follow-ups due</h2>
                <div className="grid gap-3">
                  {today.due.length ? today.due.map(x => <EntryCard key={x.id} e={x} onOpen={open} showAgent={supervisor} />) : <p className="text-muted text-sm">Nothing due. Well done.</p>}
                </div>
              </div>
            </section>
            <section>
              <h2 className="font-display font-bold text-lg mb-3">Added today</h2>
              {today.today_items.length ? (
                <div className="grid md:grid-cols-2 gap-3">{today.today_items.map(x => <EntryCard key={x.id} e={x} onOpen={open} showAgent={supervisor} />)}</div>
              ) : (
                <Empty title="Nothing logged yet today" hint="Use the buttons above to add a deal, a listing, a viewing, a NOC or a new contact." />
              )}
            </section>
          </div>
        )}

        {tab === 'board' && (
          <div className="flex gap-4 overflow-x-auto pb-4">
            {today.board.map(col => (
              <div key={col.code} className="w-[260px] shrink-0">
                <div className="flex items-center gap-2 mb-3">
                  <span className="size-2.5 rounded-full" style={{ background: col.color }} />
                  <span className="font-semibold text-sm flex-1">{col.step}. {col.label}</span>
                  <span className="text-xs text-muted">{col.deals.length}</span>
                </div>
                <div className="grid gap-3">
                  {col.deals.map(d => (
                    <button key={d.id} type="button" onClick={() => open(d)} className="card text-left p-4 hover:shadow-md transition-shadow">
                      <div className="font-semibold text-sm">{d.title}</div>
                      <div className="text-xs text-muted mt-1">{[d.contact_name, aed(d.price_aed)].filter(Boolean).join(' · ') || d.purpose}</div>
                      {supervisor && <div className="text-xs text-muted mt-1">{d.agent_name}</div>}
                      {d.next_step_at && <div className="text-xs text-amber-700 mt-1">Next: {when(d.next_step_at)}</div>}
                    </button>
                  ))}
                  {!col.deals.length && <div className="rounded-xl border border-dashed border-[var(--bw-line,#dae7f0)] p-4 text-xs text-muted">No deals here</div>}
                </div>
              </div>
            ))}
          </div>
        )}

        {['deal', 'inventory', 'viewing', 'noc', 'contact'].includes(tab) && (
          <div className="grid gap-4">
            <p className="text-sm text-muted m-0">{kindDef(tab as Kind)?.hint}</p>
            <div className="relative max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input pl-9" placeholder="Search" value={q} onChange={ev => setQ(ev.target.value)} />
            </div>
            {list === null ? <Loading /> : list.length ? (
              <div className="grid md:grid-cols-2 gap-3">{list.map(x => <EntryCard key={x.id} e={x} onOpen={open} showAgent={supervisor} />)}</div>
            ) : (
              <Empty title={`No ${kindDef(tab as Kind)?.plural.toLowerCase()} yet`} action={<button className="btn" onClick={() => create(tab as Kind)}><Plus size={14} /> Add</button>} />
            )}
          </div>
        )}

        {tab === 'statement' && (
          statement === null ? <Loading /> : (
            <div className="grid gap-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Kpi label={`Owed to ${statement.name || 'advisor'}`} value={aed(statement.balance) || 'AED 0'} tone="green" />
                <Kpi label="Expected (not yet received)" value={aed(statement.expected) || 'AED 0'} tone="amber" />
              </div>
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-muted"><th className="p-3">Date</th><th className="p-3">Client</th><th className="p-3">Project / unit</th><th className="p-3 text-right">Price</th><th className="p-3">Plan</th><th className="p-3 text-right">Returned</th><th className="p-3 text-right">Commission</th><th className="p-3 text-right">Advisor</th><th className="p-3 text-right">SWK</th><th className="p-3">Status</th></tr></thead>
                  <tbody>
                    {statement.deals.map(d => (
                      <tr key={d.id} className="border-t border-[var(--bw-line,#dae7f0)]">
                        <td className="p-3 whitespace-nowrap">{d.date}</td><td className="p-3">{d.client}</td><td className="p-3">{[d.project, d.unit_ref].filter(Boolean).join(' · ')}</td>
                        <td className="p-3 text-right tabular-nums">{aed(d.price_aed)}</td><td className="p-3">{d.payment_plan}</td><td className="p-3 text-right tabular-nums">{aed(d.cashback_aed)}</td>
                        <td className="p-3 text-right tabular-nums">{aed(d.commission_aed)}</td><td className="p-3 text-right tabular-nums whitespace-nowrap">{d.advisor_pct}% · {aed(d.advisor_aed)}</td>
                        <td className="p-3 text-right tabular-nums">{aed(d.swk_aed)}</td><td className="p-3"><Badge value={d.commission_status || 'Expected'} tone={d.commission_status === 'Paid to agent' ? 'green' : d.commission_status === 'Received' ? 'blue' : 'amber'} /></td>
                      </tr>
                    ))}
                    {!statement.deals.length && <tr><td colSpan={10} className="p-6 text-center text-muted">No deals with commission yet.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-muted"><th className="p-3">Date</th><th className="p-3">Description</th><th className="p-3 text-right">Debit</th><th className="p-3 text-right">Credit</th><th className="p-3 text-right">Balance</th></tr></thead>
                  <tbody>
                    {statement.lines.map((l, i) => (
                      <tr key={`${l.deal_id}-${i}`} className="border-t border-[var(--bw-line,#dae7f0)]">
                        <td className="p-3 whitespace-nowrap">{l.date}</td><td className="p-3">{l.description}</td>
                        <td className="p-3 text-right tabular-nums">{aed(l.debit)}</td><td className="p-3 text-right tabular-nums">{aed(l.credit)}</td><td className="p-3 text-right tabular-nums">{aed(l.balance) || 'AED 0'}</td>
                      </tr>
                    ))}
                    {!statement.lines.length && <tr><td colSpan={5} className="p-6 text-center text-muted">Entries appear when commission is received.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )
        )}

        {tab === 'team' && supervisor && (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted"><th className="p-3">Agent</th><th className="p-3">Deals</th><th className="p-3">Listings</th><th className="p-3">Viewings</th><th className="p-3">NOCs</th><th className="p-3">Contacts</th></tr></thead>
              <tbody>
                {today.by_agent.map(a => (
                  <tr key={a.user_id} className="border-t border-[var(--bw-line,#dae7f0)] cursor-pointer hover:bg-[#f2f7fb]" onClick={() => setAgent(String(a.user_id))}>
                    <td className="p-3 font-semibold">{a.agent_name}</td><td className="p-3">{a.deal}</td><td className="p-3">{a.inventory}</td><td className="p-3">{a.viewing}</td><td className="p-3">{a.noc}</td><td className="p-3">{a.contact}</td>
                  </tr>
                ))}
                {!today.by_agent.length && <tr><td colSpan={6} className="p-6 text-center text-muted">No activity logged today yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(e)}
        onClose={() => setEditing(null)}
        width={640}
        title={e ? (e.id ? e.title : `New ${def?.label.toLowerCase() ?? 'entry'}`) : ''}
        footer={
          <div className="flex gap-2 w-full">
            {e?.id && <button className="btn red outline" onClick={() => void remove()}><Trash2 size={14} /> Delete</button>}
            <span className="flex-1" />
            <button className="btn outline" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        }
      >
        {e && def && (
          <div className="grid gap-5">
            <p className="text-sm text-muted m-0">{def.hint}</p>
            <div className="grid sm:grid-cols-2 gap-4">
              {e.kind !== 'contact' && <label className="sm:col-span-2"><span className="label">Title (optional)</span><input className="input" value={e.title ?? ''} onChange={set('title')} placeholder="Filled in for you if empty" /></label>}
              <label><span className="label">Status</span><select className="input" value={e.status ?? def.defaultStatus} onChange={set('status')}>{def.statuses.map(s => <option key={s}>{s}</option>)}</select></label>
              {e.kind === 'deal' && <label><span className="label">Pipeline stage</span><select className="input" value={e.stage || '03_lead'} onChange={set('stage')}>{(meta.line_stages?.[lineOf(e.purpose) ?? 'Secondary'] ?? meta.stages).map(s => <option key={s.code} value={s.code}>{s.step}. {s.label}</option>)}</select></label>}
              {e.kind === 'deal' && e.status === 'Lost' && <label><span className="label">Why not interested?</span><select className="input" value={e.lost_reason ?? ''} onChange={set('lost_reason')}><option value="">Choose…</option>{meta.lost_reasons.map(s => <option key={s}>{s}</option>)}</select></label>}
              {e.kind !== 'noc' && <label><span className="label">Business line</span><select className="input" value={e.purpose ?? ''} onChange={set('purpose')}><option value="">—</option>{meta.purposes.map(s => <option key={s}>{s}</option>)}</select></label>}
              {supervisor && !e.id && <label><span className="label">For agent</span><select className="input" value={(e as any).for_user_id ?? ''} onChange={ev => setEditing(p => (p ? { ...p, for_user_id: ev.target.value ? Number(ev.target.value) : undefined } as any : p))}><option value="">Me</option>{meta.agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
            </div>
            {(e.kind === 'contact' || e.kind === 'deal' || e.kind === 'viewing') && (
              <div className="grid sm:grid-cols-3 gap-4">
                <label><span className="label">Client name</span><input className="input" value={e.contact_name ?? ''} onChange={set('contact_name')} /></label>
                <label><span className="label">Phone</span><input className="input" value={e.contact_phone ?? ''} onChange={set('contact_phone')} /></label>
                <label><span className="label">Email</span><input className="input" type="email" value={e.contact_email ?? ''} onChange={set('contact_email')} /></label>
              </div>
            )}
            <div className="grid sm:grid-cols-3 gap-4">
              <label><span className="label">Community</span><input className="input" value={e.community ?? ''} onChange={set('community')} /></label>
              {e.kind !== 'contact' && <label><span className="label">Project / building</span><input className="input" value={e.project ?? ''} onChange={set('project')} /></label>}
              {e.kind !== 'contact' && <label><span className="label">Unit</span><input className="input" value={e.unit_ref ?? ''} onChange={set('unit_ref')} /></label>}
            </div>
            {(e.kind === 'inventory' || e.kind === 'deal') && (
              <div className="grid sm:grid-cols-3 gap-4">
                <label><span className="label">Property type</span><select className="input" value={e.property_type ?? ''} onChange={set('property_type')}><option value="">—</option>{meta.property_types.map(s => <option key={s}>{s}</option>)}</select></label>
                <label><span className="label">Bedrooms</span><input className="input" value={e.bedrooms ?? ''} onChange={set('bedrooms')} /></label>
                <label><span className="label">Size (sq ft)</span><input className="input" inputMode="numeric" value={e.size_sqft ?? ''} onChange={set('size_sqft')} /></label>
                <label><span className="label">Price (AED)</span><input className="input" inputMode="numeric" value={e.price_aed ?? ''} onChange={set('price_aed')} /></label>
                <label className="sm:col-span-2"><span className="label">Developer</span><input className="input" value={e.developer ?? ''} onChange={set('developer')} /></label>
              </div>
            )}
            {e.kind === 'deal' && (
              <div className="grid sm:grid-cols-3 gap-4">
                <label><span className="label">Commission (AED)</span><input className="input" inputMode="numeric" value={e.commission_aed ?? ''} onChange={set('commission_aed')} /></label>
                <label><span className="label">Commission from</span><select className="input" value={e.commission_from ?? ''} onChange={set('commission_from')}><option value="">—</option>{(meta.commission_from?.[lineOf(e.purpose) ?? 'Secondary'] ?? []).map(s => <option key={s}>{s}</option>)}</select></label>
                <label><span className="label">Commission status</span><select className="input" value={e.commission_status ?? ''} onChange={set('commission_status')}><option value="">—</option>{meta.commission_statuses.map(s => <option key={s}>{s}</option>)}</select></label>
                {xInput('commission_pct', 'Deal commission (% of price)', true)}
                {xInput('cashback_pct', 'Return to client (% of price)', true)}
                {xInput('advisor_pct', 'Advisor share (%)', true)}
                {(() => {
                  // Same split as /statement: advisor share of the net commission, SWK keeps the rest.
                  const net = Number(e.commission_aed) || 0
                  const adv = Math.round(net * (Number(e.extra?.advisor_pct) || 0)) / 100
                  const price = Number(e.price_aed) || 0
                  const back = price * (Number(e.extra?.cashback_pct) || 0) / 100
                  const gross = price * (Number(e.extra?.commission_pct) || 0) / 100
                  return (
                    <div className="sm:col-span-3 flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-soft px-3 py-2 text-sm tabular-nums">
                      {gross > 0 && <span>Gross {aed(gross)}</span>}
                      {back > 0 && <span>Return to client {aed(back)}</span>}
                      {gross > 0 && <span>Net {aed(gross - back)}</span>}
                      <span>Advisor <b>{aed(adv) || 'AED 0'}</b></span>
                      <span>SWK <b>{aed(net - adv) || 'AED 0'}</b></span>
                    </div>
                  )
                })()}
              </div>
            )}
            {e.kind === 'deal' && (
              <div className="grid sm:grid-cols-3 gap-4">
                {xInput('client_nationality', 'Client nationality')}
                {xSelect('client_id_type', 'Client ID', ['Emirates ID', 'Passport'])}
                {xInput('client_id_no', 'ID number')}
                {xInput('payment_plan', 'Payment plan')}
                {xInput('client_paid_pct', 'Client paid (%)', true)}
                {xYesNo('spa_signed', 'SPA signed')}
                {xInput('closed_amount', 'Closed amount (AED)', true)}
                {xInput('closed_at', 'Closed on', false, 'date')}
              </div>
            )}
            {e.kind === 'inventory' && (
              <div className="grid sm:grid-cols-3 gap-4">
                {xSelect('source_from', 'Direct from', ['Direct owner', 'Developer', 'Management', '3rd-party agent'])}
                {xs('source_from') === '3rd-party agent' && xInput('third_party_name', '3rd-party agency / agent')}
                {xInput('original_price', 'Original price (AED)', true)}
                {xInput('view', 'View')}
                {xSelect('washrooms', 'Washrooms', ['1', '2', '3', '4', '5+'])}
                {xYesNo('balcony', 'Balcony')}
                {xInput('building_age', 'Building age')}
                {xSelect('cheques', 'Cheques', ['1', '2', '4', '6', '12'])}
              </div>
            )}
            {e.kind === 'noc' && (
              <div className="grid sm:grid-cols-3 gap-4">
                <label><span className="label">NOC type</span><select className="input" value={e.noc_type ?? ''} onChange={set('noc_type')}><option value="">Choose…</option>{meta.noc_types.map(s => <option key={s}>{s}</option>)}</select></label>
                <label><span className="label">Reference</span><input className="input" value={e.noc_ref ?? ''} onChange={set('noc_ref')} /></label>
                <label><span className="label">Developer</span><input className="input" value={e.developer ?? ''} onChange={set('developer')} /></label>
              </div>
            )}
            {(e.kind === 'viewing' || e.kind === 'noc') && (
              <label className="max-w-xs"><span className="label">{e.kind === 'viewing' ? 'Viewing date & time (Dubai)' : 'Applied on (Dubai)'}</span><input className="input" type="datetime-local" value={toLocalInput(e.scheduled_at ?? null)} onChange={ev => setEditing(p => (p ? { ...p, scheduled_at: fromLocalInput(ev.target.value) } : p))} /></label>
            )}
            <label><span className="label">Context</span><textarea className="input min-h-[80px]" value={e.context ?? ''} onChange={set('context')} placeholder="What does the client need? Anything to remember?" /></label>
            {e.kind !== 'contact' && e.kind !== 'inventory' && <label><span className="label">Outcome / feedback</span><textarea className="input min-h-[60px]" value={e.outcome ?? ''} onChange={set('outcome')} /></label>}
            <div className="grid sm:grid-cols-2 gap-4">
              <label><span className="label">Next step</span><input className="input" value={e.next_step ?? ''} onChange={set('next_step')} /></label>
              <label><span className="label">Next step on (Dubai)</span><input className="input" type="datetime-local" value={toLocalInput(e.next_step_at ?? null)} onChange={ev => setEditing(p => (p ? { ...p, next_step_at: fromLocalInput(ev.target.value) } : p))} /></label>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
