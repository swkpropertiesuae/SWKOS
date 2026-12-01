import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { BadgeCheck, BedDouble, Building2, ExternalLink, Eye, Globe, LayoutGrid, MessageSquare, Plus, Search, Table2, Upload, Users } from 'lucide-react'
import { get } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { cls, fmtMoney, safeExternalUrl } from '../../lib/format'
import { EntityFormModal } from '../../components/EntityForm'
import { ErrorBox } from '../../ui/kit'

/**
 * Bayut, Property Finder and Dubizzle adverts inside the OS, grouped by the agent who owns them.
 * Adverts come from the portal_listings records (added by hand, or imported from the portal's CSV/Excel export).
 */
interface Listing {
  id: number; portal: string; portal_ref: string | null; title: string; listing_url: string | null; image_url: string | null
  purpose: string; property_type: string; community: string | null; building: string | null; bedrooms: number | null; bathrooms: number | null
  size_sqft: number | null; price: number | null; rent_frequency: string | null; agent_id: number | null; agent_name: string | null
  status: string; verified: boolean; featured: boolean; views: number | null; leads: number | null; published_date: string | null; _labels?: Record<string, string>
}

const PORTAL_TONE: Record<string, { bg: string; ink: string }> = {
  Bayut: { bg: '#a7e1ca', ink: '#0b3326' },
  'Property Finder': { bg: '#f6b4a3', ink: '#45160b' },
  Dubizzle: { bg: '#f1e08f', ink: '#3a3108' },
}
const COMMUNITY_PHOTO: [RegExp, string][] = [
  [/marina|jbr|jlt/i, 'dubai-marina'], [/downtown|burj/i, 'downtown-dubai'], [/business bay/i, 'business-bay'], [/palm/i, 'palm-jumeirah'],
  [/creek/i, 'dubai-creek-harbour'], [/hills/i, 'dubai-hills-estate'], [/jvc|jumeirah village/i, 'jvc'], [/sheikh zayed|szr|difc/i, 'sheikh-zayed-road'],
]
const photoFor = (l: Listing) => safeExternalUrl(l.image_url) ?? `/media/communities/${COMMUNITY_PHOTO.find(([re]) => re.test(`${l.community ?? ''} ${l.building ?? ''}`))?.[1] ?? 'downtown-dubai'}-640.webp`
const agentOf = (l: Listing) => l.agent_name || l._labels?.agent_id?.replace(/^AGT\d+\s*[–-]\s*/, '') || 'No agent'
const price = (l: Listing) => l.price ? `AED ${fmtMoney(l.price, 0)}${l.purpose === 'Rent' ? ` / ${(l.rent_frequency ?? 'Year').toLowerCase()}` : ''}` : 'Price on request'

