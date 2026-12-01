import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BookCheck, Copy, Eye, FilePlus2, Landmark, Plus, Printer, Save, Trash2, UserRound } from 'lucide-react'
import { get, post, put } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { cls, fmtMoney, todayIso } from '../../lib/format'
import { BRAND } from '../../lib/brand'
import { printRoot } from '../../lib/printRoot'
import { useDialogs } from '../../ui/kit'
import { amountInWords } from '@shared/words'
import { corporateFooterDetails, letterheadAddressLines } from '@shared/corporate-footer'

/**
 * Invoice designer: a free-form UAE tax invoice with live preview.
 * - Supplier and client TRN, "Tax Invoice" title, date of supply, VAT per line (5 % standard, 0 % zero-rated, exempt)
 *   and the VAT total, plus the AED equivalent for a foreign-currency invoice (UAE VAT law, Art. 59 & Exec. Reg. Art. 59).
 * - Our bank details (IBAN, SWIFT/BIC, and IFSC when the account is in India).
 * - The client / party's own account details (for refunds, payouts or remittances).
 * Totals are recomputed on the server when the invoice is saved.
 */
interface Line { description: string; unit: string; qty: string; rate: string; vat_pct: string }
interface Bank { bank_name: string; account_name: string; account_no: string; iban: string; swift: string; ifsc: string; branch: string; currency: string; country: string }
interface Draft {
  doc_type: string; invoice_date: string; supply_date: string; due_date: string; currency: string; ex_rate: string; reference: string; po_no: string
  from_name: string; from_address: string; from_trn: string; from_phone: string; from_email: string; from_licence: string
  bill_to_company: string; bill_to_contact: string; bill_to_phone: string; bill_to_email: string; bill_to_trn: string; bill_to_address: string; bill_to_country: string
  our_bank: Bank; client_bank: Bank; show_client_bank: boolean
  lines: Line[]; discount: string; notes: string; terms: string; status: string; accent: string
  /** sections hidden on the invoice (letterhead, watermark, words, vat_summary, our_bank, notes, terms, signatory, legal, arabic) */
  hide: string[]
}
const VAT_OPTS = [{ v: '5', l: '5% standard' }, { v: '0', l: '0% zero-rated' }, { v: 'exempt', l: 'Exempt' }]
const DOC_TYPES = ['Tax Invoice', 'Commission Tax Invoice', 'Proforma Invoice', 'Simplified Tax Invoice', 'Credit Note', 'Quotation']
const CURRENCIES = ['AED', 'USD', 'EUR', 'GBP', 'INR', 'SAR', 'PKR', 'CNY']
const ACCENTS = ['#101823', '#235576', '#295673', '#121212', '#2f6b4f', '#8f3220']
const SECTIONS: [string, string][] = [['letterhead', 'Letterhead'], ['watermark', 'Watermark'], ['arabic', 'Arabic title'], ['words', 'Amount in words'], ['vat_summary', 'VAT summary'], ['our_bank', 'Our bank details'], ['notes', 'Notes'], ['terms', 'Terms'], ['signatory', 'Signatory & stamp'], ['legal', 'VAT law line'], ['footer', 'Footer']]
const blankBank = (currency = 'AED', country = 'United Arab Emirates'): Bank => ({ bank_name: '', account_name: '', account_no: '', iban: '', swift: '', ifsc: '', branch: '', currency, country })
const blankLine = (): Line => ({ description: '', unit: 'Service', qty: '1', rate: '', vat_pct: '5' })
const r2 = (n: number) => Math.round((n + (n < 0 ? -1e-9 : 1e-9)) * 100) / 100
const vatNum = (v: string) => (v === 'exempt' ? 0 : Number(v) || 0)

