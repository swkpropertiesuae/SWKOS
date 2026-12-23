/** Business cards and company files: my card, my profile pictures, listing posts and the logos. Same files as in the app. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, Download, Printer } from 'lucide-react'
import { get } from '../../lib/api'
import { Card, EmptyState, ModuleHeader, Segmented } from '../../swk/ui'
import { Loading } from '../../ui/kit'
import { useToast } from '../../lib/toast'

interface KitFile { id: string; title: string; use: string; width: number; height: number; url: string }
interface Kit {
  person: { id: number; name: string }; publicPath: string | null; print: string; cards: KitFile[]; profile: KitFile[]
  logos: { id: string; title: string; use: string; png: string; svg: string | null; dark: boolean }[]
  posts: { sizes: { id: string; title: string }[]; labels: string[] } | null
  people: { id: number; name: string }[]
}

const Save = ({ href, name, label = 'Download' }: { href: string; name: string; label?: string }) => (
  <a className="btn outline sm no-underline" href={href} download={name}><Download size={14} /> {label}</a>
)

export default function DigitalCardPage() {
  const toast = useToast()
  const [user, setUser] = useState(''), [side, setSide] = useState('card-front')
  const kitQ = useQuery({ queryKey: ['brand-kit', user], queryFn: () => get<Kit>('/api/v1/brand-kit', user ? { user } : undefined) })
  const kit = kitQ.data
  if (!kit) return kitQ.isError ? <EmptyState title="Could not open the cards" hint={(kitQ.error as Error).message} /> : <Loading />
  const shown = kit.cards.find(c => c.id === side) ?? kit.cards[0], first = kit.person.name.split(' ')[0].toLowerCase()
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}${kit.publicPath}`); toast.ok('Link copied. Send it to your client.') } catch { toast.error('Could not copy the link') }
  }
  return (
    <div className="grid gap-5">
      <ModuleHeader title="Business cards & company files" subtitle="Your card, your profile pictures, listing posts and the logos. All in the company style." actions={kit.people.length > 0 && (
        <label className="flex items-center gap-2 text-sm whitespace-nowrap text-[var(--bw-muted)]">Card of
          <select className="input" value={user} onChange={e => setUser(e.target.value)}><option value="">Me</option>{kit.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
      )} />
      <Card title="Business card">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="grid place-items-center rounded-2xl bg-[var(--bw-soft)] p-5 sm:p-8">
            <img key={shown.url} src={shown.url} alt={`${shown.title} of ${kit.person.name}`} width={shown.width} height={shown.height} className="h-auto w-auto max-h-[420px] max-w-full rounded-lg shadow-[0_24px_50px_-30px_rgba(21,44,62,0.55)]" />
          </div>
          <div className="grid content-start gap-3">
            <Segmented value={side} onChange={setSide} options={[{ value: 'card-front', label: 'Front' }, { value: 'card-back', label: 'Back' }, { value: 'card-phone', label: 'WhatsApp' }]} />
            <p className="m-0 text-sm text-[var(--bw-muted)]">{shown.use}</p>
            {kit.publicPath && <button className="btn" onClick={() => void copy()}><Copy size={15} /> Copy the link of my card</button>}
            <a className="btn outline no-underline" href={shown.url} download={`${first}-${shown.id}.png`}><Download size={15} /> Download this picture</a>
            <a className="btn outline no-underline" href={kit.print} target="_blank" rel="noreferrer"><Printer size={15} /> Print file (PDF)</a>
            <p className="m-0 text-xs text-[var(--bw-muted)]">Wrong name, job title or phone? HR or Admin corrects it in Employees and the card changes at once.</p>
          </div>
        </div>
      </Card>

      {kit.posts && <ListingPost posts={kit.posts} />}

      <Card title="For my profile and emails">
        <div className="grid gap-4 md:grid-cols-3">
          {kit.profile.map(f => (
            <div key={f.id} className="grid content-between gap-3">
              <div className="grid h-40 place-items-center overflow-hidden rounded-2xl bg-[var(--bw-soft)] p-3"><img src={f.url} alt={f.title} loading="lazy" className="max-h-full max-w-full rounded-md" /></div>
              <div className="flex items-end justify-between gap-3"><div><div className="font-semibold text-[var(--bw-ink)]">{f.title}</div><div className="text-sm text-[var(--bw-muted)]">{f.use}</div></div><Save href={f.url} name={`${first}-${f.id}.png`} label="Save" /></div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Company logo">
        <div className="grid gap-4 md:grid-cols-3">
          {kit.logos.map(l => (
            <div key={l.id} className="grid gap-3">
              <div className={`grid h-36 place-items-center rounded-2xl p-6 ${l.dark ? 'bg-[#2f5f8f]' : 'bg-[#f2f7fa]'}`}><img src={l.svg ?? l.png} alt={l.title} loading="lazy" className="max-h-full max-w-full" /></div>
              <div className="flex items-end justify-between gap-3"><div><div className="font-semibold text-[var(--bw-ink)]">{l.title}</div><div className="text-sm text-[var(--bw-muted)]">{l.use}</div></div>
                <div className="flex gap-1.5"><Save href={l.png} name={`swk-${l.id}.png`} label="PNG" />{l.svg && <Save href={l.svg} name={`swk-${l.id}.svg`} label="SVG" />}</div></div>
            </div>
          ))}
        </div>
        <p className="mb-0 mt-4 text-sm text-[var(--bw-muted)]">Keep empty space around the logo, never stretch it and never change its colours.</p>
      </Card>
    </div>
  )
}

function ListingPost({ posts }: { posts: NonNullable<Kit['posts']> }) {
  const [text, setText] = useState(''), [id, setId] = useState(0), [size, setSize] = useState(posts.sizes[0].id), [label, setLabel] = useState(posts.labels[0])
  const list = useQuery({ queryKey: ['brand-kit-properties', text], queryFn: () => get<{ rows: { id: number; title: string; place: string }[] }>('/api/v1/brand-kit/properties', { q: text }) })
  const rows = list.data?.rows ?? [], pick = rows.find(r => r.id === id) ?? rows[0]
  const url = pick ? `/api/v1/brand-kit/post?${new URLSearchParams({ property: String(pick.id), size, label })}` : ''
  return (
    <Card title="Listing post">
      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="grid content-start gap-3">
          <label className="grid gap-1 text-sm">Find a property<input className="input" value={text} onChange={e => setText(e.target.value)} placeholder="Project, building or unit" /></label>
          <label className="grid gap-1 text-sm">Property<select className="input" value={pick?.id ?? ''} onChange={e => setId(Number(e.target.value))}>{rows.map(r => <option key={r.id} value={r.id}>{r.title}{r.place ? `, ${r.place}` : ''}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">Text on the photo<select className="input" value={label} onChange={e => setLabel(e.target.value)}>{posts.labels.map(l => <option key={l}>{l}</option>)}</select></label>
            <label className="grid gap-1 text-sm">Size<select className="input" value={size} onChange={e => setSize(e.target.value)}>{posts.sizes.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
          </div>
          {url && <a className="btn no-underline" href={url} download={`listing-${pick!.id}-${size}.png`}><Download size={15} /> Download the post</a>}
          <p className="m-0 text-xs text-[var(--bw-muted)]">The photo, price and facts come from the property. An advert in Dubai also needs its Trakheesi permit number in the text.</p>
        </div>
        <div className="grid min-h-60 place-items-center rounded-2xl bg-[var(--bw-soft)] p-5">
          {url ? <img key={url} src={url} alt={`Post for ${pick!.title}`} className="max-h-[460px] max-w-full rounded-lg shadow-[0_24px_50px_-30px_rgba(21,44,62,0.55)]" /> : <EmptyState title="No property found" hint="Try another name, or add the property first." />}
        </div>
      </div>
    </Card>
  )
}
