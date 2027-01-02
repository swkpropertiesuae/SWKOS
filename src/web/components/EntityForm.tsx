import { useEffect, useMemo, useRef, useState } from 'react'
import { Save, X, ListPlus, CheckCircle2, AlertCircle, ShieldAlert } from 'lucide-react'
import type { FieldDef } from '@shared/types'
import { normalizeMediaList } from '@shared/media'
import { useMeta, type MetaEntity } from '../lib/meta'
import { get, post, put, upload } from '../lib/api'
import { FieldInput, CellValue } from './Fields'
import { FormAttachmentField } from './FormAttachmentField'
import { ChildEditor, type Row } from './ChildEditor'
import { Modal, Loading, Badge } from '../ui/kit'
import { useToast } from '../lib/toast'
import { cls, fmtMoney, nowIsoLocal, todayIso } from '../lib/format'
import { canQueue, enqueue } from '../lib/offlineQueue'
import { OwnerCustomiseButton } from './OwnerCustomise'
import { FormProgressStrip, type FormSectionStatus } from './ui/CorporatePrimitives21'
import { MapPinPicker } from './MapPinPicker'

function isFilled(v: any): boolean {
  return v !== null && v !== undefined && v !== ''
}

function initial(def: MetaEntity, record: Row | null, presets: Row | undefined, meId: number | undefined): Row {
  const v: Row = {}
  for (const f of def.fields) {
    if (record && f.name in record) { v[f.name] = record[f.name]; continue }
    let d: any = f.default
    if (d === 'today') d = todayIso(); else if (d === 'now') d = nowIsoLocal(); else if (d === 'me') d = meId ?? null
    v[f.name] = d ?? (f.type === 'bool' ? false : null)
  }
  return { ...v, ...(presets ?? {}) }
}

export function sectionsOf(fields: FieldDef[], allFields?: FieldDef[]): { name: string; fields: FieldDef[] }[] {
  const out: { name: string; fields: FieldDef[] }[] = []
  let cur = ''
  const vis = new Set(fields.map(f => f.name)); for (const f of (allFields ?? fields)) {
    if (f.section) cur = f.section; if (!vis.has(f.name)) continue
    let s = out.find(x => x.name === (cur || 'Details'))
    if (!s) { s = { name: cur || 'Details', fields: [] }; out.push(s) }
    s.fields.push(f)
  }
  return out
}

/** An attachment field of a form. The files wait in the form until the record is saved (uploadSlots). */
function FileSlot({ f, entity, record, files, onChange }: { f: FieldDef; entity: string; record: Row | null; files: File[]; onChange: (files: File[] | null) => void }) {
  const media = f.upload && 'media' in f.upload ? f.upload.media : null
  const there = media ? normalizeMediaList(record?.media).filter(m => m.kind === media).length : 0
  return <FormAttachmentField ownCategoryOnly entity={media ? undefined : entity} recordId={media ? null : record?.id} category={f.upload && 'category' in f.upload ? f.upload.category : undefined}
    files={files} onChange={x => onChange(x.length ? x : null)} maxFiles={20} accept={media === 'photo' ? 'image/*' : media === 'video' ? 'video/*' : 'image/*,.pdf'}
    label={there ? `Add more (${there} attached already)` : 'Choose files'} hint={there ? 'Remove or reorder them on the Media tab of the record.' : 'They upload when you save.'} />
}
async function uploadSlots(def: MetaEntity, id: number, vals: Row, failed: (message: string) => void): Promise<number> {
  let n = 0
  for (const f of def.fields) {
    const files = f.type === 'file' ? vals[f.name] as File[] | null : null
    if (!f.upload || !files?.length) continue
    try {
      if ('media' in f.upload) await upload(files, { kind: f.upload.media }, `/api/media/${def.key}/${id}/upload`)
      else await upload(files, { link_entity: def.key, link_id: id, category: f.upload.category })
      n += files.length
    } catch (e: any) { failed(`${def.label} saved, but “${f.label}” did not upload: ${e?.message || 'Unknown error'}`) }
  }
  return n
}

