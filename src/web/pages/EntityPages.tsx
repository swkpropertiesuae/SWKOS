import { documentNotice,useDocumentSeal } from '@shared/document-presentation'
import { useIsPhone } from '../lib/useIsPhone'
import { RecordPhoneHero } from '../components/RecordPhoneHero'
import { SenderSelect } from './EmailPage'
import { PdfDownload,DocumentPrinter,SealChoice } from '../components/ui/document-printer'
import { useEffect,useState } from 'react'
import { Link,useNavigate,useParams,useSearchParams } from 'react-router-dom'
import { useQuery,useQueryClient } from '@tanstack/react-query'
import { ArrowLeft,Pencil,Trash2,Printer,MoreHorizontal,Mail as MailIcon,Share2,MessageSquarePlus,CalendarClock,Paperclip,Clapperboard } from 'lucide-react'
import { ShareWithClient,SHAREABLE_ENTITIES } from '../components/ShareWithClient'
import { WebsiteDirectPublishButton } from '../components/WebsiteDirectPublishButton'
import { DocumentCustomizePanel } from '../components/DocumentCustomizePanel'
import { AttachmentChips } from '../components/FormAttachmentField'
import { TaskFollowUpDrawer, followUpStageBadgeClass } from '../components/TaskFollowUpDrawer'
import { del,get,post } from '../lib/api'
import { useMeta } from '../lib/meta'
import { EntityList,recordPath } from '../components/EntityList'
import { EntityFormModal } from '../components/EntityForm'
import { RecordView } from '../components/RecordView'
import { EntityLocationCard, GEO_ENTITIES } from '../components/EntityLocationCard'
import { ProjectMediaStudio } from '../components/ProjectMediaStudio'
import { CatalogMarketingKit } from '../components/CatalogMarketingKit'
import { normalizeMediaList } from '@shared/media'
import { EmployeeAccess } from '../components/EmployeeAccess'
import { canAccessDocumentTemplates, canOpenEmployeeRecords, canUseCompanySealDirectly } from '@shared/access'
import { ChildEditor } from '../components/ChildEditor'
import { SidePanel } from '../components/SidePanel'
import { QuickPayDialog,AllocateDialog,ReconcileDialog } from '../components/Dialogs'
import { RefSelect } from '../components/RefSelect'
import { Badge,Dropdown,ErrorBox,Loading,Modal,PageHeader,Tabs,useDialogs } from '../ui/kit'
import { ACTIONS,PRINTABLE,RELATED,type ActionDef } from '../lib/actions'
import { useToast } from '../lib/toast'
import { iconByName } from '../lib/icons'
import { cls,fmtMoney } from '../lib/format'
import { CellValue } from '../components/Fields'

export function EntityListPage() {
  const { entity = '' } = useParams()
  const { meta, me } = useMeta()
  const [sp, setSp] = useSearchParams()
  const [open, setOpen] = useState(sp.get('new') === '1'); useEffect(() => { setOpen(sp.get('new') === '1') }, [sp])
  const known = meta?.entities.find(e => e.key === entity)
  const nav = useNavigate()
  if (entity === 'doc_templates' && !canAccessDocumentTemplates(me)) {
    return <ErrorBox error={new Error('Document Templates are restricted strictly to Owner, Admin, HR, and Office Admin.')} />
  }
  if (!known || known.child) return <ErrorBox error={new Error('Unknown record type')} />
  const allowedPresetFields = new Set(
    known.fields.filter(f => !f.readonly && !f.computed && !f.hidden && !f.secret).map(f => f.name)
  )
  const presets: Record<string, any> = {}
  for (const [k, v] of sp.entries()) {
    if (!['new', 'q', 'page', 'size', 'sort', 'dir', 'status', 'filters'].includes(k) && allowedPresetFields.has(k)) {
      presets[k] = /^\d+$/.test(v) ? Number(v) : v
    }
  }
  const done = (r: any) => { setOpen(false); const n = new URLSearchParams(sp); n.delete('new'); setSp(n, { replace: true }); nav(recordPath(entity, r.id)) }
  return (<>
    <EntityList key={entity} entity={entity} />
    {open && <EntityFormModal entity={entity} presets={presets} onClose={() => { setOpen(false); const n = new URLSearchParams(sp); n.delete('new'); setSp(n, { replace: true }) }} onSaved={done} />}
  </>)
}

