import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, FileSpreadsheet, MessageSquare, Printer, RotateCcw } from 'lucide-react'
import { corporateFooterDetails } from '@shared/corporate-footer'
import { Modal } from '../../ui/kit'
import { SwkLogo } from '../SwkBrand'
import { useMeta } from '../../lib/meta'
import { clientSignOff } from '@shared/client-contact'
import { useToast } from '../../lib/toast'
import { printRoot } from '../../lib/printRoot'
import { cls, fmtDate } from '../../lib/format'
import { dubaiDay } from '@shared/dates'

/** Ported from Betterway OS: one branded A4 preview for any report or summary, worded for SWK Properties. */

export interface StudioMetricItem { label: string; value: string }
export interface StudioSectionItem {
  id: string
  title: string
  type: 'kv' | 'table' | 'bullets' | 'text'
  kv?: Array<{ label: string; value: string }>
  headers?: string[]
  rows?: string[][]
  bullets?: string[]
  text?: string
}
export interface StudioDocumentPayload {
  title: string
  subtitle?: string
  docCategory?: string
  referenceCode?: string
  clientName?: string
  agentName?: string
  summary?: string
  note?: string
  metrics?: StudioMetricItem[]
  sections: StudioSectionItem[]
  csv?: { filename: string; headers: string[]; rows: Array<Array<string | number>> }
}

export const STUDIO_VISIBILITY = [
  { key: 'logo', label: 'SWK logo', group: 'Header' },
  { key: 'licences', label: 'RERA ORN & trade licence', group: 'Header' },
  { key: 'contact', label: 'Contact bar', group: 'Header' },
  { key: 'ref', label: 'Reference & date', group: 'Header' },
  { key: 'subtitle', label: 'Subtitle', group: 'Header' },
  { key: 'client', label: 'Client & agent block', group: 'Header' },
  { key: 'metrics', label: 'Key figures strip', group: 'Body' },
  { key: 'summary', label: 'Summary', group: 'Body' },
  { key: 'sections', label: 'Tables & sections', group: 'Body' },
  { key: 'note', label: 'Agent note', group: 'Body' },
  { key: 'watermark', label: 'SWK watermark', group: 'Body' },
  { key: 'signature', label: 'Signature & stamp', group: 'Footer' },
  { key: 'disclaimer', label: 'Disclaimer', group: 'Footer' },
  { key: 'footer', label: 'Corporate footer', group: 'Footer' },
] as const
export type StudioVisKey = (typeof STUDIO_VISIBILITY)[number]['key']
type Vis = Record<StudioVisKey, boolean>

const DEFAULT_VIS: Vis = { logo: true, licences: true, contact: true, ref: true, subtitle: true, client: true, metrics: true, summary: true, sections: true, note: true, watermark: true, signature: false, disclaimer: true, footer: true }
const DEFAULT_DISCLAIMER = 'Figures are indicative and based on the data held in SWK OS on the date of issue. They are not an offer, valuation or advice. Property transactions in Dubai are regulated by RERA and the Dubai Land Department.'
const PRESET_KEY = 'swk_doc_studio_preset_v1'

const loadVis = (): Vis => {
  try { return { ...DEFAULT_VIS, ...JSON.parse(localStorage.getItem(PRESET_KEY) || '{}') } } catch { return { ...DEFAULT_VIS } }
}
// Leading = + - @ would run as a formula when the CSV is opened in Excel.
const csvCell = (v: string | number) => { const s = String(v ?? ''); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe }
export const studioCsv = (headers: string[], rows: Array<Array<string | number>>) => [headers, ...rows].map(r => r.map(csvCell).join(',')).join('\n')

export function studioWhatsappText(d: { title: string; ref: string; metrics: StudioMetricItem[]; summary: string }, staffName?: string) {
  return [`*${d.title}*`, d.ref && `Ref: ${d.ref}`, ...d.metrics.map(m => `• ${m.label}: ${m.value}`), d.summary, clientSignOff(staffName)].filter(Boolean).join('\n')
}

