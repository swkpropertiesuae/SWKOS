import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { FolderOpen, Upload } from 'lucide-react'
import { get, upload } from '../lib/api'
import { EntityList } from '../components/EntityList'
import { CustomSelect } from '../components/CustomSelect'
import { useToast } from '../lib/toast'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMeta } from '../lib/meta'
import { PageHeader, Modal } from '../ui/kit'
import { optValue } from '@shared/types'

export function DocumentsPage() {
  const nav = useNavigate()
  const { def, can, me } = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [cat, setCat] = useState('General')
  const [exp, setExp] = useState('')
  const [note, setNote] = useState('')
  const [targetUserId, setTargetUserId] = useState<string>('company')
  const [busy, setBusy] = useState(false)

  const cats = (def('attachments').fields.find(f => f.name === 'category')?.options ?? []).map(optValue)
  const targetsQ = useQuery({
    queryKey: ['file-staff-targets'],
    queryFn: () => get<{ canTargetAll: boolean; users: { id: number; name: string; designation: string }[] }>('/api/files/staff-targets'),
    enabled: open && Boolean(me && !me.party_id),
  })

  const canUploadDoc = can('documents', 'create') || Boolean(me && !me.party_id)
  const targetUsers = targetsQ.data?.users ?? []
  const canTargetAll = Boolean(targetsQ.data?.canTargetAll)

  const handleUpload = async () => {
    if (!files.length) return
    setBusy(true)
    try {
      const fields: Record<string, string | number> = { category: cat }
      if (exp) fields.expiry_date = exp
      if (note.trim()) fields.note = note.trim()
      if (targetUserId === 'self' && me?.id) {
        fields.link_entity = 'users'
        fields.link_id = me.id
      } else if (targetUserId !== 'company' && /^\d+$/.test(targetUserId)) {
        fields.link_entity = 'users'
        fields.link_id = Number(targetUserId)
      } else if (!can('documents', 'create') && me?.id) {
        fields.link_entity = 'users'
        fields.link_id = me.id
      }
      await upload(files, fields)
      toast.ok(
        targetUserId !== 'company'
          ? 'Uploaded — instantly visible in the staff member’s SWK OS Mobile App'
          : 'Uploaded to Company Library — visible across OS & Mobile App',
      )
      setOpen(false)
      setFiles([])
      setNote('')
      setExp('')
      void qc.invalidateQueries({ queryKey: ['list', 'attachments'] })
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fade-in">
      <PageHeader
        icon={<FolderOpen size={20} />}
        title="Documents Library"
        subtitle="Every file attached to any record — search by name, category, linked user or expiry. Files uploaded here or on Employee, Deal, Lead & Task records sync live to each user’s SWK Mobile App."
        actions={
          canUploadDoc && (
            <button className="btn green" onClick={() => setOpen(true)}>
              <Upload /> Upload
            </button>
          )
        }
      />
      <EntityList entity="attachments" embedded hideNew onOpen={r => nav(`/e/attachments/${r.id}`)} pageSizeDefault={50} />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Upload document (OS & Mobile App Sync)"
        width={540}
        footer={
          <>
            <div className="flex-1" />
            <button className="btn outline" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn green" disabled={!files.length || busy} onClick={handleUpload}>
              {busy ? 'Uploading…' : 'Upload'}
            </button>
          </>
        }
      >
        <div className="grid gap-3">
          <input type="file" multiple className="input" onChange={e => setFiles([...(e.target.files ?? [])])} />
          <div>
            <label className="label">Visible To / Assign to Staff Member</label>
            <CustomSelect
              className="select"
              value={targetUserId}
              onChange={e => setTargetUserId(e.target.value)}
            >
              {can('documents', 'create') && <option value="company">Company Library — All SWK Staff</option>}
              {me?.id && <option value="self">My Personal Vault ({me.name})</option>}
              {canTargetAll &&
                targetUsers
                  .filter(u => Number(u.id) !== Number(me?.id))
                  .map(u => (
                    <option key={u.id} value={String(u.id)}>
                      For {u.name} ({u.designation}) — Visible in their Mobile App
                    </option>
                  ))}
            </CustomSelect>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Category</label>
              <CustomSelect className="select" value={cat} onChange={e => setCat(e.target.value)}>
                {cats.map(c => (
                  <option key={c}>{c}</option>
                ))}
              </CustomSelect>
            </div>
            <div>
              <label className="label">Expiry (optional)</label>
              <input className="input" type="date" value={exp} onChange={e => setExp(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label">Note</label>
            <input className="input" placeholder="e.g. Signed offer letter, Emirates ID copy, RERA card…" value={note} onChange={e => setNote(e.target.value)} />
          </div>
          <p className="text-xs text-muted m-0">
            Documents uploaded for a specific user (or attached to their Employee, Deal, Lead, or Task record) appear immediately in their SWK Mobile App under <strong>My Documents</strong>.
          </p>
        </div>
      </Modal>
    </div>
  )
}

