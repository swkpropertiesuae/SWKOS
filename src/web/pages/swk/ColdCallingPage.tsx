import React, { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  MessageCircle,
  PhoneCall,
  PhoneOutgoing,
  Plus,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react'
import { COLD_CALL_STATUSES } from '@shared/entities/crm'
import { del, get, post, put } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { MetricTile, PageHeader, StatusPill } from '../../components/os/UiKit'

/**
 * Cold Calling Sheet + Dedicated Follow-Ups Queue (100% BETTERWAYOS parity for SWK Properties Dubai).
 * Rows live in the `cold_calls` entity so full tables, exports, RBAC, and audit trails continue working.
 */
type Row = {
  id: number
  phone: string
  contact_name?: string
  list_name?: string
  department_division?: string
  status: string
  remarks?: string
  follow_up_date?: string | null
  follow_up_time?: string | null
  follow_up_notes?: string | null
  attempts?: number
  lead_id?: number | null
  _labels?: Record<string, string>
}

type LeadRow = {
  id: number
  lead_no?: string
  company?: string
  contact_name?: string
  phone?: string
  status?: string
  next_follow_up?: string
  remarks?: string
  source?: string
  department_division?: string
}

const DEPTS = ['Sales of Off-Plan Projects', 'Secondary Projects', 'Leasing'] as const
const CLOSED = new Set(['Interested - Lead Generated', 'Not Interested / DNC', 'Cancelled'])
const todayDubai = () => new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10)

const inputCls =
  'h-9 w-full rounded-[10px] border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-2.5 text-[12px] font-medium text-[var(--bw-ink)] outline-none placeholder:text-[var(--bw-muted)] focus:border-[var(--bw-primary)]'

/** "0501234567, Ahmed" or "Ahmed 0501234567" per line. Exported for tests & imports. */
export function parseCallLines(text: string): { phone: string; contact_name: string }[] {
  const out: { phone: string; contact_name: string }[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/\+?\d[\d\s-]{6,}\d/)
    if (!m) continue
    const phone = m[0].replace(/[\s-]/g, '')
    const contact_name = line.replace(m[0], '').replace(/[,;\t|]+/g, ' ').trim()
    out.push({ phone, contact_name })
  }
  return out
}

function statusTone(status: string): 'ongoing' | 'followup' | 'alert' | 'slate' {
  if (status === 'Interested - Lead Generated') return 'ongoing'
  if (status === 'Follow-Up Required' || status === 'Callback Later' || status === 'No Answer') return 'followup'
  if (status === 'Not Interested / DNC' || status === 'Cancelled') return 'alert'
  return 'slate'
}

function rowHighlightClass(row: Row, today: string): string {
  if (row.status === 'Interested - Lead Generated') return 'bw-row-ongoing'
  if (row.status === 'Not Interested / DNC' || row.status === 'Cancelled') return 'bw-row-alert-red'
  if (row.follow_up_date && row.follow_up_date < today) return 'bw-row-alert-red'
  if (row.status === 'Follow-Up Required' || row.status === 'Callback Later' || row.follow_up_date) return 'bw-row-followup'
  return ''
}

function waLink(phone: string, contactName?: string): string {
  const digits = phone.replace(/\D/g, '')
  const msg = `Hello ${contactName || ''}, this is SWK Properties L.L.C. (Dubai · RERA ORN 51517). We specialise in Dubai Off-Plan launches, Secondary villas/apartments, and Leasing. Would you like our latest available options?`
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
}

