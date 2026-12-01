import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, EyeOff, MousePointerClick, PencilLine, RotateCcw, ShieldCheck } from 'lucide-react'
import { del, get, put } from '../lib/api'
import { useToast } from '../lib/toast'
import { cls } from '../lib/format'

/**
 * The review step before a document is printed, downloaded or e-mailed to a client.
 *  - Parts: every block marked data-doc-part (letterhead, watermark, recipient, totals, bank details, terms, footer…) can be shown or hidden.
 *  - Hide blocks: click any row, paragraph, box or picture to hide it (click again to bring it back).
 *  - Edit text: type over any text on the page.
 * For a saved record the choices are stored on the server (/api/document-review), so the browser print, the PDF
 * download and the PDF e-mailed to the client all show the reviewed version. Edits are plain text only.
 */
export interface Review { hidden_parts: string[]; hidden: { key: string; orig: string }[]; edits: { key: string; orig: string; text: string }[] }
const EMPTY: Review = { hidden_parts: [], hidden: [], edits: [] }
const LEAF = 'h1,h2,h3,h4,h5,p,li,td,th,dt,dd,b,strong,span,div,small,em,label,a'
const BLOCK = 'tr,li,p,h1,h2,h3,h4,.box,.document-recipient,.document-issuance,.swk-lh-ref,img,table'
const text = (el: Element) => (el.tagName === 'IMG' ? `img:${(el as HTMLImageElement).alt || (el as HTMLImageElement).src.split('/').pop()?.split('?')[0]}` : (el.textContent ?? '').trim().slice(0, 4000))
const PART_LABEL: Record<string, string> = {
  letterhead: 'Letterhead', watermark: 'Watermark', reference: 'Reference & date', recipient: 'Recipient', title: 'Title',
  details: 'Details', words: 'Amount in words', signatures: 'Signature lines', notice: 'Notice, seal & signature', footer: 'Footer',
}
const labelOf = (el: Element, part: string) => (el as HTMLElement).dataset.docLabel || PART_LABEL[part] || part.replace(/^box:/, '').replace(/[-_]/g, ' ')

/** Give every text leaf and every block of the sheet a stable key (document order). Done once per render of the
 *  data, on the untouched page, so the keys are the same here and on the server that renders the PDF. */
function annotate(root: HTMLElement, renderKey: string) {
  if (root.dataset.docAnnotated === renderKey) return
  root.querySelectorAll<HTMLElement>('[data-doc-edit],[data-doc-block]').forEach(el => { delete el.dataset.docEdit; delete el.dataset.docBlock })
  root.dataset.docAnnotated = renderKey
  let k = 0, b = 0
  root.querySelectorAll<HTMLElement>(LEAF).forEach(el => {
    if (el.closest('.no-print')) return
    const t = (el.textContent ?? '').trim()
    if (!t) return
    if ([...el.children].some(c => c.tagName !== 'BR' && (c.textContent ?? '').trim())) return
    el.dataset.docEdit = `k${k++}`
    if (el.dataset.docOrig === undefined) el.dataset.docOrig = t.slice(0, 4000)
  })
  root.querySelectorAll<HTMLElement>(BLOCK).forEach(el => {
    if (el.closest('.no-print')) return
    el.dataset.docBlock = `b${b++}`
    if (el.dataset.docBlockOrig === undefined) el.dataset.docBlockOrig = text(el)
  })
}

function apply(root: HTMLElement, r: Review) {
  root.querySelectorAll('.doc-hidden').forEach(el => el.classList.remove('doc-hidden', 'doc-was-hidden'))
  for (const part of r.hidden_parts) root.querySelectorAll(`[data-doc-part="${CSS.escape(part)}"]`).forEach(el => el.classList.add('doc-hidden', 'doc-was-hidden'))
  for (const h of r.hidden) {
    const el = root.querySelector<HTMLElement>(`[data-doc-block="${CSS.escape(h.key)}"]`) ?? root.querySelector<HTMLElement>(`[data-doc-edit="${CSS.escape(h.key)}"]`)
    if (el && (el.dataset.docBlockOrig ?? el.dataset.docOrig) === h.orig) el.classList.add('doc-hidden', 'doc-was-hidden')
  }
  for (const e of r.edits) {
    const el = root.querySelector<HTMLElement>(`[data-doc-edit="${CSS.escape(e.key)}"]`)
    if (el && el.dataset.docOrig === e.orig && el.innerText !== e.text) { el.innerText = e.text; el.classList.add('doc-edited') }
  }
}

