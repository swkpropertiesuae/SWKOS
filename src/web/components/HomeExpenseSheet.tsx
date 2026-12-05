import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Download, Plus, Receipt, Search } from 'lucide-react'
import { downloadAuthFile, get, post } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'

/** Same list as the `expenses` entity (src/shared/entities/finance.ts). */
const CATEGORIES = ['Travel', 'Fuel', 'Client entertainment', 'Meals', 'Communication', 'Office supplies', 'Accommodation', 'Marketing', 'Training', 'Other']
const STATUSES = ['Draft', 'Submitted', 'Approved', 'Rejected', 'Paid']
const LOAD = 200

type Expense = {
  id: number
  expense_no?: string
  employee_id?: number
  expense_date?: string
  category?: string
  description?: string
  amount?: number
  vat_amount?: number
  status?: string
  _labels?: Record<string, string>
}

const money = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const monthKey = (d?: string) => (d || '').slice(0, 7)
const monthLabel = (k: string) => {
  const [y, m] = k.split('-').map(Number)
  return y && m ? new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : k
}
const STATUS_CLS: Record<string, string> = {
  Draft: 'bg-soft text-body',
  Submitted: 'bg-champagne text-champ',
  Approved: 'bg-mint text-emerald',
  Paid: 'bg-mint text-emerald',
  Rejected: 'bg-blush text-signal',
}

