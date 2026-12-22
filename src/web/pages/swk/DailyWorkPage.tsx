import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, Check, Minus, Plus, SquareCheckBig, Trash2 } from 'lucide-react'
import { del, get, post } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Card, EmptyState, ModuleHeader, Pill, Segmented } from '../../swk/ui'

export interface WorkItem { id: string; time: string; category: string; clientOrProject: string; phone: string; outcome: string; details: string; qty: number; done?: boolean; status?: string; reason?: string }
interface DayWork { date: string; canEdit: boolean; submitted: boolean; own: boolean; name: string; entries: WorkItem[]; counts: Record<string, number>; plan: WorkItem[]; planDone: number }
interface DayPlan { date: string; canEdit: boolean; submitted: boolean; items: WorkItem[]; name: string; own: boolean }
type Target = 'work' | 'plan'

/** Types with a counter, most used first. */
const COUNTERS = ['Call', 'WhatsApp', 'Follow-up', 'Viewing', 'Meeting', 'Listing', 'Offer', 'Deal']
const TYPES = [...COUNTERS, 'Email', 'Agent meeting', 'Developer visit', 'Area visit', 'Data received']

/** Daily work and the next-day plan: tap to count, paste many clients at once, or fill tomorrow from what is due. */
export default function DailyWorkPage() {
  const [sp] = useSearchParams()
  const userId = sp.get('userId') ?? undefined
  const [tab, setTab] = useState<Target>(sp.get('tab') === 'plan' ? 'plan' : 'work')
  const qc = useQueryClient()
  const toast = useToast()
  const work = useQuery({ queryKey: ['daily-work', userId], queryFn: () => get<DayWork>('/api/v1/daily-work', { userId }) })
  const plan = useQuery({ queryKey: ['day-plan', userId], queryFn: () => get<DayPlan>('/api/v1/day-plan', { userId }) })
  const view = tab === 'work' ? work.data : plan.data
  const items = tab === 'work' ? work.data?.entries : plan.data?.items
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
      await Promise.all([qc.invalidateQueries({ queryKey: ['daily-work'] }), qc.invalidateQueries({ queryKey: ['day-plan'] })])
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const error = work.error ?? plan.error

  return (
    <div className="mx-auto max-w-[1180px] grid gap-4 [&>*]:min-w-0">
      <ModuleHeader
        title={view && !view.own ? `${view.name}: daily work and plan` : 'Daily work & plan'}
        subtitle="Count your day in a few taps, then plan tomorrow. Your manager sees both as soon as you save."
        icon={<SquareCheckBig size={24} />}
        actions={<Segmented value={tab} onChange={setTab} layoutId="daily-work" options={[{ value: 'work', label: 'Today' }, { value: 'plan', label: 'Tomorrow' }]} />}
      />
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      {view?.submitted && <div className="text-sm text-muted">Today’s daily report is submitted, so this is fixed.</div>}

      {view?.canEdit && (
        <Card title={tab === 'work' ? 'Count today’s work' : 'Set tomorrow’s targets'} subtitle="Each tap is saved at once.">
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            {COUNTERS.map(c => (
              <Counter key={c} label={c} disabled={busy} value={items?.find(i => i.id === `q-${c}`)?.qty ?? 0}
                onAdd={delta => void run(() => post('/api/v1/daily-work/quick', { target: tab, category: c, delta }))} />
            ))}
          </div>
        </Card>
      )}
      {view?.canEdit && <QuickLines key={tab} target={tab} busy={busy} onSave={(category, text) => run(async () => { const r = await post<{ added: number }>('/api/v1/daily-work/lines', { target: tab, category, text }); toast.ok(`${r.added} added`) })} />}

      {tab === 'work' && !!work.data?.plan.length && (
        <Card title={`Planned for today · ${work.data.planDone} of ${work.data.plan.length} done`}>
          <ul className="m-0 grid gap-2 p-0 list-none">
            {work.data.plan.map(p => (
              <li key={p.id} className="flex items-center justify-between gap-3">
                <ItemText i={p} />
                {p.done ? <Pill tone="oasis">Done</Pill> : work.data!.canEdit && !p.id.startsWith('q-')
                  ? <button type="button" className="btn outline sm" disabled={busy} onClick={() => void run(() => post('/api/v1/daily-work', { category: p.category, phone: p.phone, clientOrProject: p.clientOrProject, details: p.details, planItemId: p.id }))}><Check size={14} /> Done</button>
                  : <Pill tone="grey">Open</Pill>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card
        title={tab === 'work' ? 'Today’s entries' : 'Tomorrow’s plan'}
        actions={tab === 'plan' && plan.data?.canEdit ? (
          <button type="button" className="btn primary sm" disabled={busy} onClick={() => void run(async () => { const r = await post<{ added: number }>('/api/v1/day-plan/fill'); toast.ok(r.added ? `${r.added} added to tomorrow` : 'Nothing more is due') })}>
            <CalendarPlus size={14} /> Add follow-ups and unfinished work
          </button>
        ) : undefined}
      >
        {items?.length ? (
          <ul className="m-0 grid gap-2.5 p-0 list-none">
            {items.map(i => (
              <li key={i.id} className="flex items-center justify-between gap-3 border-b border-line pb-2.5 last:border-0 last:pb-0">
                <ItemText i={i} />
                {view?.canEdit && (
                  <button type="button" className="btn ghost sm" disabled={busy} aria-label={`Remove ${i.category} ${i.clientOrProject}`}
                    onClick={() => void run(() => i.id.startsWith('q-') ? post('/api/v1/daily-work/quick', { target: tab, category: i.category, delta: -500 }) : del(`/api/v1/${tab === 'work' ? 'daily-work' : 'day-plan'}/${encodeURIComponent(i.id)}`))}>
                    <Trash2 size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : view && <EmptyState title={tab === 'work' ? 'Nothing logged yet' : 'Nothing planned yet'} />}
      </Card>
    </div>
  )
}

export function ItemText({ i }: { i: WorkItem }) {
  return (
    <div className="min-w-0">
      <b className="block truncate text-[14px] text-ink">{i.qty > 1 ? `${i.qty} × ` : ''}{i.category}{i.clientOrProject && ` · ${i.clientOrProject}`}</b>
      <span className="block text-[12.5px] text-muted [overflow-wrap:anywhere]">{[i.time, i.phone, i.outcome !== 'Completed' && i.outcome, i.details !== 'Quick count' && i.details, i.reason && `Not done: ${i.reason}`].filter(Boolean).join(' · ')}</span>
    </div>
  )
}

function Counter({ label, value, disabled, onAdd }: { label: string; value: number; disabled: boolean; onAdd: (n: number) => void }) {
  return (
    <div className="rounded-xl border border-line p-3 grid gap-2">
      <div className="flex items-baseline justify-between gap-2"><span className="text-[13px] font-semibold text-ink">{label}</span><b className="text-[22px] tabular-nums text-ink">{value}</b></div>
      <div className="grid grid-cols-4 gap-1.5">
        <button type="button" className="btn outline sm !px-0 justify-center" disabled={disabled || !value} aria-label={`One less ${label}`} onClick={() => onAdd(-1)}><Minus size={14} /></button>
        {[1, 5, 10].map(n => <button key={n} type="button" className="btn outline sm !px-0 justify-center" disabled={disabled} aria-label={`Add ${n} ${label}`} onClick={() => onAdd(n)}>+{n}</button>)}
      </div>
    </div>
  )
}

function QuickLines({ target, busy, onSave }: { target: Target; busy: boolean; onSave: (category: string, text: string) => Promise<void> }) {
  const [category, setCategory] = useState('Call')
  const [text, setText] = useState('')
  return (
    <Card title="Add clients" subtitle="One client per line. Name, phone and what happened are read for you.">
      <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void onSave(category, text).then(() => setText('')) }}>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Type of work">
          {TYPES.map(c => <button key={c} type="button" aria-pressed={category === c} className={`btn sm ${category === c ? 'primary' : 'outline'}`} onClick={() => setCategory(c)}>{c}</button>)}
        </div>
        <textarea className="input w-full" rows={4} value={text} onChange={e => setText(e.target.value)} aria-label="Clients, one per line"
          placeholder={target === 'work' ? 'Ahmed 050 123 4567 interested, 2BR in JVC\nSara 055 765 4321 no answer' : 'Ahmed 050 123 4567 send options\nViewing with Sara, Marina Gate 5 pm'} />
        <button type="submit" className="btn primary justify-self-start" disabled={busy || text.trim().length < 2}><Plus size={15} /> {target === 'work' ? 'Add to today' : 'Add to tomorrow'}</button>
      </form>
    </Card>
  )
}