export function EntityForm({ def, record, presets, onSaved, onCancel, lockedOnEdit = [], childKeys, title }: { def: MetaEntity; record: Row | null; presets?: Row; onSaved: (rec: Row) => void; onCancel: () => void; lockedOnEdit?: string[]; childKeys?: string[]; title?: string }) {
  const { me, def: getDef } = useMeta()
  const toast = useToast()
  const edit = !!record?.id
  const formContentRef = useRef<HTMLDivElement>(null)
  const [vals, setVals] = useState<Row>(() => initial(def, record, presets, me?.id))
  const [labels, setLabels] = useState<Record<string, string>>(record?._labels ?? {})
  const [custom, setCustom] = useState<Row>(record?.custom ?? {})
  const [kids, setKids] = useState<Record<string, Row[]>>(() => {
    const o: Record<string, Row[]> = {}
    for (const c of def.children ?? []) if (!childKeys || childKeys.includes(c.key)) o[c.key] = (record?.children?.[c.key] ?? []).map((r: Row) => ({ ...r }))
    return o
  })
  const [errors, setErrors] = useState<Record<string, boolean>>({})
  const [banner, setBanner] = useState('')
  const [shakeCount, setShakeCount] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [picker, setPicker] = useState<null | 'docs'>(null)
  const [auditReason, setAuditReason] = useState('')
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const showAttachments = def.key !== 'attachments' && !def.readonlyApi

  const fields = useMemo(() => def.fields.filter(f => {
    if (f.hidden || f.secret) return false
    if (!edit && (f.readonly || f.computed)) return false
    return true
  }), [def, edit])
  const sections = useMemo(() => sectionsOf(fields, def.fields), [fields, def.fields])
  const kidDefs = (def.children ?? []).filter(c => !childKeys || childKeys.includes(c.key))
  const customDefs = def.customFieldDefs ?? []

  const set = (name: string, v: any, label?: string) => {
    setDirty(true)
    setVals(x => ({ ...x, [name]: v }))
    setErrors(e => (e[name] ? { ...e, [name]: false } : e))
    if (label !== undefined) setLabels(l => ({ ...l, [name]: label }))
  }
  const parentView = { ...vals, __currency: vals.currency }

  const progress = useMemo(() => {
    const editableFields = fields.filter(f => !f.readonly && !f.computed)
    const reqBuiltIn = editableFields.filter(f => f.required)
    const reqCustom = customDefs.filter(f => f.required)
    const reqBuiltInDone = reqBuiltIn.filter(f => isFilled(vals[f.name])).length
    const reqCustomDone = reqCustom.filter(f => isFilled(custom[f.name])).length
    const auditReq = edit ? 1 : 0
    const auditDone = edit && auditReason.trim().length >= 3 ? 1 : 0
    const filledBuiltIn = editableFields.filter(f => isFilled(vals[f.name])).length
    const filledCustom = customDefs.filter(f => isFilled(custom[f.name])).length

    const secStatus: FormSectionStatus[] = sections.map((s, si) => {
      const secCustom = customDefs.filter(f => (f.section || 'Custom fields') === s.name)
      const secReqBuiltIn = s.fields.filter(f => f.required && !f.readonly && !f.computed)
      const secReqCustom = secCustom.filter(f => f.required)
      const total = secReqBuiltIn.length + secReqCustom.length
      const done =
        secReqBuiltIn.filter(f => isFilled(vals[f.name])).length +
        secReqCustom.filter(f => isFilled(custom[f.name])).length
      const hasError =
        s.fields.some(f => errors[f.name]) ||
        secCustom.some(f => errors['cf:' + f.name])
      return { id: `sec-${si}`, label: s.name, done, total, hasError }
    })

    return {
      requiredTotal: reqBuiltIn.length + reqCustom.length + auditReq,
      requiredDone: reqBuiltInDone + reqCustomDone + auditDone,
      totalCount: editableFields.length + customDefs.length,
      filledCount: filledBuiltIn + filledCustom,
      sections: secStatus,
    }
  }, [fields, customDefs, vals, custom, edit, auditReason, sections, errors])

  const jumpToSection = (secId: string) => {
    const root = formContentRef.current
    const el = root?.querySelector<HTMLElement>(`#${CSS.escape(secId)}`) ?? document.getElementById(secId)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const submit = async () => {
    const miss: Record<string, boolean> = {}
    let firstMissingId: string | null = null
    for (const f of fields) {
      if (f.required && !f.readonly && !f.computed && !isFilled(vals[f.name])) {
        miss[f.name] = true
        if (!firstMissingId) firstMissingId = `f-${f.name}`
      }
    }
    for (const f of customDefs) {
      if (f.required && !isFilled(custom[f.name])) {
        miss['cf:' + f.name] = true
        if (!firstMissingId) firstMissingId = `f-${f.name}`
      }
    }
    if (Object.keys(miss).length) {
      setErrors(miss)
      setBanner(`Please complete the ${Object.keys(miss).length} highlighted required field${Object.keys(miss).length === 1 ? '' : 's'}.`)
      setShakeCount(c => c + 1)
      if (firstMissingId) {
        const el = document.getElementById(firstMissingId)
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el?.focus?.()
      }
      return
    }
    if (edit && auditReason.trim().length < 3) {
      setBanner('Please specify the reason for editing this record (recorded in Audit Log and alerted to Owner, Manager & IT).')
      setShakeCount(c => c + 1)
      const auditEl = document.getElementById('f-audit-reason')
      auditEl?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      auditEl?.focus?.()
      return
    }
    setSaving(true); setBanner('')
    try {
      const body: Row = {}
      for (const f of def.fields) {
        if (f.secret || f.hidden) continue
        if (f.readonly || f.computed || f.type === 'file') continue
        const v = vals[f.name]
        if (f.virtual && (v === null || v === undefined || v === '')) continue
        body[f.name] = v === '' ? null : v
      }
      if (customDefs.length) body.custom = custom
      if (kidDefs.length) body.children = Object.fromEntries(kidDefs.map(c => [c.key, kids[c.key].map(r => { const { _labels, ...rest } = r; return Object.fromEntries(Object.entries(rest).filter(([k]) => !k.startsWith('__'))) })]))
      if (edit) {
        body.version = record!.version
        body._audit_reason = auditReason.trim()
      }
      if (canQueue(def.key)) {
        enqueue({ op: edit ? 'update' : 'create', entity: def.key, id: edit ? record!.id : undefined, payload: body })
        toast.ok(`${def.label} saved on this device. It will sync when you are back online.`)
        window.history.back()
        return
      }
      const saved = edit
        ? await put<Row>(`/api/e/${def.key}/${record!.id}`, body, { 'x-swk-audit-reason': encodeURIComponent(auditReason.trim()) })
        : await post<Row>(`/api/e/${def.key}`, body)
      let uploadedCount = saved?.id ? await uploadSlots(def, saved.id, vals, toast.error) : 0
      if (showAttachments && pendingFiles.length > 0 && saved?.id) {
        try {
          const uploaded = await upload(pendingFiles, { link_entity: def.key, link_id: saved.id, category: 'General' })
          uploadedCount += Array.isArray(uploaded) ? uploaded.length : pendingFiles.length
          setPendingFiles([])
        } catch (upErr: any) {
          toast.error(`${def.label} saved, but attachment upload failed: ${upErr?.message || 'Unknown error'}`)
        }
      }
      const attSuffix = uploadedCount > 0 ? ` · ${uploadedCount} attachment${uploadedCount === 1 ? '' : 's'} uploaded` : ''
      toast.ok((edit ? `${def.label} updated & logged to Audit Trail` : `${def.label} created`) + attSuffix)
      onSaved(saved)
    } catch (e: any) {
      setBanner(e.message ?? 'Could not save')
      setShakeCount(c => c + 1)
      // Mark every field the server found a problem with (custom fields arrive as "custom.<name>").
      const marks: Record<string, boolean> = {}
      if (e.details?.field) marks[e.details.field] = true
      for (const key of Object.keys(e.fields ?? {})) {
        const [head, sub] = key.split('.')
        if (head === 'custom' && sub) marks['cf:' + sub] = true
        else if (head && def.fields.some(f => f.name === head)) marks[head] = true
      }
      if (Object.keys(marks).length) setErrors(marks)
    }
    finally { setSaving(false) }
  }

  // Owner-defined fields join a built-in section when it has the same name, otherwise they form their own section.
  const builtInSections = new Set(sections.map(x => x.name))
  const customGroups = customDefs.filter(f => !builtInSections.has(f.section || 'Custom fields')).reduce((m, f) => { const k = f.section || 'Custom fields'; (m[k] ??= []).push(f); return m }, {} as Record<string, FieldDef[]>)
  const renderCustom = (f: FieldDef) => (
    <div key={`cf-${f.name}`} className={cls('swk-form-field', f.type === 'textarea' && 'span-3')}>
      <label className="label">{f.label}{f.required && <span className="req">*</span>}</label>
      <div className="swk-control-wrap">
        <FieldInput
          writingModule={def.module}
          f={f}
          value={custom[f.name]}
          invalid={errors['cf:' + f.name]}
          onChange={v => {
            setDirty(true)
            setCustom(c => ({ ...c, [f.name]: v }))
            setErrors(e => (e['cf:' + f.name] ? { ...e, ['cf:' + f.name]: false } : e))
          }}
        />
      </div>
      <div className="swk-field-foot">{f.help && <div className="help">{f.help}</div>}</div>
    </div>
  )
  const locked = (f: FieldDef) => edit && (lockedOnEdit.includes(f.name) || false)
  const auditReady = auditReason.trim().length >= 3

  return (
    <form className="entity-form" onSubmit={e => { e.preventDefault(); void submit() }}>
      <div className="entity-form-content" ref={formContentRef}>
      {banner && (
        <div
          key={shakeCount}
          role="alert"
          className="swk-shake mb-4 flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] bg-[#fff1f2] border border-[#fecdd3] text-[#9f1239] text-[13px] font-medium"
        >
          <AlertCircle size={15} className="shrink-0" />
          <span>{banner}</span>
        </div>
      )}
      {def.description && !edit && <p className="text-sm text-muted mb-3.5 mt-0">{def.description}</p>}
      {progress.totalCount >= 3 && (
        <FormProgressStrip
          requiredDone={progress.requiredDone}
          requiredTotal={progress.requiredTotal}
          filledCount={progress.filledCount}
          totalCount={progress.totalCount}
          dirty={dirty}
          sections={progress.sections}
          onJumpSection={jumpToSection}
        />
      )}
      {sections.map((s, si) => {
        const secMeta = progress.sections[si]
        return (
          <div
            key={s.name}
            id={`sec-${si}`}
            className={cls('swk-form-section', si > 0 && 'mt-5')}
            style={secMeta?.hasError ? { borderColor: '#fecdd3' } : undefined}
          >
            {(sections.length > 1 || s.name !== 'Details') && (
              <div className="swk-form-section-title">
                <span>{s.name}</span>
                {secMeta && secMeta.total > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[10px] font-mono-num font-bold normal-case tracking-normal ${
                      secMeta.hasError
                        ? 'bg-[#fff1f2] text-[#9f1239]'
                        : secMeta.done >= secMeta.total
                          ? 'bg-[#ecfdf5] text-[#166534]'
                          : 'bg-[var(--soft)] text-[var(--muted)]'
                    }`}
                  >
                    {secMeta.done >= secMeta.total && !secMeta.hasError && <CheckCircle2 size={10} />}
                    {secMeta.done}/{secMeta.total} required
                  </span>
                )}
              </div>
            )}
            <div className="swk-form-grid">
              {s.fields.map(f => {
                const ro = f.computed || f.readonly
                return (
                  <div key={f.name} className={cls('swk-form-field', f.span === 3 && 'span-3', f.span === 2 && 'span-2')}>
                    <label className="label" htmlFor={`f-${f.name}`}>{f.label}{f.required && !ro && <span className="req">*</span>}</label>
                    <div className="swk-control-wrap">
                      {ro || locked(f) ? <div className="min-h-[40px] flex items-center font-semibold text-ink text-[13.5px] px-3 rounded-[9px] bg-soft border border-line"><CellValue f={f} rec={{ ...vals, _labels: labels }} /></div>
                        : f.type === 'file' ? <FileSlot f={f} entity={def.key} record={record} files={vals[f.name] ?? []} onChange={v => set(f.name, v)} />
                        : <FieldInput writingModule={def.module} f={f} value={vals[f.name]} label={labels[f.name]} invalid={errors[f.name]} onChange={(v, l) => set(f.name, v, l)} />}
                    </div>
                    <div className="swk-field-foot">{f.help && <div className="help">{f.help}</div>}</div>
                  </div>
                )
              })}
              {customDefs.filter(f => (f.section || 'Custom fields') === s.name).map(renderCustom)}
            </div>
            {s.fields.some(f => f.name === 'latitude') && s.fields.some(f => f.name === 'longitude') && (
              <div className="mt-3">
                <MapPinPicker
                  compact
                  lat={vals.latitude}
                  lng={vals.longitude}
                  heightClass="h-[240px]"
                  label={`Pin Exact ${def.label} Location on Live UAE Map`}
                  hint="Click anywhere on the map, drag the pin, search any Dubai tower/community, or tap Use My Live GPS."
                  onChange={c => {
                    set('latitude', c.lat)
                    set('longitude', c.lng)
                  }}
                />
              </div>
            )}
          </div>
        )
      })}
      {Object.entries(customGroups).map(([name, list]) => (
        <div key={`cfs-${name}`} className="swk-form-section mt-5">
          <div className="swk-form-section-title">{name}</div>
          <div className="swk-form-grid">{list.map(renderCustom)}</div>
        </div>
      ))}
      {kidDefs.map(c => (
        <div key={c.key} className="mt-5">
          <div className="flex items-center justify-between mb-2">
            <div className="font-display font-extrabold text-[12px] uppercase tracking-wider text-fold">{c.label}</div>
            <div className="flex gap-2">
              {(def.key === 'receipts' || def.key === 'payments') && <button type="button" className="btn outline sm" disabled={!(vals.party_id || vals.vendor_id)} onClick={() => setPicker('docs')}><ListPlus /> Pick open {def.key === 'receipts' ? 'invoices' : 'bills'}</button>}
            </div>
          </div>
          <ChildEditor child={c} rows={kids[c.key] ?? []} onChange={r => { setDirty(true); setKids(k => ({ ...k, [c.key]: r })) }} parent={parentView} />
        </div>
      ))}
      {showAttachments && (
        <div className="swk-form-section mt-5">
          <div className="swk-form-section-title">Attachments &amp; Supporting Documents</div>
          <FormAttachmentField
            entity={edit ? def.key : undefined}
            recordId={edit ? record!.id : null}
            immediate={edit}
            files={pendingFiles}
            onChange={f => { setDirty(true); setPendingFiles(f) }}
            label={edit ? `Attach files to this ${def.label.toLowerCase()}` : `Attach files to this new ${def.label.toLowerCase()} (optional)`}
            hint={edit ? 'Files upload immediately · PDF, JPG/PNG, Word, Excel, CSV, ZIP (max 25 MB)' : 'Files upload automatically as soon as you save · PDF, JPG/PNG, Word, Excel, CSV (max 25 MB)'}
          />
        </div>
      )}
      {edit && (
        <div
          className="swk-form-section mt-5"
          style={{
            borderColor: auditReady ? 'rgba(22, 101, 52, 0.36)' : 'rgba(16, 140, 206, 0.45)',
            background: auditReady ? 'rgba(22, 101, 52, 0.04)' : 'rgba(16, 140, 206, 0.06)',
          }}
        >
          <div className="swk-form-section-title">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert size={13} className={auditReady ? 'text-[#166534]' : 'text-[#2f5f8f]'} />
              Mandatory Edit Reason — Audit Log &amp; Leadership Notification
            </span>
            <span
              className={`rounded-[5px] px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal ${
                auditReady ? 'bg-[#ecfdf5] text-[#166534]' : 'bg-[#f7f3eb] text-[#7a5f39]'
              }`}
            >
              {auditReady ? 'Audit note ready' : 'Required'}
            </span>
          </div>
          <div className="swk-form-field">
            <label className="label" htmlFor="f-audit-reason">Reason for editing this record <span className="req">*</span></label>
            <input
              id="f-audit-reason"
              className="input"
              required
              placeholder="Explain why this record is being modified (recorded in Audit Log for Company Owner & Operations Management)…"
              value={auditReason}
              onChange={e => { setDirty(true); setAuditReason(e.target.value) }}
            />
            <div className="help mt-1">Every edit is permanently timestamped in the Audit Log and notifies Owner, Manager &amp; IT Admin.</div>
          </div>
        </div>
      )}
      </div>
      <div className="entity-form-actions flex items-center gap-3 border-t border-line bg-card">
        <button type="submit" className="btn green" disabled={saving}><Save /> {saving ? 'Saving…' : edit ? 'Save Changes' : `Create ${def.label}`}</button>
        <button type="button" className="btn red" onClick={onCancel}><X /> Cancel</button>
        <span className="text-xs text-muted ml-auto hidden md:block">
          {progress.requiredTotal > 0 ? (
            <>
              <strong className="text-ink font-mono-num">{progress.requiredDone}/{progress.requiredTotal}</strong> required complete · Fields marked <span className="text-signal font-bold">*</span> are required
            </>
          ) : (
            <>Fields marked <span className="text-signal font-bold">*</span> are required</>
          )}
        </span>
      </div>
      {picker === 'docs' && <OpenDocsPicker kind={def.key === 'receipts' ? 'receipt' : 'payment'} partyId={vals.party_id ?? vals.vendor_id} currency={vals.currency} existing={kids.allocations ?? []} onClose={() => setPicker(null)} onPick={rows => { setDirty(true); setKids(k => ({ ...k, allocations: rows })); const sum = rows.reduce((s, r) => s + Number(r.amount || 0), 0); if (!vals.amount || vals.amount < sum) set('amount', Math.round(sum * 100) / 100); setPicker(null) }} />}
    </form>
  )
}

function OpenDocsPicker({ kind, partyId, currency, existing, onClose, onPick }: { kind: 'receipt' | 'payment'; partyId: number; currency?: string; existing: Row[]; onClose: () => void; onPick: (rows: Row[]) => void }) {
  const [docs, setDocs] = useState<Row[] | null>(null)
  const [amt, setAmt] = useState<Record<number, number>>({})
  useEffect(() => { get<Row[]>(kind === 'receipt' ? '/api/finance/open-invoices' : '/api/finance/open-bills', { [kind === 'receipt' ? 'party_id' : 'vendor_id']: partyId, currency }).then(d => { setDocs(d); const m: Record<number, number> = {}; for (const x of existing) m[x[kind === 'receipt' ? 'invoice_id' : 'bill_id']] = x.amount; setAmt(m) }).catch(() => setDocs([])) }, [])
  const key = kind === 'receipt' ? 'invoice_id' : 'bill_id'
  return (
    <Modal open onClose={onClose} title={kind === 'receipt' ? 'Open invoices' : 'Open bills'} width={760} footer={<><div className="flex-1" /><button className="btn outline" onClick={onClose}>Close</button><button className="btn green" onClick={() => onPick((docs ?? []).filter(d => amt[d.id] > 0).map(d => ({ [key]: d.id, amount: amt[d.id], _labels: { [key]: d.invoice_no ?? d.bill_no } })))}>Apply allocation</button></>}>
      {!docs ? <Loading /> : docs.length === 0 ? <div className="text-center text-muted py-8">No open documents{currency ? ` in ${currency}` : ''} for this party.</div> : (
        <table className="grid"><thead><tr><th>Document</th><th>Date</th><th>Due</th><th>Cur</th><th className="num">Balance</th><th className="num" style={{ width: 150 }}>Allocate</th></tr></thead><tbody>
          {docs.map(d => <tr key={d.id}><td className="font-bold">{d.invoice_no ?? d.bill_no}{d.vendor_invoice_no && <div className="text-xs text-muted">{d.vendor_invoice_no}</div>}</td><td>{d.invoice_date ?? d.bill_date}</td><td>{d.due_date}</td><td>{d.currency}</td><td className="num">{fmtMoney(d.balance)}</td>
            <td><div className="flex gap-1"><input className="input text-right" type="number" step="0.01" min="0" max={d.balance} value={amt[d.id] ?? ''} onChange={e => setAmt(a => ({ ...a, [d.id]: Number(e.target.value) }))} /><button type="button" className="btn outline sm" onClick={() => setAmt(a => ({ ...a, [d.id]: d.balance }))}>Full</button></div></td></tr>)}
        </tbody></table>)}
    </Modal>
  )
}

export function EntityFormModal({ entity, id, presets, onClose, onSaved, lockedOnEdit, childKeys, title, width }: { entity: string; id?: number; presets?: Row; onClose: () => void; onSaved: (r: Row) => void; lockedOnEdit?: string[]; childKeys?: string[]; title?: string; width?: number }) {
  const { def } = useMeta()
  const d = def(entity)
  const [rec, setRec] = useState<Row | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { if (id) get<Row>(`/api/e/${entity}/${id}`).then(setRec).catch(e => setErr(e.message)) }, [id, entity])
  return (
    <Modal open onClose={onClose} persistent title={<span className="inline-flex flex-wrap items-center gap-2">{title ?? (id ? `Edit ${d.label}` : `New ${d.label}`)}<OwnerCustomiseButton entity={entity} compact /></span>} width={width ?? (d.fields.filter(f => !f.hidden).length > 10 || (d.children?.length ?? 0) > 0 ? 960 : 720)}>
      {err ? <div className="text-signal">{err}</div> : id && !rec ? <Loading /> : <EntityForm def={d} record={rec} presets={presets} onCancel={onClose} onSaved={onSaved} lockedOnEdit={lockedOnEdit} childKeys={childKeys} />}
    </Modal>
  )
}
void Badge