const LOCKED: Record<string, (r: any) => boolean> = {
  invoices: r => r.status !== 'Draft', bills: r => r.status !== 'Draft', receipts: r => r.status !== 'Draft', payments: r => r.status !== 'Draft', journal_entries: () => true,
  expenses: r => !['Draft', 'Rejected'].includes(r.status), payslips: r => r.status === 'Paid', quotations: r => ['Accepted', 'Converted to job'].includes(r.status),
  leave_requests: r => r.status !== 'Pending', hr_letters: r => r.status !== 'Requested',
}

export function EntityRecordPage() {
  const { entity = '', id = '' } = useParams()
  const { def: getDef, can, meta, me } = useMeta()
  const nav = useNavigate(), qc = useQueryClient(), toast = useToast(), dlg = useDialogs()
  const rid = Number(id)
  const validRid = Number.isInteger(rid) && rid > 0
  const known = meta?.entities.find(e => e.key === entity)
  const q = useQuery({ queryKey: ['rec', entity, rid], queryFn: () => get<any>(`/api/e/${entity}/${rid}`), enabled: !!known && validRid })
  const [tab, setTab] = useState('details')
  const [editing, setEditing] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteReason, setDeleteReason] = useState('')
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [dialog, setDialog] = useState<{ name: string; props: any } | null>(null)
  const isPhone = useIsPhone()
  const [sp] = useSearchParams()
  const wantTab = sp.get('tab')
  useEffect(() => { setTab(wantTab || 'details') }, [entity, id, wantTab])
  if (entity === 'doc_templates' && !canAccessDocumentTemplates(me)) {
    return <ErrorBox error={new Error('Document Templates are restricted strictly to Owner, Admin, HR, and Office Admin.')} />
  }
  if (!known) return <ErrorBox error={new Error('Unknown record type')} />
  if (!validRid) return <ErrorBox error={new Error('Invalid record ID')} />
  const def = getDef(entity)
  const Icon = iconByName(def.icon)
  const reload = () => { void qc.invalidateQueries({ queryKey: ['rec', entity, rid] }); void qc.invalidateQueries({ queryKey: ['list', entity] }); void qc.invalidateQueries({ queryKey: ['panel', entity, rid] }) }
  if (q.error) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
  if (!q.data) return <Loading />
  const rec = q.data
  const helpers = { rec, entity, userId:me?.id, toast, dlg, nav: (to: string) => nav(to), reload, can, dialog: (name: string, props?: any) => setDialog({ name, props }) }
  const acts = (ACTIONS[entity] ?? []).filter((a: ActionDef) => a.show(rec, helpers))
  const primary = acts.filter(a => !a.more), more = acts.filter(a => a.more)
  const locked = LOCKED[entity]?.(rec) || def.readonlyApi
  const canEdit = can(def.module, 'edit') && !locked
  const canDelete = can(def.module, 'delete') && !def.noDelete && !def.readonlyApi
  const keyFields = def.fields.filter(f => f.key && rec[f.name] !== null && rec[f.name] !== undefined && rec[f.name] !== '').slice(0, 5)
  const facts = keyFields.length ? keyFields : def.fields.filter(f => f.list && f.name !== def.title[0] && rec[f.name] !== null && rec[f.name] !== '' && f.type !== 'textarea').slice(0, 4)
  const hasMediaStudio = entity === 'properties' || entity === 'units' || entity === 'website_listings' || entity === 'developers' || entity === 'communities'
  const hasMarketingKit = entity === 'properties' || entity === 'developers' || entity === 'communities'
  const mediaCount = hasMediaStudio ? normalizeMediaList(rec.media).length : 0
  const tabs = [
    { key: 'details', label: 'Details' },
    ...(hasMarketingKit ? [{ key: 'kit', label: 'Brochure, PPT, 3D & Social' }] : []),
    ...(hasMediaStudio ? [{ key: 'media', label: 'Media, Video & 3D', count: mediaCount }] : []),
    ...(def.children ?? []).map(c => ({ key: 'c:' + c.key, label: c.label, count: rec.children?.[c.key]?.length })),
    // A related list whose entity is not in this user's metadata (e.g. Finance expenses for HR) is skipped, not thrown on.
    ...(RELATED[entity] ?? []).filter(r => { const rd = meta?.entities.find(e => e.key === r.entity); return !!rd && can(rd.module, 'view') }).map(r => ({ key: 'r:' + r.key, label: r.label })),
    ...(entity === 'employees' && canOpenEmployeeRecords(me) ? [{ key: 'access', label: 'Access & usage' }] : []),
  ]
  const status = def.statusField ? rec[def.statusField] : null
  const del_ = () => {
    setDeleteReason('')
    setDeleting(true)
  }
  const confirmDelete = async () => {
    if (deleteReason.trim().length < 3) {
      toast.error('Please enter a specific reason for deleting this record.')
      return
    }
    try {
      const res: any = await del(`/api/e/${entity}/${rid}`, {
        'x-swk-audit-reason': encodeURIComponent(deleteReason.trim()),
        'x-swk-recycle': '1',
      })
      setDeleting(false)
      if (res?.pendingRecycleBin) {
        toast.ok(`Moved to Pending Recycle Bin (${res.bin_no}) — awaiting Company Owner approval`)
        nav('/recycle-bin')
      } else {
        toast.ok('Deleted & recorded in Audit Log')
        void qc.invalidateQueries({ queryKey: ['list', entity] })
        nav(`/e/${entity}`)
      }
    } catch (e: any) {
      toast.error(e.message)
    }
  }
  const approvalBadge = rec.approval_status && rec.approval_status !== 'Not required' ? <Badge value={`Approval: ${rec.approval_status}`} tone={rec.approval_status === 'Approved' ? 'green' : rec.approval_status === 'Rejected' ? 'red' : 'amber'} /> : null

  const updatedLabel = new Date(rec.updated_at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  const actionsEl = <>
          {entity === 'tasks' && (
            <button type="button" className="btn bg-[#2f5f8f] text-white hover:bg-[#2f5f8f]" onClick={() => setFollowUpOpen(true)}>
              <MessageSquarePlus size={15} /> Follow Up{(rec._followup_count ?? 0) > 0 ? ` (${rec._followup_count})` : ''}
            </button>
          )}
          {primary.map(a => <button key={a.key} className={cls('btn', a.tone ?? 'green')} onClick={() => void a.run(helpers)}>{a.label}</button>)}
          {PRINTABLE.has(entity) && <Link className="btn outline" to={`/print/${entity}/${rid}`}><Printer /> Print</Link>}
          {PRINTABLE.has(entity) && <PdfDownload entity={entity} id={rid} />}
          {PRINTABLE.has(entity) && can(def.module, 'edit') && entity !== 'payslips' && <button className="btn outline" onClick={() => setDialog({ name: 'emailPdf', props: {} })}><MailIcon /> E-mail</button>}
          {SHAREABLE_ENTITIES.has(entity) && <button className="btn outline" onClick={() => setSharing(true)}><Share2 /> Share with client</button>}
          {(entity === 'properties' || entity === 'units') && <Link className="btn outline" to={`/ecosystem/for/${entity}/${rid}`}><Clapperboard /> Ecosystem</Link>}
          {(entity === 'properties' || entity === 'units') && <WebsiteDirectPublishButton entity={entity} recordId={rid} />}
          {canDelete && <button className="btn red" data-danger onClick={() => void del_()}><Trash2 /> Delete</button>}
          {canEdit && <button className="btn green" data-primary onClick={() => setEditing(true)}><Pencil /> Edit</button>}
          {more.length > 0 && <Dropdown className="btn outline" label={<MoreHorizontal size={16} />} items={more.map(a => ({ label: a.label, onClick: () => void a.run(helpers), danger: a.tone === 'red' }))} />}
        </>

  return (
    <div className="fade-in record-page">
      {isPhone ? (
        <RecordPhoneHero
          icon={<Icon size={18} />}
          eyebrow={def.label}
          title={rec._title}
          badges={(status || approvalBadge || rec.doc_type) ? <>{status && <Badge value={status} />}{approvalBadge}{rec.doc_type && <Badge value={rec.doc_type} tone="blue" />}</> : undefined}
          updated={updatedLabel}
          facts={facts.filter(f => f.name !== def.statusField).map(f => ({ key: f.name, label: f.label, value: <CellValue f={f} rec={rec} statusField={def.statusField} /> }))}
          actions={actionsEl}
        />
      ) : (
        <>
      <PageHeader back={<Link className="btn grey" to={`/e/${entity}`}><ArrowLeft /> Back</Link>} icon={<Icon size={20} />} title={<span className="flex items-center gap-3 flex-wrap">{rec._title}{status && <Badge value={status} />}{approvalBadge}{rec.doc_type && <Badge value={rec.doc_type} tone="blue" />}</span>} subtitle={`${def.label} · last updated ${updatedLabel}`}
        actions={actionsEl} />
      {facts.length > 0 && <div className="grid gap-3 mb-4 grid-cols-2 md:grid-cols-3 xl:grid-cols-5">{facts.map(f => <div key={f.name} className="card px-4 py-3"><div className="text-[11.5px] font-semibold text-muted">{f.label}</div><div className="font-display font-extrabold text-[17px] text-ink mt-0.5 break-words"><CellValue f={f} rec={rec} statusField={def.statusField} /></div></div>)}</div>}
        </>
      )}
      {sharing && <ShareWithClient entity={entity} ids={[rid]} label={String(rec._title ?? '')} onClose={() => setSharing(false)} />}
      {entity === 'tasks' && (
        <div className="card p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold uppercase tracking-wider text-muted">Follow-Up Status:</span>
              <span className={cls('rounded-full border px-2.5 py-0.5 text-[11px] font-bold', followUpStageBadgeClass(rec._followup_stage || rec.status))}>
                {rec._followup_stage || rec.status}
              </span>
              {rec._next_followup_date && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                  <CalendarClock size={12} /> Next: {rec._next_followup_date}{rec._next_followup_time ? ` · ${rec._next_followup_time}` : ''}
                </span>
              )}
              <span className="text-muted">
                {rec._followup_count ?? 0} follow-up{(rec._followup_count ?? 0) === 1 ? '' : 's'} · <Paperclip size={11} className="inline" /> {rec._attachment_count ?? 0} file{(rec._attachment_count ?? 0) === 1 ? '' : 's'}
              </span>
            </div>
            {rec._last_followup && (
              <div className="text-xs text-muted truncate">
                <b className="text-ink">Latest ({rec._last_followup.channel}):</b> {rec._last_followup.outcome} — {rec._last_followup.note}
              </div>
            )}
            {Array.isArray(rec._attachments) && rec._attachments.length > 0 && (
              <AttachmentChips attachments={rec._attachments} compact />
            )}
          </div>
          <button type="button" className="btn bg-[#2f5f8f] text-white hover:bg-[#2f5f8f] sm" onClick={() => setFollowUpOpen(true)}>
            <MessageSquarePlus size={14} /> Open Follow-Up &amp; Attachments
          </button>
        </div>
      )}
      <div className="record-workspace flex gap-4 items-start flex-col lg:flex-row">
        <div className="flex-1 min-w-0 w-full card overflow-hidden">
          {tabs.length > 1 && <Tabs variant="sub" tabs={tabs} value={tab} onChange={setTab} />}
          <div className="p-4 md:p-5">
            {tab === 'details' && (
              <>
                <RecordView def={def} rec={rec} />
                {GEO_ENTITIES.has(entity) && <EntityLocationCard entity={entity} rec={rec} canEdit={canEdit} onSaved={reload} />}
              </>
            )}
            {tab === 'kit' && hasMarketingKit && <CatalogMarketingKit entity={entity as 'properties' | 'developers' | 'communities'} id={rid} />}
            {tab === 'media' && hasMediaStudio && <ProjectMediaStudio entity={entity as 'properties' | 'units' | 'website_listings' | 'developers' | 'communities'} id={rid} canEdit={canEdit} onChanged={reload} />}
            {tab === 'access' && <EmployeeAccess employeeId={rec.id} />}
            {tab.startsWith('c:') && (() => { const c = (def.children ?? []).find(x => 'c:' + x.key === tab); if (!c) return null; return <ChildEditor child={c} rows={rec.children?.[c.key] ?? []} onChange={() => {}} readOnly parent={rec} /> })()}
            {tab.startsWith('r:') && (() => { const r = (RELATED[entity] ?? []).find(x => 'r:' + x.key === tab); if (!r) return null; return <EntityList key={r.key} entity={r.entity} embedded preset={[{ field: r.field, op: 'eq', value: rid }]} createPresets={{ [r.field]: rid }} /> })()}
          </div>
        </div>
        {def.panel && <div className="w-full lg:w-auto flex-none"><SidePanel entity={entity} id={rid} onChanged={reload} /></div>}
      </div>
      {editing && <EntityFormModal entity={entity} id={rid} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload() }} />}
      {deleting && (
        <Modal
          open
          onClose={() => setDeleting(false)}
          title={`Delete ${def.label} — Pending Owner Recycle Bin`}
          width={520}
          footer={<>
            <button className="btn outline" onClick={() => setDeleting(false)}>Cancel</button>
            <div className="flex-1" />
            <button className="btn red" disabled={deleteReason.trim().length < 3} onClick={() => void confirmDelete()}>
              <Trash2 size={15} /> Submit Deletion Request
            </button>
          </>}
        >
          <div className="grid gap-3">
            <div className="p-3 rounded-xl bg-soft border border-line text-sm">
              <div className="font-bold text-ink">{rec._title}</div>
              <div className="text-xs text-muted mt-1">
                Per SWK Properties Governance Policy, deletions are logged in the <strong>Audit Log</strong>, notified to <strong>Company Management</strong>, and held in the <strong>Pending Delete Bin</strong> until the Company Owner approves permanent deletion.
              </div>
            </div>
            <div>
              <label className="label">Mandatory Reason for Deletion <span className="req">*</span></label>
              <textarea
                className="textarea"
                rows={3}
                autoFocus
                placeholder="State the exact reason why this record should be deleted…"
                value={deleteReason}
                onChange={e => setDeleteReason(e.target.value)}
              />
            </div>
          </div>
        </Modal>
      )}
      {dialog?.name === 'emailPdf' && <EmailPdfDialog entity={entity} rec={rec} onClose={() => setDialog(null)} />}
      {dialog?.name === 'pay' && <QuickPayDialog kind={dialog.props.kind} doc={dialog.props.doc} onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload() }} />}
      {dialog?.name === 'allocate' && <AllocateDialog kind={dialog.props.kind} rec={dialog.props.rec} onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload() }} />}
      {dialog?.name === 'reconcile' && <ReconcileDialog txn={dialog.props.txn} onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload() }} />}
      {dialog?.name === 'payExpense' && <PayExpense rec={dialog.props.rec} onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload() }} />}
      {entity === 'tasks' && (
        <TaskFollowUpDrawer
          taskId={followUpOpen ? rid : null}
          initialTitle={String(rec._title || rec.title || '')}
          onClose={() => setFollowUpOpen(false)}
          onUpdated={reload}
        />
      )}
    </div>
  )
}

