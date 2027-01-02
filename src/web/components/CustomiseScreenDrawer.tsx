import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Columns3, Crown, Eye, EyeOff, ListPlus, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import { ENTITIES } from '@shared/entities'
import { optionsEditable, optValue, type FieldDef } from '@shared/types'
import { del, get, post, put } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'
import { cls } from '../lib/format'
import { Modal, useDialogs } from '../ui/kit'

/**
 * Owner-only screen customiser for one record type:
 *  1. built-in fields: rename, hide from the form, show / hide as a list column, change the list of a drop-down, rename form sections;
 *  2. the Owner's own fields: add a field (any type) to an existing section or a new section, optionally as a column; delete it.
 * The server enforces that only the Owner can do any of this (settings.entity_layouts and custom_fields).
 */
interface Override { labels: Record<string, string>; hideForm: string[]; hideList: string[]; showList: string[]; sections: Record<string, string>; options: Record<string, string[]> }
interface CustomFieldRow { id: number; entity: string; name: string; label: string; type: string; options: string | null; required: boolean; sort: number; section: string | null; show_in_list: boolean; help: string | null }
const empty: Override = { labels: {}, hideForm: [], hideList: [], showList: [], sections: {}, options: {} }
const TYPES: [string, string][] = [['text', 'Text'], ['textarea', 'Long text (new row)'], ['number', 'Number'], ['money', 'Amount (AED)'], ['percent', 'Percent'], ['date', 'Date'], ['datetime', 'Date & time'], ['select', 'Drop-down'], ['bool', 'Yes / No'], ['phone', 'Phone'], ['email', 'Email'], ['url', 'Link']]

