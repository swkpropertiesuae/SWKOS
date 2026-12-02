import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Edit3,
  Eye,
  EyeOff,
  FilePlus,
  FileSpreadsheet,
  GripVertical,
  Layers,
  LayoutTemplate,
  Move,
  Plus,
  StickyNote,
  Table,
  Trash2,
  X,
} from 'lucide-react'
import { get, put } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'
import { Modal } from '../ui/kit'

export const TOGGLE_SWK_PAGE_EDIT = 'swk:toggle-page-edit'

type BlockKind = 'spreadsheet' | 'table' | 'dashboard' | 'checklist' | 'note'
type StickyTone = 'yellow' | 'sky' | 'mint' | 'coral' | 'lilac'

interface CustomBlock {
  id: string
  kind: BlockKind
  title: string
  headers?: string[]
  rows?: string[][]
  metrics?: Array<{ label: string; value: string; hint?: string }>
  items?: Array<{ id: string; text: string; done: boolean }>
  body?: string
}

interface CustomSubPage {
  id: string
  title: string
  blocks: CustomBlock[]
}

interface AddedSection {
  id: string
  title: string
  body: string
  position: 'top' | 'bottom'
  tone: 'plain' | 'navy' | 'sky' | 'note'
  pages: CustomSubPage[]
}

interface FreeStickyNote {
  id: string
  title: string
  body: string
  color: StickyTone
  xPct: number
  yPx: number
}

interface PageLayout {
  hidden: string[]
  renamed: Record<string, { title: string }>
  added: AddedSection[]
  freeStickies: FreeStickyNote[]
}

const EMPTY_LAYOUT: PageLayout = { hidden: [], renamed: {}, added: [], freeStickies: [] }
const layoutCache = new Map<string, PageLayout>()

const NOTE_BG: Record<StickyTone, { bg: string; ink: string }> = {
  yellow: { bg: '#f8ecc2', ink: '#3b2e07' },
  sky: { bg: '#cfe5f7', ink: '#0A192F' },
  mint: { bg: '#d4efe2', ink: '#0b3326' },
  coral: { bg: '#f9d4cc', ink: '#4a170c' },
  lilac: { bg: '#e2daf7', ink: '#261947' },
}
const NOTE_KEYS: StickyTone[] = ['yellow', 'sky', 'mint', 'coral', 'lilac']

const SECTION_SEL = '[data-swk-section], .swk-tint-panel, .swk-gloss-black, .card, .panel, .cbx-pane'

const uid = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
const slugKey = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48)

function createStarterBlock(kind: BlockKind): CustomBlock {
  if (kind === 'spreadsheet') {
    return {
      id: uid('blk'),
      kind,
      title: 'Excel Sheet',
      headers: ['Item / Unit', 'Client / Party', 'Amount (AED)', 'Status'],
      rows: [
        ['Dubai Marina · 2BR', 'Pending', '2,450,000', 'Active'],
        ['Business Bay · 1BR', 'Pending', '1,380,000', 'Review'],
      ],
    }
  }
  if (kind === 'table') {
    return {
      id: uid('blk'),
      kind,
      title: 'Structured Data Table',
      headers: ['Reference', 'Owner', 'Target Date', 'Stage'],
      rows: [['SWK-001', 'Advisory Desk', 'This Week', 'In Progress']],
    }
  }
  if (kind === 'dashboard') {
    return {
      id: uid('blk'),
      kind,
      title: 'Executive KPI Strip',
      metrics: [
        { label: 'Active Focus', value: '12', hint: 'Tracked items' },
        { label: 'Target Volume', value: 'AED 24M', hint: 'Monthly goal' },
        { label: 'Conversion', value: '34%', hint: 'Quarter to date' },
      ],
    }
  }
  if (kind === 'checklist') {
    return {
      id: uid('blk'),
      kind,
      title: 'SOP & Action Checklist',
      items: [
        { id: uid('ck'), text: 'Verify RERA Form A & Title Deed copy', done: false },
        { id: uid('ck'), text: 'Confirm Emirates ID / Passport KYC upload', done: false },
      ],
    }
  }
  return {
    id: uid('blk'),
    kind: 'note',
    title: 'Executive Brief / Notes',
    body: 'Add persistent team notes, instructions, or links here — saved across all devices.',
  }
}

interface FoundSection {
  el: HTMLElement
  key: string
  label: string
}