export default function PortalListingsPage() {
  const { can } = useMeta()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['portal-listings'], queryFn: () => get<{ rows: Listing[]; total: number }>('/api/e/portal_listings', { pageSize: 200, sort: 'published_date', dir: 'desc' }) })
  const [portal, setPortal] = useState<'all' | string>('all')
  const [status, setStatus] = useState<'Live' | 'all'>('Live')
  const [view, setView] = useState<'agents' | 'grid'>('agents')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const rows = q.data?.rows ?? []
  const shown = useMemo(() => rows.filter(l =>
    (portal === 'all' || l.portal === portal) && (status === 'all' || l.status === status) &&
    (!search.trim() || `${l.title} ${l.portal_ref ?? ''} ${l.community ?? ''} ${l.building ?? ''} ${agentOf(l)}`.toLowerCase().includes(search.trim().toLowerCase()))), [rows, portal, status, search])
  const byAgent = useMemo(() => {
    const m = new Map<string, Listing[]>()
    for (const l of shown) { const k = agentOf(l); m.set(k, [...(m.get(k) ?? []), l]) }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length)
  }, [shown])
  const live = rows.filter(l => l.status === 'Live')
  const stats = [
    { label: 'Live on Bayut', value: live.filter(l => l.portal === 'Bayut').length, tone: 'mint' },
    { label: 'Live on Property Finder', value: live.filter(l => l.portal === 'Property Finder').length, tone: 'coral' },
    { label: 'Leads from live adverts', value: live.reduce((s, l) => s + (l.leads ?? 0), 0), tone: 'sky' },
    { label: 'Agents with adverts', value: new Set(live.map(agentOf)).size, tone: 'lemon' },
  ]
  const canCreate = can('properties', 'create')

  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="cbx-faint m-0 text-[12.5px] font-semibold">Portals</p>
          <h1 className="cbx-title">Bayut &amp; Property Finder listings</h1>
          <p className="cbx-muted m-0 mt-1 max-w-2xl text-[13.5px]">Every advert SWK has on the portals, with the agent who owns it. Add an advert, or import the export file from Bayut Profolio / Property Finder Expert.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/e/portal_listings" className="btn outline no-underline"><Table2 size={15} /> Table &amp; import</Link>
          <Link to="/e/portal_listings" className="btn outline no-underline"><Upload size={15} /> Import portal file</Link>
          {canCreate && <button type="button" className="btn" onClick={() => setAdding(true)}><Plus size={15} /> Add advert</button>}
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Listing figures">
        {stats.map((s, i) => (
          <motion.div key={s.label} className={`cbx-tile ${s.tone} grid gap-1 p-4`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.05 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}>
            <span className="text-[12.5px] font-semibold opacity-75">{s.label}</span>
            <span className="cbx-num">{s.value.toLocaleString('en-US')}</span>
          </motion.div>
        ))}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div className="cbx-seg" role="tablist" aria-label="Portal">
          {['all', 'Bayut', 'Property Finder', 'Dubizzle'].map(p => <button key={p} type="button" role="tab" aria-selected={portal === p} onClick={() => setPortal(p)}>{p === 'all' ? 'All portals' : p}</button>)}
        </div>
        <div className="cbx-seg" role="group" aria-label="Status">
          <button type="button" aria-pressed={status === 'Live'} onClick={() => setStatus('Live')}>Live</button>
          <button type="button" aria-pressed={status === 'all'} onClick={() => setStatus('all')}>All statuses</button>
        </div>
        <label className="relative ml-auto min-w-[220px] flex-1 sm:max-w-[340px]">
          <span className="sr-only">Search adverts</span>
          <Search size={15} className="cbx-faint pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input rounded-full pl-9" placeholder="Title, reference, area or agent" value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <div className="cbx-seg" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'agents'} onClick={() => setView('agents')}><Users size={13} /> By agent</button>
          <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><LayoutGrid size={13} /> All adverts</button>
        </div>
      </div>

      {q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : q.isLoading ? <div className="cbx-pane p-6 text-sm cbx-muted">Loading adverts…</div> : shown.length === 0 ? (
        <div className="cbx-pane grid place-items-center gap-2 p-10 text-center">
          <Globe size={28} className="cbx-faint" />
          <b>No adverts here yet</b>
          <p className="cbx-muted m-0 max-w-md text-sm">Add your Bayut and Property Finder adverts one by one, or import the listings export from each portal (Table &amp; import → Import). Each advert can be linked to the agent and the property in SWK OS.</p>
          {canCreate && <button type="button" className="btn" onClick={() => setAdding(true)}><Plus size={15} /> Add the first advert</button>}
        </div>
      ) : view === 'agents' ? (
        <div className="grid gap-4">
          {byAgent.map(([agent, list], i) => {
            const counts = ['Bayut', 'Property Finder', 'Dubizzle'].map(p => [p, list.filter(l => l.portal === p).length] as const).filter(([, n]) => n)
            return (
              <motion.section key={agent} className="cbx-pane grid gap-3 p-4 sm:p-5" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: Math.min(i, 6) * 0.05, ease: [0.16, 1, 0.3, 1] }}>
                <header className="flex flex-wrap items-center gap-3">
                  <span className="cbx-ink grid h-10 w-10 place-items-center rounded-full text-[13px] font-bold">{agent.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</span>
                  <div className="min-w-0">
                    <h2 className="cbx-h2">{agent}</h2>
                    <p className="cbx-faint m-0 text-[12.5px]">{list.length} advert{list.length === 1 ? '' : 's'} · {list.reduce((s, l) => s + (l.leads ?? 0), 0)} leads · {list.reduce((s, l) => s + (l.views ?? 0), 0).toLocaleString('en-US')} views</p>
                  </div>
                  <div className="ml-auto flex flex-wrap gap-1.5">{counts.map(([p, n]) => <span key={p} className="cbx-chip" style={{ background: PORTAL_TONE[p]?.bg, color: PORTAL_TONE[p]?.ink }}>{p} · {n}</span>)}</div>
                </header>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{list.slice(0, 12).map(l => <ListingCard key={l.id} l={l} compact />)}</div>
                {list.length > 12 && <p className="cbx-faint m-0 text-[12.5px]">+{list.length - 12} more — use "All adverts" or search to see them.</p>}
              </motion.section>
            )
          })}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{shown.map(l => <ListingCard key={l.id} l={l} />)}</div>
      )}

      {adding && <EntityFormModal entity="portal_listings" onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void qc.invalidateQueries({ queryKey: ['portal-listings'] }) }} />}
    </div>
  )
}

