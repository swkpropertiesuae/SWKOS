import { useState } from 'react'
import { useQuery,useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Trash2,ShieldCheck,CheckCircle2,XCircle,AlertTriangle,Plus,ExternalLink,History,Gavel } from 'lucide-react'
import { get,post } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { isOwnerSwkUser } from '@shared/swk-staff-access'
import { Badge,ErrorBox,Loading,Modal,PageHeader } from '../../ui/kit'
import { useToast } from '../../lib/toast'
import { CustomSelect } from '../../components/CustomSelect'

export default function RecycleBinPage() {
  const { me } = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const isOwner = isOwnerSwkUser(me)
  const [tab, setTab] = useState<'bin' | 'decisions' | 'admin_control'>('bin')
  const [ownerNote, setOwnerNote] = useState('')
  const [decidingItem, setDecidingItem] = useState<{ item: any; decision: 'approve' | 'reject' } | null>(null)
  const [newDecisionOpen, setNewDecisionOpen] = useState(false)
  const [decForm, setDecForm] = useState({ subject: '', category: 'Operational Policy / Budget Decision', reason: '', amount: '' })
  const [resetAdminOpen, setResetAdminOpen] = useState(false)
  const [resetAdminPw, setResetAdminPw] = useState('')

  const binQ = useQuery({
    queryKey: ['swk-recycle-bin'],
    queryFn: () => get<{ items: any[]; counts: { pending: number; approved: number; rejected: number } }>('/api/swk-ops/recycle-bin'),
  })

  const decQ = useQuery({
    queryKey: ['swk-admin-decisions'],
    queryFn: () => get<{ items: any[] }>('/api/swk-ops/admin-decisions'),
  })

  const ctrlQ = useQuery({
    queryKey: ['swk-owner-admin-control'],
    enabled: isOwner,
    queryFn: () => get<any>('/api/swk-ops/owner-admin-control'),
  })

  const reload = () => {
    void qc.invalidateQueries({ queryKey: ['swk-recycle-bin'] })
    void qc.invalidateQueries({ queryKey: ['swk-admin-decisions'] })
    if (isOwner) void qc.invalidateQueries({ queryKey: ['swk-owner-admin-control'] })
  }

  const runOwnerAdminAction = async (
    action: 'suspend' | 'activate' | 'force_signout' | 'reset_password' | 'unlock',
    label: string,
    extra?: { new_password?: string },
  ) => {
    try {
      await post('/api/swk-ops/owner-admin-control/action', {
        action,
        ...(extra ?? {}),
        notes: `Company Owner executed ${label} on System Admin account`,
      })
      toast.ok(`Owner Action Executed: ${label}`)
      reload()
      return true
    } catch (e: any) {
      toast.error(e.message)
      return false
    }
  }

  const executeBinDecision = async () => {
    if (!decidingItem) return
    try {
      await post(`/api/swk-ops/recycle-bin/${decidingItem.item.id}/decide`, {
        decision: decidingItem.decision,
        owner_notes: ownerNote || undefined,
      })
      toast.ok(
        decidingItem.decision === 'approve'
          ? `Owner approved permanent deletion of ${decidingItem.item.record_title}`
          : `Owner rejected deletion — ${decidingItem.item.record_title} restored`,
      )
      setDecidingItem(null)
      setOwnerNote('')
      reload()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const submitAdminDecision = async () => {
    if (!decForm.subject.trim() || !decForm.reason.trim()) {
      toast.error('Please enter both subject and detailed reasoning for Company Owner approval.')
      return
    }
    try {
      await post('/api/swk-ops/admin-decisions', {
        subject: decForm.subject.trim(),
        category: decForm.category,
        reason: decForm.reason.trim(),
        amount: Number(decForm.amount || 0),
      })
      toast.ok('Administrative decision submitted to Company Owner for approval')
      setNewDecisionOpen(false)
      setDecForm({ subject: '', category: 'Operational Policy / Budget Decision', reason: '', amount: '' })
      reload()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const decideAdminDecision = async (id: number, decision: 'Approved' | 'Rejected') => {
    try {
      await post(`/api/swk-ops/admin-decisions/${id}/owner-decide`, {
        decision,
        comment: `${decision} by Company Owner`,
      })
      toast.ok(`Administrative decision ${decision.toLowerCase()} by Owner`)
      reload()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  if (binQ.error || decQ.error) return <ErrorBox error={binQ.error || decQ.error} onRetry={reload} />
  if (binQ.isLoading || decQ.isLoading) return <Loading />

  const items = binQ.data?.items ?? []
  const counts = binQ.data?.counts ?? { pending: 0, approved: 0, rejected: 0 }
  const decisions = decQ.data?.items ?? []

  return (
    <div className="fade-in space-y-5">
      <PageHeader
        icon={<Trash2 size={20} />}
        title="Pending Delete Bin & Owner Governance Approvals"
        subtitle="All record deletions & Manager administrative decisions require mandatory reasons, audit logging, and final approval from the Company Owner."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button className="btn green" onClick={() => setNewDecisionOpen(true)}>
              <Plus size={15} /> Submit Manager Decision for Owner Approval
            </button>
            <Link className="btn outline" to="/admin/audit">
              <History size={15} /> Full Audit Log
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="card p-4 border-l-4 border-[#16363f]">
          <div className="text-xs font-bold uppercase tracking-wider text-muted">Pending Owner Deletion Approval</div>
          <div className="text-2xl font-display font-extrabold text-ink mt-1">{counts.pending}</div>
          <div className="text-xs text-muted mt-1">Held safely in Bin until Company Owner approves</div>
        </div>
        <div className="card p-4 border-l-4 border-[#16363f]">
          <div className="text-xs font-bold uppercase tracking-wider text-muted">Rejected & Restored Records</div>
          <div className="text-2xl font-display font-extrabold text-ink mt-1">{counts.rejected}</div>
          <div className="text-xs text-muted mt-1">Protected from unauthorized deletion</div>
        </div>
        <div className="card p-4 border-l-4 border-[#7E3039]">
          <div className="text-xs font-bold uppercase tracking-wider text-muted">Approved & Deleted by Owner</div>
          <div className="text-2xl font-display font-extrabold text-ink mt-1">{counts.approved}</div>
          <div className="text-xs text-muted mt-1">Permanently executed with full audit snapshot</div>
        </div>
        <div className="card p-4 border-l-4 border-blue-600">
          <div className="text-xs font-bold uppercase tracking-wider text-muted">Pending Manager Admin Decisions</div>
          <div className="text-2xl font-display font-extrabold text-ink mt-1">{decisions.filter(d => d.status === 'Pending').length}</div>
          <div className="text-xs text-muted mt-1">Operations Manager → Company Owner sign-off queue</div>
        </div>
      </div>

      <div className="flex gap-2 border-b border-line pb-2 flex-wrap">
        <button
          className={`btn ${tab === 'bin' ? 'green' : 'outline'}`}
          onClick={() => setTab('bin')}
        >
          <Trash2 size={15} /> Pending Delete Bin ({items.length})
        </button>
        <button
          className={`btn ${tab === 'decisions' ? 'green' : 'outline'}`}
          onClick={() => setTab('decisions')}
        >
          <Gavel size={15} /> Manager Admin Decisions ({decisions.length})
        </button>
        {isOwner && (
          <button
            className={`btn ${tab === 'admin_control' ? 'green' : 'outline'}`}
            onClick={() => setTab('admin_control')}
          >
            <ShieldCheck size={15} /> Owner Control: System Admin
          </button>
        )}
      </div>

      {tab === 'admin_control' && isOwner ? (
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-line flex items-center justify-between flex-wrap gap-2">
            <div>
              <div className="font-display font-extrabold text-base text-ink">
                Owner Supervisory Control Over System Admin Account
              </div>
              <div className="text-xs text-muted">
                The <strong>Company Owner</strong> holds full supervisory authority and control over the Full-Access System Admin account.
              </div>
            </div>
            <Badge
              value={ctrlQ.data?.can_control ? 'Signed in as Company Owner' : 'Controlled by Company Owner'}
              tone={ctrlQ.data?.can_control ? 'green' : 'blue'}
            />
          </div>
          <div className="p-5 grid gap-4 md:grid-cols-2">
            <div className="p-4 rounded-xl bg-soft border border-line space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-muted">Tier 1 — Supreme Company Owner</div>
              <div className="text-lg font-display font-extrabold text-ink">{ctrlQ.data?.owner?.name || 'Company Owner'}</div>
              <div className="text-xs font-mono text-ink">Role: Owner (Full Authority)</div>
              <div className="text-xs text-muted leading-relaxed">
                Complete authority over all company operations, Recycle Bin deletions, Deal Withdrawals, Manager decisions, and direct control over the System Admin account. Cannot be modified, locked, or deactivated by any other account.
              </div>
            </div>
            <div className="p-4 rounded-xl bg-soft border border-line space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wider text-muted">Tier 2 — Controlled Full-Access Admin</div>
                <Badge value={ctrlQ.data?.admin?.active ? 'Active (Full Access)' : 'Suspended by Owner'} tone={ctrlQ.data?.admin?.active ? 'green' : 'red'} />
              </div>
              <div className="text-lg font-display font-extrabold text-ink">{ctrlQ.data?.admin?.name || 'SWK Admin'}</div>
              <div className="text-xs font-mono text-ink">Role: Admin (Under Owner Control)</div>
              <div className="text-xs text-muted leading-relaxed">
                Full operational &amp; system administration access across all SWK OS modules. Operates under direct Owner oversight ({ctrlQ.data?.active_sessions_count ?? 0} active session(s)).
              </div>
              {ctrlQ.data?.can_control && (
                <div className="pt-2 flex flex-wrap gap-2">
                  {ctrlQ.data?.admin?.active ? (
                    <button className="btn red sm" onClick={() => void runOwnerAdminAction('suspend', 'Suspend Admin Account')}>
                      <XCircle size={13} /> Suspend Admin
                    </button>
                  ) : (
                    <button className="btn green sm" onClick={() => void runOwnerAdminAction('activate', 'Re-Activate Admin Account')}>
                      <CheckCircle2 size={13} /> Activate Admin
                    </button>
                  )}
                  <button className="btn outline sm" onClick={() => void runOwnerAdminAction('force_signout', 'Force Sign-Out All Admin Sessions')}>
                    Sign Out Admin Sessions
                  </button>
                  <button className="btn outline sm" onClick={() => void runOwnerAdminAction('unlock', 'Unlock Admin Account')}>
                    Unlock Admin
                  </button>
                  <button className="btn outline sm" onClick={() => { setResetAdminPw(''); setResetAdminOpen(true) }}>
                    Reset Admin Password
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : tab === 'bin' ? (
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-line flex items-center justify-between flex-wrap gap-2">
            <div>
              <div className="font-display font-extrabold text-base text-ink">Pending Delete Bin (Recycle Bin)</div>
              <div className="text-xs text-muted">
                When any user deletes a record, they must state a specific reason. Company Management is alerted immediately, and only the Company Owner can approve permanent deletion.
              </div>
            </div>
            <Badge value={isOwner ? 'Signed in as Owner (Full Approval Authority)' : 'View & Request Mode (Owner Approval Required)'} tone={isOwner ? 'green' : 'amber'} />
          </div>
          {items.length === 0 ? (
            <div className="p-10 text-center text-muted">No deletion requests in the Recycle Bin.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="grid">
                <thead>
                  <tr>
                    <th>Bin Ref</th>
                    <th>Module / Record</th>
                    <th>Requested By</th>
                    <th>Mandatory Deletion Reason</th>
                    <th>Status</th>
                    <th>Owner Decision / Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((r: any) => (
                    <tr key={r.id}>
                      <td className="font-mono font-bold text-xs">{r.bin_no}</td>
                      <td>
                        <div className="font-bold text-ink">{r.record_title}</div>
                        <div className="text-xs text-muted flex items-center gap-2">
                          <span>{r.entity} #{r.record_id}</span>
                          {r.status !== 'Approved & Deleted' && (
                            <Link className="text-gold hover:underline inline-flex items-center gap-0.5" to={`/e/${r.entity}/${r.record_id}`}>
                              View Record <ExternalLink size={11} />
                            </Link>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="font-semibold text-sm">{r.requested_by_name || `User #${r.requested_by_id}`}</div>
                        <div className="text-xs text-muted">{String(r.requested_at || '').replace('T', ' ').slice(0, 16)}</div>
                      </td>
                      <td className="max-w-md">
                        <div className="text-sm font-medium text-ink">{r.reason}</div>
                        {r.owner_notes && <div className="text-xs text-muted mt-0.5">Owner Note: {r.owner_notes}</div>}
                      </td>
                      <td>
                        <Badge
                          value={r.status}
                          tone={r.status === 'Pending Owner Approval' ? 'amber' : r.status === 'Approved & Deleted' ? 'red' : 'green'}
                        />
                      </td>
                      <td>
                        {r.status === 'Pending Owner Approval' ? (
                          isOwner ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                className="btn red sm"
                                onClick={() => { setOwnerNote(''); setDecidingItem({ item: r, decision: 'approve' }) }}
                              >
                                <CheckCircle2 size={13} /> Owner Approve Delete
                              </button>
                              <button
                                className="btn outline sm"
                                onClick={() => { setOwnerNote(''); setDecidingItem({ item: r, decision: 'reject' }) }}
                              >
                                <XCircle size={13} /> Reject & Keep
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-muted inline-flex items-center gap-1">
                              <AlertTriangle size={13} /> Awaiting Company Owner
                            </span>
                          )
                        ) : (
                          <div className="text-xs text-muted">
                            Decided by <strong>{r.decided_by_name || 'Company Owner'}</strong>
                            <div>{String(r.decided_at || '').replace('T', ' ').slice(0, 16)}</div>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-line flex items-center justify-between flex-wrap gap-2">
            <div>
              <div className="font-display font-extrabold text-base text-ink">Manager Administrative Decisions — Company Owner Approval Queue</div>
              <div className="text-xs text-muted">
                The Operations Manager handles day-to-day operations with delegated access and submits administrative decisions here for Company Owner approval before execution.
              </div>
            </div>
          </div>
          {decisions.length === 0 ? (
            <div className="p-10 text-center text-muted">No administrative decision requests found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="grid">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Category</th>
                    <th>Submitted By</th>
                    <th>Decision & Reasoning</th>
                    <th>Status</th>
                    <th>Owner Action</th>
                  </tr>
                </thead>
                <tbody>
                  {decisions.map((d: any) => (
                    <tr key={d.id}>
                      <td className="font-mono font-bold">#{d.id}</td>
                      <td className="font-semibold">{d.action}</td>
                      <td>
                        <div className="font-semibold">{d.requested_by_name || `User #${d.requested_by}`}</div>
                        <div className="text-xs text-muted">{String(d.requested_at || '').replace('T', ' ').slice(0, 16)}</div>
                      </td>
                      <td className="max-w-md">
                        <div className="text-sm text-ink">{d.reason}</div>
                        {d.decision_note && <div className="text-xs text-muted mt-0.5">Owner Note: {d.decision_note}</div>}
                      </td>
                      <td>
                        <Badge value={d.status} tone={d.status === 'Approved' ? 'green' : d.status === 'Rejected' ? 'red' : 'amber'} />
                      </td>
                      <td>
                        {d.status === 'Pending' ? (
                          isOwner ? (
                            <div className="flex items-center gap-1.5">
                              <button className="btn green sm" onClick={() => void decideAdminDecision(d.id, 'Approved')}>
                                <ShieldCheck size={13} /> Approve
                              </button>
                              <button className="btn red sm" onClick={() => void decideAdminDecision(d.id, 'Rejected')}>
                                <XCircle size={13} /> Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-muted">Awaiting Company Owner</span>
                          )
                        ) : (
                          <span className="text-xs text-muted">Decided by {d.decided_by_name || 'Owner'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {decidingItem && (
        <Modal
          open
          onClose={() => setDecidingItem(null)}
          title={decidingItem.decision === 'approve' ? `Owner Approve Permanent Deletion (${decidingItem.item.bin_no})` : `Owner Reject Deletion & Keep Record (${decidingItem.item.bin_no})`}
          width={500}
          footer={<>
            <button className="btn outline" onClick={() => setDecidingItem(null)}>Cancel</button>
            <div className="flex-1" />
            <button className={`btn ${decidingItem.decision === 'approve' ? 'red' : 'green'}`} onClick={() => void executeBinDecision()}>
              {decidingItem.decision === 'approve' ? 'Confirm Permanent Delete' : 'Reject Deletion & Keep Record'}
            </button>
          </>}
        >
          <div className="grid gap-3">
            <div className="p-3 rounded-xl bg-soft border border-line text-sm">
              <div className="font-bold">{decidingItem.item.record_title}</div>
              <div className="text-xs text-muted mt-1">Reason submitted by {decidingItem.item.requested_by_name}: "{decidingItem.item.reason}"</div>
            </div>
            <div>
              <label className="label">Owner Decision Note (Optional)</label>
              <textarea className="textarea" rows={3} value={ownerNote} onChange={e => setOwnerNote(e.target.value)} placeholder="Add Company Owner decision note for the Audit Log…" />
            </div>
          </div>
        </Modal>
      )}

      {newDecisionOpen && (
        <Modal
          open
          onClose={() => setNewDecisionOpen(false)}
          title="Submit Manager Administrative Decision for Owner Approval"
          width={540}
          footer={<>
            <button className="btn outline" onClick={() => setNewDecisionOpen(false)}>Cancel</button>
            <div className="flex-1" />
            <button className="btn green" onClick={() => void submitAdminDecision()}>Send to Company Owner</button>
          </>}
        >
          <div className="grid gap-3">
            <div>
              <label className="label">Decision Subject <span className="req">*</span></label>
              <input className="input" placeholder="e.g. Approve Q4 Bayut Featured Credits / Adjust Commission Override" value={decForm.subject} onChange={e => setDecForm(f => ({ ...f, subject: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Decision Category</label>
                <CustomSelect className="input" value={decForm.category} onChange={e => setDecForm(f => ({ ...f, category: e.target.value }))}>
                  <option>Operational Policy / Budget Decision</option>
                  <option>HR / Staff Visa / Onboarding Decision</option>
                  <option>Portal Marketing Spend (Bayut / Dubizzle)</option>
                  <option>Special Commission / A2A Split Exception</option>
                  <option>Client Refund / Deal Settlement</option>
                </CustomSelect>
              </div>
              <div>
                <label className="label">Financial Impact (AED)</label>
                <input className="input" type="number" placeholder="0" value={decForm.amount} onChange={e => setDecForm(f => ({ ...f, amount: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="label">Detailed Reasoning & Operational Justification <span className="req">*</span></label>
              <textarea className="textarea" rows={4} placeholder="Explain the operational context and recommendation for Company Owner review…" value={decForm.reason} onChange={e => setDecForm(f => ({ ...f, reason: e.target.value }))} />
            </div>
          </div>
        </Modal>
      )}

      {resetAdminOpen && isOwner && (
        <Modal
          open
          onClose={() => setResetAdminOpen(false)}
          title="Reset System Admin Password"
          width={460}
          footer={<>
            <button className="btn outline" onClick={() => setResetAdminOpen(false)}>Cancel</button>
            <div className="flex-1" />
            <button
              className="btn green"
              disabled={resetAdminPw.length < 10}
              onClick={async () => {
                const ok = await runOwnerAdminAction('reset_password', 'Reset Admin Password', { new_password: resetAdminPw })
                if (ok) { setResetAdminOpen(false); setResetAdminPw('') }
              }}
            >
              Save New Admin Password
            </button>
          </>}
        >
          <div className="grid gap-3">
            <p className="text-xs text-muted m-0">
              Sets a new password for the System Admin account, unlocks the account, and signs out all existing Admin sessions.
            </p>
            <div>
              <label className="label" htmlFor="reset-admin-pw">New password <span className="req">*</span></label>
              <input
                id="reset-admin-pw"
                className="input"
                type="password"
                autoComplete="new-password"
                minLength={10}
                placeholder="At least 10 chars (upper, lower, digit/symbol)"
                value={resetAdminPw}
                onChange={e => setResetAdminPw(e.target.value)}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
