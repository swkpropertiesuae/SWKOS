import { useState, type FormEvent, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { Handshake, LogOut, Send, UserPlus } from 'lucide-react'
import { buildClientHeaders, getFetchCredentials, resolveApiUrl } from '../lib/api'
import { BRAND } from '@/lib/brand'

/**
 * SWK Partner Portal (public, outside staff sign-in): A2A partner agencies and referral affiliates apply,
 * sign in once approved, refer clients to SWK Properties and follow each referral's stage and payout.
 * Partners see only the client's first name, never their phone or email (UAE PDPL).
 */
const DEPARTMENTS = ['Sales of Off-Plan Projects', 'Secondary Projects', 'Leasing']
const INTERESTS = ['Apartment Sale', 'Villa Sale', 'Off-Plan Sale', 'Apartment Lease', 'Villa Lease', 'Commercial Sale', 'Commercial Lease', 'Land Sale']
// Own fetch helper: a partner 401 must not fire the staff app's sign-out handling (which clears every cached query).
async function call<T = any>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const res = await fetch(resolveApiUrl(path), {
    method, credentials: getFetchCredentials(),
    headers: buildClientHeaders(body === undefined ? undefined : { 'content-type': 'application/json' }, { forceWeb: true }),
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data as T
}
const get = <T = any>(path: string) => call<T>('GET', path)
const post = <T = any>(path: string, body: unknown) => call<T>('POST', path, body)
const aed = (n: number | null | undefined) => `AED ${Number(n ?? 0).toLocaleString('en-AE', { maximumFractionDigits: 0 })}`
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

const inputCls = 'w-full h-10 rounded-lg border border-[#dfdcd4] bg-white px-3 text-sm'
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1 text-[12.5px] font-semibold text-[#3a3f47]">{label}{children}</label>
}

// Own query cache, separate from the staff app (whose sign-out handling clears its cache on any 401).
const partnerQc = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })

export function PartnerPortalPage() {
  return <QueryClientProvider client={partnerQc}><PortalShell /></QueryClientProvider>
}

function PortalShell() {
  const me = useQuery({ queryKey: ['partner-me'], queryFn: () => get<any>('/api/public/partners/me'), retry: false })
  return (
    <div className="min-h-screen bg-[#f4f2ec] px-4 py-8">
      <div className="mx-auto grid max-w-[1100px] gap-5">
        <header className="flex items-center gap-3">
          <img src={BRAND.monoWhite} alt="" aria-hidden className="h-8 w-auto rounded bg-[#121c2b] p-1.5" />
          <div>
            <h1 className="m-0 text-xl font-bold text-[#121c2b]">SWK Partner Portal</h1>
            <p className="m-0 text-[12.5px] text-[#5e6470]">For partner agencies (A2A) and referral partners of SWK Properties LLC, Dubai.</p>
          </div>
        </header>
        {me.isLoading ? <p className="text-sm">Loading…</p> : me.data?.partner ? <PartnerHome data={me.data} /> : <SignInOrApply />}
      </div>
    </div>
  )
}

