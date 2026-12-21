import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpRight,
  BarChart3,
  Check,
  Download,
  Plus,
  Printer,
  Receipt,
  Search,
  Wallet,
  X,
} from 'lucide-react'
import { downloadAuthFile, get, post } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'
import { isOwnerSwkUser, isAdminSwkUser } from '@shared/swk-staff-access'
import { MetricTile, StatusPill } from './os/UiKit'
import { ActionButton, SectionCard, StatusBadge } from '../ui/kit'

const CATEGORIES = ['Travel', 'Fuel', 'Client entertainment', 'Meals', 'Communication', 'Office supplies', 'Accommodation', 'Marketing', 'Training', 'Other']
const STATUSES = ['Draft', 'Submitted', 'Approved', 'Rejected', 'Paid']
const LOAD = 500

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

type HubTab = 'my_sheet' | 'all_staff' | 'company_sheet' | 'petty_cash' | 'reports'
type DateRangePreset = 'ALL_TIME' | 'THIS_MONTH' | 'LAST_30D' | 'THIS_QUARTER' | 'THIS_YEAR'
type VatMode = 'EXEMPT' | 'INCLUSIVE_5_PCT' | 'ADD_5_PCT'

const money = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dubaiToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())
const monthKey = (d?: string) => (d || '').slice(0, 7)
const monthLabel = (k: string) => {
  const [y, m] = k.split('-').map(Number)
  return y && m ? new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : k
}

function statusTone(s?: string): 'emerald' | 'gold' | 'red' | 'slate' {
  if (s === 'Approved' || s === 'Paid') return 'emerald'
  if (s === 'Submitted') return 'gold'
  if (s === 'Rejected') return 'red'
  return 'slate'
}

/**
 * Expenses & Petty Cash Hub — 100% BETTERWAYOS HomeExpensePettyCashHub parity:
 * Supports compact Home mode and full dedicated `/expenses` mode with 5 tabs
 * (My Sheet, All Staff Approvals, Company Sheet, Petty Cash, All-Time Reports & Print),
 * UAE 5% VAT split calculator, live approval actions, CSV export & Print summary.
 */
