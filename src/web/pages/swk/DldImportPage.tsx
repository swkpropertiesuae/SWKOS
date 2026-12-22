import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ExternalLink, FileSpreadsheet, RotateCcw, Upload } from 'lucide-react'
import { get, post, upload } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { canAccessSwkAdminLogic } from '@shared/swk-staff-access'
import { Badge, ErrorBox, Loading, Modal, PageHeader } from '../../ui/kit'
import { useToast } from '../../lib/toast'

interface Field { key: string; label: string; required: boolean }
interface Preview {
  file_name: string; format: string; headers: string[]; mapping: Record<string, number>; missing: string[]; fields: Field[]
  rows_total: number; rows_valid: number; rows_new: number; already_imported: number; duplicates_in_file: number; rows_rejected: number
  issues: { row: number; reason: string }[]; date_from: string | null; date_to: string | null; sample: any[]
}

const aed = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `AED ${Number(n).toLocaleString('en-AE', { maximumFractionDigits: 0 })}`)
const fmtDate = (d?: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—')

export default function DldImportPage() {
  const { me } = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [mapping, setMapping] = useState<Record<string, number>>({})
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState<'' | 'preview' | 'import'>('')
  const [error, setError] = useState<string | null>(null)
  const [undoing, setUndoing] = useState<any | null>(null)
  const canUndo = canAccessSwkAdminLogic(me)

  const status = useQuery({ queryKey: ['dld-status'], queryFn: () => get<any>('/api/dld/status') })
  const imports = useQuery({ queryKey: ['dld-imports'], queryFn: () => get<{ items: any[] }>('/api/dld/imports') })

  const check = async (f: File, m: Record<string, number>) => {
    setBusy('preview'); setError(null)
    try {
      const p = await upload([f], { mapping: Object.keys(m).length ? JSON.stringify(m) : undefined }, '/api/dld/preview') as Preview
      setPreview(p)
      setMapping(p.mapping)
    } catch (e: any) { setPreview(null); setError(e.message) } finally { setBusy('') }
  }

  const choose = (f: File | undefined) => {
    if (!f) return
    setFile(f); setMapping({}); setPreview(null)
    void check(f, {})
  }

  const runImport = async () => {
    if (!file || !preview) return
    setBusy('import'); setError(null)
    try {
      const r = await upload([file], { mapping: JSON.stringify(mapping) }, '/api/dld/import')
      toast.ok(`Imported ${Number(r.rows_added).toLocaleString('en-US')} transactions from ${file.name}`)
      setFile(null); setPreview(null); setMapping({})
      if (inputRef.current) inputRef.current.value = ''
      void qc.invalidateQueries({ queryKey: ['dld-status'] })
      void qc.invalidateQueries({ queryKey: ['dld-imports'] })
      void qc.invalidateQueries({ queryKey: ['swk-market-pulse'] })
    } catch (e: any) { setError(e.message) } finally { setBusy('') }
  }

  const undo = async () => {
    if (!undoing) return
    try {
      const r = await post<{ removed: number }>(`/api/dld/imports/${undoing.id}/undo`)
      toast.ok(`Removed ${r.removed} transactions from ${undoing.batch_no}`)
      setUndoing(null)
      void qc.invalidateQueries({ queryKey: ['dld-status'] })
      void qc.invalidateQueries({ queryKey: ['dld-imports'] })
    } catch (e: any) { toast.error(e.message) }
  }

  const st = status.data
  return (
    <div className="space-y-4">
      <PageHeader
        icon={<FileSpreadsheet size={20} />}
        title="DLD Import"
        subtitle="Add registered Dubai Land Department transactions from the official DLD open-data download. These feed Market Pulse and the area guide."
        actions={<Link to="/e/dld_market_transactions" className="btn outline sm no-underline">All DLD transactions</Link>}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-[11px] uppercase tracking-wide text-muted">Transactions in SWK OS</div><div className="mt-1 text-2xl font-semibold tabular-nums">{st ? Number(st.transactions).toLocaleString('en-US') : '…'}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-wide text-muted">Latest transaction date</div><div className="mt-1 text-2xl font-semibold">{st ? fmtDate(st.latest_date) : '…'}</div></div>
        <div className="card p-4"><div className="text-[11px] uppercase tracking-wide text-muted">Last import</div><div className="mt-1 text-sm font-medium">{st?.last_import ? <>{st.last_import.file_name}<div className="text-muted text-xs">{new Date(st.last_import.created_at).toLocaleString('en-GB')} · {st.last_import.imported_by_name}</div></> : 'None yet'}</div></div>
      </div>

      <section className="card p-4 space-y-3">
        <h2 className="m-0 text-base font-semibold">1. Download the file from DLD</h2>
        <ol className="m-0 pl-5 text-sm text-body space-y-1">
          <li>Open the DLD open-data page and choose <b>Transactions</b> (or <b>Rents</b> for Ejari contracts).</li>
          <li>Pick the dates you need (one day, a week or a month) and download the CSV or Excel file.</li>
          <li>Upload it below. Transactions already in SWK OS are skipped, so you can upload overlapping dates safely.</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <a className="btn outline sm no-underline" href="https://dubailand.gov.ae/en/open-data/real-estate-data/" target="_blank" rel="noopener noreferrer">DLD open data <ExternalLink size={12} /></a>
          <a className="btn outline sm no-underline" href="https://www.dubaipulse.gov.ae/data/dld-transactions/dld_transactions-open" target="_blank" rel="noopener noreferrer">Dubai Pulse transactions <ExternalLink size={12} /></a>
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="m-0 text-base font-semibold">2. Upload and check</h2>
        <label
          className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-center cursor-pointer hover:border-line-strong"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files?.[0]) }}
        >
          <Upload size={22} className="text-muted" />
          <span className="text-sm font-medium">{file ? file.name : 'Drop the DLD file here, or click to choose'}</span>
          <span className="text-xs text-muted">CSV or Excel (.xlsx), up to 60 MB</span>
          <input ref={inputRef} type="file" accept=".csv,.txt,.xlsx" className="sr-only" data-testid="dld-file" onChange={e => choose(e.target.files?.[0])} />
        </label>
        {busy === 'preview' && <Loading label="Checking the file…" />}
        {error && <ErrorBox error={{ message: error }} />}

        {preview && (
          <div className="space-y-3" data-testid="dld-preview">
            <div className="flex flex-wrap gap-2 text-sm">
              <Badge value={preview.format} tone="blue" />
              <span>{preview.rows_total.toLocaleString('en-US')} rows</span>
              <span>· {fmtDate(preview.date_from)} to {fmtDate(preview.date_to)}</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-4 text-sm">
              <div className="rounded-lg border border-line p-3"><b className="text-lg tabular-nums">{preview.rows_new.toLocaleString('en-US')}</b><div className="text-muted">will be added</div></div>
              <div className="rounded-lg border border-line p-3"><b className="text-lg tabular-nums">{preview.already_imported.toLocaleString('en-US')}</b><div className="text-muted">already in SWK OS</div></div>
              <div className="rounded-lg border border-line p-3"><b className="text-lg tabular-nums">{preview.duplicates_in_file.toLocaleString('en-US')}</b><div className="text-muted">repeated in the file</div></div>
              <div className={`rounded-lg border p-3 ${preview.rows_rejected ? 'border-[#9f1239]/40' : 'border-line'}`}><b className="text-lg tabular-nums">{preview.rows_rejected.toLocaleString('en-US')}</b><div className="text-muted">cannot be read</div></div>
            </div>

            {(preview.missing.length > 0 || preview.format === 'Other / custom columns') && (
              <div className="rounded-lg border border-[#144272]/40 bg-[#144272]/5 p-3 space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium"><AlertTriangle size={15} /> {preview.missing.length ? 'Some columns were not recognised. Choose which column holds each item, then check again.' : 'Check the columns below are right.'}</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {preview.fields.filter(f => f.required || mapping[f.key] !== undefined || preview.missing.length).map(f => (
                    <label key={f.key} className="text-sm flex items-center gap-2">
                      <span className="w-44 shrink-0">{f.label}{f.required && <span className="text-[#9f1239]"> *</span>}</span>
                      <select className="input flex-1" value={mapping[f.key] ?? -1} onChange={e => setMapping(m => ({ ...m, [f.key]: Number(e.target.value) }))}>
                        <option value={-1}>Not in this file</option>
                        {preview.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
                <button type="button" className="btn outline sm" disabled={!file || busy !== ''} onClick={() => file && check(file, mapping)}>Check again</button>
              </div>
            )}

            {preview.issues.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer">Why {preview.rows_rejected} rows cannot be read</summary>
                <ul className="mt-2 max-h-48 overflow-auto pl-5">{preview.issues.map(i => <li key={i.row}>Row {i.row}: {i.reason}</li>)}</ul>
              </details>
            )}

            {preview.sample.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full text-sm">
                  <thead><tr className="bg-soft text-left"><th className="p-2">Date</th><th className="p-2">Type</th><th className="p-2">Area</th><th className="p-2">Project</th><th className="p-2">Rooms</th><th className="p-2 text-right">Size (sq ft)</th><th className="p-2 text-right">Value</th></tr></thead>
                  <tbody>{preview.sample.map(r => (
                    <tr key={r.dld_ref} className="border-t border-line">
                      <td className="p-2 whitespace-nowrap">{fmtDate(r.txn_date)}</td><td className="p-2">{r.procedure_type}</td>
                      <td className="p-2">{r.area_name}{r.community_code ? '' : <span className="text-muted"> (not in Market Pulse)</span>}</td>
                      <td className="p-2">{r.building_or_project}</td><td className="p-2">{r.bedrooms ?? '—'}</td>
                      <td className="p-2 text-right tabular-nums">{Math.round(r.area_sqft).toLocaleString('en-US')}</td><td className="p-2 text-right tabular-nums">{aed(r.transacted_value_aed)}</td>
                    </tr>
                  ))}</tbody>
                </table>
                <div className="p-2 text-xs text-muted">First {preview.sample.length} rows shown.</div>
              </div>
            )}

            <button type="button" className="btn primary" data-testid="dld-import" disabled={busy !== '' || preview.missing.length > 0 || preview.rows_new === 0} onClick={runImport}>
              <CheckCircle2 size={15} /> {busy === 'import' ? 'Importing…' : preview.rows_new === 0 ? 'Nothing new to import' : `Import ${preview.rows_new.toLocaleString('en-US')} transactions`}
            </button>
          </div>
        )}
      </section>

      <section className="card p-4 space-y-2">
        <h2 className="m-0 text-base font-semibold">Import history</h2>
        {imports.isLoading ? <Loading /> : imports.error ? <ErrorBox error={imports.error} /> : !imports.data?.items.length ? <p className="text-sm text-muted m-0">No DLD files imported yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted"><th className="p-2">Import</th><th className="p-2">File</th><th className="p-2">Dates</th><th className="p-2 text-right">Added</th><th className="p-2 text-right">Skipped</th><th className="p-2 text-right">Rejected</th><th className="p-2">By</th><th className="p-2">Status</th><th className="p-2" /></tr></thead>
              <tbody>{imports.data.items.map(b => (
                <tr key={b.id} className="border-t border-line">
                  <td className="p-2 whitespace-nowrap">{b.batch_no}</td><td className="p-2">{b.file_name}</td>
                  <td className="p-2 whitespace-nowrap">{fmtDate(b.date_from)} – {fmtDate(b.date_to)}</td>
                  <td className="p-2 text-right tabular-nums">{b.rows_added}</td><td className="p-2 text-right tabular-nums">{b.rows_duplicate}</td><td className="p-2 text-right tabular-nums">{b.rows_rejected}</td>
                  <td className="p-2">{b.imported_by_name}</td><td className="p-2"><Badge value={b.status} tone={b.status === 'Undone' ? 'grey' : 'green'} /></td>
                  <td className="p-2">{canUndo && b.status === 'Imported' && <button type="button" className="btn outline sm" onClick={() => setUndoing(b)}><RotateCcw size={12} /> Undo</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={!!undoing} onClose={() => setUndoing(null)} title="Undo this import?" footer={<><button className="btn outline" onClick={() => setUndoing(null)}>Cancel</button><button className="btn danger" onClick={undo}>Undo import</button></>}>
        <p className="m-0 text-sm">This removes the {undoing?.rows_added} transactions that {undoing?.batch_no} ({undoing?.file_name}) added. Transactions from other imports stay. The import stays in the history as “Undone”.</p>
      </Modal>
    </div>
  )
}