function scanSections(root: HTMLElement): FoundSection[] {
  const seen = new Map<string, number>()
  const out: FoundSection[] = []
  const els = Array.from(root.querySelectorAll<HTMLElement>(SECTION_SEL)).filter(
    el => !el.closest('.fixed, [role="dialog"], [data-swk-page-added], [data-swk-free-sticky], .swk-customise-studio-panel, .print-sheet'),
  )
  // Avoid nested duplicates (skip children whose parent is already scanned)
  const topLevel = els.filter(el => !els.some(other => other !== el && other.contains(el)))
  topLevel.forEach((el, i) => {
    const fixed = el.dataset.swkSection
    const hEl = el.querySelector<HTMLElement>('h1, h2, h3, h4')
    const orig = hEl?.dataset.swkOrigHeading ?? hEl?.textContent ?? ''
    const base = fixed ? `k:${fixed}` : orig.trim() ? `h:${slugKey(orig)}` : `i:${el.tagName.toLowerCase()}:${i}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    out.push({
      el,
      key: n > 1 ? `${base}~${n}` : base,
      label: fixed || orig.trim().slice(0, 60) || `Section ${i + 1}`,
    })
  })
  return out
}

function BlockRenderer({
  block,
  canEdit,
  onChange,
  onDelete,
}: {
  block: CustomBlock
  canEdit: boolean
  onChange: (next: CustomBlock) => void
  onDelete: () => void
}) {
  const exportCsv = () => {
    const headers = block.headers ?? []
    const rows = block.rows ?? []
    const csv = [headers, ...rows]
      .map(r => r.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${slugKey(block.title || 'sheet') || 'sheet'}.csv`
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  return (
    <div className="rounded-[20px] border border-line bg-card/90 p-4 space-y-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {canEdit ? (
          <input
            value={block.title}
            onChange={e => onChange({ ...block, title: e.target.value })}
            aria-label="Block title"
            className="min-w-[160px] flex-1 rounded-full border border-transparent bg-transparent px-2 py-0.5 text-[14px] font-bold text-ink focus:border-line-strong focus:bg-soft outline-none"
          />
        ) : (
          <h4 className="m-0 text-[14px] font-bold text-ink">{block.title}</h4>
        )}
        <div className="flex items-center gap-1.5 no-print">
          {(block.kind === 'spreadsheet' || block.kind === 'table') && (
            <button type="button" onClick={exportCsv} className="btn outline sm">
              Export CSV
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={onDelete}
              title="Remove block"
              aria-label={`Remove ${block.title}`}
              className="grid size-7 place-items-center rounded-full border border-line bg-soft text-muted hover:bg-[#9f1239] hover:text-white cursor-pointer"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {(block.kind === 'spreadsheet' || block.kind === 'table') && (
        <div className="space-y-2">
          <div className="table-wrap rounded-2xl border border-line overflow-hidden">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="bg-soft">
                  {(block.headers ?? []).map((h, ci) => (
                    <th key={ci} className="border-b border-line px-2.5 py-2 text-start font-bold text-muted">
                      {canEdit ? (
                        <input
                          value={h}
                          onChange={e => {
                            const nextH = [...(block.headers ?? [])]
                            nextH[ci] = e.target.value
                            onChange({ ...block, headers: nextH })
                          }}
                          className="w-full min-w-[90px] bg-transparent font-bold text-ink outline-none"
                        />
                      ) : (
                        h
                      )}
                    </th>
                  ))}
                  {canEdit && <th className="w-8 border-b border-line px-1" />}
                </tr>
              </thead>
              <tbody>
                {(block.rows ?? []).map((row, ri) => (
                  <tr key={ri} className="border-b border-line last:border-b-0">
                    {(block.headers ?? []).map((_, ci) => (
                      <td key={ci} className="px-2.5 py-1.5">
                        {canEdit ? (
                          <input
                            value={row[ci] ?? ''}
                            onChange={e => {
                              const nextR = (block.rows ?? []).map((r, idx) =>
                                idx === ri ? r.map((v, j) => (j === ci ? e.target.value : v)) : r,
                              )
                              onChange({ ...block, rows: nextR })
                            }}
                            className="w-full min-w-[90px] rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-ink focus:border-line-strong focus:bg-soft outline-none"
                          />
                        ) : (
                          <span>{row[ci] ?? ''}</span>
                        )}
                      </td>
                    ))}
                    {canEdit && (
                      <td className="px-1 text-center">
                        <button
                          type="button"
                          onClick={() => onChange({ ...block, rows: (block.rows ?? []).filter((_, idx) => idx !== ri) })}
                          aria-label="Delete row"
                          className="border-0 bg-transparent text-muted hover:text-[#9f1239] cursor-pointer p-1"
                        >
                          <X size={12} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canEdit && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...block,
                    rows: [...(block.rows ?? []), new Array((block.headers ?? []).length).fill('')],
                  })
                }
                className="btn outline sm"
              >
                <Plus size={12} /> Add Row
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...block,
                    headers: [...(block.headers ?? []), `Column ${(block.headers ?? []).length + 1}`],
                    rows: (block.rows ?? []).map(r => [...r, '']),
                  })
                }
                className="btn outline sm"
              >
                <Plus size={12} /> Add Column
              </button>
            </div>
          )}
        </div>
      )}

      {block.kind === 'dashboard' && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {(block.metrics ?? []).map((m, idx) => (
              <div key={idx} className="rounded-[18px] border border-line bg-soft/75 p-3.5 space-y-1">
                {canEdit ? (
                  <>
                    <input
                      value={m.label}
                      onChange={e =>
                        onChange({
                          ...block,
                          metrics: (block.metrics ?? []).map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)),
                        })
                      }
                      className="w-full bg-transparent text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted outline-none"
                    />
                    <input
                      value={m.value}
                      onChange={e =>
                        onChange({
                          ...block,
                          metrics: (block.metrics ?? []).map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)),
                        })
                      }
                      className="w-full bg-transparent font-mono text-[22px] font-bold text-ink outline-none"
                    />
                    <input
                      value={m.hint ?? ''}
                      onChange={e =>
                        onChange({
                          ...block,
                          metrics: (block.metrics ?? []).map((x, i) => (i === idx ? { ...x, hint: e.target.value } : x)),
                        })
                      }
                      placeholder="Sub-label"
                      className="w-full bg-transparent text-[11px] text-muted outline-none"
                    />
                  </>
                ) : (
                  <>
                    <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">{m.label}</div>
                    <div className="font-mono text-[22px] font-bold text-ink">{m.value}</div>
                    {m.hint && <div className="text-[11px] text-muted">{m.hint}</div>}
                  </>
                )}
              </div>
            ))}
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...block,
                  metrics: [...(block.metrics ?? []), { label: 'Metric', value: '0', hint: 'Notes' }],
                })
              }
              className="btn outline sm"
            >
              <Plus size={12} /> Add KPI Tile
            </button>
          )}
        </div>
      )}

      {block.kind === 'checklist' && (
        <div className="space-y-1.5">
          {(block.items ?? []).map(it => (
            <div key={it.id} className="flex items-center gap-2 rounded-xl border border-line bg-soft/60 px-3 py-2">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...block,
                    items: (block.items ?? []).map(x => (x.id === it.id ? { ...x, done: !x.done } : x)),
                  })
                }
                aria-label={it.done ? 'Mark incomplete' : 'Mark complete'}
                className={`grid size-5 shrink-0 place-items-center rounded-full border cursor-pointer ${
                  it.done ? 'border-[#166534] bg-[#166534] text-white' : 'border-line-strong bg-card text-transparent'
                }`}
              >
                <Check size={11} />
              </button>
              {canEdit ? (
                <input
                  value={it.text}
                  onChange={e =>
                    onChange({
                      ...block,
                      items: (block.items ?? []).map(x => (x.id === it.id ? { ...x, text: e.target.value } : x)),
                    })
                  }
                  className={`flex-1 bg-transparent text-[13px] outline-none ${it.done ? 'line-through text-muted' : 'text-ink'}`}
                />
              ) : (
                <span className={`flex-1 text-[13px] ${it.done ? 'line-through text-muted' : 'text-ink'}`}>{it.text}</span>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onChange({ ...block, items: (block.items ?? []).filter(x => x.id !== it.id) })}
                  className="border-0 bg-transparent text-muted hover:text-[#9f1239] cursor-pointer p-1"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
          {canEdit && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...block,
                  items: [...(block.items ?? []), { id: uid('ck'), text: 'New action item', done: false }],
                })
              }
              className="btn outline sm"
            >
              <Plus size={12} /> Add Step
            </button>
          )}
        </div>
      )}

      {block.kind === 'note' && (
        canEdit ? (
          <textarea
            value={block.body ?? ''}
            onChange={e => onChange({ ...block, body: e.target.value })}
            rows={3}
            className="textarea text-[13px]"
          />
        ) : (
          <p className="m-0 whitespace-pre-wrap text-[13px] leading-relaxed text-body">{block.body}</p>
        )
      )}
    </div>
  )
}