function SignInOrApply() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'signin' | 'apply'>('signin')
  const [err, setErr] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState<Record<string, any>>({ partnerType: 'agent', agreement: false })
  const set = (k: string) => (e: any) => setF(s => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(''); setDone('')
    try {
      if (tab === 'signin') {
        await post('/api/public/partners/login', { email: f.email, password: f.password })
        await qc.invalidateQueries({ queryKey: ['partner-me'] })
      } else {
        await post('/api/public/partners/apply', f)
        setDone('Thank you. SWK Properties will review your application and confirm by email or phone. You can sign in once approved.')
      }
    } catch (ex) { setErr(msg(ex)) } finally { setBusy(false) }
  }

  return (
    <section className="mx-auto w-full max-w-[560px] rounded-2xl border border-[#dfdcd4] bg-white p-6 shadow-sm">
      <div className="mb-4 flex gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'signin'} className={tab === 'signin' ? 'btn' : 'btn btn-outline'} onClick={() => setTab('signin')}>Sign in</button>
        <button type="button" role="tab" aria-selected={tab === 'apply'} className={tab === 'apply' ? 'btn' : 'btn btn-outline'} onClick={() => setTab('apply')}><UserPlus size={15} /> Become a partner</button>
      </div>
      {err ? <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p> : null}
      {done ? <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">{done}</p> : null}
      <form onSubmit={submit} className="grid gap-3">
        {tab === 'apply' ? (
          <>
            <Field label="I am">
              <select className={inputCls} value={f.partnerType} onChange={set('partnerType')}>
                <option value="agent">A RERA-registered agent or agency (A2A)</option>
                <option value="affiliate">A referral partner (not an agent)</option>
              </select>
            </Field>
            <Field label="Full name"><input className={inputCls} required value={f.contactName ?? ''} onChange={set('contactName')} /></Field>
            {f.partnerType === 'agent' ? (
              <>
                <Field label="Agency name"><input className={inputCls} required value={f.agencyName ?? ''} onChange={set('agencyName')} /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="RERA BRN"><input className={inputCls} value={f.reraBrn ?? ''} onChange={set('reraBrn')} /></Field>
                  <Field label="Agency ORN (optional)"><input className={inputCls} value={f.reraOrn ?? ''} onChange={set('reraOrn')} /></Field>
                </div>
              </>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Phone / WhatsApp"><input className={inputCls} required value={f.phone ?? ''} onChange={set('phone')} /></Field>
              <Field label="Email"><input className={inputCls} type="email" required value={f.email ?? ''} onChange={set('email')} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Bank name (for payouts)"><input className={inputCls} value={f.bankName ?? ''} onChange={set('bankName')} /></Field>
              <Field label="UAE IBAN"><input className={inputCls} placeholder="AE.." value={f.iban ?? ''} onChange={set('iban')} /></Field>
            </div>
            <Field label="Choose a password"><input className={inputCls} type="password" required minLength={10} value={f.password ?? ''} onChange={set('password')} /></Field>
            <label className="flex items-start gap-2 text-[12.5px]">
              <input type="checkbox" checked={!!f.agreement} onChange={set('agreement')} />
              <span>I agree to the SWK Properties partner terms. Client funds are never received in a personal account, and commission is paid only to the bank details above after the deal closes.</span>
            </label>
            <button type="submit" className="btn" disabled={busy}><Send size={15} /> Send application</button>
          </>
        ) : (
          <>
            <Field label="Email"><input className={inputCls} type="email" required autoComplete="username" value={f.email ?? ''} onChange={set('email')} /></Field>
            <Field label="Password"><input className={inputCls} type="password" required autoComplete="current-password" value={f.password ?? ''} onChange={set('password')} /></Field>
            <button type="submit" className="btn" disabled={busy}>Sign in</button>
          </>
        )}
      </form>
    </section>
  )
}

function PartnerHome({ data }: { data: any }) {
  const qc = useQueryClient()
  const p = data.partner
  const d = data.dashboard
  const refs = useQuery({ queryKey: ['partner-refs'], queryFn: () => get<any>('/api/public/partners/referrals') })
  const pays = useQuery({ queryKey: ['partner-pays'], queryFn: () => get<any>('/api/public/partners/payouts') })
  const [f, setF] = useState<Record<string, any>>({ department: DEPARTMENTS[0], clientConsent: false })
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const set = (k: string) => (e: any) => setF(s => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const refer = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setNote('')
    try {
      await post('/api/public/partners/referrals', { ...f, budgetAed: f.budgetAed ? Number(f.budgetAed) : undefined })
      setF({ department: DEPARTMENTS[0], clientConsent: false }); setNote('Referral sent. An SWK advisor will contact your client.')
      await Promise.all(['partner-refs', 'partner-me'].map(k => qc.invalidateQueries({ queryKey: [k] })))
    } catch (ex) { setNote(msg(ex)) } finally { setBusy(false) }
  }
  const logout = async () => { await post('/api/public/partners/logout', {}); await qc.invalidateQueries({ queryKey: ['partner-me'] }) }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-sm"><Handshake size={15} className="inline" /> <strong>{p.agencyName || p.contactName}</strong> · Partner code {p.partnerCode} · Your share {p.splitPct}% of SWK's net commission</p>
        <button type="button" className="btn btn-outline" onClick={logout}><LogOut size={15} /> Sign out</button>
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-5" aria-label="Your figures">
        {[['Referrals', d.referrals], ['Active', d.active], ['Converted', d.converted], ['Paid to you', aed(d.paidAed)], ['Approved, not yet paid', aed(d.pendingAed)]].map(([k, v]) => (
          <div key={k as string} className="rounded-xl border border-[#dfdcd4] bg-white p-3"><div className="text-[12px] text-[#5e6470]">{k}</div><div className="text-lg font-bold">{v}</div></div>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <form onSubmit={refer} className="grid content-start gap-3 rounded-2xl border border-[#dfdcd4] bg-white p-4">
          <h2 className="m-0 text-base font-semibold">Refer a client</h2>
          <Field label="Client name"><input className={inputCls} required value={f.clientName ?? ''} onChange={set('clientName')} /></Field>
          <Field label="Client phone / WhatsApp"><input className={inputCls} required value={f.clientPhone ?? ''} onChange={set('clientPhone')} /></Field>
          <Field label="Client email (optional)"><input className={inputCls} type="email" value={f.clientEmail ?? ''} onChange={set('clientEmail')} /></Field>
          <Field label="Department">
            <select className={inputCls} value={f.department} onChange={set('department')}>{DEPARTMENTS.map(x => <option key={x}>{x}</option>)}</select>
          </Field>
          <Field label="Looking for">
            <select className={inputCls} value={f.interest ?? ''} onChange={set('interest')}><option value="">Not sure yet</option>{INTERESTS.map(x => <option key={x}>{x}</option>)}</select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Budget (AED)"><input className={inputCls} inputMode="numeric" value={f.budgetAed ?? ''} onChange={set('budgetAed')} /></Field>
            <Field label="Community"><input className={inputCls} value={f.community ?? ''} onChange={set('community')} /></Field>
          </div>
          <Field label="Note for SWK"><textarea className="w-full rounded-lg border border-[#dfdcd4] p-2 text-sm" rows={3} value={f.note ?? ''} onChange={set('note')} /></Field>
          <label className="flex items-start gap-2 text-[12.5px]"><input type="checkbox" checked={!!f.clientConsent} onChange={set('clientConsent')} /><span>My client agreed to be contacted by SWK Properties.</span></label>
          <button type="submit" className="btn" disabled={busy}><Send size={15} /> Send referral</button>
          {note ? <p role="status" className="m-0 text-[12.5px]">{note}</p> : null}
        </form>

        <div className="grid content-start gap-4">
          <div className="overflow-x-auto rounded-2xl border border-[#dfdcd4] bg-white p-4">
            <h2 className="m-0 mb-2 text-base font-semibold">Your referrals</h2>
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-[#5e6470]"><th className="p-1.5">Client</th><th className="p-1.5">Department</th><th className="p-1.5">Stage</th><th className="p-1.5">Payout</th><th className="p-1.5">Sent</th></tr></thead>
              <tbody>
                {(refs.data?.referrals ?? []).map((r: any) => (
                  <tr key={r.id} className="border-t border-[#eee]"><td className="p-1.5">{r.client_first_name}</td><td className="p-1.5">{r.department}</td><td className="p-1.5">{r.stage}</td><td className="p-1.5">{r.payout_status}{r.payout_amount_aed ? ` · ${aed(r.payout_amount_aed)}` : ''}</td><td className="p-1.5">{String(r.created_at).slice(0, 10)}</td></tr>
                ))}
                {!refs.data?.referrals?.length ? <tr><td colSpan={5} className="p-2 text-[#5e6470]">No referrals yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#dfdcd4] bg-white p-4">
            <h2 className="m-0 mb-2 text-base font-semibold">Payouts</h2>
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-[#5e6470]"><th className="p-1.5">Client</th><th className="p-1.5">Amount</th><th className="p-1.5">Status</th><th className="p-1.5">Reference</th><th className="p-1.5">Paid on</th></tr></thead>
              <tbody>
                {(pays.data?.payouts ?? []).map((x: any) => (
                  <tr key={x.id} className="border-t border-[#eee]"><td className="p-1.5">{x.client_first_name ?? '—'}</td><td className="p-1.5">{aed(x.amount_aed)}</td><td className="p-1.5">{x.status}</td><td className="p-1.5">{x.reference ?? '—'}</td><td className="p-1.5">{x.paid_at ? String(x.paid_at).slice(0, 10) : '—'}</td></tr>
                ))}
                {!pays.data?.payouts?.length ? <tr><td colSpan={5} className="p-2 text-[#5e6470]">No payouts yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  )
}
