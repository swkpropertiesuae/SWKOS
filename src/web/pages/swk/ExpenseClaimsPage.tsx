import { useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Paperclip, Receipt } from 'lucide-react'
import { downloadAuthFile, get, post, upload } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { aed, Card, EmptyState, ModuleHeader, Pill, StatTile } from '../../swk/ui'

interface Row { kind: 'company' | 'staff'; id: number; no: string; date: string; from: string; fromId: number; to: string; category: string; description: string; amount: number; status: string; reply: string; receipt: boolean; mine: boolean; actions: string[] }
interface Data { company: Row[]; staff: Row[]; seesOthers: boolean; categories: string[]; people: { id: number; name: string }[]; accounts: { id: number; name: string }[] }
const LABEL: Record<string, string> = { approve: 'Approve', reject: 'Reject', claim: 'Claim the money', pay: 'Mark paid', cancel: 'Cancel', accept: 'Accept', decline: 'Decline', received: 'Money received' }
const TONE: Record<string, 'champ' | 'oasis' | 'dune' | 'sky'> = { Waiting: 'champ', Approved: 'sky', Accepted: 'sky', Claimed: 'champ', Paid: 'oasis', Settled: 'oasis', Rejected: 'dune', Declined: 'dune' }
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Dubai' })

/** Add what you spent for the company, claim it once approved, or claim money from a colleague. */
export default function ExpenseClaimsPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, error } = useQuery({ queryKey: ['expenses-claims'], queryFn: () => get<Data>('/api/v1/expenses') })
  const blank = { date: today(), category: 'Travel', description: '', amount: '', claimFrom: '' }
  const [f, setF] = useState(blank)
  const [account, setAccount] = useState('')
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try { await fn(); toast.ok(done) } catch (e: any) { toast.error(e.message) } finally { setBusy(false); void qc.invalidateQueries({ queryKey: ['expenses-claims'] }) }
  }
  const add = (e: FormEvent) => {
    e.preventDefault()
    const receipt = file.current?.files?.[0]
    void run(async () => {
      const r = await post<{ kind: string; id: number }>('/api/v1/expenses', { ...f, amount: Number(f.amount), claimFrom: f.claimFrom ? Number(f.claimFrom) : undefined })
      setF(blank)
      if (file.current) file.current.value = ''
      if (receipt) await upload([receipt], {}, `/api/v1/expenses/${r.kind}/${r.id}/receipt`).catch(err => { throw new Error(`Saved, but the receipt was not sent: ${err.message}. Add it from the list.`) })
    }, f.claimFrom ? 'Claim sent to your colleague' : 'Expense sent for approval')
  }
  const act = (r: Row, action: string) => {
    if (action === 'pay' && !account && (data?.accounts.length ?? 0) > 1) return toast.error('Choose the account it is paid from, above the list')
    const note = action === 'reject' || action === 'decline' ? window.prompt('Write the reason') : ''
    if (note === null || (action === 'cancel' && !window.confirm('Cancel this claim?'))) return
    void run(() => post(`/api/v1/expenses/${r.kind}/${r.id}/${action}`, { note, ...(action === 'pay' ? { accountId: Number(account) || data?.accounts[0]?.id } : {}) }), 'Saved')
  }
  const addReceipt = (r: Row) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*,.pdf' })
    input.onchange = () => { const x = input.files?.[0]; if (x) void run(() => upload([x], {}, `/api/v1/expenses/${r.kind}/${r.id}/receipt`), 'Receipt added') }
    input.click()
  }
  const sum = (s: string[]) => (data?.company ?? []).filter(r => s.includes(r.status)).reduce((a, r) => a + r.amount, 0)
  const table = (rows: Row[], staff: boolean) => (
    <div className="overflow-x-auto">
      <table className="swk-table text-[13px]">
        <thead><tr><th>Date</th><th>No.</th><th>Staff</th>{staff && <th>Claims from</th>}<th>Category</th><th>What for</th><th className="text-right">Amount</th><th>Receipt</th><th>Status</th><th>Next step</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.id}>
            <td className="whitespace-nowrap">{r.date}</td><td className="whitespace-nowrap">{r.no}</td><td className="whitespace-nowrap">{r.from}</td>{staff && <td className="whitespace-nowrap">{r.to}</td>}<td>{r.category}</td>
            <td className="min-w-44">{r.description}{r.reply && <span className="block text-[12px] text-muted">{r.reply}</span>}</td><td className="whitespace-nowrap text-right font-semibold tabular-nums">{aed(r.amount, { decimals: 2 })}</td>
            <td>{r.receipt ? <button type="button" className="btn outline sm" onClick={() => void downloadAuthFile(`/api/v1/expenses/${r.kind}/${r.id}/receipt`, 'receipt').catch(e => toast.error(e.message))}>Open</button> : r.actions.includes('cancel') ? <button type="button" className="btn outline sm" disabled={busy} onClick={() => addReceipt(r)}><Paperclip size={13} /> Add</button> : ''}</td>
            <td><Pill tone={TONE[r.status] ?? 'grey'}>{r.status}</Pill></td>
            <td><div className="flex flex-wrap gap-1.5">{r.actions.map(a => <button key={a} type="button" disabled={busy} className={`btn sm ${['approve', 'claim', 'accept', 'pay', 'received'].includes(a) ? '' : 'outline'}`} onClick={() => act(r, a)}>{LABEL[a]}</button>)}</div></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )

  return (
    <div className="mx-auto max-w-[1480px] grid gap-4 [&>*]:min-w-0">
      <ModuleHeader title="Expenses & claims" subtitle="Add what you spent for the company. Once it is approved, press Claim the money. You can also claim from a colleague." icon={<Receipt size={24} />} />
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      <Card title="Add an expense">
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-[13px] text-ink">Who pays you back<select className="input" value={f.claimFrom} onChange={e => setF({ ...f, claimFrom: e.target.value })}><option value="">The company</option>{data?.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="grid gap-1 text-[13px] text-ink">Date<input type="date" className="input" required max={today()} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
          <label className="grid gap-1 text-[13px] text-ink">Category<select className="input" value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{(data?.categories ?? ['Travel']).map(c => <option key={c}>{c}</option>)}</select></label>
          <label className="grid gap-1 text-[13px] text-ink">Amount (AED)<input type="number" className="input" required min="0.01" step="0.01" inputMode="decimal" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
          <label className="grid gap-1 text-[13px] text-ink sm:col-span-2">What for<input className="input" required minLength={2} maxLength={500} placeholder="Petrol for the Marina viewing" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
          <label className="grid gap-1 text-[13px] text-ink">Receipt (photo or PDF)<input ref={file} type="file" className="input" accept="image/*,.pdf" /></label>
          <div className="flex items-end"><button className="btn" disabled={busy}>{busy ? 'Sending…' : f.claimFrom ? 'Send claim' : 'Send for approval'}</button></div>
        </form>
      </Card>
      {data && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Waiting for approval" value={sum(['Waiting'])} format={v => aed(v, { decimals: 2 })} /><StatTile label="Approved, not claimed" value={sum(['Approved'])} format={v => aed(v, { decimals: 2 })} />
          <StatTile label="Claimed, not paid" value={sum(['Claimed'])} format={v => aed(v, { decimals: 2 })} /><StatTile label="Paid" value={sum(['Paid'])} format={v => aed(v, { decimals: 2 })} />
        </div>
        <Card title="Company expenses" subtitle={data.seesOthers ? 'Yours and those of the staff you manage.' : 'Only you and the people who approve see these.'}
          actions={data.accounts.length > 1 ? <label className="flex items-center gap-2 text-[12.5px] text-muted">Pay from<select className="input !w-auto" value={account} onChange={e => setAccount(e.target.value)}><option value="">Choose account</option>{data.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label> : undefined}>
          {data.company.length ? table(data.company, false) : <EmptyState title="No expenses yet" hint="Fill in the form above to add the first one." />}
        </Card>
        <Card title="Claims between staff" subtitle="Seen by the two people in the claim and the management.">
          {data.staff.length ? table(data.staff, true) : <EmptyState title="No claims between staff" hint="Choose a colleague under “Who pays you back”." />}
        </Card>
      </>}
    </div>
  )
}
