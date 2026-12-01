import { useMeta } from '../../lib/meta'
import { buildClientHeaders, getFetchCredentials, resolveApiUrl } from '../../lib/api'
import { useDocumentSeal } from '@shared/document-presentation'
import type { DocumentCustomization } from '@shared/document-customization'
import { canUseCompanySealDirectly } from '@shared/swk-staff-access'
import { Button } from './button'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FileDown, SlidersHorizontal } from 'lucide-react'
import { useToast } from '../../lib/toast'

export function DocumentPrinter({ label = 'Loading…' }: { label?: string }) {
  return <div className="document-loading no-print" role="status" aria-live="polite"><div className="printer-scene" aria-hidden="true"><div className="printer-paper"><i /><i /><i /><i /></div><div className="printer-body"><div className="printer-slot" /><span className="printer-led" /></div><div className="printer-tray" /></div><span>{label}</span></div>
}

export function PdfDownload({
  entity,
  id,
  customization,
  hideCustomizeLink = false,
}: {
  entity: string
  id: number
  customization?: DocumentCustomization
  hideCustomizeLink?: boolean
}) {
  const [busy, setBusy] = useState(false), toast = useToast()
  const { meta, me } = useMeta(), [choice, setChoice] = useState<string | null>(null)
  const canSealDirect = canUseCompanySealDirectly(me)
  const seal = canSealDirect && useDocumentSeal(choice, !!meta?.settings.document_seal_default)

  const download = async () => {
    setBusy(true)
    try {
      const res = customization
        ? await fetch(resolveApiUrl(`/api/pdf/${encodeURIComponent(entity)}/${encodeURIComponent(String(id))}`), {
            method: 'POST',
            credentials: getFetchCredentials(),
            headers: { ...buildClientHeaders(), 'content-type': 'application/json' },
            body: JSON.stringify({ seal, download: true, customization }),
          })
        : await fetch(resolveApiUrl(`/api/pdf/${encodeURIComponent(entity)}/${encodeURIComponent(String(id))}?download=1&seal=${seal ? '1' : '0'}`), {
            credentials: getFetchCredentials(),
            headers: buildClientHeaders(),
          })
      if (!res.ok) { const data = await res.json().catch(() => null); throw new Error(data?.error || res.statusText || 'Request failed') }
      const blob = await res.blob(), url = URL.createObjectURL(blob), link = document.createElement('a')
      link.href = url; link.download = res.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/)?.[1] ?? `${entity}-${id}.pdf`
      document.body.append(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }

  return (
    <>
      {canSealDirect && <SealChoice value={seal} onChange={value => setChoice(value ? '1' : '0')} disabled={busy} />}
      {!hideCustomizeLink && (
        <Link
          className="btn outline"
          to={`/print/${encodeURIComponent(entity)}/${encodeURIComponent(String(id))}?customize=1`}
          title="View, hide, or edit any section or letterhead field before downloading or sending"
        >
          <SlidersHorizontal size={14} /> Review / Edit
        </Link>
      )}
      <Button className="outline" disabled={busy} aria-busy={busy} onClick={() => void download()} title="Download a PDF generated on the server">
        <FileDown /> PDF
      </Button>
      {busy && <div className="pdf-progress"><DocumentPrinter label="Rendering PDF…" /></div>}
    </>
  )
}

export function SealChoice({ value, onChange, disabled }: { value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const { meta, me } = useMeta()
  const canSealDirect = canUseCompanySealDirectly(me)
  if (!canSealDirect) return null
  return <label className="document-seal-choice"><input type="checkbox" checked={value && !!meta?.settings.document_seal} disabled={disabled || !meta?.settings.document_seal} onChange={e => onChange(e.target.checked)} />Include company seal{!meta?.settings.document_seal && <span className="help">Upload in Company settings → Document text.</span>}</label>
}
