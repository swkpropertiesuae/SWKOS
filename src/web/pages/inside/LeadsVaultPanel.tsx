import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Clock,
  Eye,
  EyeOff,
  History,
  Loader2,
  Lock,
  MessageCircle,
  MessageSquareText,
  Pencil,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react'
import { del, get, patch, post, put } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { momentOf } from '@shared/dates'

const CATEGORIES = ['Buyer', 'Seller', 'Tenant', 'Landlord', 'Investor', 'Developer', 'VIP Referral'] as const
const STATUSES = ['In Vault', 'Shared', 'Contacted', 'Qualified', 'Viewing', 'Negotiation', 'Closed Won', 'Closed Lost', 'On Hold'] as const

interface CustodianVaultLead {
  id: number
  vault_ref: string
  lead_category: string
  client_name: string
  phone: string
  secondary_phone: string
  email: string
  exact_unit: string
  private_details: string
  community_area: string
  property_interest: string
  budget_band: string
  source: string
  agent_brief: string
  status: string
  assigned_user_id: number | null
  assigned_user_name: string
  assigned_user_email: string
  assigned_by_name: string
  assigned_at: string | null
  agent_notes: string
  last_contacted_at: string | null
  created_at: string
  updated_at: string
}

interface AgentVaultLead {
  id: number
  vault_ref: string
  lead_category: string
  client_name: string
  phone_display: string
  secondary_phone_display: string
  email_display: string
  exact_unit_display: string
  private_details_display: string
  has_phone: boolean
  has_secondary_phone: boolean
  has_email: boolean
  is_hardcoded_masked: true
  community_area: string
  property_interest: string
  budget_band: string
  source: string
  agent_brief: string
  status: string
  shared_by_name: string
  assigned_at: string | null
  agent_notes: string
  last_contacted_at: string | null
  updated_at: string
}

interface StaffOption {
  id: number
  name: string
  email: string
  designation: string
}

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      day: '2-digit',
      month: '2-digit', year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(momentOf(iso))
  } catch {
    return iso.slice(0, 16)
  }
}

export function LeadsVaultPanel({
  canManageVault,
}: {
  canManageVault: boolean
}) {
  const [mode, setMode] = useState<'custodian' | 'agent'>(canManageVault ? 'custodian' : 'agent')

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#eef3f7] dark:bg-[#111b23]">
      {canManageVault && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] px-4 py-2.5">
          <div className="inline-flex rounded-xl bg-[#eef3f7] dark:bg-[#182632] p-1">
            <button
              type="button"
              onClick={() => setMode('custodian')}
              className={`inline-flex items-center gap-1.5 rounded-lg border-0 px-3 py-1.5 text-[12.5px] font-semibold transition cursor-pointer ${
                mode === 'custodian' ? 'bg-[#2f5f8f] text-white shadow-sm' : 'bg-transparent text-[#394753] dark:text-slate-300'
              }`}
            >
              <ShieldCheck size={14} /> Owner &amp; Admin Vault
            </button>
            <button
              type="button"
              onClick={() => setMode('agent')}
              className={`inline-flex items-center gap-1.5 rounded-lg border-0 px-3 py-1.5 text-[12.5px] font-semibold transition cursor-pointer ${
                mode === 'agent' ? 'bg-[#2f5f8f] text-white shadow-sm' : 'bg-transparent text-[#394753] dark:text-slate-300'
              }`}
            >
              <Lock size={14} /> Shared Agent View
            </button>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2f5f8f]/8 dark:bg-[#4ab1ed]/15 px-3 py-1 text-[11.5px] font-semibold text-[#122535] dark:text-[#b9dcf2]">
            <Lock size={11} /> Hardcoded Zero-Leak Masking Enabled for All Shared Leads
          </span>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {canManageVault && mode === 'custodian' ? <CustodianVaultView /> : <AgentMaskedVaultView />}
      </div>
    </div>
  )
}

// =========================================================================
// Owner & Admin Custodian Vault Management View
// =========================================================================

