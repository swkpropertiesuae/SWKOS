/**
 * Secondary: every resale home of the company in one place, separate from the off-plan projects.
 * The whole team sees what a client may see; the record with the owner, the papers and the lowest price
 * opens for its advisor, his Manager, the Owner and Admin only (src/server/domain/secondary.ts).
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowUpRight, BedDouble, ExternalLink, FileText, Film, Globe, Image as ImageIcon, KeyRound, LayoutGrid, Lock, MapPin, Phone, Plus, Rocket, Ruler, Share2 } from 'lucide-react'
import { LAUNCH_SITE, secondaryPageUrl } from '@shared/uae-catalog/launch-pages'
import { get, openAuthFile } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { AuthImg, AuthVideo, MediaVideoPlayer } from '../../components/AuthMedia'
import { OwnerCustomiseButton } from '../../components/OwnerCustomise'
import { ShareWithClient } from '../../components/ShareWithClient'
import { Card, EmptyState, ModuleHeader, Pill, Reveal, Segmented, StatTile } from '../../swk/ui'
import { Drawer, SearchField, SelectField } from './kit3/parts'

interface Media { kind: 'photo' | 'video' | 'floorplan'; cover: boolean; pdf: boolean; url: string }
interface Home {
  id: number; no: string; slug: string; title: string; name: string; area: string; dev: string; sale: string; beds: string; type: string; usage: string; size: string; floor: string
  price: number; priceText: string; status: string; advisor: string; advisorPhone: string; facts: [string, string][]; media: Media[]; offline: string | null; mine: boolean
}
const PAGE = 24
const isOffPlan = (h: Home) => /off-?\s?plan/i.test(h.sale)
const cover = (h: Home) => { const p = h.media.filter(m => m.kind === 'photo'); return (p.find(m => m.cover) ?? p[0])?.url }

export default function SecondaryPage() {
  const { can } = useMeta()
  const q = useQuery({ queryKey: ['secondary'], queryFn: () => get<{ items: Home[] }>('/api/secondary') })
  const all = useMemo(() => q.data?.items ?? [], [q.data])
  const [text, setText] = useState(''), [sale, setSale] = useState<'all' | 'ready' | 'offplan'>('all'), [show, setShow] = useState(PAGE)
  const [f, setF] = useState({ beds: 'all', type: 'all', area: 'all', status: 'all', advisor: 'all' })
  const [open, setOpen] = useState<Home | null>(null), [share, setShare] = useState<Home | null>(null)
  const list = useMemo(() => {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return all.filter(h => (sale === 'all' || isOffPlan(h) === (sale === 'offplan'))
      && (Object.keys(f) as (keyof typeof f)[]).every(k => f[k] === 'all' || h[k] === f[k])
      && words.every(w => `${h.no} ${h.title} ${h.area} ${h.dev} ${h.type} ${h.advisor} ${h.facts.map(x => x[1]).join(' ')}`.toLowerCase().includes(w)))
  }, [all, text, sale, f])
  const options = (k: keyof typeof f) => [{ value: 'all', label: 'All' }, ...[...new Set(all.map(h => h[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(v => ({ value: v, label: v }))]
  const pick = (k: keyof typeof f) => (v: string) => { setF(x => ({ ...x, [k]: v })); setShow(PAGE) }
  const offPlan = all.filter(isOffPlan).length, online = all.filter(h => !h.offline).length

  return (
    <div className="flex flex-col gap-6">
      <ModuleHeader icon={<KeyRound size={22} />} title="Secondary" subtitle="Resale homes, ready and off-plan, with the owner, the papers, the prices and the photos."
        actions={<>
          <a href={`${LAUNCH_SITE}/secondary/`} target="_blank" rel="noopener noreferrer" className="swk-btn swk-btn-ghost no-underline"><ExternalLink size={15} /> Secondary website</a>
          <Link to="/offplan" className="swk-btn swk-btn-ghost"><Rocket size={15} /> Off-plan</Link>
          <Link to="/e/secondary_listings" className="swk-btn swk-btn-ghost"><LayoutGrid size={15} /> Full list</Link>
          <OwnerCustomiseButton entity="secondary_listings" />
          {can('properties', 'create') && <Link to="/e/secondary_listings?new=1" className="swk-btn swk-btn-primary"><Plus size={15} /> Add secondary property</Link>}
        </>} />

      <Reveal className="grid gap-4 grid-cols-2 xl:grid-cols-4">
        <StatTile label="Secondary homes" value={all.length} icon={<KeyRound size={16} />} hint={`${all.filter(h => h.mine).length} you can open in full`} tone="navy" />
        <StatTile label="Resale ready" value={all.length - offPlan} icon={<BedDouble size={16} />} hint="Ready to move in or rented" />
        <StatTile label="Off-plan resale" value={offPlan} icon={<Rocket size={16} />} hint="Not handed over yet" />
        <StatTile label="On the website" value={online} icon={<Globe size={16} />} hint={all.length > online ? `${all.length - online} not online, open one to see why` : 'projects.swk.properties'} tone="champ" />
      </Reveal>

      {all.length > 0 && (
        <Reveal>
          <Card title="Find a home" actions={<Segmented layoutId="sec-sale" value={sale} onChange={v => { setSale(v); setShow(PAGE) }} options={[{ value: 'all', label: `All (${all.length})` }, { value: 'ready', label: `Ready (${all.length - offPlan})` }, { value: 'offplan', label: `Off-plan (${offPlan})` }]} />}>
            <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
              <SearchField value={text} onChange={v => { setText(v); setShow(PAGE) }} placeholder="Project, community, view, number…" />
              <SelectField label="Unit" value={f.beds} onChange={pick('beds')} options={options('beds')} />
              <SelectField label="Unit type" value={f.type} onChange={pick('type')} options={options('type')} />
              <SelectField label="Community" value={f.area} onChange={pick('area')} options={options('area')} />
              <SelectField label="Status" value={f.status} onChange={pick('status')} options={options('status')} />
              <SelectField label="Advisor" value={f.advisor} onChange={pick('advisor')} options={options('advisor')} />
            </div>
          </Card>
        </Reveal>
      )}

      {q.isLoading ? <p className="m-0 text-[13px] text-muted">Loading the secondary homes…</p>
        : q.error ? <EmptyState title="The list did not load" hint={String((q.error as Error).message)} action={<button type="button" className="swk-btn swk-btn-primary" onClick={() => void q.refetch()}>Try again</button>} />
          : !all.length ? <EmptyState title="No secondary homes yet" hint="Add the first one: owner, unit, prices, title deed or Oqood, photos, video and floor plan in one form." action={can('properties', 'create') ? <Link to="/e/secondary_listings?new=1" className="swk-btn swk-btn-primary"><Plus size={15} /> Add secondary property</Link> : undefined} />
            : !list.length ? <EmptyState title="No home matches" hint="Change or clear the filters." action={<button type="button" className="swk-btn swk-btn-ghost" onClick={() => { setText(''); setSale('all'); setF({ beds: 'all', type: 'all', area: 'all', status: 'all', advisor: 'all' }) }}>Clear the filters</button>} />
              : <>
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{list.slice(0, show).map(h => <HomeCard key={h.id} h={h} onOpen={() => setOpen(h)} onShare={() => setShare(h)} />)}</div>
                {list.length > show && <div className="flex justify-center"><button type="button" className="swk-btn swk-btn-ghost" onClick={() => setShow(v => v + PAGE)}>Show more ({show} of {list.length} shown)</button></div>}
              </>}

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ''} eyebrow={open ? [open.no, open.area].filter(Boolean).join(' · ') : ''} width={720}>
        {open && <HomeDetail h={open} onShare={() => setShare(open)} />}
      </Drawer>
      {share && <ShareWithClient entity="secondary_listings" ids={[share.id]} label={share.title} onClose={() => setShare(null)} />}
    </div>
  )
}

const Photo = ({ src, alt = '', className }: { src?: string; alt?: string; className: string }) => src ? <AuthImg src={src} alt={alt} className={`object-cover ${className}`} /> : <div className={`grid place-items-center bg-[#dceefa] text-[#2f5f8f] ${className}`}><KeyRound size={34} aria-hidden /></div>
const Online = ({ h }: { h: Home }) => h.offline ? <Pill tone="grey"><Lock size={11} /> Not online</Pill> : <Pill tone="oasis"><Globe size={11} /> Online</Pill>

function HomeCard({ h, onOpen, onShare }: { h: Home; onOpen: () => void; onShare: () => void }) {
  const photos = h.media.filter(m => m.kind === 'photo').length
  return (
    <article className="swk-card flex flex-col overflow-hidden">
      <button type="button" onClick={onOpen} className="relative h-[190px] cursor-pointer overflow-hidden text-left" aria-label={`Open ${h.title}`}>
        <Photo src={cover(h)} className="h-full w-full" />
        <span className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(28,48,65,0) 35%, rgba(28,48,65,.82) 100%)' }} />
        <span className="absolute left-3 right-3 top-3 flex flex-wrap gap-1.5">
          <Online h={h} /><Pill tone="sky">{h.status}</Pill>
          {photos ? <Pill tone="grey"><ImageIcon size={11} /> {photos}</Pill> : <Pill tone="dune">No photos yet</Pill>}
          {h.media.some(m => m.kind === 'video') && <Pill tone="grey"><Film size={11} /> Video</Pill>}
        </span>
        <span className="absolute bottom-3 left-4 right-4 block text-white"><b className="block font-display text-[18px] font-semibold leading-tight">{h.title}</b><span className="text-[12px] opacity-90">{[h.area, h.dev].filter(Boolean).join(' · ')}</span></span>
      </button>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-end justify-between gap-3">
          <div><div className="text-[11.5px] text-muted">Asking price</div><div className="font-display text-[20px] font-semibold text-ink">{h.priceText}</div></div>
          {h.sale && <Pill tone="navy">{h.sale}</Pill>}
        </div>
        <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[12.5px] text-body">
          {h.beds && <li className="inline-flex items-center gap-1.5"><BedDouble size={14} /> {h.beds}</li>}
          {h.size && <li className="inline-flex items-center gap-1.5"><Ruler size={14} /> {h.size}</li>}
          <li className="inline-flex items-center gap-1.5"><MapPin size={14} /> {h.area}</li>
        </ul>
        <div className="text-[12.5px] text-muted">{h.no}{h.advisor ? ` · ${h.advisor}` : ''}</div>
        <div className="mt-auto flex gap-2">
          <button type="button" className="swk-btn swk-btn-primary !h-10 flex-1" onClick={onOpen}>Details</button>
          {!h.offline && <button type="button" className="swk-btn swk-btn-ghost !h-10" onClick={onShare}><Share2 size={15} /> Share</button>}
          {h.mine && <Link to={`/e/secondary_listings/${h.id}`} className="swk-btn swk-btn-ghost !h-10 !w-10 !p-0" aria-label={`Open the full record of ${h.title}`} title="Full record"><ArrowUpRight size={16} /></Link>}
        </div>
      </div>
    </article>
  )
}

function HomeDetail({ h, onShare }: { h: Home; onShare: () => void }) {
  const photos = h.media.filter(m => m.kind === 'photo'), plans = h.media.filter(m => m.kind === 'floorplan'), videos = h.media.filter(m => m.kind === 'video')
  const [shown, setShown] = useState(cover(h))
  const facts: [string, string][] = [...h.facts, ...(h.floor ? [['Floor', h.floor] as [string, string]] : [])]
  return (
    <div className="grid gap-5">
      <div className="overflow-hidden rounded-2xl"><Photo src={shown} alt={h.title} className="h-[300px] w-full" /></div>
      {photos.length > 1 && <div className="flex gap-2 overflow-x-auto pb-1">{photos.map((p, i) => <button key={p.url} type="button" onClick={() => setShown(p.url)} aria-pressed={shown === p.url} aria-label={`Photo ${i + 1}`} className={`h-16 w-24 flex-none cursor-pointer overflow-hidden rounded-xl border-2 ${shown === p.url ? 'border-[#3f7fb5]' : 'border-transparent'}`}><Photo src={p.url} className="h-full w-full" /></button>)}</div>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><div className="text-[12px] text-muted">Asking price</div><div className="font-display text-[26px] font-semibold text-ink">{h.priceText}</div></div>
        <div className="flex flex-wrap gap-1.5"><Online h={h} /><Pill tone="sky">{h.status}</Pill></div>
      </div>
      {h.offline && <p className="m-0 rounded-xl bg-soft px-4 py-3 text-[13px] text-ink"><b>Not on projects.swk.properties.</b> {h.offline}.</p>}
      <div className="flex flex-wrap gap-2">
        {!h.offline && <button type="button" className="swk-btn swk-btn-primary" onClick={onShare}><Share2 size={15} /> Share with client</button>}
        {!h.offline && <a className="swk-btn swk-btn-ghost no-underline" href={secondaryPageUrl(h.id)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Client page</a>}
        {h.mine && <Link className={`swk-btn ${h.offline ? 'swk-btn-primary' : 'swk-btn-ghost'}`} to={`/e/secondary_listings/${h.id}`}><ArrowUpRight size={15} /> Full record</Link>}
      </div>
      <dl className="m-0 grid gap-x-6 gap-y-3 sm:grid-cols-2">{facts.map(([k, v]) => <div key={k}><dt className="text-[12px] text-muted">{k}</dt><dd className="m-0 text-[14px] font-medium text-ink">{v}</dd></div>)}</dl>
      {plans.length > 0 && <section className="grid gap-2"><h3 className="m-0 text-[15px] font-semibold text-ink">Floor plan</h3>{plans.map((p, i) => p.pdf
        ? <button key={p.url} type="button" className="swk-btn swk-btn-ghost justify-self-start" onClick={() => void openAuthFile(p.url, 'Floor plan.pdf')}><FileText size={15} /> Open floor plan {plans.length > 1 ? i + 1 : ''}</button>
        : <AuthImg key={p.url} src={p.url} alt={`Floor plan of ${h.title}`} className="w-full rounded-xl" />)}</section>}
      {videos.length > 0 && <section className="grid gap-2"><h3 className="m-0 text-[15px] font-semibold text-ink">Video</h3>{videos.map(v => v.url.startsWith('/api/') ? <AuthVideo key={v.url} src={v.url} controls preload="metadata" aria-label={`Video of ${h.title}`} className="w-full rounded-xl bg-black" /> : <MediaVideoPlayer key={v.url} url={v.url} title={h.title} />)}</section>}
      <p className="m-0 inline-flex flex-wrap items-center gap-2 text-[13px] text-body"><Phone size={14} /> Advisor: <b className="text-ink">{h.advisor || 'not set'}</b>{h.advisorPhone && <a className="link" href={`tel:${h.advisorPhone.replace(/\s+/g, '')}`}>{h.advisorPhone}</a>}{!h.mine && <span>Ask the advisor for the owner, the papers and the unit number.</span>}</p>
    </div>
  )
}
