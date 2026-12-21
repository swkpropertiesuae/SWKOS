import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CheckCircle2, PackagePlus, Upload } from 'lucide-react'
import { BUSINESS_LINES, type BusinessLine } from '@shared/business-lines'
import { get, post, upload } from '../../lib/api'
import { Badge, ErrorBox, Loading, PageHeader } from '../../ui/kit'
import { useToast } from '../../lib/toast'

interface Unit { unit_no: string; project?: string; bedrooms?: number; unit_type?: string; area_sqft?: number; sale_price?: number; rent_annual?: number; service_charge_annual?: number; status?: string; floor_no?: number; view?: string }
interface PlanRow { unit: Unit; action: 'new' | 'update' | 'same'; changes?: Record<string, [unknown, unknown]> }
interface Preview {
  file: string; units: Unit[]; columns: Record<string, string>; read_by: 'table' | 'text' | 'ai'; method: string; warnings: string[]
  plan: { rows: PlanRow[]; missing: { id: number; unit_no: string; status: string }[]; counts: { new: number; update: number; same: number; missing: number } }
}
interface Project { id: number; title: string; department_division: string; is_off_plan: number | boolean; total_units: number | null; available_units: number | null }

const aed = (n?: number | null) => (n ? `AED ${Number(n).toLocaleString('en-AE', { maximumFractionDigits: 0 })}` : '—')
const beds = (n?: number) => (n === undefined ? '—' : n === 0 ? 'Studio' : `${n} BR`)
const READ_BY = { table: 'Read as a table', text: 'Read from document text', ai: 'Read by AI from the document' }
const LABEL: Record<string, string> = { bedrooms: 'Bedrooms', unit_type: 'Type', area_sqft: 'Size', sale_price: 'Price', rent_annual: 'Rent', service_charge_annual: 'Service charge', status: 'Status', floor_no: 'Floor', view: 'View' }

