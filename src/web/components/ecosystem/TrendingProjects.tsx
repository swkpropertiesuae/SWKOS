/** The off-plan projects people really buy, ranked by registered sales, with a presentation for each one. */
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CheckCircle2, Copy, Download, ExternalLink, Loader2, MessageCircle, Rocket, Share2 } from 'lucide-react'
import { downloadAuthFile, get, post } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { showDates as dmy } from '../../../shared/dates'
import { EmptyState } from '../../swk/ui'
import { Modal } from '../../ui/kit'

type Item = {
  rank: number; slug: string; title: string; developer: string; place: string; type: string; sales: number; homes: number | null; built: number | null
  handover: string | null; handover_passed: boolean; price: { unit: string; aed: number } | null; source: string; record_id: number | null; ready: boolean; can_open: boolean
}
type Data = { data_to: string; manager: boolean; run: { running: boolean; total: number; done: number; failed: number; current: string; error: string }; items: Item[] }

const n = (v: number) => v.toLocaleString('en-US')
const solid = 'inline-flex items-center gap-1.5 rounded-lg bg-[#3f70a0] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#35658f] disabled:opacity-50'

const light = 'inline-flex items-center gap-1.5 rounded-lg border border-[#9cc3dd] px-3 py-1.5 text-sm font-medium hover:bg-[#e3f3fd] hover:text-[#122535] disabled:opacity-50'
const FILES = [['pack', 'PDF pack'], ['post', 'Post 4:5'], ['square', 'Square 1:1'], ['story', 'Story 9:16'], ['wide', 'Wide 16:9']] as const

/** The message and the files of one project, in the name of whoever is signed in. The number is always the company's. */
function SharePanel({ item, onClose }: { item: Item; onClose: () => void }) {
  const toast = useToast(), [busy, setBusy] = useState(''), [edited, setEdited] = useState<string | null>(null)
  const { data, error } = useQuery({
    queryKey: ['eco-trending-share', item.slug],
    queryFn: () => get<{ contact: { name: string; phone: string }; link: string; message: string }>(`/api/ecosystem/trending/${item.slug}/share`),
  })
  const text = edited ?? data?.message ?? ''
  const copy = async (value: string, done: string) => { try { await navigator.clipboard.writeText(value); toast.ok(done) } catch { toast.error('Copy did not work. Select the text and copy it.') } }
  const save = async (file: string) => {
    setBusy(file)
    try { await downloadAuthFile(`/api/ecosystem/trending/${item.slug}/files/${file}`, `${item.slug}-${file}.${file === 'pack' ? 'pdf' : 'jpg'}`) } catch (e) { toast.error(String((e as Error).message || e)) } finally { setBusy('') }
  }
  return (
    <Modal open onClose={onClose} title={`Share ${item.title}`} width={600}>
      {!data ? (error ? <p role="alert" className="m-0 text-sm text-red-800">{String((error as Error).message)}</p> : <Loader2 className="mx-auto animate-spin" />) : (
        <div className="grid gap-4 text-sm">
          <p className="m-0">The client sees <strong>{data.contact.name}, {data.contact.phone}</strong> in the message, on every page and on every poster.</p>
          <label className="grid gap-1"><span className="label">Message</span>
            <textarea className="input min-h-[240px] leading-relaxed" value={text} onChange={e => setEdited(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <a className={solid} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> Send on WhatsApp</a>
            <button className={light} onClick={() => void copy(text, 'Message copied')}><Copy size={14} /> Copy message</button>
            <button className={light} onClick={() => void copy(data.link, 'Link copied')}><Copy size={14} /> Copy link only</button>
          </div>
          <div className="grid gap-1"><span className="label">Files to attach</span>
            <div className="flex flex-wrap gap-2">
              {FILES.map(([id, label]) => <button key={id} disabled={Boolean(busy)} onClick={() => void save(id)} className={light}>{busy === id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {label}</button>)}
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}

export function TrendingProjects() {
  const qc = useQueryClient(), toast = useToast(), { can } = useMeta()
  const { data, isLoading, error } = useQuery({
    queryKey: ['eco-trending'], queryFn: () => get<Data>('/api/ecosystem/trending'),
    refetchInterval: q => ((q.state.data as Data | undefined)?.run.running ? 2500 : false),
  })
  const [search, setSearch] = useState(''), [dev, setDev] = useState(''), [share, setShare] = useState<Item | null>(null)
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
        Prices are the middle of registered sales, not a price list. Share sends a project in your own name, with the company number.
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
              <tr>{['#', 'Project', 'Share and open', 'Sales in 12 months', 'Typical price', 'Built', 'Planned handover'].map((h, i) => <th key={h} scope="col" className={`px-3 py-2 font-semibold ${i === 3 || i === 5 ? 'text-right' : ''}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {items.map(i => (
                <tr key={i.slug} className="border-t border-black/10 align-top">
                  <td className="px-3 py-2.5 tabular-nums text-slate-500 dark:text-slate-400">{i.rank}</td>
                  <td className="px-3 py-2.5">
                    {i.record_id && can('properties', 'view') ? <Link to={`/e/properties/${i.record_id}`} className="font-medium hover:underline">{i.title}</Link> : <span className="font-medium">{i.title}</span>}
                    <div className="text-xs text-slate-500 dark:text-slate-400">{i.developer}, {i.place}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    {!i.record_id ? <span className="text-xs text-slate-500 dark:text-slate-400">Not in Projects</span> : (
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <button onClick={() => setShare(i)} aria-label={`Share ${i.title}`} className={solid}><Share2 size={14} /> Share</button>
                        {i.can_open && <Link to={`/ecosystem/for/properties/${i.record_id}`} className={light}><CheckCircle2 size={14} /> Open</Link>}
                        {data.manager && <button disabled={run.running} onClick={() => void build({ slugs: [i.slug], again: i.ready })} className="text-xs underline disabled:opacity-50">{i.ready ? 'Build again' : 'Build'}</button>}
                      </span>
                    )}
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
      {share && <SharePanel item={share} onClose={() => setShare(null)} />}
    </div>
  )
}
