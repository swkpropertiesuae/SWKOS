import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Clapperboard, ImagePlus, Link2, Loader2, Sparkles, Upload } from 'lucide-react'
import type { ProjectMediaItem } from '@shared/media'
import { fetchAuthBlob, get, upload } from '../lib/api'
import { deliverBlob } from '../lib/previewGate'
import { useToast } from '../lib/toast'
import {
  blobToSources,
  launchVideoSupported,
  renderFloorPlan3D,
  renderLaunchVideo,
  renderSocialPost,
  type LaunchFormat,
  type LaunchSource,
  type LaunchText,
} from '../lib/launchMedia'
import { AuthImg } from './AuthMedia'
import { ShareWithClient } from './ShareWithClient'

const usable = (it: ProjectMediaItem) =>
  (it.kind === 'photo' || it.kind === 'floorplan' || it.kind === 'brochure') &&
  (/^image\//.test(it.mime || '') || it.mime === 'application/pdf' || /\.(jpe?g|png|webp|avif|gif|pdf)(\?|$)/i.test(it.url) || it.url.startsWith('/api/'))

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'launch'

async function fetchItemBlob(it: ProjectMediaItem): Promise<Blob> {
  if (it.url.startsWith('/api/')) return (await fetchAuthBlob(it.url)).blob
  const res = await fetch(it.url, { mode: 'cors' })
  if (!res.ok) throw new Error(`Could not load ${it.title || 'image'}`)
  return res.blob()
}

/**
 * Free launch media: pick renders, floor plans or the brochure and get a cinematic video,
 * a 3D floor plan image and social posts. Everything is drawn in this browser, shown in the
 * preview gate first, and can be saved back to the project with one click.
 */
export function LaunchMediaGenerator({
  entity,
  id,
  items,
  canEdit,
  onSaved,
}: {
  entity: string
  id: number
  items: ProjectMediaItem[]
  canEdit: boolean
  onSaved: () => void
}) {
  const toast = useToast()
  const rec = useQuery({ queryKey: ['rec', entity, id], queryFn: () => get<Record<string, any>>(`/api/e/${entity}/${id}`) })
  const choices = useMemo(() => items.filter(usable), [items])
  const [picked, setPicked] = useState<string[]>([])
  const [text, setText] = useState<LaunchText>({ title: '', subtitle: '', price: '', cta: 'Book your private viewing', contact: 'SWK Properties · swkpropertiesuae.com' })
  const [format, setFormat] = useState<LaunchFormat>('story')
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [last, setLast] = useState<{ blob: Blob; name: string; kind: 'video' | 'photo' } | null>(null)
  const [sharing, setSharing] = useState(false)
  const previewRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const r = rec.data
    if (!r) return
    setText(t => ({
      ...t,
      title: t.title || r.project_name || r.title || r.name || '',
      subtitle: t.subtitle || [r._labels?.community_ref || r.sub_community, r.handover_quarter && `Handover ${r.handover_quarter}`].filter(Boolean).join(' · '),
      price: t.price || (Number(r.price) > 0 ? `From AED ${Number(r.price).toLocaleString('en-AE', { maximumFractionDigits: 0 })}` : r.payment_plan ? `${r.payment_plan} payment plan` : ''),
    }))
  }, [rec.data])

  useEffect(() => {
    if (!picked.length && choices.length) setPicked(choices.slice(0, 6).map(c => c.id))
  }, [choices, picked.length])

  const toggle = (cid: string) => setPicked(p => (p.includes(cid) ? p.filter(x => x !== cid) : [...p, cid]))

  const loadSources = async (extra: File[] = []): Promise<LaunchSource[]> => {
    const out: LaunchSource[] = []
    for (const it of choices.filter(c => picked.includes(c.id))) {
      try {
        out.push(...(await blobToSources(await fetchItemBlob(it), it.title || it.url, it.kind !== 'photo')))
      } catch {
        toast.error(`Skipped ${it.title || 'one file'}: it could not be read`)
      }
    }
    for (const f of extra) out.push(...(await blobToSources(f, f.name, /plan|layout/i.test(f.name) || f.type === 'application/pdf')))
    return out
  }

  const run = async (what: 'video' | 'plan' | 'post', extra: File[] = []) => {
    if (!text.title.trim()) return toast.error('Add the project or unit name first')
    setBusy(what)
    setProgress(0)
    try {
      const sources = await loadSources(extra)
      if (!sources.length) throw new Error('Pick at least one render, floor plan or brochure (or add pictures from this device).')
      const base = slug(text.title)
      if (what === 'video') {
        const { blob, ext } = await renderLaunchVideo(sources.slice(0, 10), text, format, setProgress, previewRef.current)
        const name = `${base}-launch-${format}.${ext}`
        setLast({ blob, name, kind: 'video' })
        deliverBlob(blob, name)
      } else if (what === 'plan') {
        const plan = sources.find(s => s.floorPlan) ?? sources[0]!
        const blob = await renderFloorPlan3D(plan, text)
        setLast({ blob, name: `${base}-floor-plan-3d.png`, kind: 'photo' })
        deliverBlob(blob, `${base}-floor-plan-3d.png`)
      } else {
        const img = sources.find(s => !s.floorPlan) ?? sources[0]!
        const fmt = format === 'square' ? 'square' : 'story'
        const blob = await renderSocialPost(img, text, fmt)
        setLast({ blob, name: `${base}-${fmt}.png`, kind: 'photo' })
        deliverBlob(blob, `${base}-${fmt}.png`)
      }
    } catch (e: any) {
      toast.error(e.message || 'Could not create the media')
    } finally {
      setBusy(null)
    }
  }

  const saveToProject = async () => {
    if (!last) return
    try {
      const file = new File([last.blob], last.name, { type: last.blob.type })
      await upload([file], { kind: last.kind, category: last.kind === 'video' ? 'Project Launch Film' : '3D Render' }, `/api/media/${entity}/${id}/upload`)
      toast.ok('Saved to this project’s media')
      setLast(null)
      onSaved()
    } catch (e: any) {
      toast.error(e.message || 'Could not save to the project')
    }
  }

  const set = (k: keyof LaunchText) => (e: React.ChangeEvent<HTMLInputElement>) => setText(t => ({ ...t, [k]: e.target.value }))
  const canVideo = launchVideoSupported()

  return (
    <section className="card p-4 sm:p-5" aria-label="Launch media generator">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Sparkles size={16} className="text-champ" /> Launch media generator</div>
          <p className="m-0 mt-0.5 text-[12.5px] text-muted">Free and made in this browser: a cinematic video, a 3D floor plan and social posts from your renders, floor plans or brochure. You see each file before it is saved.</p>
        </div>
        {(entity === 'properties' || entity === 'units') && (
          <button type="button" className="btn outline sm" onClick={() => setSharing(true)}><Link2 size={14} /> Client link</button>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="grid gap-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label><span className="label">Project or unit name</span><input className="input" value={text.title} onChange={set('title')} maxLength={80} /></label>
            <label><span className="label">Area · handover</span><input className="input" value={text.subtitle} onChange={set('subtitle')} maxLength={80} /></label>
            <label><span className="label">Price line</span><input className="input" value={text.price} onChange={set('price')} maxLength={60} /></label>
            <label><span className="label">Call to action</span><input className="input" value={text.cta} onChange={set('cta')} maxLength={40} /></label>
            <label className="sm:col-span-2"><span className="label">Contact on the last frame</span><input className="input" value={text.contact} onChange={set('contact')} maxLength={70} /></label>
          </div>

          <div>
            <div className="label">Pictures to use ({picked.length} picked)</div>
            {choices.length ? (
              <div className="mt-1 flex gap-2 overflow-x-auto pb-1">
                {choices.map(c => {
                  const on = picked.includes(c.id)
                  const isImg = c.mime !== 'application/pdf' && !/\.pdf(\?|$)/i.test(c.url)
                  return (
                    <button key={c.id} type="button" onClick={() => toggle(c.id)} aria-pressed={on} title={c.title || c.kind}
                      className={`relative h-20 w-28 shrink-0 cursor-pointer overflow-hidden rounded-[12px] border-2 bg-soft p-0 ${on ? 'border-[var(--ios-tint,#0a66d6)]' : 'border-transparent opacity-70'}`}>
                      {isImg ? <AuthImg src={c.url} alt={c.title || ''} className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center text-[11px] text-muted">PDF · {c.kind === 'floorplan' ? 'Plan' : 'Brochure'}</span>}
                      <span className="absolute bottom-1 left-1 rounded-full bg-black/60 px-1.5 text-[10px] text-white">{c.kind === 'photo' ? 'Render' : c.kind === 'floorplan' ? 'Plan' : 'Brochure'}</span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <p className="m-0 mt-1 text-[12.5px] text-muted">No renders, plans or brochure on this record yet. Upload them above, or add pictures from this device below.</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-[12px] border border-line bg-soft p-0.5" role="group" aria-label="Size">
              {(['story', 'square', 'wide'] as const).map(f => (
                <button key={f} type="button" onClick={() => setFormat(f)} aria-pressed={format === f}
                  className={`cursor-pointer rounded-[10px] border-0 px-3 py-1.5 text-[12.5px] font-medium ${format === f ? 'bg-card text-ink shadow-sm' : 'bg-transparent text-muted'}`}>
                  {f === 'story' ? 'Reel 9:16' : f === 'square' ? 'Post 1:1' : 'Wide 16:9'}
                </button>
              ))}
            </div>
            <button type="button" className="btn sm" disabled={!!busy || !canVideo} onClick={() => void run('video')} title={canVideo ? '' : 'This browser cannot record video'}>
              {busy === 'video' ? <Loader2 size={14} className="animate-spin" /> : <Clapperboard size={14} />} {busy === 'video' ? `Recording ${Math.round(progress * 100)}%` : 'Make video'}
            </button>
            <button type="button" className="btn outline sm" disabled={!!busy} onClick={() => void run('plan')}>
              {busy === 'plan' ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />} 3D floor plan
            </button>
            <button type="button" className="btn outline sm" disabled={!!busy} onClick={() => void run('post')}>
              {busy === 'post' ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />} Social post
            </button>
            <label className="btn outline sm cursor-pointer">
              <Upload size={14} /> From this device
              <input type="file" hidden multiple accept="image/*,application/pdf" onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) void run('video', f) }} />
            </label>
          </div>
          {last && canEdit && (
            <div className="flex flex-wrap items-center gap-2 rounded-[12px] bg-soft px-3 py-2 text-[12.5px]">
              <span className="min-w-0 flex-1 truncate text-body">Ready: {last.name}</span>
              <button type="button" className="btn sm" onClick={() => void saveToProject()}>Save to project media</button>
              <button type="button" className="btn outline sm" onClick={() => setLast(null)}>Discard</button>
            </div>
          )}
        </div>

        <div className="grid place-items-center rounded-[16px] bg-[#0b0d12] p-2">
          <canvas ref={previewRef} className="max-h-[340px] max-w-full rounded-[10px]" style={{ aspectRatio: format === 'story' ? '9 / 16' : format === 'square' ? '1 / 1' : '16 / 9', background: '#111824' }} aria-label="Video preview while recording" />
        </div>
      </div>
      {sharing && <ShareWithClient entity={entity} ids={[id]} label={text.title || 'Selected for you'} onClose={() => setSharing(false)} />}
    </section>
  )
}