/** Detailed company expense sheet shown at the bottom of Home (same idea as the BETTERWAYOS Home expense hub). */
export function HomeExpenseSheet() {
  const { me, can } = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const canView = can('finance', 'view')
  const canCreate = can('finance', 'create')
  const thisMonth = new Date().toISOString().slice(0, 7)

  const [month, setMonth] = useState('all')
  const [category, setCategory] = useState('all')
  const [status, setStatus] = useState('all')
  const [term, setTerm] = useState('')
  const [form, setForm] = useState({ category: 'Fuel', amount: '', description: '', expense_date: new Date().toISOString().slice(0, 10) })

  const q = useQuery({
    queryKey: ['home-expense-sheet'],
    queryFn: () => get<{ rows: Expense[]; total: number }>('/api/e/expenses', { pageSize: LOAD, sort: 'expense_date', dir: 'desc' }),
    enabled: canView,
    staleTime: 60_000,
  })
  const empQ = useQuery({
    queryKey: ['my-employee-record', me?.id],
    queryFn: () => get<{ rows: { id: number }[] }>('/api/e/employees', { pageSize: 1, filters: JSON.stringify([{ field: 'user_id', op: 'eq', value: me?.id }]) }),
    enabled: canCreate && Boolean(me?.id),
    retry: false,
  })
  const myEmployeeId = empQ.data?.rows?.[0]?.id

  const add = useMutation({
    mutationFn: () => post('/api/e/expenses', { ...form, amount: Number(form.amount), employee_id: myEmployeeId }),
    onSuccess: () => {
      toast.ok('Expense added as Draft')
      setForm(f => ({ ...f, amount: '', description: '' }))
      void qc.invalidateQueries({ queryKey: ['home-expense-sheet'] })
    },
    onError: (e: any) => toast.error(e?.message || 'Could not add expense'),
  })

  const rows = q.data?.rows ?? []
  const months = useMemo(() => [...new Set(rows.map(r => monthKey(r.expense_date)).filter(Boolean))].sort().reverse(), [rows])
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase()
    return rows.filter(r =>
      (month === 'all' || monthKey(r.expense_date) === month) &&
      (category === 'all' || r.category === category) &&
      (status === 'all' || r.status === status) &&
      (!t || `${r.expense_no ?? ''} ${r.description ?? ''} ${r._labels?.employee_id ?? ''} ${r.category ?? ''}`.toLowerCase().includes(t)),
    )
  }, [rows, month, category, status, term])

  const sum = (list: Expense[]) => list.reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const live = rows.filter(r => r.status !== 'Rejected')
  const monthTotal = sum(live.filter(r => monthKey(r.expense_date) === thisMonth))
  const waiting = rows.filter(r => r.status === 'Submitted')
  const toPay = live.filter(r => r.status === 'Approved')
  const byCategory = group(shown.filter(r => r.status !== 'Rejected'), r => r.category || 'Other')
  const byStaff = group(shown.filter(r => r.status !== 'Rejected'), r => r._labels?.employee_id || `Employee ${r.employee_id ?? ''}`)
  const byMonth = group(live, r => monthKey(r.expense_date)).sort((a, b) => b.key.localeCompare(a.key)).slice(0, 6).reverse()
  const maxMonth = Math.max(1, ...byMonth.map(m => m.total))
  const maxCat = Math.max(1, ...byCategory.map(c => c.total))

  if (!canView) return null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!(Number(form.amount) > 0)) return toast.error('Enter an amount')
    add.mutate()
  }

  return (
    <section id="home-expense-sheet" aria-label="Expense sheet" className="overflow-hidden rounded-[14px] border border-line bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-soft px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-[10px] bg-obsidian text-white"><Receipt size={18} /></span>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-champ">Expense sheet</div>
            <h2 className="m-0 text-[17px] font-semibold text-ink">Company expenses, month by month</h2>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn outline sm" onClick={() => downloadAuthFile('/api/e/expenses/export.csv', 'expense-sheet.csv').catch(e => toast.error(e?.message || 'Export failed'))}>
            <Download size={14} /> Excel / CSV
          </button>
          <Link to="/e/expenses" className="btn sm">Open full sheet <ArrowUpRight size={14} /></Link>
        </div>
      </header>

      <div className="space-y-5 p-5">
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Stat label="This month" value={money(monthTotal)} />
          <Stat label={rows.length >= LOAD ? `Latest ${rows.length} entries` : 'All entries'} value={money(sum(live))} hint={q.data && q.data.total > rows.length ? `${q.data.total} in total` : undefined} />
          <Stat label="Waiting for approval" value={String(waiting.length)} hint={money(sum(waiting))} warn={waiting.length > 0} />
          <Stat label="Approved, not paid" value={String(toPay.length)} hint={money(sum(toPay))} />
        </div>

        {canCreate && (
          myEmployeeId ? (
            <form onSubmit={submit} className="grid items-end gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
              <Field label="Date" className="lg:col-span-2"><input type="date" className="input h-10" value={form.expense_date} onChange={e => setForm(f => ({ ...f, expense_date: e.target.value }))} required /></Field>
              <Field label="Category" className="lg:col-span-2">
                <select className="select h-10" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
              </Field>
              <Field label="Amount (AED)" className="lg:col-span-2"><input type="number" min="0" step="0.01" inputMode="decimal" className="input h-10 tabular-nums" placeholder="0.00" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} required /></Field>
              <Field label="What for" className="lg:col-span-4"><input className="input h-10" placeholder="e.g. Fuel for JVC viewing, receipt #" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} /></Field>
              <button type="submit" disabled={add.isPending} className="btn h-10 lg:col-span-2"><Plus size={14} /> Add expense</button>
            </form>
          ) : empQ.isFetched && (
            <p className="m-0 text-[13px] text-muted">Your login is not linked to a staff record, so add expenses from the <Link to="/e/expenses?new=1" className="text-ink underline">full sheet</Link>.</p>
          )
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          <Breakdown title="Last 6 months">
            {byMonth.length === 0 ? <Muted /> : byMonth.map(m => <Bar key={m.key} label={monthLabel(m.key)} value={m.total} max={maxMonth} onClick={() => setMonth(month === m.key ? 'all' : m.key)} active={month === m.key} />)}
          </Breakdown>
          <Breakdown title="By category">
            {byCategory.length === 0 ? <Muted /> : byCategory.slice(0, 7).map(c => <Bar key={c.key} label={c.key} value={c.total} max={maxCat} onClick={() => setCategory(category === c.key ? 'all' : c.key)} active={category === c.key} />)}
          </Breakdown>
          <Breakdown title="By staff">
            {byStaff.length === 0 ? <Muted /> : byStaff.slice(0, 7).map(s => (
              <div key={s.key} className="flex items-center justify-between gap-2 py-1 text-[13px]"><span className="truncate text-body">{s.key}</span><span className="tabular-nums font-medium text-ink">{money(s.total)}</span></div>
            ))}
          </Breakdown>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input h-10 pl-9 text-[13px]" placeholder="Search claim, staff, note…" value={term} onChange={e => setTerm(e.target.value)} />
          </div>
          <select aria-label="Month" className="select h-10 w-auto text-[13px]" value={month} onChange={e => setMonth(e.target.value)}>
            <option value="all">All months</option>{months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <select aria-label="Category" className="select h-10 w-auto text-[13px]" value={category} onChange={e => setCategory(e.target.value)}>
            <option value="all">All categories</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}
          </select>
          <select aria-label="Status" className="select h-10 w-auto text-[13px]" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="all">All statuses</option>{STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto rounded-[12px] border border-line">
          <table className="w-full text-[13px]">
            <thead className="bg-soft text-left text-[12px] text-muted">
              <tr><th className="p-2.5">Date</th><th className="p-2.5">Claim</th><th className="p-2.5">Staff</th><th className="p-2.5">Category</th><th className="p-2.5">What for</th><th className="p-2.5 text-right">VAT</th><th className="p-2.5 text-right">Amount</th><th className="p-2.5">Status</th></tr>
            </thead>
            <tbody>
              {q.isLoading && <tr><td colSpan={8} className="p-5 text-center text-muted">Loading…</td></tr>}
              {!q.isLoading && shown.length === 0 && <tr><td colSpan={8} className="p-5 text-center text-muted">No expenses match.</td></tr>}
              {shown.slice(0, 50).map(r => (
                <tr key={r.id} className="border-t border-line hover:bg-soft">
                  <td className="whitespace-nowrap p-2.5 text-body">{r.expense_date}</td>
                  <td className="p-2.5"><Link to={`/e/expenses/${r.id}`} className="font-mono text-[12px] text-ink no-underline hover:underline">{r.expense_no || `#${r.id}`}</Link></td>
                  <td className="p-2.5 text-body">{r._labels?.employee_id || '—'}</td>
                  <td className="p-2.5 text-body">{r.category}</td>
                  <td className="max-w-[280px] truncate p-2.5 text-body">{r.description || '—'}</td>
                  <td className="p-2.5 text-right tabular-nums text-muted">{r.vat_amount ? money(r.vat_amount) : '—'}</td>
                  <td className="p-2.5 text-right font-medium tabular-nums text-ink">{money(Number(r.amount))}</td>
                  <td className="p-2.5"><span className={`rounded-[6px] px-2 py-0.5 text-[11.5px] font-medium ${STATUS_CLS[r.status || ''] ?? 'bg-soft text-body'}`}>{r.status}</span></td>
                </tr>
              ))}
            </tbody>
            {shown.length > 0 && (
              <tfoot className="border-t border-line bg-soft text-[13px]">
                <tr><td colSpan={6} className="p-2.5 font-medium text-ink">{shown.length} {shown.length === 1 ? "entry" : "entries"}{shown.length > 50 ? ' (first 50 shown)' : ''}</td><td className="p-2.5 text-right font-semibold tabular-nums text-ink">{money(sum(shown))}</td><td /></tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </section>
  )
}

function group(list: Expense[], key: (r: Expense) => string) {
  const m = new Map<string, number>()
  for (const r of list) m.set(key(r), (m.get(key(r)) ?? 0) + (Number(r.amount) || 0))
  return [...m].map(([k, total]) => ({ key: k, total })).sort((a, b) => b.total - a.total)
}

function Stat({ label, value, hint, warn }: { label: string; value: string; hint?: string; warn?: boolean }) {
  return (
    <div className="rounded-[12px] border border-line p-3">
      <div className="text-[11.5px] text-muted">{label}</div>
      <div className={`mt-0.5 text-[18px] font-semibold tabular-nums ${warn ? 'text-champ' : 'text-ink'}`}>{value}</div>
      {hint && <div className="text-[11.5px] tabular-nums text-muted">{hint}</div>}
    </div>
  )
}

function Field({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  return <label className={`space-y-1 ${className}`}><span className="block text-[11.5px] font-medium text-muted">{label}</span>{children}</label>
}

function Breakdown({ title, children }: { title: string; children: ReactNode }) {
  return <div className="rounded-[12px] border border-line p-3.5"><h3 className="m-0 mb-2 text-[13px] font-semibold text-ink">{title}</h3>{children}</div>
}

function Bar({ label, value, max, onClick, active }: { label: string; value: number; max: number; onClick: () => void; active: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={`block w-full cursor-pointer rounded-[8px] border-0 px-1.5 py-1 text-left ${active ? 'bg-champagne' : 'bg-transparent hover:bg-soft'}`}>
      <div className="flex justify-between gap-2 text-[12.5px]"><span className="truncate text-body">{label}</span><span className="tabular-nums text-ink">{money(value)}</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-soft"><div className="h-1.5 rounded-full bg-champ" style={{ width: `${Math.max(2, (value / max) * 100)}%` }} /></div>
    </button>
  )
}

const Muted = () => <p className="m-0 text-[12.5px] text-muted">No expenses yet.</p>