function PayExpense({ rec, onClose, onDone }: { rec: any; onClose: () => void; onDone: () => void }) {
  const [bank, setBank] = useState<number | null>(null); const toast = useToast()
  return <Modal open onClose={onClose} title={`Pay ${rec.expense_no}`} width={460} footer={<><div className="flex-1" /><button className="btn outline" onClick={onClose}>Cancel</button><button className="btn green" disabled={!bank} onClick={async () => { try { await post(`/api/finance/expenses/${rec.id}/pay`, { bank_account_id: bank }); toast.ok('Marked paid'); onDone() } catch (e: any) { toast.error(e.message) } }}>Pay {fmtMoney(rec.amount)}</button></>}><label className="label">Paid from</label><RefSelect entity="bank_accounts" value={bank} onChange={setBank} /></Modal>
}


export function EmailPdfDialog({
  entity,
  rec,
  customization: initialCustomization,
  initialSeal,
  initialSig,
  onClose,
}: {
  entity: string
  rec: any
  customization?: import('@shared/document-customization').DocumentCustomization
  initialSeal?: boolean
  initialSig?: boolean
  onClose: () => void
}) {
  const { meta, me } = useMeta()
  const [sealChoice, setSealChoice] = useState<string | null>(initialSeal !== undefined ? (initialSeal ? '1' : '0') : null)
  const canDirectSeal = canUseCompanySealDirectly(me)
  const seal = useDocumentSeal(sealChoice, !!meta?.settings.document_seal_default) && canDirectSeal
  const [sig] = useState(Boolean(initialSig && canDirectSeal))
  const [showCustomize, setShowCustomize] = useState(false)
  const [customization, setCustomization] = useState<import('@shared/document-customization').DocumentCustomization>(
    () => initialCustomization ?? {
      show: {
        topBar: true, logo: true, headerDetails: true, headerDivider: true, watermark: true,
        footerDivider: true, footer: true, footerHq: true, footerContact: true, footerRegulatory: true,
        bottomBar: true, pageNumbers: true, footerNote: true, recipient: true, titleBlock: true,
        statusWatermark: true, partyBox: true, metaTable: true, lineItems: true, amountInWords: true,
        totals: true, paymentDetails: true, termsNotes: true, qrCode: true, timeline: true,
        signatures: true, issuanceNotice: true, guidanceNotes: false,
      },
      letterhead: {},
      fields: {},
      hiddenMetaKeys: [],
      hiddenRowIndexes: [],
      hiddenBlockIds: [],
    },
  )
  const toast = useToast()
  const partyId = rec.party_id ?? rec.customer_id ?? rec.vendor_id ?? rec.client_id
  const guess = useQuery({
    queryKey: ['mailto', entity, rec.id],
    enabled: !!partyId,
    queryFn: async () => {
      const c = await get<any>('/api/e/contacts', { filters: JSON.stringify([{ field: 'party_id', op: 'eq', value: partyId }]), pageSize: 5 })
      const p = await get<any>(`/api/e/parties/${partyId}`)
      return c.rows.find((x: any) => x.email)?.email ?? p.email ?? ''
    },
  })
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [subject, setSubject] = useState(`${rec._title || rec.title || `${entity} #${rec.id}`}`)
  const [body, setBody] = useState(
    `Dear customer,\n\nPlease find attached ${rec._title || rec.title || 'your document'}.${documentNotice(entity, rec) ? `\n\n${documentNotice(entity, rec)}` : ''}\n\nKind regards,\nSWK Properties team`,
  )
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (guess.data && !to) setTo(guess.data) }, [guess.data]) // eslint-disable-line
  const send = async () => {
    setBusy(true)
    try {
      await post(`/api/pdf/${entity}/${rec.id}/email`, { from, to, subject, body, seal, sig, customization })
      toast.ok('E-mail with PDF queued')
      onClose()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`E-mail ${rec._title || rec.title || 'document'} as PDF`}
      width={showCustomize ? 820 : 620}
      footer={
        <>
          <button className="btn outline" onClick={onClose}>Cancel</button>
          <Link
            className="btn ghost"
            to={`/print/${encodeURIComponent(entity)}/${encodeURIComponent(String(rec.id))}?customize=1`}
            onClick={onClose}
          >
            Full Visual Review / Edit
          </Link>
          <div className="flex-1" />
          <button className="btn green" disabled={busy || !to || !from} onClick={() => void send()}>
            {busy ? 'Rendering PDF…' : 'Send to Client'}
          </button>
        </>
      }
    >
      {busy && <DocumentPrinter label="Rendering PDF…" />}
      <div className={`grid gap-4 ${showCustomize ? 'md:grid-cols-[minmax(0,1fr)_310px]' : ''}`}>
        <div className="grid gap-3 content-start">
          <SenderSelect value={from} onChange={setFrom} preferred={entity === 'invoices' ? 'accounts@swkpropertiesuae.com' : 'sales@swkpropertiesuae.com'} />
          <div><label className="label">To</label><input className="input" value={to} onChange={e => setTo(e.target.value)} placeholder="customer@example.com" /></div>
          <div><label className="label">Subject</label><input className="input" value={subject} onChange={e => setSubject(e.target.value)} /></div>
          <div><label className="label">Message</label><textarea className="textarea" rows={5} value={body} onChange={e => setBody(e.target.value)} /></div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {canDirectSeal && <SealChoice value={seal} onChange={value => setSealChoice(value ? '1' : '0')} disabled={busy} />}
            <button
              type="button"
              className="btn outline sm"
              onClick={() => setShowCustomize(v => !v)}
            >
              {showCustomize ? 'Hide View / Hide / Edit options' : 'View / Hide / Edit PDF elements'}
            </button>
          </div>
          <div className="text-xs text-muted">
            The server renders the final Corporate Letterhead PDF with all your View / Hide / Edit settings applied before sending to the client.
          </div>
        </div>
        {showCustomize && (
          <EmailDocCustomizeBridge entity={entity} customization={customization} onChange={setCustomization} htmlContent={rec.content} />
        )}
      </div>
    </Modal>
  )
}

function EmailDocCustomizeBridge({
  entity,
  customization,
  onChange,
  htmlContent,
}: {
  entity: string
  customization: import('@shared/document-customization').DocumentCustomization
  onChange: (next: import('@shared/document-customization').DocumentCustomization) => void
  htmlContent?: string
}) {
  return (
    <DocumentCustomizePanel
      compact
      entity={entity}
      customization={customization}
      onChange={onChange}
      editMode={false}
      onToggleEditMode={() => {}}
      htmlContent={typeof htmlContent === 'string' ? htmlContent : undefined}
    />
  )
}