/** IBAN check (ISO 13616 mod-97) — UAE IBANs are 23 characters starting AE. */
export function ibanValid(raw: string): boolean {
  const s = raw.replace(/\s+/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false
  if (s.startsWith('AE') && s.length !== 23) return false
  const moved = s.slice(4) + s.slice(0, 4)
  let rem = 0
  for (const ch of moved) { const d = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55); for (const c of d) rem = (rem * 10 + Number(c)) % 97 }
  return rem === 1
}
const swiftValid = (s: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(s.replace(/\s+/g, '').toUpperCase())
const ifscValid = (s: string) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(s.replace(/\s+/g, '').toUpperCase())

export default function InvoiceDesignerPage() {
  const { meta, can } = useMeta()
  const toast = useToast(); const nav = useNavigate(); const qc = useQueryClient(); const dlg = useDialogs()
  const [sp] = useSearchParams()
  const editId = sp.get('id') ? Number(sp.get('id')) : null
  const s = meta?.settings ?? {}
  const banks = useQuery({ queryKey: ['bank-accounts-designer'], queryFn: () => get<{ rows: any[] }>('/api/e/bank_accounts', { pageSize: 50 }), enabled: can('finance', 'view') })
  const existing = useQuery({ queryKey: ['custom-invoice', editId], enabled: !!editId, queryFn: () => get<any>(`/api/e/custom_invoices/${editId}`) })
  const saved = useQuery({ queryKey: ['custom-invoices'], queryFn: () => get<{ rows: any[] }>('/api/e/custom_invoices', { pageSize: 30, sort: 'id', dir: 'desc' }) })

  const fresh = (): Draft => ({
    doc_type: 'Tax Invoice', invoice_date: todayIso(), supply_date: todayIso(), due_date: '', currency: 'AED', ex_rate: '1', reference: '', po_no: '',
    from_name: s.company_name ?? 'SWK Properties L.L.C.', from_address: corporateFooterDetails(s).address, from_trn: s.company_trn ?? '', from_phone: s.company_phone ?? '', from_email: s.company_email ?? '', from_licence: s.company_trade_license ?? '',
    bill_to_company: '', bill_to_contact: '', bill_to_phone: '', bill_to_email: '', bill_to_trn: '', bill_to_address: '', bill_to_country: 'United Arab Emirates',
    our_bank: blankBank(), client_bank: blankBank(), show_client_bank: false,
    lines: [blankLine()], discount: '', notes: '', terms: s.invoice_terms ?? 'Payment by bank transfer to the account below. Please quote the invoice number as the payment reference.', status: 'Draft', accent: '#101823', hide: [],
  })
  const [d, setD] = useState<Draft>(fresh)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<'edit' | 'preview'>('edit')

  useEffect(() => {
    const r = existing.data; if (!r) return
    const data = r.data ?? {}
    setD(x => ({ ...x, ...data, doc_type: r.doc_type, invoice_date: r.invoice_date, supply_date: r.supply_date ?? '', due_date: r.due_date ?? '', currency: r.currency, ex_rate: String(r.ex_rate ?? 1),
      bill_to_company: r.bill_to_company ?? '', bill_to_contact: r.bill_to_contact ?? '', bill_to_phone: r.bill_to_phone ?? '', bill_to_email: r.bill_to_email ?? '', bill_to_trn: r.bill_to_trn ?? '', bill_to_address: r.bill_to_address ?? '', status: r.status,
      lines: (data.lines ?? []).map((l: any) => ({ description: l.description ?? '', unit: l.unit ?? '', qty: String(l.qty ?? 1), rate: String(l.rate ?? ''), vat_pct: l.vat_exempt ? 'exempt' : String(l.vat_pct ?? 0) })),
      discount: data.discount ? String(data.discount) : '', hide: Array.isArray(data.hide) ? data.hide : [] }))
  }, [existing.data])

  const set = (p: Partial<Draft>) => setD(x => ({ ...x, ...p }))
  const setBank = (k: 'our_bank' | 'client_bank', p: Partial<Bank>) => setD(x => ({ ...x, [k]: { ...x[k], ...p } }))
  const setLine = (i: number, p: Partial<Line>) => setD(x => ({ ...x, lines: x.lines.map((l, k) => (k === i ? { ...l, ...p } : l)) }))

  const calc = useMemo(() => {
    const rows = d.lines.map(l => { const net = r2((Number(l.qty) || 0) * (Number(l.rate) || 0)); const vat = r2(net * vatNum(l.vat_pct) / 100); return { net, vat } })
    const sub = r2(rows.reduce((a, r) => a + r.net, 0)), vatRaw = r2(rows.reduce((a, r) => a + r.vat, 0))
    const disc = Math.min(sub, Math.max(0, Number(d.discount) || 0))
    const ratio = sub > 0 ? (sub - disc) / sub : 1
    const taxable = r2(sub - disc), vat = r2(vatRaw * ratio), total = r2(taxable + vat)
    const fx = d.currency === 'AED' ? 1 : Number(d.ex_rate) || 0
    const byRate = new Map<string, { taxable: number; vat: number }>()
    d.lines.forEach((l, i) => { const k = l.vat_pct; const e = byRate.get(k) ?? { taxable: 0, vat: 0 }; e.taxable += rows[i]!.net * ratio; e.vat += rows[i]!.vat * ratio; byRate.set(k, e) })
    return { rows, sub, disc, taxable, vat, total, fx, totalAed: r2(total * fx), vatAed: r2(vat * fx), byRate }
  }, [d.lines, d.discount, d.currency, d.ex_rate])

  const problems: string[] = []
  if (!d.bill_to_company.trim()) problems.push('Enter the client company / party name')
  if (d.doc_type.includes('Tax Invoice') && !d.from_trn.trim()) problems.push('Your TRN is missing (Settings → Company, or type it in "From")')
  if (d.currency !== 'AED' && !(Number(d.ex_rate) > 0)) problems.push('Enter the AED exchange rate for a foreign-currency invoice')
  if (d.our_bank.iban && !ibanValid(d.our_bank.iban)) problems.push('Our IBAN does not pass the IBAN check')
  if (d.client_bank.iban && d.show_client_bank && !ibanValid(d.client_bank.iban)) problems.push('The client IBAN does not pass the IBAN check')
  if (!d.lines.some(l => l.description.trim() && Number(l.rate))) problems.push('Add at least one line with a description and a price')

  const payload = () => ({
    doc_type: d.doc_type, invoice_date: d.invoice_date, supply_date: d.supply_date || null, due_date: d.due_date || null, currency: d.currency, ex_rate: Number(d.ex_rate) || 1,
    bill_to_company: d.bill_to_company, bill_to_contact: d.bill_to_contact || null, bill_to_phone: d.bill_to_phone || null, bill_to_email: d.bill_to_email || null, bill_to_trn: d.bill_to_trn || null, bill_to_address: d.bill_to_address || null, status: d.status,
    data: {
      reference: d.reference, po_no: d.po_no, from_name: d.from_name, from_address: d.from_address, from_trn: d.from_trn, from_phone: d.from_phone, from_email: d.from_email, from_licence: d.from_licence,
      bill_to_country: d.bill_to_country, our_bank: d.our_bank, client_bank: d.client_bank, show_client_bank: d.show_client_bank, discount: Number(d.discount) || 0, notes: d.notes, terms: d.terms, accent: d.accent, hide: d.hide,
      lines: d.lines.filter(l => l.description.trim() || Number(l.rate)).map(l => ({ description: l.description, unit: l.unit, qty: Number(l.qty) || 0, rate: Number(l.rate) || 0, vat_pct: vatNum(l.vat_pct), vat_exempt: l.vat_pct === 'exempt' })),
    },
  })
  const save = async (asCopy = false) => {
    if (problems.length) { toast.error(problems[0]!); return }
    setBusy(true)
    try {
      const r = editId && !asCopy ? await put<any>(`/api/e/custom_invoices/${editId}`, { ...payload(), version: existing.data?.version }) : await post<any>('/api/e/custom_invoices', payload())
      toast.ok(`${r.invoice_no} saved`)
      void qc.invalidateQueries({ queryKey: ['custom-invoices'] }); void qc.invalidateQueries({ queryKey: ['custom-invoice'] })
      nav(`/invoice-designer?id=${r.id}`, { replace: true })
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  /** Book the invoice in the ledger and the VAT return (a standard Tax Invoice / Credit Note with the same number). */
  const postToAccounts = async () => {
    if (!editId) return
    let credit_reason: string | undefined
    if (d.doc_type === 'Credit Note') { const r = await dlg.prompt({ title: 'Reason for the credit note', label: 'Reason (shown on the credit note)', required: true }); if (!r) return; credit_reason = r }
    else if (!(await dlg.confirm({ title: 'Post to accounts?', message: 'The invoice is booked in the ledger, receivables and the VAT return, and can no longer be edited. Corrections then need a credit note.', ok: 'Post' }))) return
    setBusy(true)
    try {
      const r = await post<{ invoice_no: string; total: number }>(`/api/finance/custom-invoices/${editId}/post`, { credit_reason })
      toast.ok(`Posted to accounts as ${r.invoice_no}`)
      void qc.invalidateQueries({ queryKey: ['custom-invoice'] }); void qc.invalidateQueries({ queryKey: ['custom-invoices'] })
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const fillCompanyBank = (id: string) => {
    const b = banks.data?.rows.find(x => String(x.id) === id); if (!b) return
    setBank('our_bank', { bank_name: b.bank_name ?? b.name ?? '', account_name: b.account_name ?? s.company_name ?? '', account_no: b.account_no ?? b.account_number ?? '', iban: b.iban ?? '', swift: b.swift ?? b.swift_code ?? '', currency: b.currency ?? 'AED', branch: b.branch ?? '' })
  }

  const editor = (
    <div className="grid content-start gap-3">
      <Card title="Document">
        <Grid>
          <Sel label="Type" value={d.doc_type} onChange={v => set({ doc_type: v })} opts={DOC_TYPES} />
          <Sel label="Status" value={d.status} onChange={v => set({ status: v })} opts={['Draft', 'Issued', 'Sent', 'Part paid', 'Paid', 'Cancelled']} />
          <Inp label="Invoice date" type="date" value={d.invoice_date} onChange={v => set({ invoice_date: v })} />
          <Inp label="Date of supply" type="date" value={d.supply_date} onChange={v => set({ supply_date: v })} />
          <Inp label="Due date" type="date" value={d.due_date} onChange={v => set({ due_date: v })} />
          <Sel label="Currency" value={d.currency} onChange={v => set({ currency: v, ex_rate: v === 'AED' ? '1' : d.ex_rate === '1' ? '' : d.ex_rate })} opts={CURRENCIES} />
          {d.currency !== 'AED' && <Inp label={`AED per 1 ${d.currency}`} type="number" value={d.ex_rate} onChange={v => set({ ex_rate: v })} />}
          <Inp label="Your reference" value={d.reference} onChange={v => set({ reference: v })} />
          <Inp label="Client PO / ref." value={d.po_no} onChange={v => set({ po_no: v })} />
        </Grid>
        <div className="mt-2 flex flex-wrap items-center gap-1.5"><span className="label m-0">Accent</span>{ACCENTS.map(c => <button key={c} type="button" aria-label={`Accent ${c}`} aria-pressed={d.accent === c} onClick={() => set({ accent: c })} className={cls('h-6 w-6 rounded-full border-2', d.accent === c ? 'border-[var(--cb-text)]' : 'border-transparent')} style={{ background: c }} />)}</div>
      </Card>
      <Card title="From (your company)">
        <Grid>
          <Inp label="Company name" value={d.from_name} onChange={v => set({ from_name: v })} wide />
          <Inp label="TRN" value={d.from_trn} onChange={v => set({ from_trn: v })} />
          <Inp label="Trade licence no." value={d.from_licence} onChange={v => set({ from_licence: v })} />
          <Inp label="Phone" value={d.from_phone} onChange={v => set({ from_phone: v })} />
          <Inp label="Email" value={d.from_email} onChange={v => set({ from_email: v })} />
          <Area label="Address" value={d.from_address} onChange={v => set({ from_address: v })} />
        </Grid>
      </Card>
      <Card title="Bill to (client / party)" icon={<UserRound size={15} />}>
        <Grid>
          <Inp label="Company / party name *" value={d.bill_to_company} onChange={v => set({ bill_to_company: v })} wide />
          <Inp label="Concerned person" value={d.bill_to_contact} onChange={v => set({ bill_to_contact: v })} />
          <Inp label="Contact number" value={d.bill_to_phone} onChange={v => set({ bill_to_phone: v })} />
          <Inp label="Email" type="email" value={d.bill_to_email} onChange={v => set({ bill_to_email: v })} />
          <Inp label="Client TRN (if VAT registered)" value={d.bill_to_trn} onChange={v => set({ bill_to_trn: v })} />
          <Inp label="Country" value={d.bill_to_country} onChange={v => set({ bill_to_country: v })} />
          <Area label="Address" value={d.bill_to_address} onChange={v => set({ bill_to_address: v })} />
        </Grid>
      </Card>
      <Card title="Lines">
        <div className="grid gap-2">
          {d.lines.map((l, i) => (
            <div key={i} className="grid grid-cols-12 gap-1.5 rounded-[14px] bg-[var(--cb-glass-2)] p-2 shadow-[inset_0_0_0_1px_var(--cb-line)]">
              <input className="input col-span-12 sm:col-span-12" placeholder="Description (e.g. Brokerage commission — Unit 1204, Marina Gate 2)" value={l.description} onChange={e => setLine(i, { description: e.target.value })} aria-label={`Line ${i + 1} description`} />
              <input className="input col-span-4 sm:col-span-2" placeholder="Unit" value={l.unit} onChange={e => setLine(i, { unit: e.target.value })} aria-label="Unit" />
              <input className="input col-span-3 sm:col-span-2" type="number" min={0} step="any" placeholder="Qty" value={l.qty} onChange={e => setLine(i, { qty: e.target.value })} aria-label="Quantity" />
              <input className="input col-span-5 sm:col-span-3" type="number" min={0} step="0.01" placeholder="Unit price" value={l.rate} onChange={e => setLine(i, { rate: e.target.value })} aria-label="Unit price" />
              <select className="select col-span-6 sm:col-span-3" value={l.vat_pct} onChange={e => setLine(i, { vat_pct: e.target.value })} aria-label="VAT">{VAT_OPTS.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
              <span className="col-span-4 flex items-center justify-end text-[13px] font-bold tabular-nums sm:col-span-1">{fmtMoney(calc.rows[i]?.net ?? 0)}</span>
              <button type="button" className="btn ghost icon sm col-span-2 sm:col-span-1" aria-label="Remove line" disabled={d.lines.length === 1} onClick={() => set({ lines: d.lines.filter((_, k) => k !== i) })}><Trash2 size={14} /></button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn outline sm" onClick={() => set({ lines: [...d.lines, blankLine()] })}><Plus size={14} /> Add line</button>
            <label className="ml-auto flex items-center gap-2 text-[12.5px] font-semibold">Discount ({d.currency})<input className="input w-32" type="number" min={0} step="0.01" value={d.discount} onChange={e => set({ discount: e.target.value })} /></label>
          </div>
        </div>
      </Card>
      <Card title="Our bank account (for payment)" icon={<Landmark size={15} />}>
        {(banks.data?.rows.length ?? 0) > 0 && (
          <label className="mb-2 grid gap-1"><span className="label">Fill from a company bank account</span>
            <select className="select" defaultValue="" onChange={e => fillCompanyBank(e.target.value)}><option value="">Choose…</option>{banks.data!.rows.map(b => <option key={b.id} value={b.id}>{b._title ?? b.name ?? b.bank_name} {b.iban ? `· ${b.iban}` : ''}</option>)}</select>
          </label>
        )}
        <BankFields b={d.our_bank} onChange={p => setBank('our_bank', p)} />
      </Card>
      <Card title="Client / party account details" icon={<Landmark size={15} />}>
        <label className="flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" checked={d.show_client_bank} onChange={e => set({ show_client_bank: e.target.checked })} /> Show the client's own bank account on the invoice (refund, payout or remittance)</label>
        {d.show_client_bank && <div className="mt-2"><BankFields b={d.client_bank} onChange={p => setBank('client_bank', p)} /></div>}
      </Card>
      <Card title="Show on the invoice">
        <p className="cbx-faint m-0 mb-2 text-[12.5px]">Hide any part before you save, print, download or send. The preview updates as you click.</p>
        <div className="flex flex-wrap gap-1.5">{SECTIONS.map(([k, l]) => { const on = !d.hide.includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => set({ hide: on ? [...d.hide, k] : d.hide.filter(x => x !== k) })} className={cls('h-7 rounded-full px-2.5 text-[12px] font-semibold', on ? 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)]' : 'bg-[var(--cb-well)] text-[var(--cb-faint)] line-through')}>{l}</button> })}</div>
      </Card>
      <Card title="Notes & terms">
        <Grid>
          <Area label="Notes (shown on the invoice)" value={d.notes} onChange={v => set({ notes: v })} />
          <Area label="Terms & conditions" value={d.terms} onChange={v => set({ terms: v })} />
        </Grid>
      </Card>
    </div>
  )

  return (
    <div className="mx-auto grid max-w-[1500px] gap-4 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="cbx-faint m-0 text-[12.5px] font-semibold">Accounts</p>
          <h1 className="cbx-title">{editId ? (existing.data?.invoice_no ?? 'Invoice') : 'New invoice'}</h1>
          <p className="cbx-muted m-0 mt-1 text-[13.5px]">UAE tax invoice with VAT, TRN, IBAN / SWIFT (IFSC for India) and the client's account details. Preview it, save it, print or save as PDF.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="cbx-seg xl:hidden" role="tablist" aria-label="Mode"><button type="button" role="tab" aria-selected={tab === 'edit'} onClick={() => setTab('edit')}>Edit</button><button type="button" role="tab" aria-selected={tab === 'preview'} onClick={() => setTab('preview')}><Eye size={13} /> Preview</button></div>
          {editId && <button type="button" className="btn outline" onClick={() => { nav('/invoice-designer'); setD(fresh()) }}><FilePlus2 size={15} /> New</button>}
          {editId && <button type="button" className="btn outline" disabled={busy} onClick={() => void save(true)}><Copy size={15} /> Save as copy</button>}
          <button type="button" className="btn outline" onClick={printRoot}><Printer size={15} /> Print / PDF</button>
          {editId && existing.data?.ledger_invoice_id
            ? <Link to={`/e/invoices/${existing.data.ledger_invoice_id}`} className="btn outline no-underline"><BookCheck size={15} /> In accounts: {existing.data._labels?.ledger_invoice_id ?? 'tax invoice'}</Link>
            : editId && can('finance', 'edit') && !['Proforma Invoice', 'Quotation'].includes(d.doc_type) && <button type="button" className="btn outline" disabled={busy} onClick={() => void postToAccounts()}><BookCheck size={15} /> Post to accounts</button>}
          <button type="button" className="btn" disabled={busy} onClick={() => void save()}><Save size={15} /> {busy ? 'Saving…' : 'Save invoice'}</button>
        </div>
      </header>
      {problems.length > 0 && <div className="cbx-pane flex flex-wrap gap-1.5 p-3 text-[12.5px]"><b className="mr-1">Before saving:</b>{problems.map(p => <span key={p} className="cbx-chip warn">{p}</span>)}</div>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,820px)]">
        <div className={cls(tab === 'preview' && 'max-xl:hidden')}>{editor}</div>
        <div className={cls('grid content-start gap-3', tab === 'edit' && 'max-xl:hidden')}>
          <div className="overflow-x-auto xl:sticky xl:top-2"><InvoicePreview d={d} calc={calc} invoiceNo={existing.data?.invoice_no} /></div>
          <div className="cbx-pane p-4">
            <h2 className="cbx-h2 mb-2">Saved invoices</h2>
            {(saved.data?.rows.length ?? 0) === 0 ? <p className="cbx-faint m-0 text-sm">None yet.</p> : (
              <ul className="m-0 grid list-none gap-1 p-0">
                {saved.data!.rows.map(r => (
                  <li key={r.id}><Link to={`/invoice-designer?id=${r.id}`} className={cls('flex flex-wrap items-center gap-2 rounded-[12px] px-2.5 py-1.5 text-inherit no-underline hover:bg-[var(--cb-well)]', r.id === editId && 'bg-[var(--cb-well)]')}>
                    <b className="text-[13px]">{r.invoice_no}</b><span className="cbx-faint truncate text-[12.5px]">{r.bill_to_company}</span><span className="cbx-chip ml-auto">{r.status}</span><b className="text-[12.5px] tabular-nums">{r.currency} {fmtMoney(r.total)}</b>
                  </Link></li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ the printed invoice */
function InvoicePreview({ d, calc, invoiceNo }: { d: Draft; calc: any; invoiceNo?: string }) {
  const ccy = d.currency
  const money = (n: number) => fmtMoney(n)
  const isTax = d.doc_type.includes('Tax Invoice') || d.doc_type === 'Credit Note'
  const show = (k: string) => !d.hide.includes(k)
  const bankRows = (b: Bank) => ([['Bank', b.bank_name], ['Account name', b.account_name], ['Account no.', b.account_no], ['IBAN', b.iban], ['SWIFT / BIC', b.swift], ['IFSC (India)', b.ifsc], ['Branch', b.branch], ['Currency', b.currency], ['Country', b.country]] as const).filter(([, v]) => v)
  return (
    <article data-print-root className="relative mx-auto flex min-h-[1123px] w-[794px] min-w-[794px] flex-col overflow-hidden bg-white px-[53px] pb-0 pt-0 text-[12px] leading-[1.45] text-[#101823] shadow-[0_0_0_1px_rgba(0,0,0,.08),0_24px_60px_-24px_rgba(0,0,0,.35)]" style={{ fontFamily: "Inter,'Segoe UI',Arial,sans-serif", WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
      {show('watermark') && <img src={BRAND.letterhead.watermark} alt="" className="pointer-events-none absolute left-1/2 top-1/2 w-[340px] -translate-x-1/2 -translate-y-[46%] opacity-50" />}
      {show('letterhead') && <>
        <img src={BRAND.letterhead.topBand} alt="" className="-mx-[53px] block h-[20px] w-[794px] max-w-none" />
        <header className="relative mt-[26px] flex items-center justify-between gap-6">
          <img src={BRAND.logoPrint} alt={d.from_name} className="h-[64px] w-auto object-contain object-left" />
          <div className="flex flex-col items-end text-right text-[10px] leading-[1.55] text-[#4c5a65]">
            <b className="mb-0.5 text-[12.5px] font-extrabold uppercase tracking-[0.16em] text-[#101823]">{d.from_name}</b>
            {d.from_address.split('\n').map((x, i) => <span key={i}>{x}</span>)}
            <span>{[d.from_phone, d.from_email].filter(Boolean).join('  |  ')}</span>
            {d.from_trn && <span><b className="text-[#235576]">TRN</b> {d.from_trn}</span>}
          </div>
        </header>
        <img src={BRAND.letterhead.headerRule} alt="" className="mt-[14px] block h-[4px] w-full" />
      </>}
      <div className="relative mt-5 flex items-start justify-between gap-6">
        <div>
          <h1 className="m-0 text-[24px] font-extrabold uppercase tracking-[0.08em]" style={{ color: d.accent }}>{d.doc_type}</h1>
          {isTax && show('arabic') && <p className="m-0 text-[11px] opacity-70" dir="rtl">{d.doc_type === 'Credit Note' ? 'إشعار دائن ضريبي' : 'فاتورة ضريبية'}</p>}
        </div>
        <dl className="m-0 grid grid-cols-[auto_auto] justify-end gap-x-3 gap-y-0.5 text-[11px]">
          <dt className="font-extrabold tracking-[0.04em] text-[#235576]">REF:</dt><dd className="m-0 font-bold">{invoiceNo ?? 'Assigned on save'}</dd>
          <dt className="font-extrabold tracking-[0.04em] text-[#235576]">DATE:</dt><dd className="m-0">{d.invoice_date}</dd>
          {d.supply_date && <><dt className="opacity-60">Date of supply</dt><dd className="m-0">{d.supply_date}</dd></>}
          {d.due_date && <><dt className="opacity-60">Due</dt><dd className="m-0">{d.due_date}</dd></>}
          {d.reference && <><dt className="opacity-60">Reference</dt><dd className="m-0">{d.reference}</dd></>}
          {d.po_no && <><dt className="opacity-60">Client PO</dt><dd className="m-0">{d.po_no}</dd></>}
        </dl>
      </div>

      <section className="relative mt-4 grid grid-cols-2 gap-6">
        <div>
          <p className="m-0 mb-1 text-[10.5px] font-bold uppercase tracking-[0.08em] opacity-55">Bill to</p>
          <b className="block text-[13.5px]">{d.bill_to_company || 'Client company / party'}</b>
          {d.bill_to_contact && <span className="block">Attn: {d.bill_to_contact}</span>}
          {d.bill_to_address && <span className="block whitespace-pre-wrap opacity-80">{d.bill_to_address}</span>}
          {d.bill_to_country && <span className="block opacity-80">{d.bill_to_country}</span>}
          <span className="block opacity-80">{[d.bill_to_phone, d.bill_to_email].filter(Boolean).join(' · ')}</span>
          {d.bill_to_trn && <span className="block"><b>Client TRN:</b> {d.bill_to_trn}</span>}
        </div>
        <div className="rounded-[10px] p-3 text-right" style={{ background: `${d.accent}0d` }}>
          <p className="m-0 text-[10.5px] font-bold uppercase tracking-[0.08em] opacity-55">Amount due</p>
          <p className="m-0 text-[24px] font-bold tracking-[-0.02em]">{ccy} {money(calc.total)}</p>
          {ccy !== 'AED' && calc.fx > 0 && <p className="m-0 text-[11.5px] opacity-75">AED {money(calc.totalAed)} at {calc.fx} AED / {ccy}</p>}
        </div>
      </section>

      <table className="mt-5 w-full border-collapse text-[11.5px]">
        <thead><tr className="text-left text-[10.5px] uppercase tracking-[0.06em] text-white" style={{ background: d.accent }}>
          <th className="px-2 py-2">#</th><th className="px-2 py-2">Description</th><th className="px-2 py-2">Unit</th><th className="px-2 py-2 text-right">Qty</th><th className="px-2 py-2 text-right">Unit price</th><th className="px-2 py-2 text-right">Taxable</th><th className="px-2 py-2 text-right">VAT</th><th className="px-2 py-2 text-right">VAT amt</th><th className="px-2 py-2 text-right">Total ({ccy})</th>
        </tr></thead>
        <tbody>
          {d.lines.map((l, i) => {
            const r = calc.rows[i] ?? { net: 0, vat: 0 }
            return (
              <tr key={i} className="border-b border-black/10 align-top">
                <td className="px-2 py-2 opacity-60">{i + 1}</td><td className="px-2 py-2 whitespace-pre-wrap">{l.description || '—'}</td><td className="px-2 py-2">{l.unit}</td>
                <td className="px-2 py-2 text-right tabular-nums">{l.qty}</td><td className="px-2 py-2 text-right tabular-nums">{money(Number(l.rate) || 0)}</td><td className="px-2 py-2 text-right tabular-nums">{money(r.net)}</td>
                <td className="px-2 py-2 text-right">{l.vat_pct === 'exempt' ? 'Exempt' : `${l.vat_pct}%`}</td><td className="px-2 py-2 text-right tabular-nums">{money(r.vat)}</td><td className="px-2 py-2 text-right font-semibold tabular-nums">{money(r.net + r.vat)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <section className="mt-3 grid grid-cols-[1fr_300px] gap-6">
        <div className="grid content-start gap-2">
          {show('words') && <p className="m-0"><b>Amount in words:</b> {amountInWords(calc.total, ccy)}</p>}
          {show('vat_summary') && [...calc.byRate.entries()].length > 1 && (
            <table className="w-full border-collapse text-[11px]"><thead><tr className="text-left opacity-60"><th className="py-1">VAT summary</th><th className="py-1 text-right">Taxable</th><th className="py-1 text-right">VAT</th></tr></thead>
              <tbody>{[...calc.byRate.entries()].map(([k, v]: [string, any]) => <tr key={k} className="border-t border-black/10"><td className="py-1">{k === 'exempt' ? 'Exempt' : `${k}%`}</td><td className="py-1 text-right tabular-nums">{money(v.taxable)}</td><td className="py-1 text-right tabular-nums">{money(v.vat)}</td></tr>)}</tbody></table>
          )}
        </div>
        <dl className="m-0 grid gap-1 text-[12px]">
          <Row l="Subtotal" v={`${ccy} ${money(calc.sub)}`} />
          {calc.disc > 0 && <Row l="Discount" v={`− ${ccy} ${money(calc.disc)}`} />}
          <Row l="Total excl. VAT" v={`${ccy} ${money(calc.taxable)}`} />
          <Row l="VAT" v={`${ccy} ${money(calc.vat)}`} />
          {ccy !== 'AED' && calc.fx > 0 && <Row l="VAT in AED" v={`AED ${money(calc.vatAed)}`} />}
          <div className="mt-1 flex justify-between border-t-2 pt-1.5 text-[14px] font-bold" style={{ borderColor: d.accent }}><dt>Total incl. VAT</dt><dd className="m-0 tabular-nums">{ccy} {money(calc.total)}</dd></div>
        </dl>
      </section>

      <section className={cls('mt-5 grid gap-4', d.show_client_bank ? 'grid-cols-2' : 'grid-cols-1')}>
        {show('our_bank') && bankRows(d.our_bank).length > 0 && <BankBox title="Pay to (our bank account)" rows={bankRows(d.our_bank)} accent={d.accent} />}
        {d.show_client_bank && bankRows(d.client_bank).length > 0 && <BankBox title="Client / party account details" rows={bankRows(d.client_bank)} accent={d.accent} />}
      </section>

      {((d.notes && show('notes')) || (d.terms && show('terms'))) && (
        <section className="relative mt-4 grid gap-2 text-[11px]">
          {d.notes && show('notes') && <p className="m-0 whitespace-pre-wrap"><b>Notes:</b> {d.notes}</p>}
          {d.terms && show('terms') && <p className="m-0 whitespace-pre-wrap opacity-80"><b>Terms:</b> {d.terms}</p>}
        </section>
      )}
      <div className="relative mt-auto pt-8">
        {(show('legal') || show('signatory')) && <div className="flex items-end justify-between gap-6 text-[10.5px]">
          <span className="opacity-70">{show('legal') ? <>{isTax ? 'This is a tax invoice issued under UAE Federal Decree-Law No. 8 of 2017 on VAT.' : 'This document is not a tax invoice.'} System-generated by SWK OS.</> : null}</span>
          {show('signatory') && <span className="min-w-[200px] border-t border-[#101823]/40 pt-1 text-center"><b className="block text-[11px]">Authorized Signatory</b><span className="text-[#235576]">{d.from_name}</span></span>}
        </div>}
        {show('footer') && <LetterFooter d={d} />}
      </div>
    </article>
  )
}

/** The letterhead footer: diamond rule, Headquarters / Direct contact / Regulatory, bottom band. */
function LetterFooter({ d }: { d: Draft }) {
  const { meta } = useMeta()
  const c = corporateFooterDetails(meta?.settings ?? {})
  const [a1, a2] = letterheadAddressLines(c.address)
  const head = 'mb-0.5 text-[8px] font-extrabold uppercase tracking-[0.18em] text-[#101823]'
  return (
    <footer className="mt-6 text-[8.5px] leading-[1.55] text-[#4c5a65]">
      <img src={BRAND.letterhead.footerRule} alt="" className="mb-1.5 block h-[9px] w-full" />
      <div className="grid grid-cols-3 gap-3">
        <div><p className={head}>Headquarters</p><p className="m-0">{a1}</p><p className="m-0">{a2}</p></div>
        <div className="text-center"><p className={head}>Direct contact</p><p className="m-0">{[d.from_phone || c.phone, d.from_email || c.email].filter(Boolean).join('  |  ')}</p><p className="m-0 font-bold text-[#235576]">{c.websites[0]}</p></div>
        <div className="text-right"><p className={head}>Regulatory</p><p className="m-0">DED License: {d.from_licence || c.tradeLicense}</p><p className="m-0">RERA ORN: {c.orn}  |  Dubai, UAE</p></div>
      </div>
      <img src={BRAND.letterhead.bottomBand} alt="" className="-mx-[53px] mt-3 block h-[16px] w-[794px] max-w-none" />
    </footer>
  )
}

function Row({ l, v }: { l: string; v: string }) { return <div className="flex justify-between gap-3"><dt className="opacity-70">{l}</dt><dd className="m-0 tabular-nums">{v}</dd></div> }
function BankBox({ title, rows, accent }: { title: string; rows: readonly (readonly [string, string])[]; accent: string }) {
  return (
    <div className="rounded-[10px] border p-3" style={{ borderColor: `${accent}40` }}>
      <p className="m-0 mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.08em] opacity-60">{title}</p>
      <dl className="m-0 grid grid-cols-[110px_1fr] gap-x-2 gap-y-0.5 text-[11.5px]">{rows.flatMap(([k, v]) => [<dt key={`${k}-t`} className="opacity-60">{k}</dt>, <dd key={`${k}-d`} className="m-0 font-semibold">{v}</dd>])}</dl>
    </div>
  )
}

/* ------------------------------------------------------------------ editor bits */
function Card({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return <section className="cbx-pane p-4"><h2 className="cbx-h2 mb-2.5 flex items-center gap-2">{icon}{title}</h2>{children}</section>
}
function Grid({ children }: { children: ReactNode }) { return <div className="grid gap-2.5 sm:grid-cols-2">{children}</div> }
function Inp({ label, value, onChange, type = 'text', wide }: { label: string; value: string; onChange: (v: string) => void; type?: string; wide?: boolean }) {
  return <label className={cls('grid gap-1', wide && 'sm:col-span-2')}><span className="label">{label}</span><input className="input" type={type} value={value} onChange={e => onChange(e.target.value)} /></label>
}
function Area({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label className="grid gap-1 sm:col-span-2"><span className="label">{label}</span><textarea className="textarea" rows={2} value={value} onChange={e => onChange(e.target.value)} /></label>
}
function Sel({ label, value, onChange, opts }: { label: string; value: string; onChange: (v: string) => void; opts: string[] }) {
  return <label className="grid gap-1"><span className="label">{label}</span><select className="select" value={value} onChange={e => onChange(e.target.value)}>{opts.map(o => <option key={o}>{o}</option>)}</select></label>
}
function BankFields({ b, onChange }: { b: Bank; onChange: (p: Partial<Bank>) => void }) {
  const india = /india/i.test(b.country) || b.currency === 'INR' || !!b.ifsc
  const hint = (ok: boolean, txt: string) => <span className={cls('text-[11px] font-semibold', ok ? 'text-[var(--cb-up)]' : 'text-[var(--cb-down)]')}>{txt}</span>
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      <Inp label="Bank name" value={b.bank_name} onChange={v => onChange({ bank_name: v })} />
      <Inp label="Account name (beneficiary)" value={b.account_name} onChange={v => onChange({ account_name: v })} />
      <Inp label="Account number" value={b.account_no} onChange={v => onChange({ account_no: v })} />
      <label className="grid gap-1"><span className="label">IBAN</span><input className="input font-mono" value={b.iban} placeholder="AE07 0331 2345 6789 0123 456" onChange={e => onChange({ iban: e.target.value.toUpperCase() })} />{b.iban && hint(ibanValid(b.iban), ibanValid(b.iban) ? 'IBAN check passed' : 'IBAN check failed — please re-check')}</label>
      <label className="grid gap-1"><span className="label">SWIFT / BIC</span><input className="input font-mono" value={b.swift} placeholder="EBILAEAD" onChange={e => onChange({ swift: e.target.value.toUpperCase() })} />{b.swift && hint(swiftValid(b.swift), swiftValid(b.swift) ? 'Valid SWIFT format' : '8 or 11 characters, e.g. EBILAEAD')}</label>
      <Inp label="Branch" value={b.branch} onChange={v => onChange({ branch: v })} />
      <Sel label="Account currency" value={b.currency} onChange={v => onChange({ currency: v })} opts={CURRENCIES} />
      <Inp label="Bank country" value={b.country} onChange={v => onChange({ country: v })} />
      {india ? (
        <label className="grid gap-1 sm:col-span-2"><span className="label">IFSC (India)</span><input className="input font-mono" value={b.ifsc} placeholder="HDFC0001234" onChange={e => onChange({ ifsc: e.target.value.toUpperCase() })} />{b.ifsc && hint(ifscValid(b.ifsc), ifscValid(b.ifsc) ? 'Valid IFSC format' : '11 characters: 4 letters, 0, 6 letters/digits')}</label>
      ) : (
        <button type="button" className="btn ghost sm justify-self-start" onClick={() => onChange({ country: 'India', currency: 'INR' })}>+ Indian bank account (IFSC)</button>
      )}
    </div>
  )
}