export default function CustomiseScreenDrawer({ entity, onClose }: { entity: string; onClose: () => void }) {
  const { reload } = useMeta()
  const qc = useQueryClient(); const toast = useToast(); const dlg = useDialogs()
  const base = ENTITIES[entity]
  const layouts = useQuery({ queryKey: ['owner-layouts'], queryFn: () => get<{ layouts: Record<string, Override> }>('/api/owner/entity-layouts') })
  const cfs = useQuery({ queryKey: ['custom-fields', entity], queryFn: () => get<{ rows: CustomFieldRow[] }>('/api/e/custom_fields', { pageSize: 200, filters: JSON.stringify([{ field: 'entity', op: 'eq', value: entity }]) }) })
  const [o, setO] = useState<Override>(empty)
  const [tab, setTab] = useState<'fields' | 'add'>('fields')
  const [busy, setBusy] = useState(false)
  const [list, setList] = useState('')
  useEffect(() => { if (layouts.data) setO({ ...empty, ...(layouts.data.layouts[entity] ?? {}) }) }, [layouts.data, entity])

  const fields = useMemo(() => (base?.fields ?? []).filter(f => !f.secret && f.type !== 'json'), [base])
  const sectionNames = useMemo(() => [...new Set(fields.map(f => f.section).filter(Boolean) as string[])], [fields])
  if (!base) return null

  const afterChange = async () => { await reload(); void qc.invalidateQueries({ queryKey: ['list', entity] }) }
  const toggle = (key: 'hideForm' | 'hideList' | 'showList', name: string, on: boolean) => setO(x => ({ ...x, [key]: on ? [...new Set([...x[key], name])] : x[key].filter(n => n !== name) }))
  const isColumn = (f: FieldDef) => (o.showList.includes(f.name) ? true : o.hideList.includes(f.name) ? false : !!f.list)
  const setColumn = (f: FieldDef, on: boolean) => setO(x => ({
    ...x,
    showList: on && !f.list ? [...new Set([...x.showList, f.name])] : x.showList.filter(n => n !== f.name),
    hideList: !on && f.list ? [...new Set([...x.hideList, f.name])] : x.hideList.filter(n => n !== f.name),
  }))
  const saveLayout = async () => {
    setBusy(true)
    try { await put(`/api/owner/entity-layouts/${entity}`, { ...o, options: Object.fromEntries(Object.entries(o.options).map(([k, v]) => [k, v.map(x => x.trim()).filter(Boolean)])) }); await afterChange(); toast.ok(`${base.plural} screen updated for everyone`) }
    catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const resetLayout = async () => {
    if (!(await dlg.confirm({ title: 'Reset this screen?', message: 'Built-in fields go back to their original names, visibility and columns. Your own added fields stay.', ok: 'Reset' }))) return
    try { await del(`/api/owner/entity-layouts/${entity}`); setO(empty); await afterChange(); toast.ok('Screen reset') } catch (e: any) { toast.error(e.message) }
  }

  return (
    <Modal open onClose={onClose} width={900} title={<span className="inline-flex items-center gap-2"><Crown size={16} /> Customise “{base.plural}” — Owner only</span>}
      footer={tab === 'fields' ? <>
        <button type="button" className="btn outline" onClick={() => void resetLayout()}><RotateCcw size={14} /> Reset</button>
        <button type="button" className="btn" disabled={busy} onClick={() => void saveLayout()}><Save size={14} /> {busy ? 'Saving…' : 'Save for everyone'}</button>
      </> : undefined}>
      <div className="grid gap-4">
        <div className="cbx-seg max-w-full overflow-x-auto" role="tablist" aria-label="Customise">
          <button type="button" role="tab" aria-selected={tab === 'fields'} onClick={() => setTab('fields')}><Columns3 size={13} /> Fields, columns &amp; sections</button>
          <button type="button" role="tab" aria-selected={tab === 'add'} onClick={() => setTab('add')}><Plus size={13} /> Add a field, column or section</button>
        </div>
        {tab === 'fields' ? (
          <>
            {sectionNames.length > 1 && (
              <section className="grid gap-2">
                <h3 className="cbx-h2">Section names on the form</h3>
                <div className="grid gap-2 sm:grid-cols-3">
                  {sectionNames.map(n => <label key={n} className="grid gap-1"><span className="label">{n}</span><input className="input" placeholder={n} value={o.sections[n] ?? ''} onChange={e => setO(x => ({ ...x, sections: { ...x.sections, [n]: e.target.value } }))} /></label>)}
                </div>
              </section>
            )}
            <section className="grid gap-2">
              <h3 className="cbx-h2">Built-in fields</h3>
              <p className="cbx-faint m-0 text-[12.5px]">Rename a field, hide it from the form, change the choices of a drop-down, or choose which fields show as list columns (up to 9 columns show). Required fields always stay on the form. Hiding never deletes data.</p>
              <div className="table-wrap max-h-[52vh]"><table className="grid">
                <thead><tr><th>Field</th><th>Shown as</th><th>On form</th><th>List column</th></tr></thead>
                <tbody>
                  {fields.map(f => {
                    const onForm = !o.hideForm.includes(f.name) && !f.hidden
                    return (
                      <tr key={f.name}>
                        <td><b className="text-[13px]">{f.label}</b><small className="cbx-faint block font-mono">{f.name} · {f.type}{f.section ? ` · ${f.section}` : ''}</small>
                          {optionsEditable(base, f) && <button type="button" className="btn ghost sm mt-1" aria-expanded={list === f.name} onClick={() => setList(x => (x === f.name ? '' : f.name))}><ListPlus size={13} /> {list === f.name ? 'Close the choices' : 'Change the choices'}</button>}
                          {list === f.name && <label className="mt-1.5 grid gap-1"><span className="cbx-faint text-[12px]">One choice per line. Empty brings back the original list.</span><textarea className="input min-h-[170px]" rows={8} aria-label={`Choices of ${f.label}`} value={(o.options[f.name] ?? (f.options ?? []).map(optValue)).join('\n')} onChange={e => setO(x => ({ ...x, options: { ...x.options, [f.name]: e.target.value.split('\n') } }))} /></label>}</td>
                        <td><input className="input" placeholder={f.label} value={o.labels[f.name] ?? ''} onChange={e => setO(x => ({ ...x, labels: { ...x.labels, [f.name]: e.target.value } }))} aria-label={`New label for ${f.label}`} /></td>
                        <td>{f.required ? <span className="cbx-chip">Required</span> : f.hidden ? <span className="cbx-chip">System</span> : (
                          <button type="button" className={cls('btn sm', onForm ? '' : 'outline')} onClick={() => toggle('hideForm', f.name, onForm)} aria-pressed={onForm}>{onForm ? <><Eye size={13} /> Shown</> : <><EyeOff size={13} /> Hidden</>}</button>
                        )}</td>
                        <td>{f.virtual ? null : <input type="checkbox" checked={isColumn(f)} onChange={e => setColumn(f, e.target.checked)} aria-label={`Show ${f.label} as a column`} />}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table></div>
            </section>
          </>
        ) : (
          <AddField entity={entity} sections={sectionNames} rows={cfs.data?.rows ?? []} onChanged={async () => { await cfs.refetch(); await afterChange() }} />
        )}
      </div>
    </Modal>
  )
}

function AddField({ entity, sections, rows, onChanged }: { entity: string; sections: string[]; rows: CustomFieldRow[]; onChanged: () => Promise<void> }) {
  const toast = useToast(); const dlg = useDialogs()
  const [f, setF] = useState({ label: '', name: '', type: 'text', options: '', section: '', newSection: '', show_in_list: true, required: false, help: '' })
  const [busy, setBusy] = useState(false)
  const allSections = [...new Set([...sections, ...rows.map(r => r.section).filter(Boolean) as string[]])]
  const keyFrom = (l: string) => l.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'f_$1').slice(0, 40)
  const add = async () => {
    if (!f.label.trim()) { toast.error('Give the field a label'); return }
    setBusy(true)
    try {
      const section = f.section === '__new' ? f.newSection.trim() : f.section
      await post('/api/e/custom_fields', { entity, label: f.label.trim(), name: f.name || keyFrom(f.label), type: f.type, options: f.type === 'select' ? f.options : null, section: section || null, show_in_list: f.show_in_list, required: f.required, help: f.help || null, sort: 100 + rows.length })
      toast.ok(`“${f.label}” added${f.show_in_list ? ' as a field and a column' : ''}`)
      setF({ label: '', name: '', type: 'text', options: '', section: f.section, newSection: '', show_in_list: true, required: false, help: '' })
      await onChanged()
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const remove = async (r: CustomFieldRow) => {
    if (!(await dlg.confirm({ title: `Delete “${r.label}”?`, message: 'The field and its column disappear from every record. Values already typed stay stored and come back if you add the same key again.', danger: true, ok: 'Delete' }))) return
    try { await del(`/api/e/custom_fields/${r.id}`); toast.ok('Field removed'); await onChanged() } catch (e: any) { toast.error(e.message) }
  }
  const toggleColumn = async (r: CustomFieldRow) => { try { await put(`/api/e/custom_fields/${r.id}`, { show_in_list: !r.show_in_list }); await onChanged() } catch (e: any) { toast.error(e.message) } }
  return (
    <div className="grid gap-4">
      <section className="grid gap-2.5 rounded-[18px] bg-[var(--cb-glass-2)] p-4 shadow-[inset_0_0_0_1px_var(--cb-line)]">
        <h3 className="cbx-h2">New field</h3>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="grid gap-1"><span className="label">Label *</span><input className="input" value={f.label} onChange={e => setF({ ...f, label: e.target.value, name: f.name && f.name !== keyFrom(f.label) ? f.name : keyFrom(e.target.value) })} placeholder="e.g. Passport country" /></label>
          <label className="grid gap-1"><span className="label">Key (stored as)</span><input className="input font-mono" value={f.name} onChange={e => setF({ ...f, name: keyFrom(e.target.value) })} /></label>
          <label className="grid gap-1"><span className="label">Type</span><select className="select" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="grid gap-1"><span className="label">Section on the form</span>
            <select className="select" value={f.section} onChange={e => setF({ ...f, section: e.target.value })}>
              <option value="">Custom fields (default)</option>
              {allSections.map(s => <option key={s} value={s}>{s}</option>)}
              <option value="__new">+ New section…</option>
            </select>
          </label>
          {f.section === '__new' && <label className="grid gap-1"><span className="label">New section name</span><input className="input" value={f.newSection} onChange={e => setF({ ...f, newSection: e.target.value })} placeholder="e.g. Marketing details" /></label>}
          {f.type === 'select' && <label className="grid gap-1 sm:col-span-2"><span className="label">Options (comma separated)</span><input className="input" value={f.options} onChange={e => setF({ ...f, options: e.target.value })} placeholder="Gold, Silver, Bronze" /></label>}
          <label className="grid gap-1 sm:col-span-2"><span className="label">Help text</span><input className="input" value={f.help} onChange={e => setF({ ...f, help: e.target.value })} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-[13px] font-semibold"><input type="checkbox" checked={f.show_in_list} onChange={e => setF({ ...f, show_in_list: e.target.checked })} /> Also show as a list column</label>
          <label className="flex items-center gap-1.5 text-[13px] font-semibold"><input type="checkbox" checked={f.required} onChange={e => setF({ ...f, required: e.target.checked })} /> Required</label>
          <button type="button" className="btn ml-auto" disabled={busy} onClick={() => void add()}><Plus size={14} /> Add field</button>
        </div>
      </section>
      <section className="grid gap-2">
        <h3 className="cbx-h2">Your fields on this screen</h3>
        {rows.length === 0 ? <p className="cbx-faint m-0 text-sm">None yet.</p> : (
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {rows.map(r => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-[14px] bg-[var(--cb-glass-2)] px-3 py-2 shadow-[inset_0_0_0_1px_var(--cb-line)]">
                <b className="text-[13px]">{r.label}</b><span className="cbx-faint font-mono text-[11.5px]">{r.name} · {r.type}</span><span className="cbx-chip">{r.section || 'Custom fields'}</span>
                {r.required && <span className="cbx-chip warn">Required</span>}
                <label className="ml-auto flex items-center gap-1.5 text-[12px] font-semibold"><input type="checkbox" checked={!!r.show_in_list} onChange={() => void toggleColumn(r)} /> Column</label>
                <button type="button" className="btn ghost icon sm" aria-label={`Delete ${r.label}`} onClick={() => void remove(r)}><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
