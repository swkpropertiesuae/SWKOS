import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ExternalLink, Pause, Play, Wallet, X } from 'lucide-react'
import { get, post } from '../../lib/api'
import { ErrorBox, Loading } from '../../ui/kit'
import { fmtDate } from '../../lib/format'

/**
 * Partner agencies (A2A) and referral partners: approve applications, follow referrals and record payouts.
 * Owner, Admin and Operations Manager only (enforced on the server). Partners sign in at /partners.
 */
const aed = (n: number | null | undefined) => `AED ${Number(n ?? 0).toLocaleString('en-AE', { maximumFractionDigits: 0 })}`

export default function PartnerAgentsPage() {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ['partners'], queryFn: () => get<{ partners: any[] }>('/api/partners') })
  const [sel, setSel] = useState<number | null>(null)
  const detail = useQuery({ queryKey: ['partner', sel], queryFn: () => get<any>(`/api/partners/${sel}/referrals`), enabled: !!sel })
  const [err, setErr] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [pay, setPay] = useState<{ referralId: string; amountAed: string; reference: string }>({ referralId: '', amountAed: '', reference: '' })

  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['partners'] }); await qc.invalidateQueries({ queryKey: ['partner', sel] }) }
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await fn(); await refresh() } catch (e) { setErr(e) } finally { setBusy(false) } }
  const decide = (id: number, action: string) => {
    let splitPct: number | undefined
    if (action === 'approve') {
      const v = prompt('Partner share of SWK net commission (%)', '25')
      if (v === null) return
      splitPct = Number(v)
    }
    void act(() => post(`/api/partners/${id}/decision`, { action, splitPct }))
  }

  if (list.isLoading) return <Loading />
  if (list.error) return <ErrorBox error={list.error} onRetry={() => list.refetch()} />
  const partners = list.data?.partners ?? []
  const p = partners.find(x => x.id === sel)

  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="cbx-faint m-0 text-[12.5px] font-semibold">CRM, Leads & Portals</p>
          <h1 className="cbx-title">Partner agencies</h1>
          <p className="cbx-muted m-0 mt-1 max-w-2xl text-[13.5px]">A2A partner agencies and referral partners who send clients to SWK Properties. Their referrals arrive as leads with the source "Partner agency (A2A)". Partners see only the client's first name, the stage and the payout status.</p>
        </div>
        <a className="btn btn-outline no-underline" href="/partners" target="_blank" rel="noreferrer"><ExternalLink size={15} /> Open the Partner Portal</a>
      </header>
      {err ? <ErrorBox error={err} /> : null}

      <section className="grid gap-4 lg:grid-cols-[420px_1fr]">
        <div className="grid content-start gap-2">
          {!partners.length ? <p className="cbx-muted m-0">No partner applications yet. Share the link /partners with agencies you work with.</p> : null}
          {partners.map(x => (
            <button key={x.id} type="button" onClick={() => setSel(x.id)} className={`${x.id === sel ? 'btn' : 'btn btn-outline'} justify-between text-left`}>
              <span><span className="block">{x.agencyName || x.contactName}</span><span className="cbx-muted block text-[11.5px]">{x.partnerCode} · {x.partnerType === 'agent' ? 'Agent (A2A)' : 'Referral partner'} · {x.dashboard.referrals} referrals</span></span>
              <span className="cbx-chip">{x.status}</span>
            </button>
          ))}
        </div>

        {p ? (
          <div className="grid content-start gap-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="m-0 text-[17px] font-semibold">{p.agencyName || p.contactName}</h2>
                <p className="cbx-muted m-0 text-[12.5px]">{p.contactName} · {p.email} · {p.phone}</p>
                <p className="cbx-muted m-0 text-[12.5px]">BRN {p.reraBrn || '—'} · ORN {p.reraOrn || '—'} · IBAN {p.iban || '—'} · Share {p.splitPct}%</p>
                {p.notes ? <p className="m-0 mt-1 text-[12.5px]">Note: {p.notes}</p> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {p.status === 'Pending' ? <>
                  <button type="button" className="btn" disabled={busy} onClick={() => decide(p.id, 'approve')}><Check size={15} /> Approve</button>
                  <button type="button" className="btn btn-outline" disabled={busy} onClick={() => decide(p.id, 'reject')}><X size={15} /> Reject</button>
                </> : null}
                {p.status === 'Approved' ? <button type="button" className="btn btn-outline" disabled={busy} onClick={() => decide(p.id, 'suspend')}><Pause size={15} /> Suspend</button> : null}
                {p.status === 'Suspended' || p.status === 'Rejected' ? <button type="button" className="btn btn-outline" disabled={busy} onClick={() => decide(p.id, 'reactivate')}><Play size={15} /> Reactivate</button> : null}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[['Referrals', p.dashboard.referrals], ['Converted', p.dashboard.converted], ['Paid', aed(p.dashboard.paidAed)], ['Approved, unpaid', aed(p.dashboard.pendingAed)]].map(([k, v]) => (
                <div key={k as string} className="cbx-tile grid gap-1 p-3"><span className="text-[12px] opacity-75">{k}</span><span className="cbx-num">{v}</span></div>
              ))}
            </div>

            <div className="overflow-x-auto">
              <h3 className="m-0 mb-1 text-[14px] font-semibold">Referrals</h3>
              <table className="w-full text-[13px]">
                <thead><tr className="text-left"><th className="p-1.5">Lead</th><th className="p-1.5">Client</th><th className="p-1.5">Department</th><th className="p-1.5">Stage</th><th className="p-1.5">Budget</th><th className="p-1.5">Sent</th></tr></thead>
                <tbody>
                  {(detail.data?.referrals ?? []).map((r: any) => (
                    <tr key={r.id} className="border-t border-[var(--bw-border,rgba(0,0,0,0.06))]">
                      <td className="p-1.5">{r.lead_id ? <a href={`/e/leads/${r.lead_id}`}>{r.lead_no ?? `#${r.lead_id}`}</a> : '—'}</td>
                      <td className="p-1.5">{r.client_name ?? r.client_first_name}</td><td className="p-1.5">{r.department}</td><td className="p-1.5">{r.stage ?? 'New'}</td>
                      <td className="p-1.5">{r.budget_aed ? aed(r.budget_aed) : '—'}</td><td className="p-1.5">{fmtDate(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-2">
              <h3 className="m-0 text-[14px] font-semibold">Payouts</h3>
              <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void act(async () => { await post(`/api/partners/${p.id}/payouts`, { referralId: pay.referralId ? Number(pay.referralId) : undefined, amountAed: Number(pay.amountAed), reference: pay.reference || undefined }); setPay({ referralId: '', amountAed: '', reference: '' }) }) }}>
                <select aria-label="Referral" value={pay.referralId} onChange={e => setPay(s => ({ ...s, referralId: e.target.value }))}>
                  <option value="">No specific referral</option>
                  {(detail.data?.referrals ?? []).map((r: any) => <option key={r.id} value={r.id}>{r.lead_no ?? r.client_first_name}</option>)}
                </select>
                <input aria-label="Amount (AED)" placeholder="Amount (AED)" required inputMode="decimal" value={pay.amountAed} onChange={e => setPay(s => ({ ...s, amountAed: e.target.value }))} />
                <input aria-label="Reference" placeholder="Reference" value={pay.reference} onChange={e => setPay(s => ({ ...s, reference: e.target.value }))} />
                <button type="submit" className="btn" disabled={busy}><Wallet size={15} /> Approve payout</button>
              </form>
              <table className="w-full text-[13px]">
                <thead><tr className="text-left"><th className="p-1.5">Amount</th><th className="p-1.5">Status</th><th className="p-1.5">Reference</th><th className="p-1.5">Created</th><th className="p-1.5" /></tr></thead>
                <tbody>
                  {(detail.data?.payouts ?? []).map((x: any) => (
                    <tr key={x.id} className="border-t border-[var(--bw-border,rgba(0,0,0,0.06))]">
                      <td className="p-1.5">{aed(x.amount_aed)}</td><td className="p-1.5">{x.status}</td><td className="p-1.5">{x.reference ?? '—'}</td><td className="p-1.5">{fmtDate(x.created_at)}</td>
                      <td className="p-1.5">{x.status !== 'Paid' ? <button type="button" className="btn btn-outline" disabled={busy} onClick={() => { const ref = prompt('Payment reference (bank transfer no.)') ?? undefined; void act(() => post(`/api/partners/payouts/${x.id}/paid`, { reference: ref })) }}>Mark paid</button> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : <p className="cbx-muted m-0">Choose a partner to see their details, referrals and payouts.</p>}
      </section>
    </div>
  )
}