export default function ColdCallingPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [sp, setSp] = useSearchParams()
  const view: 'sheet' | 'followups' = sp.get('tab') === 'followups' ? 'followups' : 'sheet'

  const setView = (next: 'sheet' | 'followups') => {
    const params = new URLSearchParams(sp)
    if (next === 'followups') params.set('tab', 'followups')
    else params.delete('tab')
    setSp(params, { replace: true })
  }

  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [remarkDrafts, setRemarkDrafts] = useState<Record<number, string>>({})

  // Quick add single row
  const [newPhone, setNewPhone] = useState('+971 5')
  const [newName, setNewName] = useState('')
  const [newList, setNewList] = useState('Dubai Outbound')
  const [newDept, setNewDept] = useState<string>(DEPTS[0])
  const [newRemarks, setNewRemarks] = useState('')
  const [newStatus, setNewStatus] = useState<string>(view === 'followups' ? 'Follow-Up Required' : 'New')
  const [newFuDate, setNewFuDate] = useState('')
  const [newFuTime, setNewFuTime] = useState('11:00')
  const [newFuNotes, setNewFuNotes] = useState('')

  // Bulk Paste Modal
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkListName, setBulkListName] = useState('Dubai Owners Cold Batch')
  const [bulkDept, setBulkDept] = useState<string>(DEPTS[0])
  const [bulkText, setBulkText] = useState('')

  // Schedule Follow-Up Modal
  const [schedulingRow, setSchedulingRow] = useState<Row | null>(null)
  const [schedDate, setSchedDate] = useState('')
  const [schedTime, setSchedTime] = useState('11:00')
  const [schedNotes, setSchedNotes] = useState('')

  // Convert Cold Call -> Permanent Ref # Lead Modal
  const [convertingRow, setConvertingRow] = useState<Row | null>(null)
  const [convName, setConvName] = useState('')
  const [convEmail, setConvEmail] = useState('')
  const [convDept, setConvDept] = useState<string>(DEPTS[0])
  const [convCommunity, setConvCommunity] = useState('Dubai Hills Estate')
  const [convPrice, setConvPrice] = useState('2500000')
  const [convNotes, setConvNotes] = useState('')
  const [lastCreatedLead, setLastCreatedLead] = useState<{
    id: number
    ref: string
    name: string
    phone: string
    dept: string
  } | null>(null)

  const callsQ = useQuery({
    queryKey: ['cold-calls'],
    queryFn: () => get<{ rows: Row[]; total: number }>('/api/e/cold_calls', { pageSize: 250, sort: 'id', dir: 'desc' }),
  })
  const leadsQ = useQuery({
    queryKey: ['lead-followups'],
    queryFn: () =>
      get<{ rows: LeadRow[] }>('/api/e/leads', {
        pageSize: 200,
        filters: JSON.stringify([{ field: 'next_follow_up', op: 'notnull' }]),
        sort: 'next_follow_up',
        dir: 'asc',
      }),
    enabled: view === 'followups',
  })

  const rows = callsQ.data?.rows ?? []
  const today = todayDubai()

  const summary = useMemo(() => {
    const followRows = rows.filter(
      (r) =>
        !CLOSED.has(r.status) &&
        (Boolean(r.follow_up_date) || r.status === 'Follow-Up Required' || r.status === 'Callback Later'),
    )
    return {
      total: rows.length,
      fresh: rows.filter((r) => r.status === 'New').length,
      leadGeneratedCount: rows.filter((r) => r.status === 'Interested - Lead Generated' || Boolean(r.lead_id)).length,
      followUpCount: followRows.length,
      dueTodayCount: followRows.filter((r) => r.follow_up_date === today).length,
      overdueCount: followRows.filter((r) => Boolean(r.follow_up_date && r.follow_up_date < today)).length,
      dncCount: rows.filter((r) => r.status === 'Not Interested / DNC' || r.status === 'Cancelled').length,
    }
  }, [rows, today])

  const filteredRows = useMemo(() => {
    const base =
      view === 'followups'
        ? rows.filter(
            (r) =>
              !CLOSED.has(r.status) &&
              (Boolean(r.follow_up_date) || r.status === 'Follow-Up Required' || r.status === 'Callback Later'),
          )
        : rows
    const q = search.trim().toLowerCase()
    return base.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false
      if (q) {
        const hay = [r.phone, r.contact_name, r.remarks, r.list_name, r.department_division, r.follow_up_notes, r._labels?.lead_id]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [rows, view, search, statusFilter])

  const overdueFollowUps = useMemo(
    () => filteredRows.filter((r) => Boolean(r.follow_up_date && r.follow_up_date < today)),
    [filteredRows, today],
  )
  const todayFollowUps = useMemo(
    () => filteredRows.filter((r) => r.follow_up_date === today),
    [filteredRows, today],
  )
  const upcomingFollowUps = useMemo(
    () => filteredRows.filter((r) => !r.follow_up_date || r.follow_up_date > today),
    [filteredRows, today],
  )
  const crmLeadFollowUps = useMemo(
    () => (leadsQ.data?.rows ?? []).filter((l) => !['Converted', 'Unqualified', 'Lost', 'Cancelled'].includes(String(l.status || ''))),
    [leadsQ.data],
  )

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['cold-calls'] })
    void qc.invalidateQueries({ queryKey: ['lead-followups'] })
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const patchRow = async (id: number, patch: Record<string, unknown>, okMsg?: string) => {
    setBusy(true)
    try {
      await put(`/api/e/cold_calls/${id}`, patch)
      if (okMsg) toast.ok(okMsg)
      refresh()
      return true
    } catch (err: any) {
      toast.error(err?.message || 'Could not update row')
      return false
    } finally {
      setBusy(false)
    }
  }

  const addSingle = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newPhone.trim() || newPhone.replace(/\D/g, '').length < 7) {
      toast.error('Enter a valid phone number')
      return
    }
    setBusy(true)
    try {
      await post('/api/e/cold_calls', {
        phone: newPhone.trim(),
        contact_name: newName.trim() || undefined,
        list_name: newList.trim() || undefined,
        department_division: newDept,
        status: newStatus,
        remarks: newRemarks.trim() || undefined,
        follow_up_date: newFuDate || (view === 'followups' ? today : undefined),
        follow_up_time: newFuTime || undefined,
        follow_up_notes: newFuNotes.trim() || undefined,
      })
      toast.ok('Cold calling number & remarks added!')
      setNewPhone('+971 5')
      setNewName('')
      setNewRemarks('')
      setNewFuNotes('')
      refresh()
    } catch (err: any) {
      toast.error(err?.message || 'Could not add number')
    } finally {
      setBusy(false)
    }
  }

  const runBulkAdd = async () => {
    const parsed = parseCallLines(bulkText)
    if (!parsed.length) return toast.error('Paste at least one phone number (one per line)')
    setBusy(true)
    let ok = 0
    for (const p of parsed) {
      try {
        await post('/api/e/cold_calls', {
          phone: p.phone,
          contact_name: p.contact_name || undefined,
          list_name: bulkListName.trim() || undefined,
          department_division: bulkDept,
          status: 'New',
        })
        ok++
      } catch {
        /* continue importing valid numbers */
      }
    }
    setBusy(false)
    setBulkText('')
    setBulkOpen(false)
    toast.ok(`Imported ${ok} of ${parsed.length} numbers into Cold Calling Sheet!`)
    refresh()
  }

  const removeRow = async (row: Row) => {
    if (!window.confirm(`Delete cold-calling row ${row.phone}?`)) return
    setBusy(true)
    try {
      await del(`/api/e/cold_calls/${row.id}`)
      toast.ok('Removed cold-calling entry')
      refresh()
    } catch (err: any) {
      toast.error(err?.message || 'Could not delete')
    } finally {
      setBusy(false)
    }
  }

  const openScheduleModal = (row: Row) => {
    setSchedulingRow(row)
    setSchedDate(row.follow_up_date || today)
    setSchedTime(row.follow_up_time || '11:00')
    setSchedNotes(row.follow_up_notes || row.remarks || '')
  }

  const saveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!schedulingRow) return
    const ok = await patchRow(
      schedulingRow.id,
      {
        status: 'Follow-Up Required',
        follow_up_date: schedDate || today,
        follow_up_time: schedTime || undefined,
        follow_up_notes: schedNotes.trim() || undefined,
      },
      `Scheduled in Follow-Ups Queue (${schedDate || today})`,
    )
    if (ok) setSchedulingRow(null)
  }

  const openConvertModal = (row: Row) => {
    setConvertingRow(row)
    setConvName(row.contact_name || '')
    setConvEmail('')
    setConvDept(row.department_division || DEPTS[0])
    setConvCommunity('Dubai Hills Estate')
    setConvPrice('2500000')
    setConvNotes(row.remarks || row.follow_up_notes || '')
  }

  const runConvertToLead = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!convertingRow) return
    setBusy(true)
    try {
      const lead = await post<{ id: number; lead_no?: string }>('/api/e/leads', {
        company: convName.trim() || convertingRow.contact_name || convertingRow.phone,
        contact_name: convName.trim() || convertingRow.contact_name || undefined,
        phone: convertingRow.phone,
        email: convEmail.trim() || undefined,
        source: 'Cold call',
        department_division: convDept,
        destination: convCommunity.trim() || undefined,
        est_value: Number(convPrice || 0),
        remarks: convNotes.trim() || undefined,
        next_follow_up: convertingRow.follow_up_date || undefined,
        notes: convertingRow.list_name ? `From cold calling list: ${convertingRow.list_name}` : undefined,
        status: 'In Process',
      })
      await put(`/api/e/cold_calls/${convertingRow.id}`, {
        status: 'Interested - Lead Generated',
        lead_id: lead.id,
      })
      const refCode = lead.lead_no || `L-${lead.id}`
      setLastCreatedLead({
        id: lead.id,
        ref: refCode,
        name: convName.trim() || convertingRow.contact_name || convertingRow.phone,
        phone: convertingRow.phone,
        dept: convDept,
      })
      toast.ok(`Lead Generated! Permanent Ref # ${refCode} created!`)
      setConvertingRow(null)
      refresh()
    } catch (err: any) {
      toast.error(err?.message || 'Lead generation failed')
    } finally {
      setBusy(false)
    }
  }

  const renderCallRow = (row: Row) => {
    const draftRemark = remarkDrafts[row.id] ?? (row.remarks || '')
    const remarkDirty = remarkDrafts[row.id] !== undefined && remarkDrafts[row.id] !== (row.remarks || '')
    const isOverdue = Boolean(row.follow_up_date && row.follow_up_date < today && !CLOSED.has(row.status))
    const leadRefLabel = row._labels?.lead_id || (row.lead_id ? `Lead #${row.lead_id}` : '')

    return (
      <tr key={row.id} className={`transition ${rowHighlightClass(row, today)}`}>
        {/* Dedicated Phone Number & Contact Column */}
        <td className="px-3.5 py-3 align-top whitespace-nowrap">
          <a href={`tel:${row.phone.replace(/\s+/g, '')}`} className="font-mono text-[13px] font-extrabold text-[var(--bw-ink)] no-underline hover:underline">
            {row.phone}
          </a>
          <div className="text-[11.5px] font-semibold text-[var(--bw-ink)] mt-0.5">{row.contact_name || 'Prospect'}</div>
          <div className="text-[10.5px] text-[var(--bw-muted)]">
            {row.list_name || row.department_division || 'Dubai Outbound'} · {row.attempts || 0} dial{(row.attempts || 0) === 1 ? '' : 's'}
          </div>
          {row.lead_id && (
            <Link
              to={`/crm?ref=${encodeURIComponent(leadRefLabel)}`}
              className="mt-1 inline-flex items-center gap-1 rounded-full bw-pill-ongoing px-2 py-0.5 font-mono text-[10px] font-bold no-underline"
            >
              Ref: {leadRefLabel}
            </Link>
          )}
        </td>

        {/* Dedicated Particular Remarks Column (Inline Editable) */}
        <td className="px-3.5 py-3 align-top min-w-[260px] max-w-[380px]">
          <div className="flex items-start gap-1.5">
            <textarea
              rows={2}
              value={draftRemark}
              onChange={(e) => setRemarkDrafts((m) => ({ ...m, [row.id]: e.target.value }))}
              placeholder="Enter call remarks, budget, community preference, unit type, objections…"
              aria-label={`Remarks for ${row.phone}`}
              className="w-full rounded-[10px] border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-2.5 py-1.5 text-[11.5px] text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)] resize-y"
            />
            {remarkDirty && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void patchRow(row.id, { remarks: draftRemark }, 'Remarks saved').then((ok) => {
                    if (ok) {
                      setRemarkDrafts((m) => {
                        const copy = { ...m }
                        delete copy[row.id]
                        return copy
                      })
                    }
                  })
                }}
                className="shrink-0 rounded-[8px] bg-[#144272] text-white px-2.5 py-1.5 text-[11px] font-bold border-0 cursor-pointer"
              >
                Save
              </button>
            )}
          </div>
          {row.follow_up_notes && (
            <div className="mt-1 text-[10.5px] text-[var(--bw-muted)]">
              <b>Follow-Up Note:</b> {row.follow_up_notes}
            </div>
          )}
        </td>

        {/* Status & Follow-Up Schedule */}
        <td className="px-3.5 py-3 align-top min-w-[205px] space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill
              label={row.status}
              tone={statusTone(row.status)}
              shine={
                row.status === 'Interested - Lead Generated' ||
                row.status === 'Not Interested / DNC' ||
                row.status === 'Cancelled'
              }
            />
            {isOverdue && <StatusPill label="OVERDUE" tone="alert" shine />}
          </div>
          <select
            value={row.status}
            disabled={busy}
            aria-label={`Outcome for ${row.phone}`}
            onChange={(e) =>
              void patchRow(
                row.id,
                { status: e.target.value, attempts: (row.attempts || 0) + 1, last_called_at: new Date().toISOString() },
                `Status → ${e.target.value}`,
              )
            }
            className="h-8 w-full rounded-[9px] border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-2 text-[11px] font-semibold text-[var(--bw-ink)]"
          >
            {COLD_CALL_STATUSES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
          {row.follow_up_date && (
            <div className="inline-flex items-center gap-1 rounded-full bg-[var(--bw-soft)] px-2 py-0.5 text-[10.5px] font-mono font-bold text-[var(--bw-ink)]">
              <CalendarClock size={11} /> {row.follow_up_date} {row.follow_up_time || ''}
            </div>
          )}
        </td>

        {/* Actions */}
        <td className="px-3.5 py-3 align-top text-right whitespace-nowrap">
          <div className="flex flex-wrap justify-end gap-1.5">
            <a
              href={`tel:${row.phone.replace(/\s+/g, '')}`}
              onClick={() =>
                void patchRow(row.id, { attempts: (row.attempts || 0) + 1, last_called_at: new Date().toISOString() })
              }
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-2.5 py-1 text-[11px] font-bold text-[var(--bw-ink)] hover:border-[var(--bw-primary)] no-underline"
              title="Call & increment dial counter"
            >
              <PhoneCall size={11} /> Call
            </a>
            <a
              href={waLink(row.phone, row.contact_name)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-[#059669]/35 bg-[#ecfdf5] px-2.5 py-1 text-[11px] font-bold text-[#047857] no-underline hover:bg-[#059669] hover:text-white transition"
            >
              <MessageCircle size={11} /> WA
            </a>
            <button
              type="button"
              onClick={() => openScheduleModal(row)}
              className="inline-flex items-center gap-1 rounded-full border border-[#5e9ed2]/60 bg-[#eef5fc] px-2.5 py-1 text-[11px] font-bold text-[#144272] hover:bg-[#144272] hover:text-white cursor-pointer"
            >
              <CalendarClock size={11} /> Follow-Up
            </button>
            {!row.lead_id ? (
              <button
                type="button"
                onClick={() => openConvertModal(row)}
                className="inline-flex items-center gap-1 rounded-full border-0 bg-[#047857] hover:bg-[#065f46] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer shadow-sm"
              >
                <UserPlus size={11} /> Generate Lead (Ref #)
              </button>
            ) : (
              <Link
                to={`/e/jobs?new=1&lead_id=${row.lead_id}`}
                className="inline-flex items-center gap-1 rounded-full bg-[#061428] px-2.5 py-1 text-[11px] font-bold text-[#b8d8f4] no-underline hover:bg-[#144272]"
              >
                Open Deal File <ArrowRight size={11} />
              </Link>
            )}
            <button
              type="button"
              onClick={() => void removeRow(row)}
              aria-label="Delete row"
              className="inline-flex items-center justify-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] p-1.5 text-[var(--bw-danger)] hover:bg-[var(--bw-danger-tint)] cursor-pointer"
            >
              <Trash2 size={11} />
            </button>
          </div>
        </td>
      </tr>
    )
  }

  return (
    <div className="space-y-5 pb-10">
      <PageHeader
        eyebrow={
          view === 'followups'
            ? 'Cold Calling · Dedicated Follow-Up Queue'
            : 'Workflow Step 01 · Cold Calling Numbers, Remarks & Lead Generation'
        }
        title="Cold Calling"
        accent={view === 'followups' ? 'Follow-Up Queue' : 'Sheet & Remarks'}
        subtitle={
          view === 'followups'
            ? 'Dedicated Follow-Up page for every overdue callback, today priority call, and scheduled Dubai property prospect — convert straight to a Permanent Ref # Lead when ready.'
            : 'Add owner & buyer phone numbers with particular remarks in dedicated columns, push callbacks to Follow-Ups, or convert interested prospects straight into Permanent Ref # Leads.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {view === 'sheet' ? (
              <button
                type="button"
                onClick={() => setView('followups')}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#5e9ed2]/60 bg-[#eef5fc] px-3.5 py-2 text-xs font-bold text-[#144272] hover:bg-[#144272] hover:text-white transition cursor-pointer"
              >
                <CalendarClock size={14} /> Open Follow-Up Queue ({summary.followUpCount})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setView('sheet')}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3.5 py-2 text-xs font-bold text-[var(--bw-ink)] hover:border-[var(--bw-primary)] transition cursor-pointer"
              >
                <PhoneOutgoing size={14} /> Back to Cold Calling Sheet
              </button>
            )}
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="bw-btn bw-btn-outline text-xs min-h-[34px] cursor-pointer"
            >
              <Upload size={13} /> Bulk Paste Numbers
            </button>
            <Link to="/crm" className="bw-btn bw-btn-primary text-xs min-h-[34px] no-underline">
              CRM Leads (Permanent Ref #) <ArrowRight size={13} />
            </Link>
          </div>
        }
      />

      {/* Shining Green Success Banner when Lead with Permanent Ref # is generated */}
      {lastCreatedLead && (
        <div className="bw-shine-green p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 size={22} className="shrink-0 mt-0.5 text-[#bbf7d0]" />
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#d1fae5]">
                Lead Generated · Permanent Reference Number Created
              </div>
              <div className="text-[16px] font-extrabold text-white">
                {lastCreatedLead.name} — <span className="font-mono underline">{lastCreatedLead.ref}</span>
              </div>
              <div className="text-[12px] text-[#ecfdf5]/90">
                Department: {lastCreatedLead.dept} · Carry this exact Permanent Ref # across CRM → Viewings → 12-Stage Deals Board.
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/crm?ref=${encodeURIComponent(lastCreatedLead.ref)}`}
              className="rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#061428] no-underline hover:bg-[#ecfdf5]"
            >
              Open in CRM (Same Ref #) →
            </Link>
            <Link
              to={`/e/jobs?new=1&lead_id=${lastCreatedLead.id}`}
              className="rounded-full border border-white/40 bg-white/15 px-3.5 py-1.5 text-xs font-bold text-white no-underline hover:bg-white/25"
            >
              Open Deal File →
            </Link>
            <button
              type="button"
              onClick={() => setLastCreatedLead(null)}
              className="grid size-7 place-items-center rounded-full bg-white/15 border-0 text-white cursor-pointer"
              aria-label="Dismiss banner"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* 5 Corporate KPI Metric Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <MetricTile label="Total Cold Numbers" value={summary.total} hint={`${summary.fresh} untouched · ${summary.dncCount} DNC`} tone="navy" />
        <MetricTile label="Leads Generated" value={summary.leadGeneratedCount} hint="Assigned permanent SWK Ref #" tone="emerald" />
        <MetricTile label="Follow-Up Queue" value={summary.followUpCount} hint="Callbacks scheduled" tone="gold" />
        <MetricTile label="Due Today" value={summary.dueTodayCount} hint={today} tone="gold" />
        <MetricTile label="Overdue Alerts" value={summary.overdueCount} hint="Highlighted red for immediate call" tone="red" />
      </div>

      {/* Add Single Phone Number + Particular Remarks Bar */}
      <form onSubmit={addSingle} className="bw-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-[var(--bw-primary-ink)] flex items-center gap-1.5">
            <Plus size={14} />{' '}
            {view === 'followups' ? 'Add Direct Follow-Up Number & Remarks' : 'Add Cold Calling Number & Particular Remarks'}
          </div>
          <Link to="/e/cold_calls" className="text-[11px] font-bold text-[var(--bw-primary-ink)] no-underline hover:underline">
            Full table &amp; CSV export →
          </Link>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12 items-end">
          <label className="lg:col-span-2 space-y-1">
            <span className="block text-[10.5px] font-bold text-[var(--bw-muted)]">Phone Number *</span>
            <input
              required
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="+971 50 123 4567"
              className={`${inputCls} font-mono`}
            />
          </label>
          <label className="lg:col-span-2 space-y-1">
            <span className="block text-[10.5px] font-bold text-[var(--bw-muted)]">Contact Name</span>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Owner / Buyer Name"
              className={inputCls}
            />
          </label>
          <label className="lg:col-span-3 space-y-1">
            <span className="block text-[10.5px] font-bold text-[var(--bw-muted)]">Particular Remarks</span>
            <input
              value={newRemarks}
              onChange={(e) => setNewRemarks(e.target.value)}
              placeholder="Community, budget, seller price, callback preference…"
              className={inputCls}
            />
          </label>
          <label className="lg:col-span-2 space-y-1">
            <span className="block text-[10.5px] font-bold text-[var(--bw-muted)]">Status</span>
            <select value={newStatus} onChange={(e) => setNewStatus(e.target.value)} className={inputCls}>
              {COLD_CALL_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="lg:col-span-2 space-y-1">
            <span className="block text-[10.5px] font-bold text-[var(--bw-muted)]">Follow-Up Date</span>
            <input type="date" value={newFuDate} onChange={(e) => setNewFuDate(e.target.value)} className={inputCls} />
          </label>
          <div className="lg:col-span-1">
            <button
              type="submit"
              disabled={busy}
              className="h-9 w-full rounded-[10px] border-0 bg-[#144272] hover:bg-[#0b2a4d] text-[12px] font-bold text-white cursor-pointer"
            >
              Add
            </button>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-4">
          <input
            value={newList}
            onChange={(e) => setNewList(e.target.value)}
            placeholder="List / Source (e.g. JVC Owners)"
            className={inputCls}
          />
          <select value={newDept} onChange={(e) => setNewDept(e.target.value)} className={inputCls}>
            {DEPTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <input
            value={newFuNotes}
            onChange={(e) => setNewFuNotes(e.target.value)}
            placeholder="Follow-up note (e.g. Call back after 4 PM with Emaar launch)"
            className={inputCls}
          />
          <input type="time" value={newFuTime} onChange={(e) => setNewFuTime(e.target.value)} className={inputCls} />
        </div>
      </form>

      {/* Search & Pill Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-[440px]">
          <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search phone number, name, list, remarks, Ref #…"
            className={`${inputCls} ps-9`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', ...COLD_CALL_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#144272] text-white border-[#144272]'
                  : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line-strong)] hover:border-[var(--bw-primary)]'
              }`}
            >
              {st === 'ALL' ? `All (${filteredRows.length})` : st}
            </button>
          ))}
        </div>
      </div>

      {/* VIEW A: DEDICATED FOLLOW-UP QUEUE (Overdue RED · Today AMBER · Upcoming GREEN + CRM Leads Follow-Ups) */}
      {view === 'followups' ? (
        <div className="space-y-5">
          {[
            {
              key: 'overdue',
              title: 'Overdue Follow-Ups — Immediate Callback Alert',
              rows: overdueFollowUps,
              headerCls: 'bw-shine-red px-4 py-3 flex items-center justify-between',
              badge: `${overdueFollowUps.length} overdue`,
              icon: AlertTriangle,
            },
            {
              key: 'today',
              title: `Due Today (${today}) — Priority Follow-Ups`,
              rows: todayFollowUps,
              headerCls: 'bw-shine-gold px-4 py-3 flex items-center justify-between',
              badge: `${todayFollowUps.length} today`,
              icon: CalendarClock,
            },
            {
              key: 'upcoming',
              title: 'Upcoming & Open Follow-Up Queue',
              rows: upcomingFollowUps,
              headerCls: 'bw-shine-green px-4 py-3 flex items-center justify-between',
              badge: `${upcomingFollowUps.length} scheduled`,
              icon: ClipboardList,
            },
          ].map((sec) => {
            const Icon = sec.icon
            return (
              <div key={sec.key} className="rounded-[20px] border border-[var(--bw-line)] bg-[var(--bw-card)] overflow-hidden shadow-sm">
                <div className={`${sec.headerCls} !rounded-none`}>
                  <div className="flex items-center gap-2 text-[13px] font-extrabold">
                    <Icon size={16} />
                    <span>{sec.title}</span>
                  </div>
                  <span className="rounded-full bg-black/20 px-2.5 py-0.5 font-mono text-[11px] font-bold">
                    {sec.badge}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead className="border-b border-[var(--bw-line)] bg-[var(--bw-soft)]/45 text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--bw-muted)]">
                      <tr>
                        <th className="px-3.5 py-2.5">Phone Number &amp; Contact</th>
                        <th className="px-3.5 py-2.5">Particular Remarks (Editable)</th>
                        <th className="px-3.5 py-2.5">Status &amp; Follow-Up</th>
                        <th className="px-3.5 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--bw-line)]">
                      {sec.rows.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-6 text-center text-[12px] text-[var(--bw-muted)]">
                            No follow-ups in this bucket.
                          </td>
                        </tr>
                      ) : (
                        sec.rows.map(renderCallRow)
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}

          {/* CRM Leads with Scheduled Next Follow-Up */}
          <div className="bw-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 font-display text-sm font-extrabold text-[var(--bw-ink)]">
                CRM Permanent Ref # Leads to Follow Up ({crmLeadFollowUps.length})
              </h2>
              <Link to="/crm" className="text-xs font-bold text-[var(--bw-primary-ink)] no-underline hover:underline">
                Open CRM Hub →
              </Link>
            </div>
            {crmLeadFollowUps.length === 0 ? (
              <p className="m-0 text-xs text-[var(--bw-muted)]">No CRM lead follow-ups scheduled yet.</p>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {crmLeadFollowUps.map((l) => {
                  const isLate = Boolean(l.next_follow_up && l.next_follow_up < today)
                  return (
                    <Link
                      key={l.id}
                      to={`/e/leads/${l.id}`}
                      className={`p-3.5 rounded-2xl border no-underline transition flex items-start justify-between gap-2 ${
                        isLate ? 'bw-row-alert-red border-red-400/60' : 'bw-row-followup border-amber-400/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-full bg-[#061428] text-[#b8d8f4] px-2 py-0.5 font-mono text-[10px] font-bold">
                            {l.lead_no || `L-${l.id}`}
                          </span>
                          <span className="text-xs font-extrabold text-[var(--bw-ink)] truncate">
                            {l.company || l.contact_name}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--bw-muted)] truncate mt-1">
                          {[l.department_division, l.source, l.status].filter(Boolean).join(' · ')}
                        </div>
                        {l.remarks && <div className="text-[11px] text-[var(--bw-ink)] truncate mt-0.5">{l.remarks}</div>}
                      </div>
                      <StatusPill label={isLate ? `OVERDUE ${l.next_follow_up}` : String(l.next_follow_up || '')} tone={isLate ? 'alert' : 'followup'} shine={isLate} />
                    </Link>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* VIEW B: MAIN COLD CALLING SHEET */
        <div className="rounded-[20px] border border-[var(--bw-line)] bg-[var(--bw-card)] overflow-hidden shadow-sm">
          <div className="border-b border-[var(--bw-line)] bg-[var(--bw-soft)]/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[12.5px] font-extrabold text-[var(--bw-ink)]">
              Cold Calling Master Sheet — Phone Number &amp; Particular Remarks Columns ({filteredRows.length})
            </div>
            <button
              type="button"
              onClick={() => setView('followups')}
              className="text-[11.5px] font-bold text-[var(--bw-primary-ink)] bg-transparent border-0 cursor-pointer hover:underline"
            >
              View Dedicated Follow-Up Queue ({summary.followUpCount}) →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="border-b border-[var(--bw-line)] bg-[var(--bw-soft)]/45 text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--bw-muted)]">
                <tr>
                  <th className="px-3.5 py-2.5">Phone Number &amp; Contact</th>
                  <th className="px-3.5 py-2.5">Particular Remarks (Editable)</th>
                  <th className="px-3.5 py-2.5">Status &amp; Follow-Up</th>
                  <th className="px-3.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-line)]">
                {callsQ.isLoading ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-xs text-[var(--bw-muted)]">
                      Loading cold calling sheet…
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-xs text-[var(--bw-muted)]">
                      No cold calling numbers yet. Add one above or click <b>Bulk Paste Numbers</b>.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(renderCallRow)
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bulk Paste Modal */}
      {bulkOpen && (
        <div className="fixed inset-0 z-[190] flex items-center justify-center bg-black/55 p-4" onClick={() => setBulkOpen(false)}>
          <div
            className="w-full max-w-[520px] max-h-[90dvh] overflow-y-auto rounded-[22px] border border-[var(--bw-line-strong)] bg-[var(--bw-card)] p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Bulk Import · Cold Calling Sheet
                </div>
                <h3 className="m-0 font-display text-[17px] font-bold text-[var(--bw-ink)]">
                  Paste Phone Numbers &amp; Names
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="grid size-8 place-items-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={bulkListName}
                onChange={(e) => setBulkListName(e.target.value)}
                placeholder="List name (e.g. Marina Owners)"
                className={inputCls}
              />
              <select value={bulkDept} onChange={(e) => setBulkDept(e.target.value)} className={inputCls}>
                {DEPTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <textarea
              rows={7}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'One contact per line, e.g.\n+971 50 123 4567, Ahmed Al Mansoori\n055 765 4321 Sara Villa Owner'}
              className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] p-3 font-mono text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs text-[var(--bw-muted)] font-mono-num">
                Detected: <b>{parseCallLines(bulkText).length}</b> valid phone numbers
              </span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setBulkOpen(false)} className="btn outline sm cursor-pointer">
                  Cancel
                </button>
                <button type="button" disabled={busy} onClick={() => void runBulkAdd()} className="bw-btn bw-btn-primary text-xs min-h-[34px] cursor-pointer">
                  {busy ? 'Importing…' : `Import ${parseCallLines(bulkText).length || ''} Numbers`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Follow-Up Modal */}
      {schedulingRow && (
        <div className="fixed inset-0 z-[190] flex items-center justify-center bg-black/55 p-4" onClick={() => setSchedulingRow(null)}>
          <form
            onSubmit={saveFollowUp}
            className="w-full max-w-[440px] max-h-[90dvh] overflow-y-auto rounded-[22px] border border-[#5e9ed2]/60 bg-[var(--bw-card)] p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#144272] dark:text-[#7fb8e8]">
                  Follow-Up Scheduler · {schedulingRow.phone}
                </div>
                <h3 className="m-0 font-display text-[17px] font-bold text-[var(--bw-ink)]">
                  Schedule Callback for {schedulingRow.contact_name || schedulingRow.phone}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSchedulingRow(null)}
                className="grid size-8 place-items-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Follow-Up Date *</span>
                <input required type="date" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} className={inputCls} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Time (Dubai GST)</span>
                <input type="time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} className={inputCls} />
              </label>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-bold">Callback Condition / Notes</span>
              <textarea
                rows={3}
                value={schedNotes}
                onChange={(e) => setSchedNotes(e.target.value)}
                placeholder="e.g. Share Emaar Creek Harbour brochure & confirm viewing slot…"
                className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] p-2.5 text-xs text-[var(--bw-ink)]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSchedulingRow(null)} className="btn outline sm cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="bw-btn bw-btn-gold text-xs min-h-[34px] cursor-pointer">
                Save to Follow-Up Queue
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Convert to Permanent Ref # Lead Modal */}
      {convertingRow && (
        <div className="fixed inset-0 z-[190] flex items-center justify-center bg-black/55 p-4" onClick={() => setConvertingRow(null)}>
          <form
            onSubmit={runConvertToLead}
            className="w-full max-w-[480px] max-h-[90dvh] overflow-y-auto rounded-[22px] border border-emerald-500/55 bg-[var(--bw-card)] p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#047857]">
                  Convert to Permanent Ref # Lead · {convertingRow.phone}
                </div>
                <h3 className="m-0 font-display text-[17px] font-bold text-[var(--bw-ink)]">
                  Generate CRM Lead &amp; Permanent Ref #
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConvertingRow(null)}
                className="grid size-8 place-items-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Client Full Name *</span>
                <input required value={convName} onChange={(e) => setConvName(e.target.value)} placeholder="Full name" className={inputCls} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Email</span>
                <input type="email" value={convEmail} onChange={(e) => setConvEmail(e.target.value)} placeholder="client@domain.ae" className={inputCls} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Department *</span>
                <select value={convDept} onChange={(e) => setConvDept(e.target.value)} className={inputCls}>
                  {DEPTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold">Target Community</span>
                <input value={convCommunity} onChange={(e) => setConvCommunity(e.target.value)} className={inputCls} />
              </label>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-bold">Estimated Budget / Property Value (AED)</span>
              <input type="number" value={convPrice} onChange={(e) => setConvPrice(e.target.value)} className={`${inputCls} font-mono-num`} />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-bold">Remarks &amp; Requirements</span>
              <textarea
                rows={3}
                value={convNotes}
                onChange={(e) => setConvNotes(e.target.value)}
                className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] p-2.5 text-xs text-[var(--bw-ink)]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConvertingRow(null)} className="btn outline sm cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="bw-btn bw-btn-primary text-xs min-h-[34px] cursor-pointer">
                {busy ? 'Generating…' : 'Generate Lead & Permanent Ref #'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