export function DocumentPreviewStudio({ open, onClose, document: doc }: { open: boolean; onClose: () => void; document: StudioDocumentPayload | null }) {
  const toast = useToast()
  const { meta, me } = useMeta()
  const co = corporateFooterDetails(meta?.settings ?? {})
  const [tab, setTab] = useState<'show' | 'edit' | 'sections'>('show')
  const [vis, setVis] = useState<Vis>(loadVis)
  const [f, setF] = useState({ title: '', subtitle: '', ref: '', date: '', client: '', agent: '', summary: '', note: '', disclaimer: DEFAULT_DISCLAIMER })
  const [sections, setSections] = useState<Array<StudioSectionItem & { hidden?: boolean }>>([])

  useEffect(() => {
    if (!open || !doc) return
    setF({
      title: doc.title,
      subtitle: doc.subtitle ?? '',
      ref: doc.referenceCode ?? '',
      date: fmtDate(dubaiDay()),
      client: doc.clientName ?? '',
      agent: doc.agentName ?? '',
      summary: doc.summary ?? '',
      note: doc.note ?? '',
      disclaimer: DEFAULT_DISCLAIMER,
    })
    setSections(doc.sections.map(s => ({ ...s })))
  }, [open, doc])

  useEffect(() => { try { localStorage.setItem(PRESET_KEY, JSON.stringify(vis)) } catch { /* private mode */ } }, [vis])

  const metrics = doc?.metrics ?? []
  const shown = useMemo(() => sections.filter(s => !s.hidden), [sections])
  if (!doc) return null

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }))
  const move = (i: number, d: -1 | 1) => setSections(list => { const n = [...list]; const j = i + d; if (j < 0 || j >= n.length) return list; [n[i], n[j]] = [n[j]!, n[i]!]; return n })

  const downloadCsv = () => {
    const c = doc.csv
    if (!c) return
    const url = URL.createObjectURL(new Blob(['\ufeff' + studioCsv(c.headers, c.rows)], { type: 'text/csv;charset=utf-8' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: c.filename })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const copyWhatsapp = async () => {
    try { await navigator.clipboard.writeText(studioWhatsappText({ title: f.title, ref: f.ref, metrics, summary: f.summary }, me?.name)); toast.ok('WhatsApp summary copied') }
    catch { toast.error('Could not copy. Your browser blocked the clipboard.') }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={1240}
      title="Document Studio"
      footer={
        <div className="flex flex-wrap gap-2 justify-end w-full">
          <button className="btn outline sm" onClick={() => setVis({ ...DEFAULT_VIS })}><RotateCcw /> Reset layout</button>
          <button className="btn outline sm" onClick={() => void copyWhatsapp()}><MessageSquare /> Copy for WhatsApp</button>
          {doc.csv && <button className="btn outline sm" onClick={downloadCsv}><FileSpreadsheet /> CSV</button>}
          <button className="btn green sm" onClick={printRoot}><Printer /> Print / Save PDF</button>
        </div>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[300px_1fr] items-start">
        <aside className="no-print grid gap-3">
          <div className="flex gap-1" role="tablist">
            {(['show', 'edit', 'sections'] as const).map(t => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cls('btn sm flex-1', tab === t ? 'green' : 'outline')}>
                {t === 'show' ? 'Show / hide' : t === 'edit' ? 'Edit text' : 'Sections'}
              </button>
            ))}
          </div>
          {tab === 'show' && ['Header', 'Body', 'Footer'].map(g => (
            <fieldset key={g} className="border border-line rounded-xl p-2.5 m-0">
              <legend className="text-[11px] font-bold uppercase tracking-wider px-1">{g}</legend>
              {STUDIO_VISIBILITY.filter(v => v.group === g).map(v => (
                <label key={v.key} className="flex items-center gap-2 py-1 text-[13px] cursor-pointer">
                  <input type="checkbox" checked={vis[v.key]} onChange={e => setVis(p => ({ ...p, [v.key]: e.target.checked }))} /> {v.label}
                </label>
              ))}
            </fieldset>
          ))}
          {tab === 'edit' && (
            <div className="grid gap-2">
              {([['title', 'Title'], ['subtitle', 'Subtitle'], ['ref', 'Reference'], ['date', 'Issue date'], ['client', 'Client'], ['agent', 'Prepared by']] as const).map(([k, l]) => (
                <label key={k} className="grid gap-1 text-[12px] font-semibold">{l}<input className="input" value={f[k]} onChange={set(k)} /></label>
              ))}
              {([['summary', 'Summary'], ['note', 'Agent note'], ['disclaimer', 'Disclaimer']] as const).map(([k, l]) => (
                <label key={k} className="grid gap-1 text-[12px] font-semibold">{l}<textarea className="input" rows={3} value={f[k]} onChange={set(k)} /></label>
              ))}
            </div>
          )}
          {tab === 'sections' && (
            <div className="grid gap-1.5">
              {sections.length === 0 && <p className="text-xs text-muted m-0">This document has no sections.</p>}
              {sections.map((s, i) => (
                <div key={s.id} className="flex items-center gap-1.5 border border-line rounded-xl px-2 py-1.5">
                  <span className={cls('flex-1 text-[13px] truncate', s.hidden && 'line-through text-muted')}>{s.title}</span>
                  <button className="btn ghost icon sm" aria-label={`Move ${s.title} up`} onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp /></button>
                  <button className="btn ghost icon sm" aria-label={`Move ${s.title} down`} onClick={() => move(i, 1)} disabled={i === sections.length - 1}><ArrowDown /></button>
                  <button className="btn ghost icon sm" aria-label={s.hidden ? `Show ${s.title}` : `Hide ${s.title}`} onClick={() => setSections(l => l.map(x => x.id === s.id ? { ...x, hidden: !x.hidden } : x))}>{s.hidden ? <EyeOff /> : <Eye />}</button>
                </div>
              ))}
            </div>
          )}
        </aside>

        <div className="overflow-auto">
          <article data-print-root data-keep-white className="studio-paper relative mx-auto bg-white text-[#162b3d] shadow-md" style={{ width: '210mm', minHeight: '297mm', padding: '16mm 15mm' }}>
            {vis.watermark && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center opacity-[0.05]">
                <SwkLogo style={{ width: '60%' }} />
              </div>
            )}
            <header className="relative flex items-start justify-between gap-4 border-b-2 border-[#35658f] pb-3">
              <div>
                {vis.logo && <SwkLogo style={{ height: 42 }} />}
                {vis.licences && <div className="text-[10px] mt-1 text-[#3a4853]">RERA ORN {co.orn} · Trade Licence {co.tradeLicense}</div>}
              </div>
              <div className="text-right text-[10.5px] text-[#3a4853]">
                {vis.contact && <><div>{co.addressLine1}</div><div>{co.addressLine2}</div><div>{co.phone} · {co.email}</div></>}
                {vis.ref && <div className="mt-1 font-semibold text-[#162b3d]">{f.ref && <>Ref {f.ref} · </>}{f.date}</div>}
              </div>
            </header>

            <section className="relative mt-5">
              {doc.docCategory && <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#096ca3]">{doc.docCategory}</div>}
              <h1 className="m-0 text-[22px] font-bold leading-tight">{f.title}</h1>
              {vis.subtitle && f.subtitle && <p className="m-0 mt-1 text-[13px] text-[#3a4853]">{f.subtitle}</p>}
            </section>

            {vis.client && (f.client || f.agent) && (
              <section className="relative mt-4 grid grid-cols-2 gap-3 text-[12px]">
                {f.client && <div className="rounded-lg bg-[#f4f9fc] p-2.5"><div className="text-[10px] uppercase text-[#3a4853]">Client</div><b>{f.client}</b></div>}
                {f.agent && <div className="rounded-lg bg-[#f4f9fc] p-2.5"><div className="text-[10px] uppercase text-[#3a4853]">Prepared by</div><b>{f.agent}</b></div>}
              </section>
            )}

            {vis.metrics && metrics.length > 0 && (
              <section className="relative mt-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(metrics.length, 4)}, 1fr)` }}>
                {metrics.map(m => (
                  <div key={m.label} className="rounded-lg border border-[#d4e4ee] p-2.5">
                    <div className="text-[10px] uppercase text-[#3a4853]">{m.label}</div>
                    <div className="text-[16px] font-bold">{m.value}</div>
                  </div>
                ))}
              </section>
            )}

            {vis.summary && f.summary && <p className="relative mt-4 text-[12.5px] leading-relaxed whitespace-pre-line">{f.summary}</p>}

            {vis.sections && shown.map(s => (
              <section key={s.id} className="relative mt-5 break-inside-avoid">
                <h2 className="m-0 mb-2 text-[13px] font-bold uppercase tracking-wider text-[#096ca3]">{s.title}</h2>
                {s.type === 'text' && <p className="m-0 text-[12px] whitespace-pre-line">{s.text}</p>}
                {s.type === 'bullets' && <ul className="m-0 pl-5 text-[12px]">{s.bullets?.map((b, i) => <li key={i}>{b}</li>)}</ul>}
                {s.type === 'kv' && (
                  <table className="w-full text-[12px]"><tbody>{s.kv?.map((r, i) => <tr key={i} className="border-b border-[#dfe9ef]"><td className="py-1 text-[#3a4853]">{r.label}</td><td className="py-1 text-right font-semibold">{r.value}</td></tr>)}</tbody></table>
                )}
                {s.type === 'table' && (
                  <table className="w-full text-[11px] border-collapse">
                    <thead><tr>{s.headers?.map(h => <th key={h} className="text-left bg-[#2f5f8f] text-white px-1.5 py-1">{h}</th>)}</tr></thead>
                    <tbody>{s.rows?.map((r, i) => <tr key={i} className="border-b border-[#dfe9ef]">{r.map((c, j) => <td key={j} className="px-1.5 py-1">{c}</td>)}</tr>)}</tbody>
                  </table>
                )}
              </section>
            ))}

            {vis.note && f.note && <div className="relative mt-5 rounded-lg border border-[#d4e4ee] bg-[#f4f9fc] p-3 text-[12px] whitespace-pre-line"><b>Agent note: </b>{f.note}</div>}

            {vis.signature && (
              <section className="relative mt-10 grid grid-cols-2 gap-10 text-[11px]">
                <div className="border-t border-[#2f5f8f] pt-1">Authorised signatory · {co.name}</div>
                <div className="border-t border-[#2f5f8f] pt-1">Company stamp</div>
              </section>
            )}
            {vis.disclaimer && f.disclaimer && <p className="relative mt-6 text-[9.5px] text-[#3a4853] leading-snug">{f.disclaimer}</p>}
            {vis.footer && (
              <footer className="relative mt-6 border-t border-[#d4e4ee] pt-2 text-[9.5px] text-[#3a4853] flex justify-between gap-3">
                <span>{co.name} · {co.address}</span>
                <span>{co.primaryWebsite}</span>
              </footer>
            )}
          </article>
        </div>
      </div>
    </Modal>
  )
}