export default function InventoryImportPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [projectId, setProjectId] = useState<string>('')
  const [newTitle, setNewTitle] = useState('')
  const [newLine, setNewLine] = useState<BusinessLine>('Off-Plan')
  const [developer, setDeveloper] = useState('')
  const [missingStatus, setMissingStatus] = useState<'keep' | 'Sold' | 'Blocked'>('keep')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState<'' | 'preview' | 'apply'>('')
  const [error, setError] = useState<string | null>(null)
  const projects = useQuery({ queryKey: ['inventory-import-projects'], queryFn: () => get<{ projects: Project[] }>('/api/inventory-import/projects') })

  const check = async (f: File, pid: string) => {
    setBusy('preview'); setError(null)
    try { setPreview(await upload([f], { project_id: pid || undefined }, '/api/inventory-import/preview') as Preview) }
    catch (e: any) { setPreview(null); setError(e.message) }
    finally { setBusy('') }
  }
  const choose = (f: File | undefined) => { if (!f) return; setFile(f); setPreview(null); void check(f, projectId) }
  const pickProject = (pid: string) => { setProjectId(pid); if (file) void check(file, pid) }

  const apply = async () => {
    if (!preview) return
    if (!projectId && newTitle.trim().length < 2) return setError('Pick the project, or type the new project name.')
    setBusy('apply'); setError(null)
    try {
      const r = await post<{ project_id: number; created: number; updated: number; retired: number; unchanged: number }>('/api/inventory-import/apply', {
        project_id: projectId ? Number(projectId) : undefined,
        new_project: projectId ? undefined : { title: newTitle.trim(), line: newLine, developer: developer.trim() || undefined },
        units: preview.units,
        missing_status: missingStatus,
      })
      toast.ok(`Inventory updated: ${r.created} new, ${r.updated} changed${r.retired ? `, ${r.retired} marked ${missingStatus}` : ''}`)
      setProjectId(String(r.project_id)); setPreview(null); setFile(null); setNewTitle('')
      if (inputRef.current) inputRef.current.value = ''
      void qc.invalidateQueries({ queryKey: ['inventory-import-projects'] })
    } catch (e: any) { setError(e.message) } finally { setBusy('') }
  }

  const p = preview?.plan
  const changesOf = (r: PlanRow) => Object.entries(r.changes ?? {}).map(([k, [was, next]]) => `${LABEL[k] ?? k}: ${was ?? '—'} → ${next}`).join(' · ')
  return (
    <div className="space-y-4">
      <PageHeader
        icon={<PackagePlus size={20} />}
        title="Inventory Import"
        subtitle="Upload the inventory list a developer or management company sent, in any format. Review what changes, then apply: OS, Sales Desk and the app update at once."
        actions={<Link to="/e/units" className="btn outline sm no-underline">All units</Link>}
      />

      <section className="card p-4 space-y-3">
        <h2 className="m-0 text-base font-semibold">1. Which project is this list for?</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm space-y-1 block">
            <span className="text-muted">Project</span>
            <select className="input w-full" value={projectId} onChange={e => pickProject(e.target.value)} data-testid="inv-project">
              <option value="">New project…</option>
              {(projects.data?.projects ?? []).map(pr => <option key={pr.id} value={pr.id}>{pr.title}{pr.total_units ? ` (${pr.available_units ?? 0}/${pr.total_units} available)` : ''}</option>)}
            </select>
          </label>
          {!projectId && (
            <label className="text-sm space-y-1 block">
              <span className="text-muted">New project name</span>
              <input className="input w-full" value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="e.g. Sky Canal by Danube" />
            </label>
          )}
          {!projectId && (
            <label className="text-sm space-y-1 block">
              <span className="text-muted">Business line</span>
              <select className="input w-full" value={newLine} onChange={e => setNewLine(e.target.value as BusinessLine)}>
                {BUSINESS_LINES.map(l => <option key={l}>{l}</option>)}
              </select>
            </label>
          )}
          {!projectId && (
            <label className="text-sm space-y-1 block">
              <span className="text-muted">Developer / management company</span>
              <input className="input w-full" value={developer} onChange={e => setDeveloper(e.target.value)} />
            </label>
          )}
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="m-0 text-base font-semibold">2. Upload the list</h2>
        <label
          className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-center cursor-pointer hover:border-line-strong"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files?.[0]) }}
        >
          <Upload size={22} className="text-muted" />
          <span className="text-sm font-medium break-all">{file ? file.name : 'Drop the file here, or click to choose'}</span>
          <span className="text-xs text-muted">Excel (.xlsx), CSV, PDF, Word, or a photo / scan of the list. Up to 20 MB.</span>
          <input ref={inputRef} type="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt,.pdf,.docx,.jpg,.jpeg,.png,.webp,.tif,.tiff" className="sr-only" data-testid="inv-file" onChange={e => choose(e.target.files?.[0])} />
        </label>
        {busy === 'preview' && <Loading label="Reading the list…" />}
        {error && <ErrorBox error={{ message: error }} />}

        {preview && p && (
          <div className="space-y-3" data-testid="inv-preview">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge value={READ_BY[preview.read_by]} tone={preview.read_by === 'ai' ? 'violet' : 'blue'} />
              <span>{preview.units.length.toLocaleString('en-US')} units found</span>
            </div>
            <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 text-sm">
              <div className="rounded-lg border border-line p-3"><b className="text-lg tabular-nums">{p.counts.new}</b><div className="text-muted">new units</div></div>
              <div className="rounded-lg border border-line p-3"><b className="text-lg tabular-nums">{p.counts.update}</b><div className="text-muted">price / status changed</div></div>
              <div className="rounded-lg border border-line p-3"><b className="text-lg tabular-nums">{p.counts.same}</b><div className="text-muted">no change</div></div>
              <div className={`rounded-lg border p-3 ${p.counts.missing ? 'border-[#9f1239]/40' : 'border-line'}`}><b className="text-lg tabular-nums">{p.counts.missing}</b><div className="text-muted">open units not in this list</div></div>
            </div>
            {preview.warnings.length > 0 && <ul className="m-0 pl-5 text-xs text-muted">{preview.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
            {p.counts.missing > 0 && (
              <label className="text-sm flex flex-wrap items-center gap-2">
                <span>Units no longer on the list ({p.missing.slice(0, 8).map(m => m.unit_no).join(', ')}{p.missing.length > 8 ? '…' : ''}):</span>
                <select className="input" value={missingStatus} onChange={e => setMissingStatus(e.target.value as typeof missingStatus)}>
                  <option value="keep">Leave as they are</option>
                  <option value="Sold">Mark as Sold</option>
                  <option value="Blocked">Mark as Blocked</option>
                </select>
              </label>
            )}
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-sm">
                <thead><tr className="bg-soft text-left"><th className="p-2">Unit</th><th className="p-2">Type</th><th className="p-2 text-right">Size (sq ft)</th><th className="p-2 text-right">Price</th><th className="p-2">Status</th><th className="p-2">Change</th></tr></thead>
                <tbody>{p.rows.slice(0, 300).map(r => (
                  <tr key={`${r.unit.project ?? ''}|${r.unit.unit_no}`} className="border-t border-line">
                    <td className="p-2 whitespace-nowrap">{r.unit.unit_no}{r.unit.floor_no !== undefined ? <span className="text-muted"> · F{r.unit.floor_no}</span> : null}</td>
                    <td className="p-2 whitespace-nowrap">{beds(r.unit.bedrooms)}</td>
                    <td className="p-2 text-right tabular-nums">{r.unit.area_sqft ? Math.round(r.unit.area_sqft).toLocaleString('en-US') : '—'}</td>
                    <td className="p-2 text-right tabular-nums whitespace-nowrap">{aed(r.unit.sale_price ?? r.unit.rent_annual)}</td>
                    <td className="p-2">{r.unit.status ?? 'Available'}</td>
                    <td className="p-2">{r.action === 'new' ? <Badge value="New" tone="green" /> : r.action === 'update' ? <span className="text-xs">{changesOf(r)}</span> : <span className="text-muted text-xs">No change</span>}</td>
                  </tr>
                ))}</tbody>
              </table>
              {p.rows.length > 300 && <div className="p-2 text-xs text-muted">First 300 of {p.rows.length} shown; all are applied.</div>}
            </div>
            <button type="button" className="btn primary" data-testid="inv-apply" disabled={busy !== '' || (!p.counts.new && !p.counts.update && (missingStatus === 'keep' || !p.counts.missing))} onClick={apply}>
              <CheckCircle2 size={15} /> {busy === 'apply' ? 'Updating…' : `Apply to inventory`}
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
