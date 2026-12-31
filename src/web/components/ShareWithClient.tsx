import { useState } from 'react'
import { Copy, ExternalLink, Mail, MessageCircle, Share2, Sparkles } from 'lucide-react'
import { get, post } from '../lib/api'
import { useToast } from '../lib/toast'
import { useMeta } from '../lib/meta'
import { clientContact } from '@shared/client-contact'
import { Modal } from '../ui/kit'
import { CustomSelect } from './CustomSelect'

export const SHAREABLE_ENTITIES = new Set(['properties', 'units', 'website_listings', 'developers', 'communities'])

/** Create a client dossier link for one or more projects, developers, or communities and send by WhatsApp, e-mail or copy. */
export function ShareWithClient({ entity, ids, label, onClose }: { entity: string; ids: number[]; label: string; onClose: () => void }) {
  const toast = useToast(), contact = clientContact(useMeta().me?.name)
  const [client, setClient] = useState(''), [title, setTitle] = useState(label), [days, setDays] = useState(30)
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false)
  const [customMsg, setCustomMsg] = useState('')
  const [isBroadcast, setIsBroadcast] = useState(false)
  const canOffPlanShowcase = entity === 'properties' && ids.length === 1
  const noun = entity === 'developers' ? 'developer dossier' : entity === 'communities' ? 'community investment guide' : ids.length > 1 ? `${ids.length} projects` : 'the project'
  const buildDefaultMsg = (shareUrl: string) =>
    `${client ? `Dear ${client}, ` : ''}please find ${noun} selected for you by SWK Properties (with Brochure PDF, Payment Plan, PPTX Deck & 3D Tour): ${shareUrl}\n\n${contact.name}, ${contact.phone}\nSWK Properties LLC`
  const create = async () => {
    setBusy(true)
    try {
      const r = await post<{ path: string }>('/api/share-links', { entity, ids, title: title || undefined, client_name: client || undefined, expires_days: days })
      const full = window.location.origin + r.path
      setIsBroadcast(false)
      setUrl(full)
      setCustomMsg(buildDefaultMsg(full))
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const createOffPlanBroadcast = async () => {
    if (!canOffPlanShowcase) return
    setBusy(true)
    try {
      const r = await get<{ url: string; path: string; whatsappMessage: string }>('/api/promo/sign-link', { id: ids[0] })
      const liveFull = typeof window !== 'undefined' ? `${window.location.origin}${r.path}` : r.url
      const msg = r.whatsappMessage.replace(r.url, () => liveFull)
      setIsBroadcast(true)
      setUrl(liveFull)
      setCustomMsg(client ? `Dear ${client},\n\n${msg}` : msg)
    } catch (e: any) {
      toast.error(e.message || 'Off-plan showcase link is available for active off-plan projects')
    } finally {
      setBusy(false)
    }
  }
  const text = customMsg || buildDefaultMsg(url)
  return (
    <Modal open onClose={onClose} title={isBroadcast ? 'Off-Plan Showcase & WhatsApp Broadcast' : 'Share with client'} width={560}
      footer={url ? <><div className="flex-1" /><button className="btn outline" onClick={onClose}>Done</button></> : <><div className="flex-1" /><button className="btn outline" onClick={onClose}>Cancel</button>{canOffPlanShowcase && <button className="btn outline" disabled={busy} onClick={() => void createOffPlanBroadcast()}><Sparkles size={14} /> Off-Plan WhatsApp Broadcast</button>}<button className="web-btn" disabled={busy} onClick={() => void create()}><Share2 size={14} /> Create link</button></>}>
      {!url ? (
        <div className="grid gap-3">
          <p className="m-0 text-[13.5px] text-body leading-relaxed">
            Generates an official SWK Properties client dossier where <strong>every photo is watermarked with the official SWK Logo &amp; Icon</strong>, complete with an interactive <strong>3D architectural model</strong>, <strong>voice-narrated cinema video tour</strong>, and UAE mortgage / DLD calculator. Internal notes and commission never leave the OS.
          </p>
          {canOffPlanShowcase && (
            <div className="rounded-xl border border-[#1273C5]/25 bg-[#0E1925]/[0.04] p-3 text-[12.5px] text-body">
              <strong className="text-[#0C2645]">Tip:</strong> Click <strong>Off-Plan WhatsApp Broadcast</strong> below to mint a signed mobile-first Deal Room link (<code className="text-xs">/p/…</code>) with the ready-to-send emoji WhatsApp broadcast message.
            </div>
          )}
          <p className="m-0 text-[13.5px] text-body">The client sees <strong>{contact.name}, {contact.phone}</strong>.</p>
          <label><span className="label">Client name (optional)</span><input className="input" value={client} onChange={e => setClient(e.target.value)} placeholder="e.g. Mr Ahmed" /></label>
          <label><span className="label">Brochure title</span><input className="input" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} /></label>
          <label><span className="label">Link valid for</span><CustomSelect className="select" value={days} onChange={e => setDays(Math.max(1, Number(e.target.value) || 30))}>{[7, 14, 30, 60, 90].map(d => <option key={d} value={d}>{d} days</option>)}</CustomSelect></label>
          <p className="m-0 text-[12px] text-muted">{ids.length} {ids.length === 1 ? 'listing' : 'listings'} selected. Watermark protection &amp; expiry are enforced server-side.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="flex items-center gap-2 rounded-2xl border border-[#d3e4f0] bg-[#f3f8fb] p-2 pl-4"><span className="min-w-0 flex-1 truncate font-mono text-[12.5px]">{url}</span><button className="btn outline sm" onClick={async () => { try { await navigator.clipboard?.writeText(url); toast.ok('Link copied') } catch { toast.error('Could not copy link') } }}><Copy size={14} /> Copy</button></div>
          <label className="grid gap-1">
            <span className="label">{isBroadcast ? 'Off-Plan WhatsApp Broadcast (editable)' : 'Edit client message before sending'}</span>
            <textarea className="input min-h-[150px] text-[12.5px] leading-relaxed" value={text} onChange={e => setCustomMsg(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn outline" onClick={async () => { try { await navigator.clipboard?.writeText(text); toast.ok('Broadcast message copied') } catch { toast.error('Could not copy') } }}><Copy size={14} /> Copy Message</button>
            <a className="web-btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> WhatsApp</a>
            <a className="web-btn light" href={`mailto:?subject=${encodeURIComponent(title || 'Properties selected for you')}&body=${encodeURIComponent(text)}`}><Mail size={14} /> E-mail</a>
            <a className="web-btn light" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Preview</a>
          </div>
        </div>
      )}
    </Modal>
  )
}