/**
 * God-Level Page Builder applied cleanly to EVERY SWK OS screen:
 * - Hide / show or rename any built-in section heading on any screen
 * - Add custom sections (Top or Bottom) with nested Sub-Pages, Excel Sheets, Tables, KPI Dashboards, Checklists & Notes
 * - Paste free-floating draggable Sticky Notes anywhere on any page (persisted permanently in DB)
 */
export function PageSectionEditor({ children }: { children: ReactNode }) {
  const { me, meta } = useMeta()
  const toast = useToast()
  const loc = useLocation()
  const canCustomise = Boolean(meta?.canCustomise)
  const isStaff = Boolean(me?.id && !me?.party_id)
  const pageKey = loc.pathname

  const containerRef = useRef<HTMLDivElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const saveTimerRef = useRef<number | null>(null)

  const [layout, setLayout] = useState<PageLayout>(() => layoutCache.get(pageKey) ?? EMPTY_LAYOUT)
  const [editing, setEditing] = useState(false)
  const [found, setFound] = useState<FoundSection[]>([])
  const [rects, setRects] = useState<Record<string, DOMRect>>({})
  const [activeSubPage, setActiveSubPage] = useState<Record<string, string>>({})
  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [draft, setDraft] = useState<AddedSection | null>(null)
  const [draftStarter, setDraftStarter] = useState<'blank' | BlockKind>('blank')
  const [dragSecId, setDragSecId] = useState<string | null>(null)
  const [draggingSticky, setDraggingSticky] = useState<{
    id: string
    startX: number
    startY: number
    origXPct: number
    origYPx: number
  } | null>(null)

  useEffect(() => {
    if (!isStaff) return
    let alive = true
    setLayout(layoutCache.get(pageKey) ?? EMPTY_LAYOUT)
    void get<{ layout?: PageLayout }>(`/api/owner/page-layouts?page=${encodeURIComponent(pageKey)}`)
      .then(d => {
        if (!alive || !d?.layout) return
        const norm: PageLayout = {
          hidden: Array.isArray(d.layout.hidden) ? d.layout.hidden : [],
          renamed: d.layout.renamed && typeof d.layout.renamed === 'object' ? d.layout.renamed : {},
          added: Array.isArray(d.layout.added) ? d.layout.added : [],
          freeStickies: Array.isArray(d.layout.freeStickies) ? d.layout.freeStickies : [],
        }
        layoutCache.set(pageKey, norm)
        setLayout(norm)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [pageKey, isStaff])

  useEffect(() => {
    const onToggle = () => {
      if (canCustomise) setEditing(v => !v)
    }
    window.addEventListener(TOGGLE_SWK_PAGE_EDIT, onToggle)
    return () => window.removeEventListener(TOGGLE_SWK_PAGE_EDIT, onToggle)
  }, [canCustomise])

  useEffect(() => {
    setEditing(false)
  }, [pageKey])

  const applyBuiltInOverrides = useCallback(() => {
    const root = rootRef.current
    if (!root) return
    const list = scanSections(root)
    const renamed = layout.renamed ?? {}
    for (const f of list) {
      const hidden = layout.hidden.includes(f.key)
      if (hidden && !editing) {
        f.el.style.display = 'none'
        f.el.dataset.swkHiddenByOwner = '1'
      } else if (f.el.dataset.swkHiddenByOwner) {
        f.el.style.display = ''
        delete f.el.dataset.swkHiddenByOwner
      }
      f.el.style.opacity = hidden && editing ? '0.4' : ''

      const hEl = f.el.querySelector<HTMLElement>('h1, h2, h3, h4')
      if (hEl) {
        if (!hEl.dataset.swkOrigHeading) hEl.dataset.swkOrigHeading = hEl.textContent ?? ''
        const customTitle = renamed[f.key]?.title
        if (customTitle && hEl.textContent !== customTitle) {
          hEl.textContent = customTitle
        } else if (!customTitle && hEl.dataset.swkOrigHeading && hEl.textContent !== hEl.dataset.swkOrigHeading) {
          hEl.textContent = hEl.dataset.swkOrigHeading
        }
      }
    }
    setFound(list)
  }, [layout, editing])

  useLayoutEffect(() => {
    const hasOverrides = editing || layout.hidden.length > 0 || Object.keys(layout.renamed).length > 0
    if (!hasOverrides) return
    applyBuiltInOverrides()
    const root = rootRef.current
    if (!root) return
    let raf = 0
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(applyBuiltInOverrides)
    })
    mo.observe(root, { childList: true, subtree: true })
    return () => {
      mo.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [applyBuiltInOverrides, editing, layout.hidden.length, layout.renamed])

  useEffect(() => {
    if (!editing) return
    const measure = () => setRects(Object.fromEntries(found.map(f => [f.key, f.el.getBoundingClientRect()])))
    measure()
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    const id = window.setInterval(measure, 750)
    return () => {
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
      window.clearInterval(id)
    }
  }, [editing, found])

  const persistNow = useCallback(
    async (next: PageLayout) => {
      setSavingState('saving')
      try {
        await put('/api/owner/page-layouts', { page: pageKey, layout: next })
        setSavingState('saved')
        window.setTimeout(() => setSavingState('idle'), 1600)
      } catch {
        setSavingState('idle')
        toast.error('Could not save page customisation')
      }
    },
    [pageKey, toast],
  )

  const saveLayout = useCallback(
    (next: PageLayout, immediate = false) => {
      setLayout(next)
      layoutCache.set(pageKey, next)
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
      if (immediate) {
        void persistNow(next)
      } else {
        setSavingState('saving')
        saveTimerRef.current = window.setTimeout(() => void persistNow(next), 420)
      }
    },
    [pageKey, persistNow],
  )

  useEffect(() => {
    if (!draggingSticky) return
    const onMove = (e: PointerEvent) => {
      const box = containerRef.current?.getBoundingClientRect()
      if (!box || box.width < 100) return
      const dxPct = ((e.clientX - draggingSticky.startX) / box.width) * 100
      const dyPx = e.clientY - draggingSticky.startY
      const xPct = Math.min(78, Math.max(0, Math.round(draggingSticky.origXPct + dxPct)))
      const yPx = Math.min(5000, Math.max(0, Math.round(draggingSticky.origYPx + dyPx)))
      setLayout(prev => ({
        ...prev,
        freeStickies: prev.freeStickies.map(s => (s.id === draggingSticky.id ? { ...s, xPct, yPx } : s)),
      }))
    }
    const onUp = () => {
      setDraggingSticky(null)
      setLayout(latest => {
        layoutCache.set(pageKey, latest)
        void persistNow(latest)
        return latest
      })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [draggingSticky, pageKey, persistNow])

  const toggleHideBuiltIn = (key: string) => {
    saveLayout(
      { ...layout, hidden: layout.hidden.includes(key) ? layout.hidden.filter(k => k !== key) : [...layout.hidden, key] },
      true,
    )
  }

  const renameBuiltIn = (f: FoundSection) => {
    const cur = layout.renamed[f.key]?.title || f.label
    const next = window.prompt('Rename this section heading (leave empty to restore default):', cur)
    if (next === null) return
    const renamed = { ...layout.renamed }
    if (next.trim()) renamed[f.key] = { title: next.trim().slice(0, 140) }
    else delete renamed[f.key]
    saveLayout({ ...layout, renamed }, true)
    toast.ok(next.trim() ? `Renamed section to "${next.trim()}"` : 'Restored original section heading')
  }

  const openNewSection = (position: 'top' | 'bottom') => {
    setDraftStarter('blank')
    setDraft({
      id: uid('sec'),
      title: '',
      body: '',
      position,
      tone: 'plain',
      pages: [{ id: uid('pg'), title: 'Main Page', blocks: [] }],
    })
  }

  const pasteFreeSticky = () => {
    const idx = layout.freeStickies.length
    const fresh: FreeStickyNote = {
      id: uid('stk'),
      title: 'Sticky Note',
      body: 'Drag the handle to place anywhere on this screen — saved across all devices.',
      color: NOTE_KEYS[idx % NOTE_KEYS.length]!,
      xPct: Math.min(68, 8 + (idx % 3) * 26),
      yPx: 36 + Math.floor(idx / 3) * 180,
    }
    saveLayout({ ...layout, freeStickies: [...layout.freeStickies, fresh] }, true)
    toast.ok('Draggable sticky note added to this page')
  }

  const moveSection = (id: string, dir: -1 | 1) => {
    const list = [...layout.added]
    const i = list.findIndex(x => x.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= list.length) return
    const tmp = list[i]!
    list[i] = list[j]!
    list[j] = tmp
    saveLayout({ ...layout, added: list }, true)
  }

  const dropSectionOn = (targetId: string) => {
    if (!dragSecId || dragSecId === targetId) return
    const list = [...layout.added]
    const from = list.findIndex(x => x.id === dragSecId)
    const to = list.findIndex(x => x.id === targetId)
    if (from < 0 || to < 0) return
    const [moved] = list.splice(from, 1)
    if (!moved) return
    list.splice(to, 0, moved)
    setDragSecId(null)
    saveLayout({ ...layout, added: list }, true)
  }

  const renderCustomSection = (sec: AddedSection) => {
    const pages = sec.pages?.length ? sec.pages : [{ id: `pg_${sec.id}`, title: 'Main Page', blocks: [] }]
    const currentId = activeSubPage[sec.id] && pages.some(p => p.id === activeSubPage[sec.id]) ? activeSubPage[sec.id]! : pages[0]!.id
    const currentPage = pages.find(p => p.id === currentId) ?? pages[0]!

    const patchPages = (nextPages: CustomSubPage[], immediate = false) => {
      saveLayout(
        { ...layout, added: layout.added.map(s => (s.id === sec.id ? { ...s, pages: nextPages } : s)) },
        immediate,
      )
    }

    const addBlock = (kind: BlockKind) => {
      const blk = createStarterBlock(kind)
      patchPages(
        pages.map(p => (p.id === currentPage.id ? { ...p, blocks: [...p.blocks, blk] } : p)),
        true,
      )
      toast.ok(`Added ${kind} block`)
    }

    const toneCls =
      sec.tone === 'navy'
        ? 'swk-gloss-black text-white'
        : sec.tone === 'sky'
          ? 'swk-tint-panel'
          : sec.tone === 'note'
            ? 'rounded-[24px] border border-[#e5d28f] bg-[#f8ecc2] text-[#3b2e07] shadow-md'
            : 'swk-tint-panel'

    return (
      <div
        key={sec.id}
        data-swk-page-added
        draggable={editing && canCustomise}
        onDragStart={() => setDragSecId(sec.id)}
        onDragOver={e => { if (editing && canCustomise) e.preventDefault() }}
        onDrop={() => editing && canCustomise && dropSectionOn(sec.id)}
        className={`relative mb-5 p-4 sm:p-5 space-y-4 ${toneCls}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {editing && canCustomise && (
                <span className="cursor-grab text-muted" title="Drag to reorder">
                  <GripVertical size={14} />
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-[#144272]/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#144272] dark:text-[#72bfe8]">
                <Layers size={10} /> Custom Section
              </span>
              {savingState === 'saving' && <span className="text-[11px] text-muted">Saving…</span>}
              {savingState === 'saved' && <span className="text-[11px] font-semibold text-[#166534]">Saved across all devices</span>}
            </div>
            {sec.title && <h3 className="m-0 mt-1.5 font-display text-[17px] font-bold tracking-[-0.02em]">{sec.title}</h3>}
            {sec.body && <p className="m-0 mt-1 whitespace-pre-wrap text-[13px] opacity-85">{sec.body}</p>}
          </div>

          {editing && canCustomise && (
            <div className="flex items-center gap-1 no-print">
              <button type="button" className="btn outline sm icon" onClick={() => moveSection(sec.id, -1)} title="Move up"><ArrowUp size={12} /></button>
              <button type="button" className="btn outline sm icon" onClick={() => moveSection(sec.id, 1)} title="Move down"><ArrowDown size={12} /></button>
              <button type="button" className="btn outline sm icon" onClick={() => setDraft(sec)} title="Edit section"><Edit3 size={12} /></button>
              <button
                type="button"
                className="btn red sm icon"
                title="Delete section"
                onClick={() =>
                  window.confirm(`Delete custom section "${sec.title || 'Untitled'}" permanently?`) &&
                  saveLayout({ ...layout, added: layout.added.filter(x => x.id !== sec.id) }, true)
                }
              >
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </div>

        {(pages.length > 1 || canCustomise) && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-line pb-2.5 no-print">
            {pages.map(pg => {
              const active = pg.id === currentPage.id
              return (
                <div
                  key={pg.id}
                  className={`inline-flex items-center rounded-full border transition ${
                    active ? 'border-[#0A192F] bg-[#0A192F] text-white' : 'border-line bg-soft text-ink'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSubPage(prev => ({ ...prev, [sec.id]: pg.id }))}
                    className="border-0 bg-transparent px-3 py-1 text-xs font-bold text-current cursor-pointer"
                  >
                    {pg.title}
                  </button>
                  {canCustomise && active && pages.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = pages.filter(p => p.id !== pg.id)
                        patchPages(next, true)
                        setActiveSubPage(prev => ({ ...prev, [sec.id]: next[0]!.id }))
                      }}
                      title="Delete sub-page"
                      className="border-0 bg-transparent pe-2 text-white/80 hover:text-white cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
              )
            })}
            {canCustomise && (
              <button
                type="button"
                onClick={() => {
                  const title = window.prompt('Sub-page name:', `Page ${pages.length + 1}`)
                  if (!title?.trim()) return
                  const np: CustomSubPage = { id: uid('pg'), title: title.trim().slice(0, 80), blocks: [] }
                  patchPages([...pages, np], true)
                  setActiveSubPage(prev => ({ ...prev, [sec.id]: np.id }))
                }}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#144272] bg-[#eaf3fb] px-3 py-1 text-[11px] font-bold text-[#144272] cursor-pointer"
              >
                <FilePlus size={12} /> Add Sub-Page
              </button>
            )}
          </div>
        )}

        {canCustomise && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-dashed border-line-strong bg-soft/65 p-2 text-[11px] no-print">
            <span className="px-2 font-bold text-muted">Add inside &ldquo;{currentPage.title}&rdquo;:</span>
            <button type="button" onClick={() => addBlock('spreadsheet')} className="btn outline sm"><FileSpreadsheet size={12} /> Excel Sheet</button>
            <button type="button" onClick={() => addBlock('table')} className="btn outline sm"><Table size={12} /> Data Table</button>
            <button type="button" onClick={() => addBlock('dashboard')} className="btn outline sm"><BarChart3 size={12} /> KPI Dashboard</button>
            <button type="button" onClick={() => addBlock('checklist')} className="btn outline sm"><LayoutTemplate size={12} /> Checklist</button>
            <button type="button" onClick={() => addBlock('note')} className="btn outline sm"><StickyNote size={12} /> Brief / Note</button>
          </div>
        )}

        {currentPage.blocks.length > 0 && (
          <div className="space-y-3">
            {currentPage.blocks.map(blk => (
              <BlockRenderer
                key={blk.id}
                block={blk}
                canEdit={canCustomise}
                onChange={nb =>
                  patchPages(
                    pages.map(p => (p.id === currentPage.id ? { ...p, blocks: p.blocks.map(b => (b.id === nb.id ? nb : b)) } : p)),
                  )
                }
                onDelete={() =>
                  patchPages(
                    pages.map(p => (p.id === currentPage.id ? { ...p, blocks: p.blocks.filter(b => b.id !== blk.id) } : p)),
                    true,
                  )
                }
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  const topSections = layout.added.filter(s => s.position === 'top')
  const bottomSections = layout.added.filter(s => s.position === 'bottom')

  return (
    <div ref={containerRef} className="relative">
      {editing && canCustomise && (
        <div
          data-swk-page-added
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[#144272]/30 bg-[#0A192F] px-4 py-3 text-white shadow-lg no-print"
        >
          <div className="flex items-center gap-2 text-xs">
            <Edit3 size={15} className="text-[#72bfe8]" />
            <span>
              <b>Page Builder Active:</b> Hide/rename any card below, add custom sections with Excel sheets, tables &amp; dashboards, or paste draggable sticky notes.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => openNewSection('top')} className="rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1.5 text-[11.5px] font-bold text-white cursor-pointer inline-flex items-center gap-1">
              <Plus size={12} /> Top Section
            </button>
            <button type="button" onClick={() => openNewSection('bottom')} className="rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1.5 text-[11.5px] font-bold text-white cursor-pointer inline-flex items-center gap-1">
              <Plus size={12} /> Bottom Section
            </button>
            <button type="button" onClick={pasteFreeSticky} className="rounded-full bg-[#f8ecc2] hover:brightness-95 border-0 px-3 py-1.5 text-[11.5px] font-bold text-[#3b2e07] cursor-pointer inline-flex items-center gap-1">
              <StickyNote size={12} /> Paste Sticky
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded-full bg-[#72bfe8] border-0 px-3.5 py-1.5 text-[11.5px] font-bold text-[#0A192F] cursor-pointer">
              Done
            </button>
          </div>
        </div>
      )}

      {topSections.map(renderCustomSection)}

      <div ref={rootRef}>{children}</div>

      {bottomSections.map(renderCustomSection)}

      {/* Free-Floating Draggable Sticky Notes */}
      {layout.freeStickies.map(st => {
        const palette = NOTE_BG[st.color] ?? NOTE_BG.yellow
        return (
          <div
            key={st.id}
            data-swk-free-sticky
            style={{
              left: `${st.xPct}%`,
              top: `${st.yPx}px`,
              background: palette.bg,
              color: palette.ink,
            }}
            className="absolute z-[48] w-[240px] max-w-[85vw] rounded-[18px] p-3.5 shadow-[0_18px_36px_-14px_rgba(10,25,47,0.34)] border border-black/10 space-y-2 no-print"
          >
            <div className="flex items-center justify-between gap-1">
              <span
                onPointerDown={e => {
                  if (!canCustomise) return
                  e.preventDefault()
                  setDraggingSticky({ id: st.id, startX: e.clientX, startY: e.clientY, origXPct: st.xPct, origYPx: st.yPx })
                }}
                className="inline-flex items-center gap-1 rounded-full bg-black/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider cursor-grab active:cursor-grabbing select-none"
                title="Drag anywhere on page"
              >
                <Move size={10} /> Sticky
              </span>
              {canCustomise && (
                <div className="flex items-center gap-1">
                  {NOTE_KEYS.map(ck => (
                    <button
                      key={ck}
                      type="button"
                      aria-label={`Color ${ck}`}
                      onClick={() =>
                        saveLayout({
                          ...layout,
                          freeStickies: layout.freeStickies.map(x => (x.id === st.id ? { ...x, color: ck } : x)),
                        }, true)
                      }
                      style={{ background: NOTE_BG[ck].bg }}
                      className={`size-3.5 rounded-full border cursor-pointer ${st.color === ck ? 'border-black scale-110' : 'border-black/25'}`}
                    />
                  ))}
                  <button
                    type="button"
                    aria-label="Delete sticky note"
                    onClick={() =>
                      saveLayout({ ...layout, freeStickies: layout.freeStickies.filter(x => x.id !== st.id) }, true)
                    }
                    className="ms-1 border-0 bg-transparent text-current opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
            </div>
            {canCustomise ? (
              <>
                <input
                  value={st.title}
                  onChange={e =>
                    saveLayout({
                      ...layout,
                      freeStickies: layout.freeStickies.map(x => (x.id === st.id ? { ...x, title: e.target.value } : x)),
                    })
                  }
                  className="w-full bg-transparent text-[13.5px] font-bold text-current outline-none"
                />
                <textarea
                  value={st.body}
                  rows={3}
                  onChange={e =>
                    saveLayout({
                      ...layout,
                      freeStickies: layout.freeStickies.map(x => (x.id === st.id ? { ...x, body: e.target.value } : x)),
                    })
                  }
                  className="w-full resize-none bg-transparent text-[12px] leading-snug text-current outline-none"
                />
              </>
            ) : (
              <>
                <div className="text-[13.5px] font-bold">{st.title}</div>
                <p className="m-0 whitespace-pre-wrap text-[12px] leading-snug">{st.body}</p>
              </>
            )}
          </div>
        )
      })}

      {/* Floating Overlay Controls on Built-in Cards in Edit Mode */}
      {editing && canCustomise && found.map(f => {
        const r = rects[f.key]
        if (!r || r.width < 80 || r.height < 40) return null
        const hidden = layout.hidden.includes(f.key)
        return (
          <div
            key={f.key}
            style={{ top: Math.max(64, r.top + 8), left: Math.max(12, r.right - 156) }}
            className="fixed z-[55] flex items-center gap-1 rounded-full border border-[#144272]/35 bg-white/95 px-2 py-1 shadow-lg no-print"
          >
            <button
              type="button"
              onClick={() => renameBuiltIn(f)}
              title="Rename heading"
              className="inline-flex items-center gap-1 rounded-full border-0 bg-[#eef4fa] px-2 py-0.5 text-[10.5px] font-bold text-[#0A192F] cursor-pointer hover:bg-[#144272] hover:text-white"
            >
              <Edit3 size={10} /> Rename
            </button>
            <button
              type="button"
              onClick={() => toggleHideBuiltIn(f.key)}
              title={hidden ? 'Show section' : 'Hide section'}
              className={`inline-flex items-center gap-1 rounded-full border-0 px-2 py-0.5 text-[10.5px] font-bold cursor-pointer ${
                hidden ? 'bg-[#9f1239] text-white' : 'bg-[#0A192F] text-white'
              }`}
            >
              {hidden ? <Eye size={10} /> : <EyeOff size={10} />} {hidden ? 'Show' : 'Hide'}
            </button>
          </div>
        )
      })}

      {/* Add / Edit Custom Section Modal */}
      {draft && (
        <Modal open onClose={() => setDraft(null)} width={520} title={layout.added.some(s => s.id === draft.id) ? 'Edit Custom Section' : 'Add Custom Section'}>
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="label">Section Title *</span>
              <input
                className="input"
                value={draft.title}
                onChange={e => setDraft({ ...draft, title: e.target.value })}
                placeholder="e.g. Executive Tracker, DLD Checklist, Commission Sheet…"
              />
            </label>
            <label className="block space-y-1">
              <span className="label">Intro / Description</span>
              <textarea
                className="textarea"
                rows={2}
                value={draft.body}
                onChange={e => setDraft({ ...draft, body: e.target.value })}
                placeholder="Optional summary shown under the section title"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="label">Placement</span>
                <select
                  className="select"
                  value={draft.position}
                  onChange={e => setDraft({ ...draft, position: e.target.value as 'top' | 'bottom' })}
                >
                  <option value="top">Top of page</option>
                  <option value="bottom">Bottom of page</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="label">Card Style</span>
                <select
                  className="select"
                  value={draft.tone}
                  onChange={e => setDraft({ ...draft, tone: e.target.value as AddedSection['tone'] })}
                >
                  <option value="plain">Frosted Glass</option>
                  <option value="navy">SWK Deep Navy Hero</option>
                  <option value="note">Warm Sticky Card</option>
                </select>
              </label>
            </div>
            {!layout.added.some(s => s.id === draft.id) && (
              <label className="block space-y-1">
                <span className="label">Starter Block</span>
                <select
                  className="select"
                  value={draftStarter}
                  onChange={e => setDraftStarter(e.target.value as 'blank' | BlockKind)}
                >
                  <option value="blank">Empty section (add blocks anytime)</option>
                  <option value="spreadsheet">Excel Sheet</option>
                  <option value="table">Structured Data Table</option>
                  <option value="dashboard">KPI Dashboard</option>
                  <option value="checklist">SOP Checklist</option>
                  <option value="note">Executive Brief / Note</option>
                </select>
              </label>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn outline" onClick={() => setDraft(null)}>Cancel</button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (!draft.title.trim()) {
                    toast.error('Enter a section title')
                    return
                  }
                  const exists = layout.added.some(s => s.id === draft.id)
                  const finalSec: AddedSection = exists
                    ? draft
                    : {
                        ...draft,
                        pages: [
                          {
                            id: uid('pg'),
                            title: 'Main Page',
                            blocks: draftStarter === 'blank' ? [] : [createStarterBlock(draftStarter)],
                          },
                        ],
                      }
                  const nextAdded = exists
                    ? layout.added.map(s => (s.id === draft.id ? finalSec : s))
                    : [...layout.added, finalSec]
                  saveLayout({ ...layout, added: nextAdded }, true)
                  setDraft(null)
                  toast.ok(exists ? 'Section updated' : 'Custom section added')
                }}
              >
                Save Section
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