function CustodianVaultView() {
  const toast = useToast()
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [assignedFilter, setAssignedFilter] = useState('all')
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({})
  const [showForm, setShowForm] = useState(false)
  const [editingLead, setEditingLead] = useState<CustodianVaultLead | null>(null)
  const [shareLead, setShareLead] = useState<CustodianVaultLead | null>(null)
  const [shareUserId, setShareUserId] = useState('')
  const [shareNote, setShareNote] = useState('')
  const [shareDm, setShareDm] = useState(true)
  const [logsLead, setLogsLead] = useState<CustodianVaultLead | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const [form, setForm] = useState({
    client_name: '',
    phone: '',
    secondary_phone: '',
    email: '',
    exact_unit: '',
    private_details: '',
    lead_category: 'Buyer',
    community_area: '',
    property_interest: '',
    budget_band: '',
    source: 'Direct',
    agent_brief: '',
    assigned_user_id: '',
    send_chat_dm: true,
  })

  const vaultQ = useQuery({
    queryKey: ['inside-vault-admin', search, statusFilter, assignedFilter],
    queryFn: () =>
      get<{
        rows: CustodianVaultLead[]
        staff: StaffOption[]
        summary: { total: number; shared: number; unassigned: number }
      }>('/api/inside/vault/admin/leads', {
        ...(search.trim() ? { q: search.trim() } : {}),
        ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
        ...(assignedFilter !== 'all' ? { assigned_user_id: assignedFilter } : {}),
      }),
  })

  const logsQ = useQuery({
    queryKey: ['inside-vault-logs', logsLead?.id],
    enabled: Boolean(logsLead),
    queryFn: () => get<{ rows: any[] }>(`/api/inside/vault/admin/leads/${logsLead!.id}/logs`),
  })

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['inside-vault-admin'] })
    void qc.invalidateQueries({ queryKey: ['inside-vault-my'] })
    void qc.invalidateQueries({ queryKey: ['inside-summary'] })
  }

  const openCreate = () => {
    setEditingLead(null)
    setForm({
      client_name: '',
      phone: '',
      secondary_phone: '',
      email: '',
      exact_unit: '',
      private_details: '',
      lead_category: 'Buyer',
      community_area: '',
      property_interest: '',
      budget_band: '',
      source: 'Direct',
      agent_brief: '',
      assigned_user_id: '',
      send_chat_dm: true,
    })
    setShowForm(true)
  }

  const openEdit = (l: CustodianVaultLead) => {
    setEditingLead(l)
    setForm({
      client_name: l.client_name,
      phone: l.phone,
      secondary_phone: l.secondary_phone,
      email: l.email,
      exact_unit: l.exact_unit,
      private_details: l.private_details,
      lead_category: l.lead_category,
      community_area: l.community_area,
      property_interest: l.property_interest,
      budget_band: l.budget_band,
      source: l.source,
      agent_brief: l.agent_brief,
      assigned_user_id: l.assigned_user_id ? String(l.assigned_user_id) : '',
      send_chat_dm: false,
    })
    setShowForm(true)
  }

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.client_name.trim() || !form.phone.trim()) {
      toast.error('Client name and primary phone number are required')
      return
    }
    setBusy('save')
    try {
      if (editingLead) {
        await put(`/api/inside/vault/admin/leads/${editingLead.id}`, {
          client_name: form.client_name.trim(),
          phone: form.phone.trim(),
          secondary_phone: form.secondary_phone.trim(),
          email: form.email.trim(),
          exact_unit: form.exact_unit.trim(),
          private_details: form.private_details.trim(),
          lead_category: form.lead_category,
          community_area: form.community_area.trim(),
          property_interest: form.property_interest.trim(),
          budget_band: form.budget_band.trim(),
          source: form.source.trim(),
          agent_brief: form.agent_brief.trim(),
        })
        toast.ok(`Updated ${editingLead.vault_ref}`)
      } else {
        await post('/api/inside/vault/admin/leads', {
          client_name: form.client_name.trim(),
          phone: form.phone.trim(),
          secondary_phone: form.secondary_phone.trim(),
          email: form.email.trim(),
          exact_unit: form.exact_unit.trim(),
          private_details: form.private_details.trim(),
          lead_category: form.lead_category,
          community_area: form.community_area.trim(),
          property_interest: form.property_interest.trim(),
          budget_band: form.budget_band.trim(),
          source: form.source.trim(),
          agent_brief: form.agent_brief.trim(),
          assigned_user_id: form.assigned_user_id ? Number(form.assigned_user_id) : null,
          send_chat_dm: form.send_chat_dm,
        })
        toast.ok(form.assigned_user_id ? 'Vault Lead stored and shared (hardcoded masked)' : 'Lead secured in Vault')
      }
      setShowForm(false)
      setEditingLead(null)
      refresh()
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setBusy(null)
    }
  }

  const doShare = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!shareLead || !shareUserId) return
    setBusy('share')
    try {
      const r = await post<{ assigned_user_name: string }>(`/api/inside/vault/admin/leads/${shareLead.id}/share`, {
        user_id: Number(shareUserId),
        send_chat_dm: shareDm,
        note: shareNote.trim() || undefined,
      })
      toast.ok(`Shared ${shareLead.vault_ref} with ${r.assigned_user_name} — all contact details hardcoded masked`)
      setShareLead(null)
      setShareUserId('')
      setShareNote('')
      refresh()
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setBusy(null)
    }
  }

  const doRecall = async (l: CustodianVaultLead) => {
    setBusy(`recall-${l.id}`)
    try {
      await post(`/api/inside/vault/admin/leads/${l.id}/recall`, {})
      toast.ok(`Recalled ${l.vault_ref} back to Owner/Admin Vault`)
      refresh()
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setBusy(null)
    }
  }

  const doDelete = async (l: CustodianVaultLead) => {
    setBusy(`del-${l.id}`)
    try {
      await del(`/api/inside/vault/admin/leads/${l.id}`)
      toast.ok(`Archived ${l.vault_ref}`)
      refresh()
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setBusy(null)
    }
  }

  const rows = vaultQ.data?.rows ?? []
  const staff = vaultQ.data?.staff ?? []
  const summary = vaultQ.data?.summary ?? { total: 0, shared: 0, unassigned: 0 }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      {/* Executive Header */}
      <div className="rounded-2xl bg-gradient-to-r from-[#2f5f8f] via-[#2f5f8f] to-[#35658f] p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#c9e9fb]">
              <Lock size={12} /> Zero-Leak Confidential Custody · Owner &amp; Admin Only
            </div>
            <h1 className="m-0 mt-1 text-[22px] font-semibold tracking-tight">SWK Leads Vault</h1>
            <p className="m-0 mt-1 max-w-2xl text-[13px] text-white/75">
              Store VIP clients, direct owners, and high-value enquiries encrypted at rest. When shared with any staff member, their phone numbers, email, real name, exact unit, and private details are permanently hardcoded masked across Calls, SMS, WhatsApp, Chat, Search, Recordings, and Exports.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border-0 bg-[#35aded] px-4 text-[13px] font-semibold text-[#122535] hover:bg-[#58bbf0] cursor-pointer"
          >
            <Plus size={15} /> Add Vault Lead
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5 sm:max-w-lg">
          <div className="rounded-xl border border-white/10 bg-white/8 px-3.5 py-2.5">
            <div className="text-[10.5px] uppercase tracking-wider text-white/60">Total Secured</div>
            <div className="mt-0.5 text-[20px] font-semibold">{summary.total}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/8 px-3.5 py-2.5">
            <div className="text-[10.5px] uppercase tracking-wider text-white/60">Shared (Masked)</div>
            <div className="mt-0.5 text-[20px] font-semibold text-[#c9e9fb]">{summary.shared}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/8 px-3.5 py-2.5">
            <div className="text-[10.5px] uppercase tracking-wider text-white/60">In Vault</div>
            <div className="mt-0.5 text-[20px] font-semibold text-emerald-300">{summary.unassigned}</div>
          </div>
        </div>
      </div>

      {/* Create / Edit Vault Lead Form */}
      {showForm && (
        <form onSubmit={e => void submitForm(e)} className="rounded-2xl border border-[#35aded]/60 bg-white dark:bg-[#1d2d3b] p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#2f5f8f]">
                {editingLead ? `Editing ${editingLead.vault_ref}` : 'New Encrypted Vault Record'}
              </div>
              <h2 className="m-0 text-[17px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">
                {editingLead ? 'Update Protected Lead' : 'Secure Lead in Vault'}
              </h2>
            </div>
            <button type="button" onClick={() => setShowForm(false)} className="flex size-8 items-center justify-center rounded-lg border border-[#dce7ee] dark:border-[#273037] bg-transparent text-[#6B7280] cursor-pointer">
              <X size={15} />
            </button>
          </div>

          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-amber-900 dark:text-amber-300">
              <Lock size={12} /> Encrypted &amp; Hardcoded Masked Fields (Never Exposed to Agents)
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Client Full Name *</span>
                <input required value={form.client_name} onChange={e => setForm(f => ({ ...f, client_name: e.target.value }))} placeholder="e.g. Mansoor Al Falasi" className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-white dark:bg-[#182632] px-3 text-[13.5px] text-[#1d2932] dark:text-[#f1f3f5]" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Primary Phone *</span>
                <input required value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="+971 50 000 0000" className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-white dark:bg-[#182632] px-3 font-mono text-[13.5px] text-[#1d2932] dark:text-[#f1f3f5]" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Secondary Phone (opt.)</span>
                <input value={form.secondary_phone} onChange={e => setForm(f => ({ ...f, secondary_phone: e.target.value }))} placeholder="+971 55 000 0000" className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-white dark:bg-[#182632] px-3 font-mono text-[13.5px] text-[#1d2932] dark:text-[#f1f3f5]" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Email Address (opt.)</span>
                <input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="client@example.com" className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-white dark:bg-[#182632] px-3 text-[13.5px] text-[#1d2932] dark:text-[#f1f3f5]" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Exact Unit / Door / Address (opt.)</span>
                <input value={form.exact_unit} onChange={e => setForm(f => ({ ...f, exact_unit: e.target.value }))} placeholder="Tower A, Unit 4201" className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-white dark:bg-[#182632] px-3 text-[13.5px] text-[#1d2932] dark:text-[#f1f3f5]" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Private Owner/Admin Details (opt.)</span>
                <input value={form.private_details} onChange={e => setForm(f => ({ ...f, private_details: e.target.value }))} placeholder="Confidential source, net floor, KYC notes…" className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-white dark:bg-[#182632] px-3 text-[13.5px] text-[#1d2932] dark:text-[#f1f3f5]" />
              </label>
            </div>
          </div>

          <div className="space-y-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Safe Requirement Brief (Visible to Assigned Agent)
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Category</span>
                <select value={form.lead_category} onChange={e => setForm(f => ({ ...f, lead_category: e.target.value }))} className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5]">
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">General Area / Community</span>
                <input value={form.community_area} onChange={e => setForm(f => ({ ...f, community_area: e.target.value }))} placeholder="e.g. Dubai Marina" className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5]" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Property Interest</span>
                <input value={form.property_interest} onChange={e => setForm(f => ({ ...f, property_interest: e.target.value }))} placeholder="e.g. 2BR Sea View, Ready" className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5]" />
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Budget Band</span>
                <input value={form.budget_band} onChange={e => setForm(f => ({ ...f, budget_band: e.target.value }))} placeholder="e.g. AED 2.5M – 3.2M" className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5]" />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Safe Agent Brief (auto-scrubbed of any phone/email)</span>
              <textarea rows={2} value={form.agent_brief} onChange={e => setForm(f => ({ ...f, agent_brief: e.target.value }))} placeholder="Instructions for the assigned consultant (e.g. cash buyer looking to close within 2 weeks)…" className="w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] p-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5]" />
            </label>

            {!editingLead && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#FAFAF8] dark:bg-[#182632] p-3">
                <select value={form.assigned_user_id} onChange={e => setForm(f => ({ ...f, assigned_user_id: e.target.value }))} className="h-9 min-w-[220px] rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-white dark:bg-[#1d2d3b] px-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5]">
                  <option value="">Keep in Vault (don&apos;t share yet)</option>
                  {staff.map(s => <option key={s.id} value={s.id}>Share masked with {s.name} ({s.email})</option>)}
                </select>
                {form.assigned_user_id && (
                  <label className="inline-flex items-center gap-1.5 text-[12.5px] text-[#303c45] dark:text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={form.send_chat_dm} onChange={e => setForm(f => ({ ...f, send_chat_dm: e.target.checked }))} />
                    Notify via masked Inside Chat DM
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="h-10 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-transparent px-4 text-[13px] font-medium text-[#394753] dark:text-slate-300 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={busy === 'save'} className="inline-flex h-10 items-center gap-1.5 rounded-xl border-0 bg-[#166534] px-5 text-[13px] font-semibold text-white hover:bg-[#14532d] cursor-pointer disabled:opacity-50">
              {busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {editingLead ? 'Save Changes' : 'Save to Vault'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search ref, client name, phone, area, assigned agent…"
            className="h-9 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] pl-9 pr-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5] outline-none"
          />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="h-9 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[12.5px] text-[#1d2932] dark:text-[#f1f3f5]">
          <option value="all">All Statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={assignedFilter} onChange={e => setAssignedFilter(e.target.value)} className="h-9 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[12.5px] text-[#1d2932] dark:text-[#f1f3f5]">
          <option value="all">All Staff</option>
          <option value="unassigned">Unassigned Only</option>
          {staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button type="button" onClick={() => void vaultQ.refetch()} className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-white dark:bg-[#182632] px-3 text-[12.5px] font-medium text-[#1d2932] dark:text-[#f1f3f5] cursor-pointer">
          <RefreshCw size={13} className={vaultQ.isFetching ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Vault Lead Cards */}
      {vaultQ.isLoading && <div className="flex justify-center py-12"><Loader2 className="animate-spin text-[#6B7280]" /></div>}
      {!vaultQ.isLoading && rows.length === 0 && (
        <div className="rounded-2xl border border-dashed border-[#c8d9e4] dark:border-[#273037] bg-white dark:bg-[#1d2d3b] p-10 text-center">
          <Lock size={30} className="mx-auto text-[#2f5f8f] mb-2" />
          <h3 className="m-0 text-[16px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">Leads Vault is empty</h3>
          <p className="mt-1 mb-0 text-[13px] text-[#6B7280] max-w-md mx-auto">
            Add your first confidential lead above. You can share it with any consultant while keeping phone numbers, emails, names, and unit details 100% hidden.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        {rows.map(l => {
          const revealed = Boolean(revealedIds[l.id])
          return (
            <div key={l.id} className="rounded-2xl border border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] p-4 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[#2f5f8f] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">{l.vault_ref}</span>
                    <span className="rounded-full bg-[#eef3f7] dark:bg-[#182632] px-2 py-0.5 text-[11px] font-medium text-[#096ca3] dark:text-slate-200">{l.lead_category}</span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">{l.status}</span>
                  </div>
                  <div className="mt-1.5 text-[16px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">
                    {revealed ? l.client_name : `Protected Lead (${l.vault_ref})`}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setRevealedIds(prev => ({ ...prev, [l.id]: !prev[l.id] }))}
                    title={revealed ? 'Hide sensitive details (anti-shoulder-surf)' : 'Reveal sensitive details (Owner/Admin only)'}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-2.5 text-[11.5px] font-medium text-[#1d2932] dark:text-[#f1f3f5] cursor-pointer"
                  >
                    {revealed ? <EyeOff size={13} /> : <Eye size={13} />} {revealed ? 'Hide' : 'Reveal'}
                  </button>
                  <button type="button" onClick={() => openEdit(l)} title="Edit" className="flex size-8 items-center justify-center rounded-lg border border-[#dce7ee] dark:border-[#273037] bg-transparent text-[#394753] dark:text-slate-300 cursor-pointer">
                    <Pencil size={13} />
                  </button>
                  <button type="button" onClick={() => setLogsLead(l)} title="Audit Trail" className="flex size-8 items-center justify-center rounded-lg border border-[#dce7ee] dark:border-[#273037] bg-transparent text-[#394753] dark:text-slate-300 cursor-pointer">
                    <History size={13} />
                  </button>
                  <button type="button" disabled={busy === `del-${l.id}`} onClick={() => void doDelete(l)} title="Archive" className="flex size-8 items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900 bg-transparent text-rose-600 cursor-pointer">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {/* Sensitive Vault Block (shoulder-surf hidden by default) */}
              <div className="rounded-xl border border-[#dce7ee] dark:border-[#21282e] bg-[#FAFAF8] dark:bg-[#182632] p-3 text-[12.5px] space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#6B7280]">Primary Phone</span>
                  <span className="font-mono font-semibold text-[#1d2932] dark:text-[#f1f3f5]">
                    {revealed ? l.phone : '•••••••••• (Hidden — Click Reveal)'}
                  </span>
                </div>
                {l.secondary_phone && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Secondary Phone</span>
                    <span className="font-mono text-[#1d2932] dark:text-[#f1f3f5]">{revealed ? l.secondary_phone : '••••••••••'}</span>
                  </div>
                )}
                {l.email && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Email</span>
                    <span className="font-mono text-[#1d2932] dark:text-[#f1f3f5]">{revealed ? l.email : '••••••@••••••'}</span>
                  </div>
                )}
                {l.exact_unit && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#6B7280]">Exact Unit / Address</span>
                    <span className="text-[#1d2932] dark:text-[#f1f3f5]">{revealed ? l.exact_unit : 'Restricted by Vault Policy'}</span>
                  </div>
                )}
                {revealed && l.private_details && (
                  <div className="pt-1 border-t border-[#dce7ee] dark:border-[#273037] text-[12px] text-[#303c45] dark:text-slate-300">
                    <b>Private Details:</b> {l.private_details}
                  </div>
                )}
              </div>

              {/* Safe Brief Summary */}
              <div className="grid grid-cols-2 gap-2 text-[12px]">
                <div><span className="text-[#6B7280]">Area:</span> <b className="text-[#1d2932] dark:text-[#f1f3f5]">{l.community_area || '—'}</b></div>
                <div><span className="text-[#6B7280]">Budget:</span> <b className="text-[#1d2932] dark:text-[#f1f3f5]">{l.budget_band || '—'}</b></div>
                <div className="col-span-2"><span className="text-[#6B7280]">Interest:</span> <span className="text-[#1d2932] dark:text-[#f1f3f5]">{l.property_interest || '—'}</span></div>
                {l.agent_brief && <div className="col-span-2 text-[#394753] dark:text-slate-300">{l.agent_brief}</div>}
                {l.agent_notes && (
                  <div className="col-span-2 rounded-lg bg-[#eef3f7] dark:bg-[#182632] px-2.5 py-1.5 text-[#096ca3] dark:text-slate-200">
                    <b>Agent Notes:</b> {l.agent_notes}
                  </div>
                )}
              </div>

              {/* Sharing Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf3f7] dark:border-[#21282e] pt-3">
                {l.assigned_user_id ? (
                  <div className="flex items-center gap-1.5 text-[12.5px]">
                    <UserCheck size={14} className="text-emerald-600" />
                    <span className="font-semibold text-[#1d2932] dark:text-[#f1f3f5]">{l.assigned_user_name}</span>
                    <span className="text-[11px] text-[#6B7280]">· Masked since {fmtTime(l.assigned_at)}</span>
                  </div>
                ) : (
                  <span className="text-[12px] italic text-[#6B7280]">Not shared — locked in Owner/Admin Vault</span>
                )}
                <div className="flex items-center gap-1.5">
                  {l.assigned_user_id && (
                    <button
                      type="button"
                      disabled={busy === `recall-${l.id}`}
                      onClick={() => void doRecall(l)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-2.5 text-[12px] font-semibold text-amber-900 dark:text-amber-200 cursor-pointer"
                    >
                      <RotateCcw size={12} /> Recall
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShareLead(l)
                      setShareUserId(l.assigned_user_id ? String(l.assigned_user_id) : '')
                      setShareNote('')
                      setShareDm(true)
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border-0 bg-[#2f5f8f] px-3 text-[12px] font-semibold text-white hover:bg-[#2f5f8f] cursor-pointer"
                  >
                    <Share2 size={12} /> {l.assigned_user_id ? 'Reassign Masked' : 'Share Masked'}
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Share Modal */}
      {shareLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <form onSubmit={e => void doShare(e)} className="w-full max-w-md rounded-2xl border border-[#35aded]/40 bg-white dark:bg-[#1d2d3b] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#2f5f8f]">Hardcoded Masked Share</div>
                <h3 className="m-0 text-[17px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">Share {shareLead.vault_ref}</h3>
              </div>
              <button type="button" onClick={() => setShareLead(null)} className="flex size-8 items-center justify-center rounded-lg border border-[#dce7ee] dark:border-[#273037] bg-transparent text-[#6B7280] cursor-pointer">
                <X size={15} />
              </button>
            </div>
            <div className="rounded-xl bg-[#2f5f8f] p-3 text-[12px] text-white/85 flex items-start gap-2">
              <Lock size={14} className="shrink-0 text-[#c9e9fb] mt-0.5" />
              <span>
                The selected staff member will NEVER see the real client name, phone number, secondary phone, email, exact unit, or private details — anywhere in the app, API, call logs, SMS, or WhatsApp.
              </span>
            </div>
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Assign to SWK Staff Member</span>
              <select required value={shareUserId} onChange={e => setShareUserId(e.target.value)} className="h-10 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5]">
                <option value="">Select staff member…</option>
                {staff.map(s => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[#303c45] dark:text-slate-300">Optional Masked Note (auto-scrubbed)</span>
              <textarea rows={2} value={shareNote} onChange={e => setShareNote(e.target.value)} placeholder="e.g. Please call today before 5 PM Dubai time…" className="w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] p-2.5 text-[13px] text-[#1d2932] dark:text-[#f1f3f5]" />
            </label>
            <label className="flex items-center gap-2 text-[12.5px] text-[#303c45] dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={shareDm} onChange={e => setShareDm(e.target.checked)} />
              Send masked notification card in Inside Team Chat DM
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShareLead(null)} className="h-9 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-transparent px-4 text-[13px] text-[#394753] dark:text-slate-300 cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy === 'share' || !shareUserId} className="inline-flex h-9 items-center gap-1.5 rounded-xl border-0 bg-[#166534] px-4 text-[13px] font-semibold text-white cursor-pointer disabled:opacity-50">
                {busy === 'share' ? <Loader2 size={14} className="animate-spin" /> : <Share2 size={14} />} Confirm Masked Share
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Audit Log Drawer */}
      {logsLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#dce7ee] dark:border-[#21282e] px-5 py-3.5">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#2f5f8f]">Vault Audit Trail</div>
                <h3 className="m-0 text-[16px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">{logsLead.vault_ref} Activity History</h3>
              </div>
              <button type="button" onClick={() => setLogsLead(null)} className="flex size-8 items-center justify-center rounded-lg border border-[#dce7ee] dark:border-[#273037] bg-transparent text-[#6B7280] cursor-pointer">
                <X size={15} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-2">
              {logsQ.isLoading && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-[#6B7280]" /></div>}
              {(logsQ.data?.rows ?? []).map((log: any) => (
                <div key={log.id} className="rounded-xl border border-[#edf3f7] dark:border-[#21282e] bg-[#FAFAF8] dark:bg-[#182632] px-3 py-2 text-[12.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#1d2932] dark:text-[#f1f3f5]">{log.user_name} · <span className="uppercase text-[10.5px] text-[#2f5f8f]">{log.channel}</span></span>
                    <span className="text-[11px] text-[#6B7280]">{fmtTime(log.created_at)}</span>
                  </div>
                  <div className="mt-0.5 text-[#394753] dark:text-slate-300">{log.summary}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// =========================================================================
// Staff Agent Hardcoded-Masked Shared Leads View
// =========================================================================

function AgentMaskedVaultView() {
  const toast = useToast()
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [notesDraft, setNotesDraft] = useState('')
  const [statusDraft, setStatusDraft] = useState('')
  const [msgModal, setMsgModal] = useState<{ lead: AgentVaultLead; channel: 'sms' | 'whatsapp' } | null>(null)
  const [msgText, setMsgText] = useState('')

  const myQ = useQuery({
    queryKey: ['inside-vault-my', search, statusFilter],
    queryFn: () =>
      get<{ rows: AgentVaultLead[] }>('/api/inside/vault/my', {
        ...(search.trim() ? { q: search.trim() } : {}),
        ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
      }),
    refetchInterval: 20_000,
  })

  const histQ = useQuery({
    queryKey: ['inside-vault-history', msgModal?.lead.id],
    enabled: Boolean(msgModal),
    queryFn: () => get<{ vault_ref: string; sms: any[]; whatsapp: any[] }>(`/api/inside/vault/my/${msgModal!.lead.id}/history`),
    refetchInterval: 8_000,
  })

  const placeMaskedCall = async (lead: AgentVaultLead) => {
    setBusyId(`call-${lead.id}`)
    try {
      const r = await post<{ ok: boolean; message: string }>(`/api/inside/vault/my/${lead.id}/call`, {})
      toast.ok(r.message || `Masked call initiated for ${lead.vault_ref}`)
      void qc.invalidateQueries({ queryKey: ['inside-vault-my'] })
      void qc.invalidateQueries({ queryKey: ['pbx-calls'] })
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const sendBlindMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!msgModal || !msgText.trim()) return
    setBusyId('send-msg')
    try {
      const endpoint = msgModal.channel === 'sms'
        ? `/api/inside/vault/my/${msgModal.lead.id}/sms`
        : `/api/inside/vault/my/${msgModal.lead.id}/whatsapp`
      await post(endpoint, { message: msgText.trim() })
      setMsgText('')
      toast.ok(msgModal.channel === 'sms' ? 'Blind masked SMS sent' : 'Blind masked WhatsApp sent')
      void histQ.refetch()
      void qc.invalidateQueries({ queryKey: ['inside-vault-my'] })
      void qc.invalidateQueries({ queryKey: ['pbx-sms-threads'] })
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const saveProgress = async (leadId: number) => {
    setBusyId(`save-${leadId}`)
    try {
      await patch(`/api/inside/vault/my/${leadId}`, { status: statusDraft, agent_notes: notesDraft })
      toast.ok('Lead progress updated')
      setEditingId(null)
      void qc.invalidateQueries({ queryKey: ['inside-vault-my'] })
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const rows = myQ.data?.rows ?? []

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <div className="rounded-2xl bg-gradient-to-r from-[#2f5f8f] to-[#35658f] p-5 text-white">
        <div className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#c9e9fb]">
          <Lock size={12} /> Hardcoded Masked Leads Vault
        </div>
        <h1 className="m-0 mt-1 text-[21px] font-semibold tracking-tight">Shared Protected Leads</h1>
        <p className="m-0 mt-1 text-[13px] text-white/75">
          All phone numbers, email addresses, client identities, exact unit numbers, and private details are permanently locked and masked by policy. Use <b>Call with hidden number</b>, <b>Blind SMS</b>, or <b>Blind WhatsApp</b> to communicate directly without ever seeing sensitive data.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search vault ref, area, requirement, notes…"
            className="h-9 w-full rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] pl-9 pr-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5] outline-none"
          />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="h-9 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[12.5px] text-[#1d2932] dark:text-[#f1f3f5]">
          <option value="all">All Statuses</option>
          {STATUSES.filter(s => s !== 'In Vault').map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button type="button" onClick={() => void myQ.refetch()} className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-white dark:bg-[#182632] px-3 text-[12.5px] font-medium text-[#1d2932] dark:text-[#f1f3f5] cursor-pointer">
          <RefreshCw size={13} className={myQ.isFetching ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {myQ.isLoading && <div className="flex justify-center py-12"><Loader2 className="animate-spin text-[#6B7280]" /></div>}
      {!myQ.isLoading && rows.length === 0 && (
        <div className="rounded-2xl border border-dashed border-[#c8d9e4] dark:border-[#273037] bg-white dark:bg-[#1d2d3b] p-10 text-center">
          <Lock size={28} className="mx-auto text-[#2f5f8f] mb-2" />
          <h3 className="m-0 text-[16px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">No shared Vault Leads yet</h3>
          <p className="mt-1 mb-0 text-[13px] text-[#6B7280]">
            When Owner or Admin shares a protected lead with you, it will appear here ready for Call with hidden number, Blind SMS, and Blind WhatsApp.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {rows.map(lead => (
          <div key={lead.id} className="rounded-2xl border border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] p-4 space-y-3 shadow-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-[#2f5f8f] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">{lead.vault_ref}</span>
                  <span className="rounded-full bg-[#eef3f7] dark:bg-[#182632] px-2 py-0.5 text-[11px] font-medium text-[#096ca3] dark:text-slate-200">{lead.lead_category}</span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">{lead.status}</span>
                </div>
                <div className="mt-1.5 text-[16px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">{lead.client_name}</div>
                <div className="text-[11.5px] text-[#6B7280]">Shared by {lead.shared_by_name} · {fmtTime(lead.assigned_at)}</div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#35aded]/50 bg-[#35aded]/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#096ca3] dark:text-[#b9dcf2]">
                <Lock size={10} /> Masked
              </span>
            </div>

            {/* Hardcoded Locked Contact Pills */}
            <div className="rounded-xl border border-[#dce7ee] dark:border-[#21282e] bg-[#FAFAF8] dark:bg-[#182632] p-3 text-[12px] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B7280]">Phone</span>
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#096ca3] dark:text-[#4ab1ed]">
                  <Lock size={11} /> {lead.phone_display}
                </span>
              </div>
              {lead.email_display && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B7280]">Email</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[#6B7280]">
                    <Lock size={11} /> {lead.email_display}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B7280]">Exact Unit &amp; Private Info</span>
                <span className="inline-flex items-center gap-1 text-[#6B7280]">
                  <Lock size={11} /> {lead.exact_unit_display}
                </span>
              </div>
            </div>

            {/* Safe Requirement Brief */}
            <div className="grid grid-cols-2 gap-2 text-[12.5px]">
              <div><span className="text-[#6B7280]">Area:</span> <b className="text-[#1d2932] dark:text-[#f1f3f5]">{lead.community_area || '—'}</b></div>
              <div><span className="text-[#6B7280]">Budget:</span> <b className="text-[#1d2932] dark:text-[#f1f3f5]">{lead.budget_band || '—'}</b></div>
              <div className="col-span-2"><span className="text-[#6B7280]">Requirement:</span> <span className="text-[#1d2932] dark:text-[#f1f3f5]">{lead.property_interest || '—'}</span></div>
              {lead.agent_brief && (
                <div className="col-span-2 rounded-xl bg-[#eef3f7] dark:bg-[#182632] px-3 py-2 text-[12.5px] text-[#303c45] dark:text-slate-200">
                  {lead.agent_brief}
                </div>
              )}
            </div>

            {/* 1-Click Blind Comms Buttons */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!lead.has_phone || busyId === `call-${lead.id}`}
                onClick={() => void placeMaskedCall(lead)}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border-0 bg-[#166534] px-2.5 text-[12px] font-semibold text-white hover:bg-[#14532d] cursor-pointer disabled:opacity-45"
              >
                {busyId === `call-${lead.id}` ? <Loader2 size={13} className="animate-spin" /> : <PhoneCall size={13} />}
                Call with hidden number
              </button>
              <button
                type="button"
                disabled={!lead.has_phone}
                onClick={() => { setMsgModal({ lead, channel: 'sms' }); setMsgText('') }}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#2f5f8f] px-2.5 text-[12px] font-semibold text-white hover:bg-[#2f5f8f] cursor-pointer disabled:opacity-45"
              >
                <MessageSquareText size={13} /> Blind SMS
              </button>
              <button
                type="button"
                disabled={!lead.has_phone}
                onClick={() => { setMsgModal({ lead, channel: 'whatsapp' }); setMsgText('') }}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 text-[12px] font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 cursor-pointer disabled:opacity-45"
              >
                <MessageCircle size={13} /> WhatsApp
              </button>
            </div>

            {/* Progress / Agent Notes */}
            {editingId === lead.id ? (
              <div className="space-y-2 border-t border-[#edf3f7] dark:border-[#21282e] pt-3">
                <div className="flex gap-2">
                  <select value={statusDraft} onChange={e => setStatusDraft(e.target.value)} className="h-9 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-2.5 text-[12.5px] text-[#1d2932] dark:text-[#f1f3f5]">
                    {STATUSES.filter(s => s !== 'In Vault').map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input value={notesDraft} onChange={e => setNotesDraft(e.target.value)} placeholder="Update follow-up outcome…" className="h-9 min-w-0 flex-1 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[12.5px] text-[#1d2932] dark:text-[#f1f3f5]" />
                </div>
                <div className="flex justify-end gap-1.5">
                  <button type="button" onClick={() => setEditingId(null)} className="h-8 rounded-lg border border-[#dce7ee] dark:border-[#273037] bg-transparent px-3 text-[12px] text-[#6B7280] cursor-pointer">Cancel</button>
                  <button type="button" disabled={busyId === `save-${lead.id}`} onClick={() => void saveProgress(lead.id)} className="inline-flex h-8 items-center gap-1 rounded-lg border-0 bg-[#2f5f8f] px-3 text-[12px] font-semibold text-white cursor-pointer">
                    <Save size={12} /> Save
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 border-t border-[#edf3f7] dark:border-[#21282e] pt-2.5 text-[12px] text-[#6B7280]">
                <span className="truncate">
                  {lead.agent_notes ? `Notes: ${lead.agent_notes}` : lead.last_contacted_at ? `Last contacted ${fmtTime(lead.last_contacted_at)}` : 'No follow-up notes yet'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(lead.id)
                    setStatusDraft(lead.status)
                    setNotesDraft(lead.agent_notes || '')
                  }}
                  className="shrink-0 inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[12px] font-semibold text-[#096ca3] dark:text-[#4ab1ed] cursor-pointer hover:underline"
                >
                  <Clock size={12} /> Update Progress
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Blind SMS / Blind WhatsApp Drawer Modal */}
      {msgModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="flex max-h-[82vh] w-full max-w-lg flex-col rounded-2xl border border-[#35aded]/40 bg-white dark:bg-[#1d2d3b] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#dce7ee] dark:border-[#21282e] bg-[#2f5f8f] px-4 py-3 text-white">
              <div>
                <div className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#c9e9fb]">
                  <Lock size={10} /> {msgModal.channel === 'sms' ? 'Blind Masked SMS' : 'Blind WhatsApp (number hidden)'}
                </div>
                <div className="text-[15.5px] font-semibold">{msgModal.lead.client_name} · {msgModal.lead.phone_display}</div>
              </div>
              <button type="button" onClick={() => setMsgModal(null)} className="flex size-8 items-center justify-center rounded-full border-0 bg-white/10 text-white cursor-pointer">
                <X size={15} />
              </button>
            </div>

            <div className="min-h-[220px] flex-1 overflow-y-auto bg-[#eef3f7] dark:bg-[#111b23] p-4 space-y-2">
              {histQ.isLoading && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-[#6B7280]" /></div>}
              {!histQ.isLoading && ((msgModal.channel === 'sms' ? histQ.data?.sms : histQ.data?.whatsapp) ?? []).length === 0 && (
                <div className="py-10 text-center text-[13px] text-[#6B7280]">
                  No masked {msgModal.channel === 'sms' ? 'SMS' : 'WhatsApp'} messages with {msgModal.lead.vault_ref} yet. Send the first message below.
                </div>
              )}
              {((msgModal.channel === 'sms' ? histQ.data?.sms : histQ.data?.whatsapp) ?? []).map((m: any) => {
                const mine = m.direction === 'out'
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-[13.5px] whitespace-pre-wrap ${
                      mine
                        ? msgModal.channel === 'whatsapp'
                          ? 'rounded-tr-sm bg-[#dcfce9] text-[#122535]'
                          : 'rounded-tr-sm bg-[#2f5f8f] text-white'
                        : 'rounded-tl-sm border border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] text-[#1d2932] dark:text-[#f1f3f5]'
                    }`}>
                      {m.body}
                      <div className={`mt-1 text-right text-[10px] ${mine && msgModal.channel === 'sms' ? 'text-white/60' : 'text-[#6B7280]'}`}>
                        {fmtTime(m.created_at || m.at)} {mine && m.status ? `· ${m.status}` : ''}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            <form onSubmit={e => void sendBlindMessage(e)} className="flex items-end gap-2 border-t border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] p-3">
              <textarea
                rows={2}
                maxLength={1000}
                value={msgText}
                onChange={e => setMsgText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void sendBlindMessage(e)
                  }
                }}
                placeholder={`Write blind ${msgModal.channel === 'sms' ? 'SMS' : 'WhatsApp'} message to ${msgModal.lead.vault_ref}…`}
                className="min-h-[44px] max-h-[110px] flex-1 resize-none rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 py-2 text-[13.5px] text-[#1d2932] dark:text-[#f1f3f5] outline-none"
              />
              <button type="submit" disabled={busyId === 'send-msg' || !msgText.trim()} className="inline-flex h-11 items-center gap-1.5 rounded-xl border-0 bg-[#166534] px-4 text-[13px] font-semibold text-white cursor-pointer disabled:opacity-45">
                {busyId === 'send-msg' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Send
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