export function HomeExpenseSheet({
  mode = 'compact',
  initialTab,
}: {
  mode?: 'compact' | 'full'
  initialTab?: HubTab
}) {
  const { me, can } = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const canView = can('finance', 'view')
  const canCreate = can('finance', 'create')
  const canApprove = isOwnerSwkUser(me) || isAdminSwkUser(me)
  const today = dubaiToday()
  const thisMonth = today.slice(0, 7)

  const [tab, setTab] = useState<HubTab>(initialTab || (mode === 'full' ? 'my_sheet' : 'company_sheet'))
  const [range, setRange] = useState<DateRangePreset>('ALL_TIME')
  const [month, setMonth] = useState('all')
  const [category, setCategory] = useState('all')
  const [status, setStatus] = useState('all')
  const [term, setTerm] = useState('')
  const [vatMode, setVatMode] = useState<VatMode>('INCLUSIVE_5_PCT')
  const [form, setForm] = useState({ category: 'Fuel', amount: '', description: '', expense_date: today })

  const q = useQuery({
    queryKey: ['home-expense-sheet'],
    queryFn: () => get<{ rows: Expense[]; total: number }>('/api/e/expenses', { pageSize: LOAD, sort: 'expense_date', dir: 'desc' }),
    enabled: canView,
    staleTime: 60_000,
  })
  const empQ = useQuery({
    queryKey: ['my-employee-record', me?.id],
    queryFn: () => get<{ rows: { id: number; name?: string }[] }>('/api/e/employees', { pageSize: 1, filters: JSON.stringify([{ field: 'user_id', op: 'eq', value: me?.id }]) }),
    enabled: canCreate && Boolean(me?.id),
    retry: false,
  })
  const myEmployeeId = empQ.data?.rows?.[0]?.id

  const computedAmounts = useMemo(() => {
    const raw = Number(form.amount) || 0
    if (raw <= 0) return { net: 0, vat: 0, total: 0 }
    if (vatMode === 'INCLUSIVE_5_PCT') {
      const net = +(raw / 1.05).toFixed(2)
      const vat = +(raw - net).toFixed(2)
      return { net, vat, total: raw }
    }
    if (vatMode === 'ADD_5_PCT') {
      const vat = +(raw * 0.05).toFixed(2)
      return { net: raw, vat, total: +(raw + vat).toFixed(2) }
    }
    return { net: raw, vat: 0, total: raw }
  }, [form.amount, vatMode])

  const add = useMutation({
    mutationFn: () =>
      post('/api/e/expenses', {
        ...form,
        amount: computedAmounts.total,
        vat_amount: computedAmounts.vat,
        employee_id: myEmployeeId,
      }),
    onSuccess: () => {
      toast.ok('Expense saved with UAE 5% VAT calculation')
      setForm(f => ({ ...f, amount: '', description: '' }))
      void qc.invalidateQueries({ queryKey: ['home-expense-sheet'] })
    },
    onError: (e: any) => toast.error(e?.message || 'Could not add expense'),
  })

  const act = useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'submit' | 'approve' | 'reject' | 'pay' }) =>
      post(`/api/finance/expenses/${id}/${action}`, {}),
    onSuccess: (_, vars) => {
      toast.ok(`Expense ${vars.action} completed`)
      void qc.invalidateQueries({ queryKey: ['home-expense-sheet'] })
    },
    onError: (e: any) => toast.error(e?.message || 'Action failed'),
  })

  const rows = q.data?.rows ?? []
  const months = useMemo(() => [...new Set(rows.map(r => monthKey(r.expense_date)).filter(Boolean))].sort().reverse(), [rows])

  const scopedRows = useMemo(() => {
    let base = rows
    if (tab === 'my_sheet' && myEmployeeId) base = rows.filter(r => Number(r.employee_id) === Number(myEmployeeId))
    else if (tab === 'petty_cash') base = rows.filter(r => ['Fuel', 'Office supplies', 'Meals', 'Travel', 'Communication'].includes(r.category || ''))

    if (range !== 'ALL_TIME') {
      const now = new Date(`${today}T00:00:00Z`)
      base = base.filter(r => {
        const d = r.expense_date || ''
        if (!d) return false
        if (range === 'THIS_MONTH') return d.slice(0, 7) === thisMonth
        if (range === 'THIS_YEAR') return d.slice(0, 4) === today.slice(0, 4)
        if (range === 'LAST_30D') {
          const dt = new Date(`${d.slice(0, 10)}T00:00:00Z`)
          return (now.getTime() - dt.getTime()) / 86400000 <= 30
        }
        if (range === 'THIS_QUARTER') {
          const curQ = Math.floor(Number(today.slice(5, 7)) - 1) / 3
          const rowQ = Math.floor(Number(d.slice(5, 7)) - 1) / 3
          return d.slice(0, 4) === today.slice(0, 4) && Math.floor(curQ) === Math.floor(rowQ)
        }
        return true
      })
    }
    return base
  }, [rows, tab, myEmployeeId, range, today, thisMonth])

  const shown = useMemo(() => {
    const t = term.trim().toLowerCase()
    return scopedRows.filter(r =>
      (month === 'all' || monthKey(r.expense_date) === month) &&
      (category === 'all' || r.category === category) &&
      (status === 'all' || r.status === status) &&
      (!t || `${r.expense_no ?? ''} ${r.description ?? ''} ${r._labels?.employee_id ?? ''} ${r.category ?? ''}`.toLowerCase().includes(t)),
    )
  }, [scopedRows, month, category, status, term])

  const sum = (list: Expense[]) => list.reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const sumVat = (list: Expense[]) => list.reduce((s, r) => s + (Number(r.vat_amount) || 0), 0)
  const live = rows.filter(r => r.status !== 'Rejected')
  const monthTotal = sum(live.filter(r => monthKey(r.expense_date) === thisMonth))
  const waiting = rows.filter(r => r.status === 'Submitted')
  const toPay = live.filter(r => r.status === 'Approved')
  const totalVat = sumVat(shown.filter(r => r.status !== 'Rejected'))
  const byCategory = group(shown.filter(r => r.status !== 'Rejected'), r => r.category || 'Other')
  const byStaff = group(shown.filter(r => r.status !== 'Rejected'), r => r._labels?.employee_id || `Staff #${r.employee_id ?? ''}`)
  const byMonth = group(live, r => monthKey(r.expense_date)).sort((a, b) => b.key.localeCompare(a.key)).slice(0, 6).reverse()
  const maxMonth = Math.max(1, ...byMonth.map(m => m.total))
  const maxCat = Math.max(1, ...byCategory.map(c => c.total))

  if (!canView) return null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!(Number(form.amount) > 0)) return toast.error('Enter an amount')
    add.mutate()
  }

  const tabs: { id: HubTab; label: string; badge?: number }[] = [
    { id: 'my_sheet', label: 'My Sheet' },
    ...(canApprove ? [{ id: 'all_staff' as HubTab, label: 'All Staff Approvals', badge: waiting.length }] : []),
    { id: 'company_sheet', label: 'Company Sheet' },
    { id: 'petty_cash', label: 'Petty Cash' },
    { id: 'reports', label: 'All-Time Reports' },
  ]

  if (mode === 'compact') {
    const recent = rows.slice(0, 5)
    return (
      <div id="home-expense-sheet" data-bw-guide="home-expense-hub">
        <SectionCard
          title="Quick Expense & Petty Cash Entry"
          subtitle="Viewing fuel, courier, client hospitality & petty cash — synced live with /expenses"
          actions={
            <Link to="/expenses" className="text-xs font-semibold text-[#144272] dark:text-[#72bfe8] hover:underline no-underline">
              Open 5-Tab Cashbook →
            </Link>
          }
        >
          {canCreate && (
            <form onSubmit={submit} className="space-y-2 mb-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="Description (e.g., Viewing Taxi / Courier)…"
                  className="sm:col-span-6 h-9 px-3 rounded-xl bg-[var(--bwos-surface-2,var(--soft))] border border-[var(--bwos-border,var(--line))] text-[var(--ink)] outline-none focus:border-[#2a6db0]"
                />
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={form.amount}
                  onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                  placeholder="Amount AED"
                  className="sm:col-span-3 h-9 px-3 rounded-xl font-mono bg-[var(--bwos-surface-2,var(--soft))] border border-[var(--bwos-border,var(--line))] text-[var(--ink)] outline-none focus:border-[#2a6db0]"
                />
                <div className="sm:col-span-3">
                  <ActionButton
                    type="submit"
                    variant="secondary"
                    size="sm"
                    loading={add.isPending}
                    className="w-full h-9"
                    icon={<Wallet className="w-3.5 h-3.5" />}
                  >
                    Log
                  </ActionButton>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={form.category}
                  onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                  className="h-8 px-2.5 rounded-lg bg-[var(--bwos-surface-2,var(--soft))] border border-[var(--bwos-border,var(--line))] text-[var(--ink)]"
                >
                  {CATEGORIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer text-[var(--ink)]">
                  <input
                    type="checkbox"
                    checked={vatMode !== 'EXEMPT'}
                    onChange={e => setVatMode(e.target.checked ? 'INCLUSIVE_5_PCT' : 'EXEMPT')}
                    className="accent-[#144272]"
                  />
                  <span>5% VAT</span>
                </label>
                {waiting.length > 0 && (
                  <span className="ml-auto text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    {waiting.length} pending
                  </span>
                )}
              </div>
            </form>
          )}
          <div className="space-y-1.5">
            {recent.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--bwos-border,var(--line))] py-5 text-center text-xs text-[var(--bwos-muted,var(--muted))]">
                No recent expenses logged yet.
              </div>
            ) : (
              recent.map(x => (
                <div
                  key={x.id}
                  className="flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-xl bg-[var(--bwos-surface-2,var(--soft))] border border-[var(--bwos-border,var(--line))]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[var(--ink)]">{x.description || x.category || 'Expense'}</div>
                    <div className="text-[10.5px] text-[var(--bwos-muted,var(--muted))] truncate">
                      {x.category || 'Expense'} · {x.expense_date || today}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-semibold text-[#144272] dark:text-[#72bfe8]">
                      {money(x.amount ?? 0)}
                    </span>
                    {x.status && (
                      <StatusBadge
                        status={x.status === 'Paid' || x.status === 'Approved' ? 'ACTIVE' : x.status === 'Rejected' ? 'REJECTED' : 'WARN'}
                        label={x.status}
                      />
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </SectionCard>
      </div>
    )
  }

  return (
    <section id="home-expense-sheet" data-bw-guide="home-expense-hub" aria-label="Expense sheet & Petty Cash Hub" className="bwos-card rounded-2xl overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--bw-line)] bg-[linear-gradient(150deg,var(--bw-card),var(--bw-primary-tint))] px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-[13px] bg-[linear-gradient(135deg,#061428,#144272)] text-[#b8d8f4] border border-[#5e9ed2]/45 shadow-sm">
            <Receipt size={18} />
          </span>
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
              Expenses · Petty Cash · UAE 5% VAT
            </div>
            <h2 className="m-0 font-display text-[17px] font-bold text-[var(--bw-ink)]">
              Expense Sheet, Petty Cash &amp; All-Time Reports
            </h2>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            className="bw-btn bw-btn-outline !min-h-[32px] !px-3 !text-xs"
            onClick={() => downloadAuthFile('/api/e/expenses/export.csv', 'swk-expense-sheet.csv').catch(e => toast.error(e?.message || 'Export failed'))}
          >
            <Download size={13} /> Excel / CSV
          </button>
          <button
            type="button"
            className="bw-btn bw-btn-outline !min-h-[32px] !px-3 !text-xs"
            onClick={() => window.print()}
          >
            <Printer size={13} /> Print Report
          </button>
        </div>
      </header>

      {/* Role-Isolated Tabs matching BETTERWAYOS */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bw-line)] bg-[var(--bw-soft)]/60 px-5 py-2.5 no-print">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Expense views">
          {tabs.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`bw-subpage-tab ${tab === t.id ? 'active' : ''}`}
            >
              <span>{t.label}</span>
              {t.badge ? (
                <span className="rounded-full bg-[#dc2626] px-1.5 py-0.2 text-[10px] font-extrabold text-white">{t.badge}</span>
              ) : null}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {([
            ['ALL_TIME', 'All Time'],
            ['THIS_MONTH', 'This Month'],
            ['LAST_30D', '30d'],
            ['THIS_QUARTER', 'Quarter'],
            ['THIS_YEAR', 'Year'],
          ] as const).map(([rk, rl]) => (
            <button
              key={rk}
              type="button"
              onClick={() => setRange(rk)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold border cursor-pointer transition ${
                range === rk
                  ? 'border-[#061428] bg-[#061428] text-[#b8d8f4]'
                  : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)]'
              }`}
            >
              {rl}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-5 p-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricTile label="This Month Spend" value={money(monthTotal)} hint="Dubai GST current month" tone="navy" />
          <MetricTile
            label={tab === 'reports' ? 'Filtered Report Total' : 'All Active Entries'}
            value={money(sum(shown.filter(r => r.status !== 'Rejected')))}
            hint={`Input VAT: ${money(totalVat)}`}
            tone="sapphire"
          />
          <MetricTile
            label="Waiting Approval"
            value={String(waiting.length)}
            hint={money(sum(waiting))}
            tone={waiting.length > 0 ? 'gold' : 'default'}
          />
          <MetricTile
            label="Approved · To Pay"
            value={String(toPay.length)}
            hint={money(sum(toPay))}
            tone="default"
          />
        </div>

        {/* Inline Quick Expense Entry with UAE 5% VAT Calculator */}
        {canCreate && tab !== 'reports' && (
          myEmployeeId ? (
            <form onSubmit={submit} className="rounded-2xl border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)]/45 p-4 space-y-3 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-[0.1em] text-[var(--bw-primary-ink)] flex items-center gap-1.5">
                  <Wallet size={13} /> Log Expense / Petty Cash Voucher
                </span>
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  <span className="font-semibold text-[var(--bw-muted)] mr-1">UAE 5% VAT:</span>
                  {([
                    ['INCLUSIVE_5_PCT', 'Incl. 5% VAT'],
                    ['ADD_5_PCT', '+5% VAT'],
                    ['EXEMPT', '0% Exempt'],
                  ] as const).map(([vk, vl]) => (
                    <button
                      key={vk}
                      type="button"
                      onClick={() => setVatMode(vk)}
                      className={`rounded-full px-2.5 py-0.5 font-bold border cursor-pointer ${
                        vatMode === vk ? 'bg-[#144272] text-white border-[#144272]' : 'bg-[var(--bw-card)] text-[var(--bw-body)] border-[var(--bw-line)]'
                      }`}
                    >
                      {vl}
                    </button>
                  ))}
                  {computedAmounts.total > 0 && (
                    <span className="ml-2 font-mono-num font-bold text-[var(--bw-primary-ink)]">
                      Net {money(computedAmounts.net)} · VAT {money(computedAmounts.vat)} · Total {money(computedAmounts.total)}
                    </span>
                  )}
                </div>
              </div>
              <div className="grid items-end gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
                <Field label="Date" className="lg:col-span-2">
                  <input type="date" className="input h-10" value={form.expense_date} onChange={e => setForm(f => ({ ...f, expense_date: e.target.value }))} required />
                </Field>
                <Field label="Category" className="lg:col-span-2">
                  <select className="select h-10" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                    {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="Amount (AED)" className="lg:col-span-2">
                  <input type="number" min="0" step="0.01" inputMode="decimal" className="input h-10 tabular-nums" placeholder="0.00" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} required />
                </Field>
                <Field label="What for / Receipt Ref" className="lg:col-span-4">
                  <input className="input h-10" placeholder="e.g. Fuel for Palm viewing, Salik, client coffee, receipt #" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
                </Field>
                <button type="submit" disabled={add.isPending} className="bw-btn bw-btn-primary h-10 lg:col-span-2">
                  <Plus size={14} /> Add expense
                </button>
              </div>
            </form>
          ) : empQ.isFetched && (
            <p className="m-0 text-[13px] text-[var(--bw-muted)]">
              Your login is not linked to an employee record — add expenses from the{' '}
              <Link to="/e/expenses?new=1" className="text-[var(--bw-primary)] font-semibold underline">full ledger</Link>.
            </p>
          )
        )}

        {/* Visual Analytics Breakdowns */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Breakdown title="Last 6 months" icon={<BarChart3 size={14} className="text-[var(--bw-primary)]" />}>
            {byMonth.length === 0 ? <Muted /> : byMonth.map(m => (
              <Bar key={m.key} label={monthLabel(m.key)} value={m.total} max={maxMonth} onClick={() => setMonth(month === m.key ? 'all' : m.key)} active={month === m.key} />
            ))}
          </Breakdown>
          <Breakdown title="By category">
            {byCategory.length === 0 ? <Muted /> : byCategory.slice(0, 7).map(c => (
              <Bar key={c.key} label={c.key} value={c.total} max={maxCat} onClick={() => setCategory(category === c.key ? 'all' : c.key)} active={category === c.key} />
            ))}
          </Breakdown>
          <Breakdown title="By SWK staff">
            {byStaff.length === 0 ? <Muted /> : byStaff.slice(0, 7).map(s => (
              <div key={s.key} className="flex items-center justify-between gap-2 py-1 text-[12.5px]">
                <span className="truncate text-[var(--bw-body)]">{s.key}</span>
                <span className="font-mono-num font-bold text-[var(--bw-ink)]">{money(s.total)}</span>
              </div>
            ))}
          </Breakdown>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 no-print">
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
            <input className="input h-10 pl-9 text-[13px]" placeholder="Search claim #, staff, description…" value={term} onChange={e => setTerm(e.target.value)} />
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

        {/* Ledger Table */}
        <div className="overflow-x-auto rounded-[16px] border border-[var(--bw-line)]">
          <table className="w-full text-[13px]">
            <thead className="bg-[var(--bw-soft)] text-left text-[11px] uppercase tracking-wider text-[var(--bw-muted)]">
              <tr>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Claim</th>
                <th className="p-2.5">Staff</th>
                <th className="p-2.5">Category</th>
                <th className="p-2.5">What for</th>
                <th className="p-2.5 text-right">VAT</th>
                <th className="p-2.5 text-right">Amount</th>
                <th className="p-2.5">Status</th>
                {canApprove && <th className="p-2.5 text-right no-print">Action</th>}
              </tr>
            </thead>
            <tbody>
              {q.isLoading && <tr><td colSpan={canApprove ? 9 : 8} className="p-5 text-center text-[var(--bw-muted)]">Loading expenses…</td></tr>}
              {!q.isLoading && shown.length === 0 && <tr><td colSpan={canApprove ? 9 : 8} className="p-5 text-center text-[var(--bw-muted)]">No expenses match this filter.</td></tr>}
              {shown.slice(0, 100).map(r => (
                <tr
                  key={r.id}
                  className={`border-t border-[var(--bw-line)] ${
                    r.status === 'Rejected' ? 'bw-row-alert-red' : r.status === 'Approved' || r.status === 'Paid' ? 'bw-row-ongoing' : r.status === 'Submitted' ? 'bw-row-followup' : ''
                  }`}
                >
                  <td className="whitespace-nowrap p-2.5 font-mono-num text-[12px] text-[var(--bw-body)]">{r.expense_date}</td>
                  <td className="p-2.5">
                    <Link to={`/e/expenses/${r.id}`} className="font-mono text-[12px] font-bold text-[var(--bw-primary)] no-underline hover:underline">
                      {r.expense_no || `#${r.id}`}
                    </Link>
                  </td>
                  <td className="p-2.5 font-medium text-[var(--bw-ink)]">{r._labels?.employee_id || '—'}</td>
                  <td className="p-2.5 text-[var(--bw-body)]">{r.category}</td>
                  <td className="max-w-[260px] truncate p-2.5 text-[var(--bw-body)]">{r.description || '—'}</td>
                  <td className="p-2.5 text-right font-mono-num text-[var(--bw-muted)]">{r.vat_amount ? money(r.vat_amount) : '—'}</td>
                  <td className="p-2.5 text-right font-mono-num font-bold text-[var(--bw-ink)]">{money(Number(r.amount))}</td>
                  <td className="p-2.5"><StatusPill label={r.status || 'Draft'} tone={statusTone(r.status)} /></td>
                  {canApprove && (
                    <td className="p-2.5 text-right whitespace-nowrap no-print">
                      {r.status === 'Submitted' && (
                        <div className="inline-flex gap-1">
                          <button type="button" onClick={() => act.mutate({ id: r.id, action: 'approve' })} className="rounded-full bg-[#059669] px-2.5 py-1 text-[11px] font-bold text-white border-0 cursor-pointer inline-flex items-center gap-1">
                            <Check size={11} /> Approve
                          </button>
                          <button type="button" onClick={() => act.mutate({ id: r.id, action: 'reject' })} className="rounded-full bg-[#dc2626] px-2.5 py-1 text-[11px] font-bold text-white border-0 cursor-pointer inline-flex items-center gap-1">
                            <X size={11} /> Reject
                          </button>
                        </div>
                      )}
                      {r.status === 'Approved' && (
                        <button type="button" onClick={() => act.mutate({ id: r.id, action: 'pay' })} className="rounded-full border border-[#5e9ed2] bg-[#eef5fc] px-2.5 py-1 text-[11px] font-bold text-[#144272] cursor-pointer">
                          Mark Paid
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            {shown.length > 0 && (
              <tfoot className="border-t border-[var(--bw-line)] bg-[var(--bw-soft)] text-[13px]">
                <tr>
                  <td colSpan={5} className="p-2.5 font-bold text-[var(--bw-ink)]">
                    {shown.length} {shown.length === 1 ? 'entry' : 'entries'}
                  </td>
                  <td className="p-2.5 text-right font-mono-num font-semibold text-[var(--bw-muted)]">{money(sumVat(shown))}</td>
                  <td className="p-2.5 text-right font-mono-num font-extrabold text-[var(--bw-ink)]">{money(sum(shown))}</td>
                  <td colSpan={canApprove ? 2 : 1} />
                </tr>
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

function Field({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  return <label className={`space-y-1 ${className}`}><span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--bw-muted)]">{label}</span>{children}</label>
}

function Breakdown({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-[16px] border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 p-3.5">
      <h3 className="m-0 mb-2.5 font-display text-[13px] font-bold text-[var(--bw-ink)] flex items-center gap-1.5">{icon}{title}</h3>
      {children}
    </div>
  )
}

function Bar({ label, value, max, onClick, active }: { label: string; value: number; max: number; onClick: () => void; active: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`block w-full cursor-pointer rounded-[10px] border-0 px-2 py-1 text-left transition ${
        active ? 'bg-[var(--bw-gold-tint)]' : 'bg-transparent hover:bg-[var(--bw-card)]'
      }`}
    >
      <div className="flex justify-between gap-2 text-[12px]">
        <span className="truncate text-[var(--bw-body)]">{label}</span>
        <span className="font-mono-num font-bold text-[var(--bw-ink)]">{money(value)}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-[var(--bw-line)]/60">
        <div className="h-1.5 rounded-full bg-[linear-gradient(90deg,#144272,#5e9ed2)]" style={{ width: `${Math.max(3, (value / max) * 100)}%` }} />
      </div>
    </button>
  )
}

const Muted = () => <p className="m-0 text-[12px] text-[var(--bw-muted)]">No expenses logged yet.</p>
