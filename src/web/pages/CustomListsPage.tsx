import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Download, Pencil, Plus, Search, Table2, Trash2, X } from 'lucide-react'
import { del, get, post, put, downloadAuthFile } from '../lib/api'
import { useToast } from '../lib/toast'
import { ErrorBox, Loading, Modal, PageHeader, useDialogs } from '../ui/kit'
import { SWK_NAV } from '../swk/nav'
import type { LayoutResponse } from '../lib/navLayout'

type FieldType = 'text' | 'long_text' | 'number' | 'money' | 'date' | 'yes_no' | 'choice' | 'phone' | 'email' | 'link'
interface ListField { key: string; label: string; type: FieldType; required: boolean; options: string[] }
interface CustomList { id: number; key: string; name: string; description: string; section_key: string; visible_to: 'staff' | 'management'; fields: ListField[]; created_by_name?: string }

const TYPE_LABELS: Record<FieldType, string> = {
  text: 'Text', long_text: 'Long text', number: 'Number', money: 'Amount (AED)', date: 'Date', yes_no: 'Yes / No',
  choice: 'Choice from a list', phone: 'Phone', email: 'Email', link: 'Web link',
}
const keyFor = (label: string, taken: Set<string>) => {
  const base = (label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'column').replace(/^(\d)/, 'c_$1').slice(0, 36)
  let k = base; for (let n = 2; taken.has(k); n++) k = `${base}_${n}`
  return k
}

/** All custom lists, and the form to create or change one. */
export function CustomListsPage() {
  const q = useQuery({ queryKey: ['layout'], queryFn: () => get<LayoutResponse>('/api/layout') })
  const [editing, setEditing] = useState<CustomList | 'new' | null>(null)
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
  const lists = (q.data!.lists ?? []) as unknown as CustomList[]
  const canManage = q.data!.can_manage_lists
  return (
    <div className="mx-auto max-w-[980px] space-y-4">
      <PageHeader icon={<Table2 size={20} />} title="Custom lists"
        subtitle="Make a new kind of list with your own columns, such as Key handovers, Supplier contacts or Marketing spend. It appears in the menu section you choose."
        actions={canManage && <button type="button" className="btn primary sm" onClick={() => setEditing('new')} data-testid="new-list"><Plus size={14} /> New list</button>} />
      {!lists.length ? (
        <div className="rounded-[10px] border border-line bg-white p-6 text-center text-sm text-muted">No custom lists yet.{canManage ? ' Use New list to create one.' : ''}</div>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
          {lists.map(l => (
            <li key={l.key} className="flex items-start gap-3 rounded-[10px] border border-line bg-white p-3">
              <Table2 size={18} className="mt-0.5 text-[#144272]" />
              <div className="min-w-0 flex-1">
                <Link to={`/lists/${l.key}`} className="font-semibold">{l.name}</Link>
                <div className="text-xs text-muted">{l.fields.length} columns · {l.visible_to === 'management' ? 'Management only' : 'All staff'}</div>
                {l.description && <div className="text-sm text-body">{l.description}</div>}
              </div>
              {canManage && <button type="button" className="btn ghost sm" aria-label={`Change ${l.name}`} onClick={() => setEditing(l)}><Pencil size={13} /></button>}
            </li>
          ))}
        </ul>
      )}
      {editing && <ListEditor list={editing === 'new' ? null : editing} canDelete={q.data!.can_edit_layout} onClose={() => setEditing(null)} />}
    </div>
  )
}

