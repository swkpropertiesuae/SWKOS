import { useEffect,useState } from 'react'
import { useQuery,useQueryClient } from '@tanstack/react-query'
import { ShieldCheck,Settings,ScrollText,DatabaseBackup,Plus,Save,Download,Lock,ChevronDown,ChevronRight,Mail,FileSpreadsheet,Clock3,CheckCircle2 } from 'lucide-react'
import { del,downloadAuthFile,get,post,put } from '../lib/api'
import { useMeta } from '../lib/meta'
import { Badge,ErrorBox,Loading,Modal,PageHeader,Pagination,Tabs,Empty,useDialogs } from '../ui/kit'
import { useToast } from '../lib/toast'
import { cls,fmtIsoStamp } from '../lib/format'
import { ACTIONS } from '@shared/types'
import { CustomSelect } from '../components/CustomSelect'
import { OfficeWifi } from '../components/OfficeWifi'
import { isAdminSwkUser, isOwnerSwkUser } from '@shared/access'
import { SWK_COMPANY_PHONE } from '@shared/corporate-footer'
import { dubaiDay } from '@shared/dates'

export function RolesPage() {
  const { meta } = useMeta(); const qc = useQueryClient(); const toast = useToast(); const dlg = useDialogs()
  const q = useQuery({ queryKey: ['roles'], queryFn: () => get<any[]>('/api/admin/roles') })
  const [sel, setSel] = useState<number | null>(null); const [perm, setPerm] = useState<Record<string, string[]>>({}); const [loadedVersion, setLoadedVersion] = useState<number | null>(null); const [creating, setCreating] = useState(false); const [nm, setNm] = useState(''); const [ds, setDs] = useState('')
  const role = q.data?.find(r => r.id === sel)
  useEffect(() => {
    if (!role) { setPerm({}); setLoadedVersion(null); return }
    if (role.permissions !== '*') setPerm(role.permissions); else setPerm({})
    if (typeof role.version === 'number') { setLoadedVersion(role.version); return }
    let cancelled = false
    setLoadedVersion(null)
    void get<any>(`/api/e/roles/${role.id}`).then(r => { if (!cancelled && typeof r?.version === 'number') setLoadedVersion(r.version) }).catch(() => {})
    return () => { cancelled = true }
  }, [role?.id, role?.version])
  useEffect(() => { if (!sel && q.data?.length) setSel(q.data.find(r => !r.is_system)?.id ?? q.data[0].id) }, [q.data])
  const mods = meta?.modules ?? []
  const toggle = (m: string, a: string) => setPerm(p => { const cur = new Set(p[m] ?? []); if (cur.has(a)) cur.delete(a); else { cur.add(a); if (a !== 'view') cur.add('view') } if (a === 'view' && !cur.has('view')) cur.clear(); return { ...p, [m]: [...cur] } })
  const save = async () => {
    if (!sel) return
    try {
      const res = await put<any>(`/api/e/roles/${sel}`, {
        permissions: Object.fromEntries(Object.entries(perm).filter(([, v]) => v.length)),
        version: loadedVersion ?? role?.version ?? 1,
      })
      if (typeof res?.version === 'number') setLoadedVersion(res.version)
      toast.ok('Permissions saved — applies at the next request')
      void qc.invalidateQueries({ queryKey: ['roles'] })
    } catch (e: any) {
      toast.error(e.message)
      if (e?.status === 409) void qc.invalidateQueries({ queryKey: ['roles'] })
    }
  }
  if (q.error) return <ErrorBox error={q.error} />
  return (
    <div className="fade-in">
      <PageHeader icon={<ShieldCheck size={20} />} title="Roles & access" subtitle="Choose what each role can see, add, change, delete, approve and export." actions={<button className="btn green" onClick={() => setCreating(true)}><Plus /> New role</button>} />
      <div className="grid gap-4 lg:grid-cols-[280px_1fr] items-start">
        <div className="card overflow-hidden">{!q.data ? <Loading /> : q.data.map(r => <button key={r.id} onClick={() => setSel(r.id)} className={cls('w-full text-start px-4 py-3 border-0 border-b border-line cursor-pointer flex items-center gap-2', r.id === sel ? 'bg-mint' : 'bg-card hover:bg-hover')}><div className="flex-1 min-w-0"><div className="font-bold text-ink flex items-center gap-1.5">{r.name}{r.is_system ? <Lock size={12} className="text-muted" /> : null}</div><div className="text-xs text-muted truncate">{r.description}</div></div><span className="text-xs text-muted">{r.users} user{r.users === 1 ? '' : 's'}</span></button>)}</div>
        <div className="card p-4 md:p-5">{!role ? <Empty title="Select a role" /> : <>
          <div className="flex items-center gap-3 mb-3 flex-wrap"><h2 className="m-0 text-[18px] flex-1">{role.name}</h2>{!role.is_system && <><button className="btn red sm" onClick={async () => { if (await dlg.confirm({ title: `Delete role ${role.name}?`, danger: true, ok: 'Delete' })) { try { await del(`/api/e/roles/${role.id}`); setSel(null); void qc.invalidateQueries({ queryKey: ['roles'] }) } catch (e: any) { toast.error(e.message) } } }}>Delete</button><button className="btn green" onClick={() => void save()}><Save /> Save permissions</button></>}</div>
          {role.permissions === '*' ? <div className="rounded-xl bg-mint border border-[#e7e0d2] text-fold px-4 py-3 text-sm font-semibold">This system role has full access to every module and action, including administration. It cannot be edited.</div> : (
            <div className="table-wrap border border-line rounded-xl"><table className="grid"><thead><tr><th>Module</th>{ACTIONS.map(a => <th key={a} className="text-center capitalize">{a}</th>)}<th /></tr></thead><tbody>{mods.map(m => <tr key={m.key}><td className="font-semibold">{m.label}</td>{ACTIONS.map(a => <td key={a} className="text-center"><input type="checkbox" className="w-4 h-4 accent-emerald" aria-label={`${m.label} ${a}`} disabled={role.is_system} checked={(perm[m.key] ?? []).includes(a)} onChange={() => toggle(m.key, a)} /></td>)}<td><button className="btn ghost sm" disabled={role.is_system} onClick={() => setPerm(p => ({ ...p, [m.key]: (p[m.key]?.length ?? 0) === ACTIONS.length ? [] : [...ACTIONS] }))}>All</button></td></tr>)}</tbody></table></div>)}
          <p className="text-xs text-muted mt-3 mb-0">Granting any action also grants view. “Approve” covers quotation margin, bill / payment, expense and leave approvals. Portal roles are further restricted to their own company's records.</p></>}</div>
      </div>
      <Modal open={creating} onClose={() => setCreating(false)} title="New role" width={460} footer={<><div className="flex-1" /><button className="btn outline" onClick={() => setCreating(false)}>Cancel</button><button className="btn green" disabled={!nm.trim()} onClick={async () => { try { const r = await post<any>('/api/e/roles', { name: nm.trim(), description: ds, permissions: { dashboard: ['view'] } }); setCreating(false); setNm(''); setDs(''); await qc.invalidateQueries({ queryKey: ['roles'] }); setSel(r.id) } catch (e: any) { toast.error(e.message) } }}>Create</button></>}>
        <label className="label">Name<span className="req">*</span></label><input className="input mb-3" value={nm} onChange={e => setNm(e.target.value)} autoFocus /><label className="label">Description</label><input className="input" value={ds} onChange={e => setDs(e.target.value)} /></Modal>
    </div>
  )
}

// Stable component identities keep focus/caret while editing settings.
function SettingsInput({ settings, onChange, k, label, type = 'text', help, span }: { settings: Record<string, any>; onChange: (key: string, value: any) => void; k: string; label: string; type?: string; help?: string; span?: boolean }) {
  return <div className={span ? 'md:col-span-2' : ''}><label className="label" htmlFor={`setting-${k}`}>{label}</label><input id={`setting-${k}`} className="input" type={type} value={settings[k] ?? ''} onChange={e => onChange(k, e.target.value)} />{help && <div className="help">{help}</div>}</div>
}
function SettingsText({ settings, onChange, k, label, rows = 4 }: { settings: Record<string, any>; onChange: (key: string, value: any) => void; k: string; label: string; rows?: number }) {
  return <div className="md:col-span-2"><label className="label" htmlFor={`setting-${k}`}>{label}</label><textarea id={`setting-${k}`} className="textarea" rows={rows} value={settings[k] ?? ''} onChange={e => onChange(k, e.target.value)} /></div>
}

function InvoiceNumbering({ settings, onChange }: { settings: Record<string, any>; onChange: (key: string, value: any) => void }) {
  const toast = useToast(); const [next, setNext] = useState('')
  const pattern = String(settings.invoice_no_pattern ?? '')
  const custom = pattern !== '{prefix}{YY}{seq:5}'
  return <div className="md:col-span-2 document-seal-settings"><h2>Invoice numbering</h2>
    <p className="text-sm text-muted">Choose how invoice numbers look. Use <code>{'{seq:3}'}</code> for the running number, and optionally <code>{'{branch}'}</code>, <code>{'{prefix}'}</code> (INV / PI / DN / CN), <code>{'{YY}'}</code>, <code>{'{YYYY}'}</code>, <code>{'{MM}'}</code>. A format such as <code>{'{branch}/INV{seq:3}'}</code> prints DXB/INV103. You can also type your own number on any invoice.</p>
    <div className="grid gap-3 md:grid-cols-2"><SettingsInput settings={settings} onChange={onChange} k="invoice_no_pattern" label="Number format" help="Save settings after changing the format." />
      <div><label className="label" htmlFor="invoice-next">Next number in the series</label><div className="flex gap-2"><input id="invoice-next" className="input" type="number" min="1" value={next} disabled={!custom} onChange={e => setNext(e.target.value)} placeholder="e.g. 103" /><button type="button" className="btn outline" disabled={!custom || !next} onClick={async () => { try { await post('/api/finance/invoice-numbering', { next: Number(next) }); toast.ok(`The next invoice will use ${next} in the series`) } catch (e: any) { toast.error(e.message) } }}>Set</button></div><div className="help">{custom ? 'Save the format first, then set the number to continue from.' : 'Available after you choose a custom format.'}</div></div></div></div>
}

export function SettingsPage() {
  const toast = useToast(); const qc = useQueryClient(); const { reload, me } = useMeta()
  const q = useQuery({ queryKey: ['settings'], queryFn: () => get<Record<string, any>>('/api/admin/settings') })
  const [s, setS] = useState<Record<string, any>>({}); const [tab, setTab] = useState('company'); const [busy, setBusy] = useState(false)
  useEffect(() => { if (q.data) setS(q.data) }, [q.data])
  if (q.error) return <ErrorBox error={q.error} />
  if (!q.data) return <Loading />
  const set = (k: string, v: any) => setS(x => ({ ...x, [k]: v }))
  const save = async () => { setBusy(true); try { await put('/api/admin/settings', s); toast.ok('Settings saved'); await qc.invalidateQueries({ queryKey: ['settings'] }); await reload(); return true } catch (e: any) { toast.error(e.message); return false } finally { setBusy(false) } }
  const loadSealImage = async (key: 'document_seal' | 'document_signature', label: string, file?: File) => {
    if (!file) return
    try {
      if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 1024 * 1024) throw new Error(`Use a PNG or JPEG ${label} of up to 1 MB`)
      const image = new Image(), url = URL.createObjectURL(file)
      try { image.src = url; await image.decode(); if (image.width > 4096 || image.height > 4096) throw new Error(`${label} dimensions must be at most 4096 pixels`) } finally { URL.revokeObjectURL(url) }
      const reader = new FileReader()
      reader.onload = () => set(key, String(reader.result))
      reader.onerror = () => toast.error(`Could not read the ${label} image. Try uploading it again.`)
      reader.readAsDataURL(file)
    } catch (e: any) { toast.error(e.message) }
  }
  const loadSeal = (file?: File) => loadSealImage('document_seal', 'company seal', file)
  const loadSignature = (file?: File) => loadSealImage('document_signature', 'owner signature', file)
  return (
    <div className="fade-in">
      <PageHeader icon={<Settings size={20} />} title="Company details" subtitle="Legal details printed on documents, finance controls, e-mail delivery and tools" actions={<button className="btn green" onClick={() => void save()} disabled={busy}><Save /> {busy ? 'Saving…' : 'Save settings'}</button>} />
      <div className="card overflow-hidden"><Tabs variant="sub" tabs={[{ key: 'company', label: 'Company' }, { key: 'finance', label: 'Finance & approvals' }, { key: 'docs', label: 'Document text' }, { key: 'mail', label: 'E-mail (SMTP)' }, { key: 'uae', label: 'UAE compliance' }, { key: 'tools', label: 'Tracking & tools' }, ...(isAdminSwkUser(me) || isOwnerSwkUser(me) ? [{ key: 'wifi', label: 'Office Wi-Fi' }] : [])]} value={tab} onChange={setTab} />
        <div className="p-4 md:p-6 grid gap-4 md:grid-cols-2 max-w-4xl">
          {tab === 'company' && <><SettingsInput settings={s} onChange={set} k="company_name" label="Company name" /><SettingsInput settings={s} onChange={set} k="review_request_link" label="Google review link" help="https:// link. When a deal is won, a review request is queued in Message Drafts for approval. Leave empty to switch off." /><SettingsInput settings={s} onChange={set} k="company_name_ar" label="Company name (Arabic)" /><SettingsText settings={s} onChange={set} k="company_address_ar" label="Registered address (Arabic)" rows={2} /><SettingsInput settings={s} onChange={set} k="dcci_no" label="Dubai Chamber membership no." /><SettingsInput settings={s} onChange={set} k="commercial_register_no" label="Commercial register no." /><SettingsInput settings={s} onChange={set} k="company_legal_form" label="Legal form" /><SettingsInput settings={s} onChange={set} k="establishment_card_no" label="Establishment card no." /><SettingsInput settings={s} onChange={set} k="establishment_card_expiry" label="Establishment card expiry" /><SettingsInput settings={s} onChange={set} k="ct_application_reference" label="Corporate tax application reference (not TRN)" /><SettingsInput settings={s} onChange={set} k="ct_application_date" label="Corporate tax application date" /><SettingsInput settings={s} onChange={set} k="ct_application_status" label="Corporate tax application status" /><SettingsInput settings={s} onChange={set} k="company_trn" label="Tax registration number (TRN)" help="Printed on tax invoices. UAE TRN is 15 digits." /><SettingsInput settings={s} onChange={set} k="company_trade_license" label="Trade licence no." /><div><label className="label" htmlFor="setting-company_phone">Phone</label><input id="setting-company_phone" className="input" value={SWK_COMPANY_PHONE} disabled /><div className="help">The same for every client and everyone who shares. It cannot be changed here.</div></div><SettingsInput settings={s} onChange={set} k="company_email" label="E-mail (sales)" type="email" /><SettingsInput settings={s} onChange={set} k="company_info_email" label="General enquiries e-mail" type="email" help="Printed on documents next to the sales address." /><SettingsInput settings={s} onChange={set} k="company_website" label="Website" /><SettingsText settings={s} onChange={set} k="company_address" label="Address" rows={3} /></>}
          {tab === 'finance' && <><SettingsInput settings={s} onChange={set} k="quote_validity_days" label="Quotation validity (days)" type="number" /><SettingsInput settings={s} onChange={set} k="min_margin_pct" label="Minimum quotation margin %" type="number" help="Quotes below this margin need approval before sending." /><SettingsInput settings={s} onChange={set} k="bill_approval_limit" label="Vendor bills needing approval from (AED)" type="number" help="0 disables the approval step." /><SettingsInput settings={s} onChange={set} k="payment_approval_limit" label="Payments needing approval from (AED)" type="number" /><div><label className="label">Accounting lock date</label><input className="input" type="date" value={s.lock_date ?? ''} onChange={e => set('lock_date', e.target.value)} /><div className="help">No posting, voiding or journals dated on or before this date. Set after month-end close.</div></div><div><label className="label">Base currency</label><input className="input" value={s.base_currency} disabled /><div className="help">Fixed at AED for this installation.</div></div><SettingsText settings={s} onChange={set} k="bank_details" label="Bank details printed on invoices" rows={4} /><InvoiceNumbering settings={s} onChange={set} /></>}
          {tab === 'docs' && <><SettingsText settings={s} onChange={set} k="quote_terms" label="Quotation terms & conditions (default)" rows={6} /><SettingsText settings={s} onChange={set} k="invoice_terms" label="Invoice terms (default)" rows={5} /><SettingsInput settings={s} onChange={set} k="invoice_footer" label="Document footer" span /><div className="md:col-span-2 document-seal-settings"><h2>Company seal &amp; authorized owner signature</h2><p className="text-sm text-muted">Upload the official SWK Properties seal and the Company Owner&apos;s authorized signature. Under SWK governance, <strong>Admin, HR, and Office Admin require explicit Owner approval</strong> before attaching the company seal or signature to any document.</p><div className="grid gap-4 md:grid-cols-2 mt-3"><div><label className="label" htmlFor="company-seal">Company seal image (PNG or JPEG, up to 1 MB)</label><input id="company-seal" type="file" accept="image/png,image/jpeg" onChange={e => { void loadSeal(e.target.files?.[0]); e.target.value = '' }} />{s.document_seal && <div className="flex items-center gap-4 mt-3"><img src={s.document_seal} alt="Company seal preview" style={{ width: 150, maxHeight: 130, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 6 }} /><button className="btn outline sm" onClick={() => { set('document_seal', ''); set('document_seal_default', false) }}>Remove seal</button></div>}</div><div><label className="label" htmlFor="owner-signature">Owner authorized signature (PNG or JPEG, up to 1 MB)</label><input id="owner-signature" type="file" accept="image/png,image/jpeg" onChange={e => { void loadSignature(e.target.files?.[0]); e.target.value = '' }} />{s.document_signature && <div className="flex items-center gap-4 mt-3"><img src={s.document_signature} alt="Owner signature preview" style={{ width: 170, maxHeight: 90, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 6 }} /><button className="btn outline sm" onClick={() => set('document_signature', '')}>Remove signature</button></div>}</div></div><label className="flex items-center gap-2 text-sm mt-4"><input type="checkbox" checked={!!s.document_seal_default} disabled={!s.document_seal} onChange={e => set('document_seal_default', e.target.checked)} />Include the company seal by default</label><p className="help">You can change this choice for each print, PDF download or email (subject to Owner approval for non-Owner staff). Save settings to apply your changes.</p></div><p className="md:col-span-2 text-xs text-muted m-0">Have your legal adviser review these texts, including your standard trading conditions and any liability limitation, before relying on them.</p></>}
          {tab === 'mail' && <><SettingsInput settings={s} onChange={set} k="smtp_host" label="SMTP host" help="e.g. smtp.office365.com" /><SettingsInput settings={s} onChange={set} k="smtp_port" label="Port" type="number" /><SettingsInput settings={s} onChange={set} k="smtp_user" label="Username" /><div><label className="label">Password</label><input className="input" type="password" autoComplete="new-password" value={s.smtp_pass ?? ''} onChange={e => set('smtp_pass', e.target.value)} placeholder="unchanged" /></div><SettingsInput settings={s} onChange={set} k="smtp_from" label="From address" help='e.g. "SWK Properties" <noreply@swkpropertiesuae.com>' span /><label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" className="accent-emerald" checked={!!s.smtp_secure} onChange={e => set('smtp_secure', e.target.checked)} /> Use TLS on connect (port 465)</label>
            <div className="md:col-span-2 flex gap-2 flex-wrap"><button className="btn outline" onClick={async () => { if (!await save()) return; try { const r = await post<any>('/api/admin/smtp-test'); r.ok ? toast.ok('SMTP connection verified') : toast.error(r.error) } catch (e: any) { toast.error(e.message) } }}><Mail /> Save &amp; test connection</button><button className="btn outline" onClick={async () => { try { await post('/api/admin/outbox/retry'); toast.ok('Queued messages will be retried') } catch (e: any) { toast.error(e.message) } }}>Retry queued / failed e-mails</button></div>
            <p className="md:col-span-2 text-xs text-muted m-0">Until SMTP is configured, messages are stored in the outbox with status “Not configured” and are sent automatically after you save valid settings and retry.</p></>}
          {tab === 'uae' && <><SettingsInput settings={s} onChange={set} k="company_name_ar" label="Company name (Arabic)" help="Printed on documents; must match the trade licence." /><SettingsInput settings={s} onChange={set} k="licence_name_en" label="Name exactly as on the licence" help="Used to check that documents carry the licensed name." /><SettingsInput settings={s} onChange={set} k="company_legal_form" label="Legal form" /><SettingsInput settings={s} onChange={set} k="licence_authority" label="Licensing authority" /><SettingsInput settings={s} onChange={set} k="licence_issue_date" label="Licence issue date" type="date" /><SettingsInput settings={s} onChange={set} k="licence_expiry_date" label="Licence expiry date" type="date" /><SettingsInput settings={s} onChange={set} k="dcci_no" label="Chamber membership no." /><SettingsInput settings={s} onChange={set} k="commercial_register_no" label="Commercial register no." />
            <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" className="accent-emerald" checked={!!s.vat_registered} onChange={e => set('vat_registered', e.target.checked)} /> VAT-registered with the FTA (untick if not yet registered – VAT can then not be charged)</label>
            <div><label className="label">VAT filing frequency</label><CustomSelect className="select" value={s.vat_filing_frequency} onChange={e => set('vat_filing_frequency', e.target.value)}><option>Quarterly</option><option>Monthly</option></CustomSelect></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-emerald" checked={!!s.ct_registered} onChange={e => set('ct_registered', e.target.checked)} /> Registered for corporate tax</label>
            <SettingsInput settings={s} onChange={set} k="ct_trn" label="Corporate tax TRN" /><SettingsInput settings={s} onChange={set} k="financial_year_end" label="Financial year end (MM-DD)" help="e.g. 12-31" />
            <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" className="accent-emerald" checked={!!s.einv_revenue_over_50m} onChange={e => set('einv_revenue_over_50m', e.target.checked)} /> Annual revenue is AED 50 million or more (earlier e-invoicing deadlines)</label>
            <div><label className="label">Statutory rules</label><select className="select" value={s.compliance_mode} onChange={e => set('compliance_mode', e.target.value)}><option value="enforce">Enforce – block non-compliant postings</option><option value="advisory">Advisory – warn only</option></select></div>
            <div><label className="label">Licensed-activity check</label><select className="select" value={s.activity_scope_mode} onChange={e => set('activity_scope_mode', e.target.value)}><option value="warn">Warn and log an exception</option><option value="block">Block jobs outside the licence</option><option value="off">Off</option></select></div>
            <SettingsInput settings={s} onChange={set} k="sanctions_review_days" label="Re-screen parties every (days)" type="number" />
            <p className="md:col-span-2 text-xs text-muted m-0">See the Compliance Centre for readiness, deadlines and exceptions. These settings are a working aid, not legal or tax advice.</p></>}
          {tab === 'wifi' && (isAdminSwkUser(me) || isOwnerSwkUser(me)) && <div className="md:col-span-2"><OfficeWifi /></div>}
          {tab === 'tools' && <><div><label className="label">Default property viewing slot (minutes)</label><select className="select" value={s.weight_divisor_air} onChange={e => set('weight_divisor_air', Number(e.target.value))}><option value={60}>60 minutes (standard private viewing)</option><option value={45}>45 minutes</option><option value={30}>30 minutes (compact)</option></select></div><SettingsInput settings={s} onChange={set} k="free_days_default" label="Default Form A mandate validity (days)" type="number" /><label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" className="accent-emerald" checked={!!s.tracking_public_enabled} onChange={e => set('tracking_public_enabled', e.target.checked)} /> Allow public deal &amp; handover status links for clients</label></>}
        </div></div>
    </div>
  )
}

export function AuditPage() {
  const { def } = useMeta()
  const [f, setF] = useState<Record<string, string>>({}); const [page, setPage] = useState(1); const [open, setOpen] = useState<number | null>(null)
  const params = { ...f, page, pageSize: 50 }
  const q = useQuery({ queryKey: ['audit', params], queryFn: () => get<any>('/api/admin/audit', params), placeholderData: p => p })
  const set = (k: string, v: string) => { setF(x => ({ ...x, [k]: v })); setPage(1) }
  const label = (e: string, n: string) => { try { return def(e).fields.find(x => x.name === n)?.label ?? n } catch { return n } }
  return (
    <div className="fade-in">
      <PageHeader icon={<ScrollText size={20} />} title="Change history" subtitle="Every change: who, what and when." />
      <div className="card p-3 mb-4 flex gap-3 flex-wrap items-end">
        <div><label className="label">Record type</label><input className="input" placeholder="e.g. invoices" value={f.entity ?? ''} onChange={e => set('entity', e.target.value)} /></div><div><label className="label">User</label><input className="input" value={f.user ?? ''} onChange={e => set('user', e.target.value)} /></div>
        <div><label className="label">Action</label><CustomSelect className="select" value={f.action ?? ''} onChange={e => set('action', e.target.value)}><option value="">Any</option>{['create', 'update', 'delete', 'upload', 'attachment', 'password-change', 'settings', 'backup', 'edi-generated', 'force-signout'].map(a => <option key={a}>{a}</option>)}</CustomSelect></div>
        <div><label className="label">From</label><input className="input" type="date" value={f.from ?? ''} onChange={e => set('from', e.target.value)} /></div><div><label className="label">To</label><input className="input" type="date" value={f.to ?? ''} onChange={e => set('to', e.target.value)} /></div><div className="flex-1 min-w-[180px]"><label className="label">Search text</label><input className="input" value={f.q ?? ''} onChange={e => set('q', e.target.value)} /></div>
      </div>
      <div className="card overflow-hidden">{!q.data ? <Loading /> : <><div className="table-wrap"><table className="grid"><thead><tr><th style={{ width: 30 }} /><th>When</th><th>User</th><th>Action</th><th>Record</th><th>Label</th></tr></thead><tbody>{q.data.rows.map((r: any) => <><tr key={r.id} className="clickable" onClick={() => setOpen(open === r.id ? null : r.id)}><td>{r.changes ? (open === r.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : null}</td><td className="whitespace-nowrap">{fmtIsoStamp(r.at)}</td><td>{r.user_name}</td><td><Badge value={r.action} tone={r.action === 'delete' ? 'red' : r.action === 'create' ? 'green' : 'blue'} /></td><td>{r.entity} #{r.record_id}</td><td>{r.record_label}</td></tr>{open === r.id && r.changes && <tr key={r.id + 'd'}><td /><td colSpan={5} className="!bg-soft"><div className="grid gap-0.5 text-[12.5px]">{Object.entries<any>(r.changes).map(([k, v]) => <div key={k}><b>{label(r.entity, k)}</b>: {k === '_children' ? JSON.stringify(v) : <><s className="text-muted">{String(v?.[0] ?? '∅')}</s> → <b>{String(v?.[1] ?? '∅')}</b></>}</div>)}{r.ip && <div className="text-muted">IP {r.ip}</div>}</div></td></tr>}</>)}</tbody></table></div>
        <Pagination page={page} pageSize={50} total={q.data.total} onPage={setPage} /></>}</div>
    </div>
  )
}

export function BackupPage() {
  const { me } = useMeta()
  const toast = useToast(); const qc = useQueryClient()
  const canMasterExcel = (isOwnerSwkUser(me) || isAdminSwkUser(me)) && !me?.demo
  const [runningFull, setRunningFull] = useState(false)
  const [dlExcel, setDlExcel] = useState(false)
  const sys = useQuery({ queryKey: ['system'], queryFn: () => get<any>('/api/admin/system') })
  const bk = useQuery({ queryKey: ['backups'], queryFn: () => get<any[]>('/api/admin/backups'), enabled: !me?.demo })
  const fullBk = useQuery({ queryKey: ['full-backups'], queryFn: () => get<any>('/api/admin/backups/full'), enabled: canMasterExcel, retry: false })
  const logins = useQuery({ queryKey: ['logins'], queryFn: () => get<any[]>('/api/admin/login-events') })
  const mb = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB')
  if (!sys.data) return <Loading />
  const s = sys.data
  const fullStatus = fullBk.data?.status
  const excelArchives: any[] = fullBk.data?.excel_backups ?? []

  const runFullNow = async () => {
    setRunningFull(true)
    try {
      const st = await post<any>('/api/admin/backups/full')
      toast.ok(`Full backup saved: DB + ${st.excel_file} (${st.sheet_count} Excel sheets, ${st.total_rows} records)`)
      void qc.invalidateQueries({ queryKey: ['backups'] })
      void qc.invalidateQueries({ queryKey: ['full-backups'] })
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setRunningFull(false)
    }
  }

  const downloadMasterExcel = async () => {
    setDlExcel(true)
    try {
      const today = dubaiDay()
      await downloadAuthFile('/api/admin/excel/master.xlsx', `SWK-OS-Master-All-Data-${today}.xlsx`)
      toast.ok('Master Excel workbook (.xlsx) downloaded')
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setDlExcel(false)
    }
  }

  return (
    <div className="fade-in space-y-5">
      <PageHeader
        icon={<DatabaseBackup size={20} />}
        title="Backups & Excel export"
        subtitle="Download everything in one Excel file, and manage the daily backups."
        actions={
          canMasterExcel ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn green" disabled={dlExcel} onClick={() => void downloadMasterExcel()}>
                <FileSpreadsheet size={15} /> {dlExcel ? 'Building Excel…' : 'Download All Data (Excel .xlsx)'}
              </button>
              <button type="button" className="btn outline" disabled={runningFull} onClick={() => void runFullNow()}>
                <Database size={15} /> {runningFull ? 'Running Backup…' : 'Run Daily Backup Now (DB + Excel)'}
              </button>
            </div>
          ) : undefined
        }
      />

      {!canMasterExcel && (
        <div className="rounded-xl border border-[#58bbf0]/40 bg-[#edf5fa] px-4 py-3 text-xs font-semibold text-[#162b3d]">
          {me?.demo
            ? 'Demo workspace: production Master Excel exports and server backups are locked.'
            : 'Master Excel exports and daily full backups are restricted to Owner and Admin.'}
        </div>
      )}
      {fullBk.error && <ErrorBox error={fullBk.error} onRetry={() => void fullBk.refetch()} />}

      {/* Automated Daily Backup Status Card */}
      <div className="swk-gloss-black p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#c9e9fb]">
              <Clock3 size={13} /> Automatic Daily Backup Engine · Active
            </div>
            <h2 className="m-0 font-display text-xl font-bold text-white">
              Full Database + All-Data Master Excel Workbook (.xlsx)
            </h2>
            <p className="m-0 text-xs text-white/75 max-w-2xl">
              Every day at <b>02:30 AM Dubai Time (GST)</b>, SWK OS automatically saves both a consistent database backup AND a multi-sheet Excel workbook containing Projects, Units, Developers, Communities, Leads, Clients, Deals, Leases, Cheques, Forensic Visits, Closing Dossiers, Commissions, Staff, Attendance, Tasks, Invoices, and Receipts (30-day rolling archive + off-site copy when configured).
            </p>
          </div>
          <div className="rounded-xl border border-[#58bbf0]/35 bg-white/[0.06] px-4 py-3 text-xs space-y-1 min-w-[240px]">
            <div className="flex items-center gap-1.5 font-bold text-[#bbf7d0]">
              <CheckCircle2 size={14} /> {fullStatus?.last_run_at ? 'Last Backup Complete' : 'Ready for First Run'}
            </div>
            <div className="text-white/80">
              {fullStatus?.last_run_at ? fmtIsoStamp(fullStatus.last_run_at) : 'Click “Run Daily Backup Now” to create immediately'}
            </div>
            {fullStatus?.sheet_count > 0 && (
              <div className="font-mono text-[11px] text-[#c9e9fb]">
                {fullStatus.sheet_count} Excel sheets · {Number(fullStatus.total_rows || 0).toLocaleString()} rows
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="m-0 mb-3 text-[16px] flex items-center gap-2"><FileSpreadsheet size={16} className="text-[#1e6b43]" /> Daily Excel Backups (.xlsx)</h3>
          {excelArchives.length === 0 ? (
            <Empty title="No Excel backup archive yet" hint="Click “Run Daily Backup Now (DB + Excel)” above to generate your first archived Master Excel workbook." />
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead><tr><th>Excel Workbook</th><th>Size</th><th /></tr></thead>
                <tbody>
                  {excelArchives.slice(0, 15).map((b: any) => (
                    <tr key={b.name}>
                      <td className="font-mono text-xs">{b.name}</td>
                      <td className="text-xs">{mb(b.bytes)}</td>
                      <td>
                        <button type="button" className="btn outline sm" onClick={() => void downloadAuthFile(`/api/admin/backups/excel/${encodeURIComponent(b.name)}`, b.name).catch(e => toast.error(e.message))}>
                          <Download size={13} /> Excel
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card p-5">
          <h3 className="m-0 mb-3 text-[16px]">Database Snapshots</h3>
          {!bk.data ? <Loading /> : bk.data.length === 0 ? <Empty title="No snapshots yet" /> : (
            <div className="table-wrap">
              <table className="grid">
                <thead><tr><th>Snapshot File</th><th>Size</th><th /></tr></thead>
                <tbody>
                  {bk.data.slice(0, 15).map(b => (
                    <tr key={b.name}>
                      <td className="font-mono text-xs">{b.name}</td>
                      <td className="text-xs">{mb(b.bytes)}</td>
                      <td>
                        <button type="button" className="btn outline sm" onClick={() => void downloadAuthFile(`/api/admin/backups/${encodeURIComponent(b.name)}`, b.name).catch(e => toast.error(e.message))}>
                          <Download size={13} /> Download
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card p-5 lg:col-span-2">
          <h3 className="m-0 mb-3 text-[16px]">System Storage &amp; Health</h3>
          <dl className="kv !grid-cols-[170px_1fr] md:!grid-cols-[170px_1fr_170px_1fr]">
            <dt>Version</dt><dd>{s.version}</dd>
            <dt>Runtime</dt><dd>Node {s.node} · {s.env}</dd>
            <dt>Time zone</dt><dd>{s.timezone}</dd>
            <dt>Database size</dt><dd>{mb(s.db_bytes)}</dd>
            <dt>Uploaded files</dt><dd>{mb(s.upload_bytes)}</dd>
            <dt>E-mail (SMTP)</dt><dd>{s.smtp ? <Badge value="Configured" tone="green" /> : <Badge value="Not configured" tone="amber" />}</dd>
            <dt>Uptime</dt><dd>{Math.round(s.uptime_s / 60)} min</dd>
            <dt>Retention</dt><dd>30 Daily DB + 30 Daily Excel</dd>
          </dl>
        </div>

        <BusinessDataCard />
        <div className="card p-5 lg:col-span-2"><h3 className="m-0 mb-3 text-[16px]">Records</h3><div className="grid gap-x-6 gap-y-1 grid-cols-2 md:grid-cols-4 text-sm">{Object.entries<number>(s.counts).filter(([, n]) => n > 0).map(([k, n]) => <div key={k} className="flex justify-between border-b border-line py-1"><span className="text-muted">{k.replace(/_/g, ' ')}</span><b>{n.toLocaleString()}</b></div>)}</div></div>
        <div className="card p-5 lg:col-span-2"><h3 className="m-0 mb-3 text-[16px]">Sign-in events</h3>{!logins.data ? <Loading /> : <div className="table-wrap max-h-[320px]"><table className="grid"><thead><tr><th>When</th><th>E-mail</th><th>Result</th><th>IP</th></tr></thead><tbody>{logins.data.map(l => <tr key={l.id}><td>{fmtIsoStamp(l.at)}</td><td>{l.email}</td><td><Badge value={l.success ? 'Success' : `Failed – ${l.reason}`} tone={l.success ? 'green' : 'red'} /></td><td>{l.ip}</td></tr>)}</tbody></table></div>}</div>
      </div>
    </div>
  )
}
function Database(props: any) { return <DatabaseBackup {...props} /> }

function BusinessDataCard() {
  const toast = useToast(); const qc = useQueryClient()
  const q = useQuery({ queryKey: ['business-data'], queryFn: () => get<any>('/api/admin/business-data') })
  const [open, setOpen] = useState(false), [phrase, setPhrase] = useState(''), [starter, setStarter] = useState(false), [busy, setBusy] = useState(false)
  if (!q.data) return null
  const d = q.data
  const groups = [...new Set<string>(d.rows.map((r: any) => r.group))]
  const reset = async () => {
    setBusy(true)
    try { const r = await post<any>('/api/admin/business-data/reset', { confirm: phrase, load_starter: starter }); toast.ok(`Cleared ${r.total.toLocaleString()} records. Backup: ${r.backup}`); setOpen(false); setPhrase(''); void qc.invalidateQueries(); window.setTimeout(() => window.location.assign('/'), 800) }
    catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  return <div className="card p-5 lg:col-span-2"><h3 className="m-0 mb-1 text-[16px]">Business data</h3>
    <p className="text-sm text-muted mt-0 mb-3">Clients, leads, deals, invoices, bills, receipts and everything attached to them. Settings, users, roles, the chart of accounts, communities, developers, service items, employees, licences and document templates are never touched.</p>
    <div className="grid gap-x-6 gap-y-1 grid-cols-2 md:grid-cols-4 text-sm mb-3">{groups.map(g => <div key={g}><div className="font-semibold">{g}</div>{d.rows.filter((r: any) => r.group === g && r.count > 0).map((r: any) => <div key={r.table} className="flex justify-between border-b border-line py-0.5"><span className="text-muted">{r.label}</span><b>{r.count.toLocaleString()}</b></div>)}{!d.rows.some((r: any) => r.group === g && r.count > 0) && <div className="text-muted">None</div>}</div>)}</div>
    <div className="flex gap-2 flex-wrap items-center"><span className="text-sm">{d.total.toLocaleString()} records ({d.journals.toLocaleString()} ledger entries included)</span><div className="flex-1" />
      {!d.starter_loaded && <button className="btn outline" onClick={async () => { try { await post('/api/admin/business-data/load-starter'); toast.ok('SWK OS starter data loaded'); void qc.invalidateQueries({ queryKey: ['business-data'] }); void qc.invalidateQueries({ queryKey: ['system'] }) } catch (e: any) { toast.error(e.message) } }}>Load SWK OS starter data</button>}
      <button className="btn red" onClick={() => setOpen(true)}>Clear all business data…</button></div>
    <Modal open={open} onClose={() => !busy && setOpen(false)} title="Clear all business data?" width={560} persistent={busy} footer={<><button className="btn outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</button><div className="flex-1" /><button className="btn red" disabled={busy || phrase !== d.confirm_phrase} onClick={() => void reset()}>{busy ? 'Clearing…' : 'Clear everything'}</button></>}>
      <p className="mt-0">This permanently removes <b>{d.total.toLocaleString()} records</b> listed above, including their ledger entries and the files attached to them. A database backup is taken first and kept in the backups list.</p>
      <label className="flex items-center gap-2 text-sm mb-3"><input type="checkbox" className="accent-emerald" checked={starter} onChange={e => setStarter(e.target.checked)} /> Then load the SWK Properties starter portfolio (communities, units, Form F deals, Ejari leases and commission invoices)</label>
      <label className="label" htmlFor="reset-phrase">Type <b>{d.confirm_phrase}</b> to confirm</label><input id="reset-phrase" className="input" value={phrase} onChange={e => setPhrase(e.target.value)} autoComplete="off" /></Modal>
  </div>
}