function ListingCard({ l, compact = false }: { l: Listing; compact?: boolean }) {
  const tone = PORTAL_TONE[l.portal] ?? { bg: '#e2e2de', ink: '#121212' }
  const url = safeExternalUrl(l.listing_url)
  return (
    <article className="cbx-pane flex flex-col overflow-hidden">
      <div className={cls('relative', compact ? 'h-32' : 'h-44')}>
        <img src={photoFor(l)} alt="" loading="lazy" className="h-full w-full object-cover" onError={e => { (e.currentTarget as HTMLImageElement).src = '/media/communities/downtown-dubai-640.webp' }} />
        <span className="cbx-chip absolute left-2.5 top-2.5" style={{ background: tone.bg, color: tone.ink }}>{l.portal}</span>
        <span className={cls('cbx-chip absolute right-2.5 top-2.5', l.status === 'Live' ? 'up' : 'warn')} style={{ background: l.status === 'Live' ? '#d5eee4' : '#f5ead2' }}>{l.status}</span>
      </div>
      <div className="grid flex-1 content-start gap-1.5 p-3.5">
        <b className="line-clamp-2 text-[13.5px] leading-snug">{l.title}</b>
        <span className="text-[15px] font-bold tracking-[-0.01em]">{price(l)}</span>
        <span className="cbx-faint flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px]">
          {l.bedrooms != null && <span className="inline-flex items-center gap-1"><BedDouble size={13} /> {l.bedrooms === 0 ? 'Studio' : `${l.bedrooms} bed`}</span>}
          {l.size_sqft ? <span>{Math.round(l.size_sqft).toLocaleString('en-US')} sq ft</span> : null}
          {l.community && <span className="inline-flex items-center gap-1"><Building2 size={13} /> {l.community}</span>}
        </span>
        {!compact && <span className="cbx-muted text-[12.5px]">Agent: <b>{agentOf(l)}</b></span>}
        <span className="cbx-faint flex items-center gap-3 text-[11.5px]">
          {l.portal_ref && <span>Ref {l.portal_ref}</span>}
          {l.verified && <span className="inline-flex items-center gap-1 text-[var(--cb-up)]"><BadgeCheck size={12} /> Verified</span>}
          <span className="inline-flex items-center gap-1"><Eye size={12} /> {l.views ?? 0}</span>
          <span className="inline-flex items-center gap-1"><MessageSquare size={12} /> {l.leads ?? 0}</span>
        </span>
        <span className="mt-auto flex gap-1.5 pt-1.5">
          <Link to={`/e/portal_listings/${l.id}`} className="btn outline sm no-underline">Details</Link>
          {url && <a href={url} target="_blank" rel="noopener noreferrer" className="btn outline sm no-underline"><ExternalLink size={13} /> Open on {l.portal === 'Property Finder' ? 'PF' : l.portal}</a>}
        </span>
      </div>
    </article>
  )
}