function ListEditor({ list, canDelete, onClose }: { list: CustomList | null; canDelete: boolean; onClose: () => void }) {
  const toast = useToast()
  const dlg = useDialogs()
  const qc = useQueryClient()
  const [name, setName] = useState(list?.name ?? '')
  const [description, setDescription] = useState(list?.description ?? '')
  const [section, setSection] = useState(list?.section_key ?? 'tools')
  const [visibleTo, setVisibleTo] = useState<'staff' | 'management'>(list?.visible_to ?? 'staff')
  const [fields, setFields] = useState<ListField[]>(list?.fields ?? [{ key: 'name', label: 'Name', type: 'text', required: true, options: [] }])
  const [busy, setBusy] = useState(false)

  const update = (i: number, patch: Partial<ListField>) => setFields(fs => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)))
  const save = async () => {
    setBusy(true)
    try {
      const body = { name, description, section_key: section, visible_to: visibleTo, fields }
      if (list) await put(`/api/lists/${list.key}`, body); else await post('/api/lists', body)
      await qc.invalidateQueries({ queryKey: ['layout'] })
      toast.ok(list ? 'List saved' : `“${name}” created`)
      onClose()
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!list) return
    if (!(await dlg.confirm({ title: `Delete “${list.name}”?`, message: 'The list and all its rows disappear for everyone. They are kept in the database and can be recovered by the system administrator.', danger: true, ok: 'Delete list' }))) return
    try { await del(`/api/lists/${list.key}`); await qc.invalidateQueries({ queryKey: ['layout'] }); toast.ok('List deleted'); onClose() } catch (e: any) { toast.error(e.message) }
  }

  return (
    <Modal open onClose={onClose} width={760} title={list ? `Change “${list.name}”` : 'New list'}
      footer={<>{list && canDelete && <button type="button" className="btn danger" onClick={remove}><Trash2 size={14} /> Delete list</button>}<div className="flex-1" /><button type="button" className="btn outline" onClick={onClose}>Cancel</button><button type="button" className="btn primary" disabled={busy || name.trim().length < 2 || !fields.length} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="space-y-3 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block font-medium">List name</span><input className="input w-full" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Key handovers" data-testid="list-name" /></label>
          <label className="block"><span className="mb-1 block font-medium">Show in menu section</span>
            <select className="input w-full" value={section} onChange={e => setSection(e.target.value)}>{SWK_NAV.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
          <label className="block sm:col-span-2"><span className="mb-1 block font-medium">What is it for? (optional)</span><input className="input w-full" value={description} onChange={e => setDescription(e.target.value)} /></label>
          <label className="block"><span className="mb-1 block font-medium">Who can see it</span>
            <select className="input w-full" value={visibleTo} onChange={e => setVisibleTo(e.target.value as 'staff' | 'management')}><option value="staff">All staff</option><option value="management">Owner, Admin and Manager only</option></select></label>
        </div>
        <div>
          <div className="mb-1 font-medium">Columns</div>
          <div className="space-y-2">
            {fields.map((f, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-2">
                <input className="input min-w-[160px] flex-1" aria-label="Column name" value={f.label} placeholder="Column name"
                  onChange={e => { const label = e.target.value; update(i, list && list.fields.some(o => o.key === f.key) ? { label } : { label, key: keyFor(label, new Set(fields.filter((_, j) => j !== i).map(x => x.key))) }) }} />
                <select className="input w-44" aria-label="Column type" value={f.type} onChange={e => update(i, { type: e.target.value as FieldType })}>{Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <label className="flex items-center gap-1"><input type="checkbox" checked={f.required} onChange={e => update(i, { required: e.target.checked })} /> Required</label>
                <button type="button" className="btn ghost sm" aria-label={`Remove column ${f.label}`} disabled={fields.length === 1} onClick={() => setFields(fs => fs.filter((_, j) => j !== i))}><X size={13} /></button>
                {f.type === 'choice' && <input className="input w-full" placeholder="Choices, separated by commas" aria-label="Choices" value={f.options.join(', ')} onChange={e => update(i, { options: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} />}
              </div>
            ))}
          </div>
          <button type="button" className="btn outline sm mt-2" disabled={fields.length >= 40} onClick={() => setFields(fs => [...fs, { key: keyFor('column', new Set(fs.map(x => x.key))), label: '', type: 'text', required: false, options: [] }])}><Plus size={13} /> Add column</button>
          {list && <p className="m-0 mt-2 text-xs text-muted">Removing a column hides it; the values already entered stay in the database.</p>}
        </div>
      </div>
    </Modal>
  )
}

const show = (f: ListField, v: unknown) => {
  if (v === undefined || v === null || v === '') return ''
  if (f.type === 'yes_no') return v ? 'Yes' : 'No'
  if (f.type === 'money') return `AED ${Number(v).toLocaleString('en-AE')}`
  if (f.type === 'date') return new Date(`${v}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
  return String(v)
}

/** One custom list: rows to add, edit, delete, search and export. */
export function CustomListPage() {
  const { key = '' } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const dlg = useDialogs()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['custom-list', key], queryFn: () => get<{ list: CustomList; rows: { id: number; data: Record<string, any>; created_by_name: string; created_at: string }[]; can_manage: boolean; can_define?: boolean }>(`/api/lists/${key}`) })
  const [search, setSearch] = useState('')
  const [row, setRow] = useState<{ id?: number; data: Record<string, any> } | null>(null)
  const [busy, setBusy] = useState(false)
  const rows = useMemo(() => {
    const n = search.trim().toLowerCase()
    return (q.data?.rows ?? []).filter(r => !n || Object.values(r.data).some(v => String(v).toLowerCase().includes(n)))
  }, [q.data, search])

  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
  const { list } = q.data!
  const section = SWK_NAV.find(s => s.key === list.section_key)?.label

  const saveRow = async () => {
    if (!row) return
    setBusy(true)
    try {
      if (row.id) await put(`/api/lists/${key}/rows/${row.id}`, { data: row.data }); else await post(`/api/lists/${key}/rows`, { data: row.data })
      await qc.invalidateQueries({ queryKey: ['custom-list', key] })
      toast.ok(row.id ? 'Saved' : 'Added'); setRow(null)
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const removeRow = async (id: number) => {
    if (!(await dlg.confirm({ title: 'Delete this row?', danger: true, ok: 'Delete' }))) return
    try { await del(`/api/lists/${key}/rows/${id}`); await qc.invalidateQueries({ queryKey: ['custom-list', key] }); toast.ok('Deleted') } catch (e: any) { toast.error(e.message) }
  }

  return (
    <div className="space-y-4">
      <PageHeader icon={<Table2 size={20} />} title={list.name} subtitle={list.description || (section ? `Custom list in ${section}` : 'Custom list')}
        actions={<div className="flex flex-wrap gap-2">
          {q.data!.can_define && <button type="button" className="btn outline sm" onClick={() => nav('/lists')}><Pencil size={13} /> Change columns</button>}
          <button type="button" className="btn outline sm" onClick={() => void downloadAuthFile(`/api/lists/${key}/export.csv`, `${key}.csv`)}><Download size={13} /> Export (Excel / CSV)</button>
          <button type="button" className="btn primary sm" onClick={() => setRow({ data: {} })} data-testid="add-row"><Plus size={13} /> Add</button>
        </div>} />
      <div className="relative max-w-[360px]"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input className="input w-full" style={{ paddingLeft: 32 }} value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search ${q.data!.rows.length} rows`} aria-label="Search rows" /></div>
      <div className="overflow-x-auto rounded-[10px] border border-line bg-white">
        <table className="w-full text-sm">
          <thead><tr className="bg-soft text-left">{list.fields.map(f => <th key={f.key} className="p-2 whitespace-nowrap">{f.label}</th>)}<th className="p-2">Added by</th><th className="p-2" /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td className="p-4 text-center text-muted" colSpan={list.fields.length + 2}>{q.data!.rows.length ? 'No row matches your search.' : 'Nothing here yet. Use Add to create the first row.'}</td></tr>}
            {rows.map(r => (
              <tr key={r.id} className="border-t border-line">
                {list.fields.map(f => <td key={f.key} className={`p-2 ${f.type === 'number' || f.type === 'money' ? 'text-right tabular-nums' : ''}`}>{f.type === 'link' && r.data[f.key] ? <a href={r.data[f.key]} target="_blank" rel="noopener noreferrer">Open</a> : show(f, r.data[f.key])}</td>)}
                <td className="p-2 whitespace-nowrap text-muted">{r.created_by_name}</td>
                <td className="p-2 whitespace-nowrap text-right">
                  <button type="button" className="btn ghost sm" aria-label="Edit row" onClick={() => setRow({ id: r.id, data: { ...r.data } })}><Pencil size={13} /></button>
                  <button type="button" className="btn ghost sm" aria-label="Delete row" onClick={() => removeRow(r.id)}><Trash2 size={13} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {row && (
        <Modal open onClose={() => setRow(null)} title={row.id ? 'Change row' : `Add to ${list.name}`}
          footer={<><button type="button" className="btn outline" onClick={() => setRow(null)}>Cancel</button><button type="button" className="btn primary" disabled={busy} onClick={saveRow}>{busy ? 'Saving…' : 'Save'}</button></>}>
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            {list.fields.map(f => {
              const v = row.data[f.key]
              const set = (val: unknown) => setRow(r => r && { ...r, data: { ...r.data, [f.key]: val } })
              return (
                <label key={f.key} className={`block ${f.type === 'long_text' ? 'sm:col-span-2' : ''}`}>
                  <span className="mb-1 block font-medium">{f.label}{f.required && <span className="text-[#9f1239]"> *</span>}</span>
                  {f.type === 'long_text' ? <textarea className="input w-full" rows={3} value={v ?? ''} onChange={e => set(e.target.value)} />
                    : f.type === 'yes_no' ? <select className="input w-full" value={v === true ? 'yes' : v === false ? 'no' : ''} onChange={e => set(e.target.value === '' ? '' : e.target.value === 'yes')}><option value="">—</option><option value="yes">Yes</option><option value="no">No</option></select>
                    : f.type === 'choice' ? <select className="input w-full" value={v ?? ''} onChange={e => set(e.target.value)}><option value="">—</option>{f.options.map(o => <option key={o} value={o}>{o}</option>)}</select>
                    : <input className="input w-full" value={v ?? ''} onChange={e => set(e.target.value)}
                        type={f.type === 'date' ? 'date' : f.type === 'number' || f.type === 'money' ? 'number' : f.type === 'email' ? 'email' : f.type === 'link' ? 'url' : f.type === 'phone' ? 'tel' : 'text'}
                        inputMode={f.type === 'number' || f.type === 'money' ? 'decimal' : undefined} />}
                </label>
              )
            })}
          </div>
        </Modal>
      )}
    </div>
  )
}