export function useDocumentReview(sheet: RefObject<HTMLElement | null>, target: { entity: string; id?: number } | null, contentReady: boolean, renderKey: string) {
  const qc = useQueryClient()
  const key = ['document-review', target?.entity, target?.id]
  const q = useQuery({ queryKey: key, enabled: !!target?.id, queryFn: () => get<Review & { updated_by_name?: string; updated_at?: string }>(`/api/document-review/${target!.entity}/${target!.id}`) })
  const [local, setLocal] = useState<Review>(EMPTY)
  const [applied, setApplied] = useState(false)
  const review = target?.id ? (q.data ?? (q.isLoading ? null : EMPTY)) : local
  useEffect(() => { setApplied(false) }, [target?.entity, target?.id])
  useEffect(() => {
    const root = sheet.current
    if (!root || !contentReady || !review) return
    annotate(root, renderKey); apply(root, review); setApplied(true)
  }, [sheet, contentReady, review, renderKey])
  const save = useCallback(async (full: Review) => {
    const next: Review = { hidden_parts: full.hidden_parts, hidden: full.hidden, edits: full.edits }
    if (!target?.id) { setLocal(next); return }
    qc.setQueryData(key, (old: any) => ({ ...(old ?? {}), ...next }))
    await put(`/api/document-review/${target.entity}/${target.id}`, next)
  }, [target?.entity, target?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const reset = useCallback(async () => {
    if (!target?.id) { setLocal(EMPTY); return }
    await del(`/api/document-review/${target.entity}/${target.id}`)
    await qc.invalidateQueries({ queryKey: key })
    window.location.reload()
  }, [target?.entity, target?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return { review: review ?? EMPTY, applied: !target?.id ? contentReady : applied, save, reset, savedBy: q.data?.updated_by_name ?? null, persistent: !!target?.id }
}

export function DocumentReviewBar({ sheet, state, canEdit }: { sheet: RefObject<HTMLElement | null>; state: ReturnType<typeof useDocumentReview>; canEdit: boolean }) {
  const toast = useToast()
  const [mode, setMode] = useState<'view' | 'edit' | 'pick'>('view')
  const [parts, setParts] = useState<{ part: string; label: string }[]>([])
  const reviewRef = useRef(state.review)
  const pending = useRef(false)
  if (!pending.current) reviewRef.current = state.review
  const timer = useRef<number | null>(null)
  const persist = useCallback((next: Review) => {
    reviewRef.current = next; pending.current = true // later changes build on this one, even before it is saved
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { state.save(reviewRef.current).catch((e: any) => toast.error(e.message ?? 'Could not save the review')).finally(() => { pending.current = false }) }, 400)
  }, [state, toast])

  // the parts present on this document
  useEffect(() => {
    const root = sheet.current; if (!root || !state.applied) return
    const seen = new Map<string, string>()
    root.querySelectorAll<HTMLElement>('[data-doc-part]').forEach(el => { const p = el.dataset.docPart!; if (!seen.has(p)) seen.set(p, labelOf(el, p)) })
    setParts([...seen.entries()].map(([part, label]) => ({ part, label })))
  }, [sheet, state.applied])

  // edit / pick modes on the sheet
  useEffect(() => {
    const root = sheet.current; if (!root) return
    root.classList.toggle('doc-review-edit', mode === 'edit')
    root.classList.toggle('doc-review-pick', mode === 'pick')
    const leaves = root.querySelectorAll<HTMLElement>('[data-doc-edit]')
    leaves.forEach(el => { if (mode === 'edit') { el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true' } else el.removeAttribute('contenteditable') })
    if (mode === 'edit') {
      const onBlur = (ev: FocusEvent) => {
        const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-doc-edit]'); if (!el) return
        const key = el.dataset.docEdit!, orig = el.dataset.docOrig ?? '', now = el.innerText
        const edits = reviewRef.current.edits.filter(e => e.key !== key)
        if (now.trim() !== orig) { edits.push({ key, orig, text: now.slice(0, 8000) }); el.classList.add('doc-edited') } else el.classList.remove('doc-edited')
        persist({ ...reviewRef.current, edits })
      }
      root.addEventListener('focusout', onBlur)
      return () => root.removeEventListener('focusout', onBlur)
    }
    if (mode === 'pick') {
      const onClick = (ev: MouseEvent) => {
        const t = ev.target as HTMLElement
        const el = t.closest<HTMLElement>('[data-doc-block]') ?? t.closest<HTMLElement>('[data-doc-edit]')
        if (!el || !root.contains(el)) return
        ev.preventDefault(); ev.stopPropagation()
        const key = el.dataset.docBlock ?? el.dataset.docEdit!, orig = el.dataset.docBlockOrig ?? el.dataset.docOrig ?? ''
        const exists = reviewRef.current.hidden.some(h => h.key === key)
        const hidden = exists ? reviewRef.current.hidden.filter(h => h.key !== key) : [...reviewRef.current.hidden, { key, orig }]
        el.classList.toggle('doc-hidden', !exists); el.classList.toggle('doc-was-hidden', !exists)
        persist({ ...reviewRef.current, hidden })
      }
      root.addEventListener('click', onClick, true)
      return () => root.removeEventListener('click', onClick, true)
    }
  }, [mode, sheet, persist, state.applied])

  const togglePart = (part: string) => {
    const cur = reviewRef.current
    const on = cur.hidden_parts.includes(part)
    const hidden_parts = on ? cur.hidden_parts.filter(p => p !== part) : [...cur.hidden_parts, part]
    sheet.current?.querySelectorAll(`[data-doc-part="${CSS.escape(part)}"]`).forEach(el => el.classList.toggle('doc-hidden', !on))
    persist({ ...cur, hidden_parts })
  }
  const changes = state.review.hidden_parts.length + state.review.hidden.length + state.review.edits.length
  const modes = useMemo(() => ([['view', 'Preview', Eye], ['pick', 'Hide blocks', MousePointerClick], ['edit', 'Edit text', PencilLine]] as const), [])
  return (
    <section className="no-print cbx-pane mb-4 grid gap-3 p-4" aria-label="Review before sending">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="cbx-h2 flex items-center gap-2"><ShieldCheck size={16} /> Review before sending or downloading</h2>
        <span className="cbx-faint text-[12px]">{state.persistent ? 'Saved with this document: the PDF download and the e-mail to the client use this version.' : 'Applies to this print only.'}{state.savedBy ? ` Last changed by ${state.savedBy}.` : ''}</span>
        {canEdit && <div className="cbx-seg ml-auto" role="tablist" aria-label="Review mode">
          {modes.map(([m, l, I]) => <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}><I size={13} /> {l}</button>)}
        </div>}
      </div>
      {parts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Show or hide parts">
          <span className="cbx-faint mr-1 text-[12px] font-semibold">Show on the document:</span>
          {parts.map(p => {
            const hidden = state.review.hidden_parts.includes(p.part)
            return <button key={p.part} type="button" disabled={!canEdit} aria-pressed={!hidden} onClick={() => togglePart(p.part)} className={cls('inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold', hidden ? 'bg-[var(--cb-well)] text-[var(--cb-faint)] line-through' : 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)]')}>{hidden ? <EyeOff size={12} /> : <Eye size={12} />}{p.label}</button>
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        {mode === 'pick' && <span className="cbx-chip warn">Click any row, paragraph, box or picture to hide it. Hidden blocks show faded here and disappear when printed.</span>}
        {mode === 'edit' && <span className="cbx-chip">Click any text and type. Changes are saved when you click elsewhere.</span>}
        <span className="cbx-faint">{changes ? `${state.review.hidden_parts.length} parts hidden · ${state.review.hidden.length} blocks hidden · ${state.review.edits.length} texts edited` : 'Nothing changed: the document prints exactly as recorded.'}</span>
        {canEdit && changes > 0 && <button type="button" className="btn ghost sm ml-auto" onClick={() => void state.reset()}><RotateCcw size={13} /> Undo all changes</button>}
      </div>
    </section>
  )
}
