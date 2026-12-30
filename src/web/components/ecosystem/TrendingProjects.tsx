/** The off-plan projects people really buy, ranked by registered sales, with a presentation for each one. */
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CheckCircle2, ExternalLink, Loader2, Rocket } from 'lucide-react'
import { get, post } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { showDates as dmy } from '../../../shared/dates'
import { EmptyState } from '../../swk/ui'

type Item = {
  rank: number; slug: string; title: string; developer: string; place: string; type: string; sales: number; homes: number | null; built: number | null
  handover: string | null; handover_passed: boolean; price: { unit: string; aed: number } | null; source: string; record_id: number | null; ready: boolean
}
type Data = { data_to: string; manager: boolean; run: { running: boolean; total: number; done: number; failed: number; current: string; error: string }; items: Item[] }

const n = (v: number) => v.toLocaleString('en-US')
const solid = 'inline-flex items-center gap-1.5 rounded-lg bg-[#3f70a0] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#35658f] disabled:opacity-50'

export function TrendingProjects() {
  const qc = useQueryClient(), toast = useToast()
  const { data, isLoading, error } = useQuery({
    queryKey: ['eco-trending'], queryFn: () => get<Data>('/api/ecosystem/trending'),
    refetchInterval: q => ((q.state.data as Data | undefined)?.run.running ? 2500 : false),
  })
  const [search, setSearch] = useState(''), [dev, setDev] = useState('')
  const devs = useMemo(() => {
    const count = new Map<string, number>()
    for (const i of data?.items ?? []) count.set(i.developer, (count.get(i.developer) ?? 0) + 1)
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [data])
  const items = useMemo(() => {
    const s = search.trim().toLowerCase()
    return (data?.items ?? []).filter(i => (!dev || i.developer === dev) && (!s || `${i.title} ${i.developer} ${i.place}`.toLowerCase().includes(s)))
  }, [data, search, dev])

  if (isLoading) return <div className="py-12 text-center"><Loader2 className="mx-auto animate-spin" /></div>
  if (!data) return <EmptyState title="The list could not be opened" hint={String((error as Error)?.message || 'Try again in a moment.')} />
  const { run } = data, left = items.filter(i => i.record_id && !i.ready)
  const build = async (body: { slugs: string[]; again?: boolean }) => {
    try { await post('/api/ecosystem/trending/build', body); await qc.invalidateQueries({ queryKey: ['eco-trending'] }) } catch (e) { toast.error(String((e as Error).message || e)) }
  }

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-600 dark:text-slate-300">
        {data.items.length} Dubai projects with 100 or more registered off-plan sales in the 12 months to {dmy(data.data_to)}, most sales first.
        Prices are the middle of registered sales, not a price list.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={e => setSearch(e.target.value)} aria-label="Search trending projects" placeholder="Search project or area…" className="w-full max-w-xs rounded-lg border border-black/15 px-3 py-2 text-sm" />
        <select value={dev} onChange={e => setDev(e.target.value)} aria-label="Developer" className="max-w-full rounded-lg border border-black/15 px-3 py-2 text-sm">
          <option value="">All developers</option>
          {devs.map(([d, c]) => <option key={d} value={d}>{d} ({c})</option>)}
        </select>
        {data.manager && left.length > 0 && !run.running && (
          <button className={solid} onClick={() => void build({ slugs: left.map(i => i.slug) })}>
            <Rocket size={14} /> Build {n(left.length)} {left.length === 1 ? 'presentation' : 'presentations'}
          </button>
        )}
      </div>

      <div role="status">
        {run.running && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#e3f3fd] px-3 py-2 text-sm text-[#122535]">
            <Loader2 size={14} className="animate-spin" /> {n(run.done + run.failed + 1)} of {n(run.total)}: {run.current}. You can leave this page.
          </div>
        )}
        {run.error && <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{run.failed ? `${n(run.failed)} not finished. ` : ''}{run.error}</div>}
      </div>

      {!items.length ? <EmptyState title="No project found" hint="Try another name, area or developer." /> : (
        <div className="overflow-x-auto rounded-xl border border-black/10">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-[#e3f3fd] text-xs text-[#122535]">
              <tr>{['#', 'Project', 'Presentation', 'Sales in 12 months', 'Typical price', 'Built', 'Planned handover'].map((h, i) => <th key={h} scope="col" className={`px-3 py-2 font-semibold ${i === 3 || i === 5 ? 'text-right' : ''}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {items.map(i => (
                <tr key={i.slug} className="border-t border-black/10 align-top">
                  <td className="px-3 py-2.5 tabular-nums text-slate-500 dark:text-slate-400">{i.rank}</td>
                  <td className="px-3 py-2.5">
                    {i.record_id ? <Link to={`/e/properties/${i.record_id}`} className="font-medium hover:underline">{i.title}</Link> : <span className="font-medium">{i.title}</span>}
                    <div className="text-xs text-slate-500 dark:text-slate-400">{i.developer}, {i.place}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    {!i.record_id ? <span className="text-xs text-slate-500 dark:text-slate-400">Not in Projects</span> : i.ready ? (
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <Link to={`/ecosystem/for/properties/${i.record_id}`} className={solid}><CheckCircle2 size={14} /> Open</Link>
                        {data.manager && <button disabled={run.running} onClick={() => void build({ slugs: [i.slug], again: true })} className="text-xs underline disabled:opacity-50">Build again</button>}
                      </span>
                    ) : data.manager ? <button disabled={run.running} onClick={() => void build({ slugs: [i.slug] })} className={solid}>Build</button>
                      : <span className="text-xs text-slate-500 dark:text-slate-400">Not ready yet</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    <a href={i.source} target="_blank" rel="noreferrer" title="Open the source" className="inline-flex items-center gap-1 hover:underline">{n(i.sales)} <ExternalLink size={11} aria-hidden /></a>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{i.price ? <>AED {n(i.price.aed)}<div className="text-xs text-slate-500 dark:text-slate-400">{i.price.unit}</div></> : 'Ask developer'}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{i.built == null ? '' : `${i.built}%`}</td>
                  <td className="px-3 py-2.5 tabular-nums">{i.handover ? dmy(i.handover) : 'Ask developer'}{i.handover_passed && <div className="text-xs text-amber-700 dark:text-amber-300">Date passed, ask developer</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
