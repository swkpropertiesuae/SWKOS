import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Eye, EyeOff, LayoutList, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { get, put } from '../lib/api'
import { useToast } from '../lib/toast'
import { ErrorBox, Loading, PageHeader, useDialogs } from '../ui/kit'
import { SWK_NAV, type NavLayout } from '../swk/nav'
import type { LayoutResponse } from '../lib/navLayout'

type CustomSection = NonNullable<NavLayout['custom_sections']>[number]
const empty = (): Required<NavLayout> => ({ hidden_sections: [], hidden_items: [], renamed: {}, custom_sections: [] })

/** Company-wide sections: hide, rename and bring back built-in sections and items, and add your own sections of links. */
export default function SectionsPage() {
  const toast = useToast()
  const dlg = useDialogs()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['layout'], queryFn: () => get<LayoutResponse>('/api/layout') })
  const [draft, setDraft] = useState<Required<NavLayout>>(empty())
  const [open, setOpen] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (q.data && !dirty) setDraft({ ...empty(), ...q.data.layout } as Required<NavLayout>)
  }, [q.data, dirty])

  const allPages = useMemo(() => {
    const seen = new Set<string>()
    const out: { to: string; label: string; section: string }[] = []
    for (const s of SWK_NAV) for (const i of s.items) if (!seen.has(i.to)) { seen.add(i.to); out.push({ to: i.to, label: i.label, section: s.label }) }
    for (const l of q.data?.lists ?? []) out.push({ to: `/lists/${l.key}`, label: l.name, section: 'Custom lists' })
    return out
  }, [q.data])

  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
  const data = q.data!
  const canEdit = data.can_edit_layout
  const lockedS = new Set(data.locked_sections)
  const lockedI = new Set(data.locked_items)

  const change = (fn: (d: Required<NavLayout>) => Required<NavLayout>) => { setDraft(d => fn(structuredClone(d))); setDirty(true) }
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])

  const save = async () => {
    setSaving(true)
    try {
      await put('/api/layout', draft)
      setDirty(false)
      await qc.invalidateQueries({ queryKey: ['layout'] })
      toast.ok('Sections saved for everyone')
    } catch (e: any) { toast.error(e.message) } finally { setSaving(false) }
  }

  const addSection = async () => {
    const name = await dlg.prompt({ title: 'New section', label: 'Section name', placeholder: 'e.g. Handover team', required: true, ok: 'Add section' })
    if (!name?.trim()) return
    const key = `custom_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'section'}_${Date.now().toString(36).slice(-4)}`
    change(d => ({ ...d, custom_sections: [...d.custom_sections, { key, label: name.trim(), blurb: '', items: [] }] }))
    setOpen(key)
  }

  const sections: { key: string; label: string; custom: boolean; items: { to: string; label: string }[] }[] = [
    ...SWK_NAV.map(s => ({ key: s.key, label: s.label, custom: false, items: s.items.map(i => ({ to: i.to, label: i.label })) })),
    ...draft.custom_sections.map(c => ({ key: c.key, label: c.label, custom: true, items: c.items.map(i => ({ to: i.to, label: i.label })) })),
  ]

  return (
    <div className="mx-auto max-w-[980px] space-y-4">
      <PageHeader
        icon={<LayoutList size={20} />}
        title="Sections & menu"
        subtitle="Choose which sections and screens everyone sees, rename them, or add your own sections. Hiding only removes it from menus; who can open a page still depends on their role."
        actions={canEdit && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn outline sm" onClick={async () => { if (await dlg.confirm({ title: 'Go back to the standard layout?', message: 'All sections and screens show again with their standard names. Your own sections are removed.', ok: 'Reset' })) change(() => empty()) }}><RotateCcw size={14} /> Standard layout</button>
            <button type="button" className="btn outline sm" onClick={addSection}><Plus size={14} /> Add section</button>
            <button type="button" className="btn primary sm" disabled={!dirty || saving} onClick={save} data-testid="save-sections">{saving ? 'Saving…' : dirty ? 'Save for everyone' : 'Saved'}</button>
          </div>
        )}
      />
      {!canEdit && <div className="rounded-lg border border-line bg-soft p-3 text-sm">Only the Owner or Admin can change the sections. You can see the current layout below.</div>}
      <p className="m-0 text-sm text-muted">To add a new kind of record with your own columns, use <Link to="/lists">Custom lists</Link>. To add or remove offices, use <Link to="/e/branches">Branches</Link>. To add or delete document templates, use <Link to="/e/doc_templates">Templates</Link>.</p>

      <ul className="m-0 list-none space-y-2 p-0">
        {sections.map(sec => {
          const hidden = draft.hidden_sections.includes(sec.key)
          const locked = lockedS.has(sec.key)
          const custom = draft.custom_sections.find(c => c.key === sec.key)
          return (
            <li key={sec.key} className={`rounded-[10px] border bg-white ${hidden ? 'border-dashed border-line opacity-70' : 'border-line'}`}>
              <div className="flex flex-wrap items-center gap-2 p-3">
                <button type="button" className="btn ghost sm" aria-expanded={open === sec.key} aria-label={`Show screens in ${sec.label}`} onClick={() => setOpen(o => (o === sec.key ? null : sec.key))}>{open === sec.key ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>
                <input
                  className="input min-w-0 flex-1"
                  aria-label={`Name of section ${sec.label}`}
                  disabled={!canEdit}
                  value={custom ? custom.label : draft.renamed[sec.key] ?? sec.label}
                  onChange={e => {
                    const v = e.target.value
                    change(d => {
                      if (custom) d.custom_sections = d.custom_sections.map(c => (c.key === sec.key ? { ...c, label: v } : c))
                      else if (!v.trim() || v === sec.label) delete d.renamed[sec.key]
                      else d.renamed[sec.key] = v
                      return d
                    })
                  }}
                />
                <span className="text-xs text-muted">{sec.items.length} screens{custom ? ' · your section' : ''}</span>
                {canEdit && (custom ? (
                  <button type="button" className="btn outline sm" onClick={async () => { if (await dlg.confirm({ title: `Delete the section "${custom.label}"?`, message: 'The section and its links are removed from the menu. The screens themselves are not deleted.', danger: true, ok: 'Delete section' })) change(d => ({ ...d, custom_sections: d.custom_sections.filter(c => c.key !== sec.key) })) }}><Trash2 size={13} /> Delete</button>
                ) : (
                  <button type="button" className="btn outline sm" disabled={locked} title={locked ? 'This section is always shown' : undefined} onClick={() => change(d => ({ ...d, hidden_sections: toggle(d.hidden_sections, sec.key) }))}>
                    {hidden ? <><Eye size={13} /> Show</> : <><EyeOff size={13} /> Hide</>}
                  </button>
                ))}
              </div>
              {open === sec.key && (
                <div className="border-t border-line p-3 space-y-1.5">
                  {sec.items.length === 0 && <p className="m-0 text-sm text-muted">No screens yet. Add one below.</p>}
                  {sec.items.map((it, idx) => {
                    const itemHidden = draft.hidden_items.includes(it.to)
                    const itemLocked = lockedI.has(it.to.split('?')[0] || '')
                    return (
                      <div key={`${it.to}-${idx}`} className="flex items-center gap-2 text-sm">
                        <span className={`flex-1 ${itemHidden ? 'line-through text-muted' : ''}`}>{it.label} <span className="text-xs text-muted">{it.to}</span></span>
                        {canEdit && (custom ? (
                          <button type="button" className="btn ghost sm" aria-label={`Remove ${it.label}`} onClick={() => change(d => ({ ...d, custom_sections: d.custom_sections.map(c => (c.key === sec.key ? { ...c, items: c.items.filter((_, i) => i !== idx) } : c)) }))}><Trash2 size={13} /></button>
                        ) : (
                          <button type="button" className="btn ghost sm" disabled={itemLocked} onClick={() => change(d => ({ ...d, hidden_items: toggle(d.hidden_items, it.to) }))}>{itemHidden ? 'Show' : 'Hide'}</button>
                        ))}
                      </div>
                    )
                  })}
                  {canEdit && custom && <AddLink pages={allPages} onAdd={item => change(d => ({ ...d, custom_sections: d.custom_sections.map(c => (c.key === sec.key ? { ...c, items: [...c.items, item] } : c)) }))} />}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function AddLink({ pages, onAdd }: { pages: { to: string; label: string; section: string }[]; onAdd: (i: CustomSection['items'][number]) => void }) {
  const [to, setTo] = useState('')
  const [label, setLabel] = useState('')
  const page = pages.find(p => p.to === to)
  return (
    <div className="flex flex-wrap items-center gap-2 pt-2">
      <select className="input min-w-[220px] flex-1" value={to} aria-label="Screen to add" onChange={e => { setTo(e.target.value); setLabel(pages.find(p => p.to === e.target.value)?.label ?? '') }}>
        <option value="">Choose a screen…</option>
        {pages.map(p => <option key={p.to} value={p.to}>{p.section} · {p.label}</option>)}
      </select>
      <input className="input w-48" placeholder="Name in the menu" aria-label="Name in the menu" value={label} onChange={e => setLabel(e.target.value)} />
      <button type="button" className="btn outline sm" disabled={!to || !label.trim()} onClick={() => { onAdd({ to, label: label.trim(), desc: page ? `${page.section} · ${page.label}` : '' }); setTo(''); setLabel('') }}><Plus size={13} /> Add screen</button>
    </div>
  )
}
