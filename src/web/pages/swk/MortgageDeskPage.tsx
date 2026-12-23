import { useEffect, useMemo, useState } from 'react'
import { CustomSelect } from '../../components/CustomSelect'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  CreditCard,
  Edit3,
  FileText,
  Landmark,
  PhoneCall,
  Plus,
  Printer,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react'
import { get, post, put, upload } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { BracketLink, SwissHeroHeader } from '../../components/ui/SwissPrimitives'
import { AttachmentChips, FormAttachmentField } from '../../components/FormAttachmentField'

const aed = (n: number) => 'AED ' + Math.round(Number(n) || 0).toLocaleString('en-US')
const USD_AED_PEG = 3.6725

type DeskTab = 'client-info' | 'cto-balance' | 'bank-rates' | 'schedules'
type BorrowerKind = 'salaried' | 'self-employed' | 'non-resident'

interface BankRateRow {
  bank: string
  type: string
  fixed_2y: string
  fixed_3y: string
  fixed_5y: string
  follow_on: string
  max_ltv_res: string
  max_ltv_nonres: string
  valuation_fee: string
  sla_days: number
  notes?: string
}

interface CtoRow {
  month: string
  credits: number
  minBalance: number
  avgBalance: number
}

interface StatementRead {
  currency: string
  lines: number
  scanned: boolean
  months: { month: string; credits: number; minBalance: number | null; avgBalance: number | null; partial: boolean }[]
  salary: { months: number; average: number } | null
  returnedCheques: number
  checks: { key: string; label: string; ok: boolean; detail: string }[]
  notes: string[]
}

const CLIENT_INFO_GUIDES: Record<
  BorrowerKind,
  {
    title: string
    subtitle: string
    keyRules: Array<{ label: string; value: string }>
    documents: Array<{ id: string; item: string; note: string; required: boolean }>
    tips: string[]
  }
> = {
  salaried: {
    title: 'Salaried Applicant — Required Information & Documents',
    subtitle: 'Complete checklist and UAE Central Bank eligibility rules to give directly to salaried employees.',
    keyRules: [
      { label: 'Max LTV (First Home ≤ AED 5M)', value: '80% Expat · 85% UAE National' },
      { label: 'Max LTV (> AED 5M / 2nd Home)', value: '70% (>5M) · 60%–65% (2nd Home)' },
      { label: 'CBUAE DBR Limit', value: '50% max incl. +2% stress & 5% CC limits' },
      { label: 'Min Salary & Probation', value: 'AED 15,000/mo · Min 6 months employed' },
      { label: 'Max Age at Maturity', value: '65 yrs (Expat) · 70 yrs (UAE National)' },
      { label: 'Max Loan Tenure', value: 'Up to 25 years' },
    ],
    documents: [
      { id: 'sal-id', item: 'Passport, UAE Residence Visa & Emirates ID (front & back)', note: 'Valid for at least 3–6 months', required: true },
      { id: 'sal-cert', item: 'Salary Certificate addressed to the Bank', note: 'Issued within the last 30 days showing joining date & monthly breakdown', required: true },
      { id: 'sal-payslips', item: 'Last 6 Months Payslips', note: 'Required if variable allowances, bonus, or commission are included', required: true },
      { id: 'sal-bank', item: 'Last 6 Months Personal Bank Statements (Salary Account)', note: 'Official PDF e-statements showing continuous salary credits', required: true },
      { id: 'sal-liab', item: 'Existing Loan / Credit Card Statements & AECB Consent', note: '5% of all credit card limits count toward monthly DBR', required: true },
      { id: 'sal-addr', item: 'Proof of Address (Ejari / DEWA Bill / Tenancy Contract)', note: 'Recent utility bill or registered Ejari', required: true },
      { id: 'sal-dp', item: 'Down Payment & Closing Cost Source of Funds', note: 'Savings statement showing 20% down payment + ~7% closing fees', required: true },
      { id: 'sal-prop', item: 'Signed Form F / MOU + Seller Title Deed (once property chosen)', note: 'Needed to trigger bank valuation & Final Offer Letter (FOL)', required: false },
    ],
    tips: [
      'Reduce unused credit card limits BEFORE applying — every AED 100,000 reduced frees AED 5,000/month DBR (~AED 740k extra mortgage capacity).',
      'Fixed allowances (housing/transport) count 100%; regular bonuses/commissions typically require 12–24 months history and count at 50%–75%.',
      'Pre-approval is typically valid for 60–90 days and takes 3–5 working days once all documents are submitted cleanly.',
    ],
  },
  'self-employed': {
    title: 'Self-Employed / Business Owner — Required Information & Documents',
    subtitle: 'Full documentation, Credit Turnover (CTO), and Average Balance guide for UAE company owners & partners.',
    keyRules: [
      { label: 'Max LTV (Full-Doc Resident)', value: '80% (≤ AED 5M) · 70% (> AED 5M)' },
      { label: 'Low-Doc / CTO Program LTV', value: '50%–60% LTV (up to AED 2.0M loan)' },
      { label: 'Min Company Vintage', value: '2–3 years active UAE Trade License' },
      { label: 'CTO & Avg Balance Rule', value: '≥ AED 40k/mo credits · ≥ AED 15k min bal' },
      { label: 'Max Age at Maturity', value: '70 years (Self-Employed)' },
      { label: 'Max Loan Tenure', value: 'Up to 25 years' },
    ],
    documents: [
      { id: 'se-id', item: 'Passport, UAE Residence Visa & Emirates ID (all partners/shareholders)', note: 'Clear colour scans of all pages', required: true },
      { id: 'se-tl', item: 'Valid Trade License + Memorandum of Association (MOA) / Share Certificate', note: 'Shows shareholding % and min 2 years business continuity', required: true },
      { id: 'se-co-bank', item: 'Last 6–12 Months Company Bank Statements (All Active Accounts)', note: 'Official PDF e-statements for Credit Turnover (CTO) & Average Balance analysis', required: true },
      { id: 'se-per-bank', item: 'Last 6 Months Personal Bank Statements', note: 'Shows salary/dividend drawings and maintained average balance', required: true },
      { id: 'se-audit', item: 'Last 2 Years Audited Financial Statements (P&L + Balance Sheet)', note: 'Mandatory for Full-Doc 80% LTV; optional for Low-Doc CTO programs', required: true },
      { id: 'se-vat', item: 'Last 4 Quarters FTA VAT Returns + Corporate Tax Registration (TRN)', note: 'Cross-checked by bank credit team against bank statement CTO', required: true },
      { id: 'se-liab', item: 'Company & Personal Liability Schedule + AECB Report', note: 'Zero recent cheque bounces (inward cheque return check)', required: true },
      { id: 'se-addr', item: 'Office Ejari + Residential Ejari / DEWA + Company Profile', note: 'Plus sample client invoices / contracts if requested by bank', required: false },
    ],
    tips: [
      'Banks exclude inter-account transfers and related-party transfers when computing Credit Turnover (CTO).',
      'Zero bounced cheques in the last 6–12 months is critical — even 1 returned cheque can delay credit sign-off.',
      'Use the Bank statement check to see if the client qualifies before submitting to a bank.',
    ],
  },
  'non-resident': {
    title: 'Non-Resident Investor — Required Information & Documents',
    subtitle: 'Cross-border documentation and bank statement balance requirements for overseas buyers.',
    keyRules: [
      { label: 'Max LTV (Non-Resident)', value: '50%–60% LTV (Ready Properties)' },
      { label: 'Min Monthly Inflows (CTO)', value: '≥ AED 40,000/mo equivalent' },
      { label: 'Min Maintained Balance', value: '≥ AED 15k month-end · ≥ AED 25k avg' },
      { label: 'Indicative Non-Res Cap', value: 'Up to AED 2.2M–5.0M depending on bank' },
      { label: 'Max Loan Tenure', value: '15–20 years (bank dependent)' },
      { label: 'Golden Visa Threshold', value: 'Property ≥ AED 2,000,000' },
    ],
    documents: [
      { id: 'nr-id', item: 'Valid Passport Copy (Home Country)', note: 'Minimum 6 months validity', required: true },
      { id: 'nr-bank', item: 'Last 6 Months Home-Country Personal Bank Statements', note: 'In English or certified translation; USD/GBP/EUR converted at peg', required: true },
      { id: 'nr-inc', item: 'Employment Letter + 6 Payslips OR Business Registration + Tax Returns', note: 'Proves stable overseas income', required: true },
      { id: 'nr-credit', item: 'Home-Country Credit Bureau Report (Equifax / Experian / TransUnion)', note: 'Issued within the last 30 days', required: true },
      { id: 'nr-addr', item: 'Proof of Overseas Residential Address (Utility Bill)', note: 'Within last 3 months', required: true },
    ],
    tips: [
      'Keep overall 6-month average balance above AED 25,000 (USD 6,810) and never dip below AED 15,000 at month end.',
      'Funds for down payment & closing costs should sit in a clean traceable bank account for 30+ days.',
    ],
  },
}

const CREDIT_ANALYST_CHECKS = [
  'Opening & closing balances match seamlessly across all 6–12 months',
  'Zero inward cheque returns / bounced cheques in the last 6–12 months',
  'Inter-account & related-party transfers excluded from Credit Turnover (CTO)',
  'Hidden recurring debits checked (auto loans, personal loans, credit cards)',
  'Minimum month-end balance (≥ AED 15k) & average balance stability verified',
  'Client / revenue concentration risk reviewed (no single-payer dependency)',
  'Authentic bank e-Statements / official stamped PDFs verified',
]

function parseRatePct(s: string, fallback = 3.99): number {
  const m = String(s || '').match(/(\d+(?:\.\d+)?)/)
  return m ? Number(m[1]) : fallback
}

function calcMaxLoanFromEmi(maxEmi: number, annualRatePct: number, tenureYears: number): number {
  if (maxEmi <= 0 || tenureYears <= 0) return 0
  const n = Math.round(tenureYears * 12)
  const r = annualRatePct / 100 / 12
  if (r <= 0) return Math.floor(maxEmi * n)
  return Math.floor((maxEmi * (Math.pow(1 + r, n) - 1)) / (r * Math.pow(1 + r, n)))
}

export default function MortgageDeskPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [activeTab, setActiveTab] = useState<DeskTab>('client-info')
  const [borrowerKind, setBorrowerKind] = useState<BorrowerKind>('salaried')
  const [clientNameForSheet, setClientNameForSheet] = useState('')
  const [docChecks, setDocChecks] = useState<Record<string, boolean>>({})

  // CTO & Average Balance Analyzer state
  const [currency, setCurrency] = useState<'AED' | 'USD'>('AED')
  const [profitMarginPct, setProfitMarginPct] = useState(25)
  const [ctoRows, setCtoRows] = useState<CtoRow[]>([
    { month: 'Month 1', credits: 48_000, minBalance: 18_500, avgBalance: 29_000 },
    { month: 'Month 2', credits: 52_000, minBalance: 21_000, avgBalance: 31_000 },
    { month: 'Month 3', credits: 44_500, minBalance: 16_000, avgBalance: 27_000 },
    { month: 'Month 4', credits: 51_000, minBalance: 19_500, avgBalance: 30_500 },
    { month: 'Month 5', credits: 46_000, minBalance: 17_200, avgBalance: 28_400 },
    { month: 'Month 6', credits: 54_000, minBalance: 22_000, avgBalance: 33_800 },
  ])
  const [dailyBalancesRaw, setDailyBalancesRaw] = useState('25000, 25000, 28000, 27500, 31000, 31000, 29500')
  const [reading, setReading] = useState(false)
  const [statement, setStatement] = useState<StatementRead | null>(null)
  async function readStatementFile(file: File | undefined) {
    if (!file) return
    setReading(true)
    try {
      const r: StatementRead = await upload([file], {}, '/api/mortgage-desk/read-statement')
      setCurrency(r.currency === 'USD' ? 'USD' : 'AED')
      setCtoRows(r.months.map(m => ({ month: m.partial ? `${m.month} (part)` : m.month, credits: Math.round(m.credits), minBalance: Math.round(m.minBalance ?? 0), avgBalance: Math.round(m.avgBalance ?? 0) })))
      setStatement(r)
      toast.ok(`${r.lines} lines read, ${r.months.length} months filled in`)
    } catch (e: any) { toast.error(e.message) } finally { setReading(false) }
  }
  const [analystChecks, setAnalystChecks] = useState<Record<string, boolean>>({})
  const [ccCards, setCcCards] = useState([
    { bank: 'Emirates NBD / EIB', oldLimit: 70_000, newLimit: 20_000 },
    { bank: 'Mashreq', oldLimit: 35_000, newLimit: 15_000 },
    { bank: 'ADCB / FAB', oldLimit: 25_000, newLimit: 10_000 },
  ])

  // CBUAE Stress Test & Cash-to-Close Calculator
  const [propPrice, setPropPrice] = useState(2_000_000)
  const [ltvPct, setLtvPct] = useState(80)
  const [ratePct, setRatePct] = useState(3.99)
  const [tenorYrs, setTenorYrs] = useState(25)
  const [monthlyIncome, setMonthlyIncome] = useState(35_000)
  const [existingEmi, setExistingEmi] = useState(3_000)

  // Live Bank Rates Editor
  const [editingRates, setEditingRates] = useState(false)
  const [draftEibor1m, setDraftEibor1m] = useState('4.32%')
  const [draftEibor3m, setDraftEibor3m] = useState('4.28%')
  const [draftEibor6m, setDraftEibor6m] = useState('4.19%')
  const [draftBanks, setDraftBanks] = useState<BankRateRow[]>([])
  const [savingRates, setSavingRates] = useState(false)

  // Schedule / Valuation booking state
  const [busy, setBusy] = useState(false)
  const [evFiles, setEvFiles] = useState<File[]>([])
  const [ev, setEv] = useState({
    client_name: '',
    bank_name: 'Emirates NBD',
    event_type: 'Valuation Booking',
    due_date: new Date().toISOString().slice(0, 10),
    rm_name: '',
    rm_phone: '',
    valuation_company: '',
    valuation_fee_aed: '2625',
    loan_amount_aed: '',
    notes: '',
  })

  const q = useQuery({
    queryKey: ['mortgage-desk-overview'],
    queryFn: () => get<any>('/api/mortgage-desk/overview'),
  })

  const s = q.data?.summary ?? { active_cases: 0, total_loan_book_aed: 0, expected_referral_commission_aed: 0, upcoming_valuations: 0, overdue_deadlines: 0 }
  const events: any[] = q.data?.events ?? []
  const cases: any[] = q.data?.cases ?? []
  const banks: BankRateRow[] = q.data?.uae_banks ?? []
  const ratesMeta = q.data?.bank_rates_meta ?? { eibor_1m: '4.32%', eibor_3m: '4.28%', eibor_6m: '4.19%', updated_at: '', updated_by: 'SWK Mortgage Desk' }

  useEffect(() => {
    if (!editingRates && banks.length > 0) {
      setDraftBanks(banks.map(b => ({ ...b })))
      setDraftEibor1m(ratesMeta.eibor_1m || '4.32%')
      setDraftEibor3m(ratesMeta.eibor_3m || '4.28%')
      setDraftEibor6m(ratesMeta.eibor_6m || '4.19%')
    }
  }, [banks, ratesMeta.eibor_1m, ratesMeta.eibor_3m, ratesMeta.eibor_6m, editingRates])

  const calc = useMemo(() => {
    const safePrice = Math.max(0, propPrice)
    const safeLtv = Math.min(85, Math.max(0, ltvPct))
    const safeRate = Math.max(0, ratePct)
    const safeTenor = Math.min(25, Math.max(1, tenorYrs))
    const safeIncome = Math.max(0, monthlyIncome)
    const safeExisting = Math.max(0, existingEmi)
    const loan = Math.round(safePrice * (safeLtv / 100))
    const down = safePrice - loan
    const r = safeRate / 100 / 12
    const n = safeTenor * 12
    const emi = r > 0 ? Math.round((loan * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1)) : Math.round(loan / n)
    const stressR = (safeRate + 2) / 100 / 12
    const stressEmi = stressR > 0 ? Math.round((loan * stressR * Math.pow(1 + stressR, n)) / (Math.pow(1 + stressR, n) - 1)) : Math.round(loan / n)
    const dbrPct = safeIncome > 0 ? Math.round(((stressEmi + safeExisting) / safeIncome) * 1000) / 10 : 0
    const dld4 = Math.round(safePrice * 0.04) + 580
    const mortReg = Math.round(loan * 0.0025) + 290
    const agency = Math.round(safePrice * 0.02 * 1.05)
    const trustee = safePrice >= 500_000 ? 4_200 : 2_100
    const cashToClose = down + dld4 + mortReg + agency + trustee + 3_150
    return { loan, down, emi, stressEmi, dbrPct, dbrPass: dbrPct <= 50, cashToClose, dld4, mortReg }
  }, [propPrice, ltvPct, ratePct, tenorYrs, monthlyIncome, existingEmi])

  const ctoSummary = useMemo(() => {
    const mult = currency === 'USD' ? USD_AED_PEG : 1
    const count = ctoRows.length
    if (!count) {
      return {
        monthsCount: 0,
        totalCreditsAed: 0,
        avgMonthlyCreditsAed: 0,
        annualizedCtoAed: 0,
        assessedMonthlyIncomeAed: 0,
        lowestEndBalanceAed: 0,
        overallAvgBalanceAed: 0,
        qualifiesLowDoc: false,
        qualifiesNonRes: false,
        indicativeMaxLoanAed: 0,
        dbrEligibleLoanAed: 0,
      }
    }
    const totalCreditsAed = Math.round(ctoRows.reduce((acc, r) => acc + Math.max(0, Number(r.credits) || 0) * mult, 0))
    const avgMonthlyCreditsAed = Math.round(totalCreditsAed / count)
    const annualizedCtoAed = avgMonthlyCreditsAed * 12
    const assessedMonthlyIncomeAed = Math.round(avgMonthlyCreditsAed * (Math.max(5, Math.min(100, profitMarginPct)) / 100))
    const lowestEndBalanceAed = Math.round(Math.min(...ctoRows.map(r => Math.max(0, Number(r.minBalance) || 0) * mult)))
    const overallAvgBalanceAed = Math.round(ctoRows.reduce((acc, r) => acc + Math.max(0, Number(r.avgBalance) || 0) * mult, 0) / count)
    const qualifiesLowDoc = count >= 6 && avgMonthlyCreditsAed >= 40_000 && lowestEndBalanceAed >= 15_000
    const qualifiesNonRes = qualifiesLowDoc && overallAvgBalanceAed >= 25_000
    const indicativeMaxLoanAed = qualifiesNonRes ? 2_200_000 : qualifiesLowDoc ? 2_000_000 : 0
    const dbrEligibleLoanAed = calcMaxLoanFromEmi(Math.round(assessedMonthlyIncomeAed * 0.5), ratePct + 2, 25)
    return {
      monthsCount: count,
      totalCreditsAed,
      avgMonthlyCreditsAed,
      annualizedCtoAed,
      assessedMonthlyIncomeAed,
      lowestEndBalanceAed,
      overallAvgBalanceAed,
      qualifiesLowDoc,
      qualifiesNonRes,
      indicativeMaxLoanAed,
      dbrEligibleLoanAed,
    }
  }, [ctoRows, currency, profitMarginPct, ratePct])

  const dailyAvg = useMemo(() => {
    const nums = dailyBalancesRaw
      .split(/[\s,;\n]+/)
      .map(s => s.trim())
      .filter(Boolean)
      .map(Number)
      .filter(n => Number.isFinite(n))
    if (!nums.length) return { count: 0, avgNative: 0, avgAed: 0, minNative: 0, maxNative: 0 }
    const avgNative = nums.reduce((a, b) => a + b, 0) / nums.length
    const mult = currency === 'USD' ? USD_AED_PEG : 1
    return {
      count: nums.length,
      avgNative,
      avgAed: avgNative * mult,
      minNative: Math.min(...nums),
      maxNative: Math.max(...nums),
    }
  }, [dailyBalancesRaw, currency])

  const ccImpact = useMemo(() => {
    const oldTotal = ccCards.reduce((sum, c) => sum + Math.max(0, Number(c.oldLimit) || 0), 0)
    const newTotal = ccCards.reduce((sum, c) => sum + Math.max(0, Number(c.newLimit) || 0), 0)
    const reduced = Math.max(0, oldTotal - newTotal)
    const monthlyFreed = Math.round(reduced * 0.05)
    const extraCapacity = calcMaxLoanFromEmi(monthlyFreed, ratePct + 2, 25)
    return { oldTotal, newTotal, reduced, monthlyFreed, extraCapacity }
  }, [ccCards, ratePct])

  const copyClientChecklist = () => {
    const g = CLIENT_INFO_GUIDES[borrowerKind]
    const who = clientNameForSheet.trim() ? `Prepared for: ${clientNameForSheet.trim()}\n` : ''
    const text = [
      `*SWK Properties — ${g.title}*`,
      who + `UAE Central Bank 2026 Guidelines`,
      '',
      '*Key Rules:*',
      ...g.keyRules.map(r => `• ${r.label}: ${r.value}`),
      '',
      '*Required Documents:*',
      ...g.documents.map((d, i) => `${i + 1}. ${d.item} (${d.required ? 'Mandatory' : 'When Ready'}) — ${d.note}`),
      '',
      '*Important Tips:*',
      ...g.tips.map(t => `• ${t}`),
      '',
      'SWK Properties LLC · RERA ORN 51517 · Dubai',
    ].join('\n')
    void navigator.clipboard?.writeText(text)
    toast.ok('Client checklist copied — ready to paste into WhatsApp or Email')
  }

  const saveBankRates = async () => {
    setSavingRates(true)
    try {
      await put('/api/mortgage-desk/bank-rates', {
        eibor_1m: draftEibor1m,
        eibor_3m: draftEibor3m,
        eibor_6m: draftEibor6m,
        banks: draftBanks,
      })
      toast.ok('Live UAE bank rates updated and saved across SWK OS')
      setEditingRates(false)
      void qc.invalidateQueries({ queryKey: ['mortgage-desk-overview'] })
    } catch (err: any) {
      toast.error(err?.message || 'Could not update bank rates')
    } finally {
      setSavingRates(false)
    }
  }

  const createEvent = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const created = await post<any>('/api/mortgage-desk/events', {
        ...ev,
        valuation_fee_aed: Number(ev.valuation_fee_aed) || 0,
        loan_amount_aed: Number(ev.loan_amount_aed) || 0,
      })
      if (evFiles.length > 0 && created?.id) {
        await upload(evFiles, { link_entity: 'mortgage_desk_events', link_id: created.id, category: 'Mortgage Document' })
      }
      toast.ok(evFiles.length ? `Mortgage schedule booked with ${evFiles.length} attachment(s)` : 'Mortgage Desk schedule / valuation booked')
      setEv({ ...ev, client_name: '', rm_name: '', rm_phone: '', valuation_company: '', loan_amount_aed: '', notes: '' })
      setEvFiles([])
      void qc.invalidateQueries({ queryKey: ['mortgage-desk-overview'] })
    } catch (err: any) { toast.error(err.message) } finally { setBusy(false) }
  }

  const guide = CLIENT_INFO_GUIDES[borrowerKind]

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 pb-10">
      <SwissHeroHeader
        eyebrow="Mortgage & Bank Advisory Desk · UAE CBUAE 2026 Rules"
        title="Mortgage calculator & banks"
        subtitle="Bank rates, documents the client must bring, and how much the client can borrow."
        actions={
          <>
            <BracketLink to="/e/mortgage_cases?new=1" variant="dark" size="sm">
              <Plus size={13} className="text-[#c9e9fb]" /> New Mortgage Case
            </BracketLink>
            <BracketLink to="/client-vault" variant="light" size="sm">
              <ShieldCheck size={13} className="text-[#166534]" /> Client Document Vault
            </BracketLink>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            ['Active Mortgage Cases', s.active_cases],
            ['Active Loan Book', aed(s.total_loan_book_aed)],
            ['3M EIBOR Benchmark', ratesMeta.eibor_3m],
            ['Pending Valuations', s.upcoming_valuations],
            ['Overdue Deadlines', s.overdue_deadlines],
          ].map(([lbl, val]) => (
            <div key={String(lbl)} className="rounded-2xl border border-line bg-card p-3.5">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">{lbl}</div>
              <div className="mt-1.5 font-mono text-[18px] font-semibold text-ink tabular-nums">{val}</div>
            </div>
          ))}
        </div>
      </SwissHeroHeader>

      {/* Clean Solid Desk Section Switcher */}
      <div className="flex flex-wrap items-center gap-2 no-print" role="tablist" aria-label="Mortgage desk sections">
        {(
          [
            { id: 'client-info', label: 'Papers to ask for', icon: UserCheck },
            { id: 'cto-balance', label: 'Bank statement check', icon: Calculator },
            { id: 'bank-rates', label: 'Bank rates', icon: Landmark },
            { id: 'schedules', label: `Valuations & dates (${events.length})`, icon: CalendarClock },
          ] as const
        ).map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12.5px] font-bold cursor-pointer transition ${
              activeTab === t.id
                ? 'border-[#2f5f8f] bg-[#2f5f8f] text-white shadow-sm'
                : 'border-line-strong bg-card text-ink hover:bg-soft'
            }`}
          >
            <t.icon size={14} className={activeTab === t.id ? 'text-[#c9e9fb]' : 'text-[#096ca3]'} /> {t.label}
          </button>
        ))}
      </div>

      {/* ============================================================ TAB 1: SALARIED & SELF-EMPLOYED CLIENT INFO */}
      {activeTab === 'client-info' && (
        <div className="space-y-5">
          <div className="rounded-[24px] border border-line bg-card p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'salaried', label: 'Salaried Employee', icon: UserCheck },
                    { id: 'self-employed', label: 'Self-Employed / Business Owner', icon: Briefcase },
                    { id: 'non-resident', label: 'Non-Resident Investor', icon: Building2 },
                  ] as const
                ).map(k => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setBorrowerKind(k.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold cursor-pointer transition ${
                      borrowerKind === k.id
                        ? 'border-[#35658f] bg-[#35658f] text-white'
                        : 'border-line-strong bg-soft text-ink hover:bg-hover'
                    }`}
                  >
                    <k.icon size={13.5} /> {k.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 no-print">
                <input
                  className="input h-9 w-[200px] text-xs"
                  placeholder="Client name (optional)…"
                  value={clientNameForSheet}
                  onChange={e => setClientNameForSheet(e.target.value)}
                />
                <button type="button" onClick={copyClientChecklist} className="btn sm">
                  <Copy size={13} /> Copy for WhatsApp
                </button>
                <button type="button" onClick={() => window.print()} className="btn outline sm">
                  <Printer size={13} /> Print Sheet
                </button>
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <h2 className="m-0 text-[18px] font-bold text-ink">{guide.title}</h2>
              <p className="m-0 mt-1 text-xs text-muted">{guide.subtitle}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {guide.keyRules.map(r => (
                <div key={r.label} className="rounded-2xl border border-line bg-soft p-3.5">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">{r.label}</div>
                  <div className="mt-1 text-[13.5px] font-bold text-ink">{r.value}</div>
                </div>
              ))}
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="lg:col-span-8 space-y-2.5">
                <h3 className="m-0 text-[14px] font-bold text-ink flex items-center gap-2">
                  <FileText size={15} className="text-[#096ca3]" /> Required Documents Checklist ({guide.documents.filter(d => docChecks[d.id]).length}/{guide.documents.length} collected)
                </h3>
                <div className="space-y-2">
                  {guide.documents.map((d, idx) => (
                    <label
                      key={d.id}
                      className="flex items-start gap-3 rounded-2xl border border-line bg-card p-3 cursor-pointer hover:border-[#35658f]/40 transition"
                    >
                      <input
                        type="checkbox"
                        className="mt-1 size-4 shrink-0"
                        checked={Boolean(docChecks[d.id])}
                        onChange={e => setDocChecks(prev => ({ ...prev, [d.id]: e.target.checked }))}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-muted">#{idx + 1}</span>
                          <span className={`text-[13px] font-semibold ${docChecks[d.id] ? 'line-through text-muted' : 'text-ink'}`}>{d.item}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${d.required ? 'bg-[#2f5f8f] text-white' : 'bg-soft text-muted'}`}>
                            {d.required ? 'Required' : 'When Ready'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-muted">{d.note}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-4 space-y-3">
                <div className="swk-gloss-black p-5 space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#c9e9fb]">Advisor Guidance</div>
                  <h3 className="m-0 text-[15px] font-bold text-white">Key Tips Before Bank Submission</h3>
                  <ul className="m-0 space-y-2.5 pl-4 text-xs text-white/85 leading-relaxed">
                    {guide.tips.map(t => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                  <div className="pt-2 border-t border-white/15 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('cto-balance')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#58bbf0] px-3.5 py-1.5 text-xs font-bold text-[#162b3d] border-0 cursor-pointer"
                    >
                      <Calculator size={13} /> Open bank statement check
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('bank-rates')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold text-white border border-white/20 cursor-pointer"
                    >
                      <Landmark size={13} /> Compare Bank Rates
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ TAB 2: AVERAGE BALANCE & CTO CHECK */}
      {activeTab === 'cto-balance' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            {/* 6-12 Month CTO & Average Balance Sheet */}
            <div className="lg:col-span-8 rounded-[24px] border border-line bg-card p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="m-0 text-[16px] font-bold text-ink flex items-center gap-2">
                    <Calculator size={17} className="text-[#096ca3]" /> Client’s bank statement: money in and average balance
                  </h2>
                  <p className="m-0 mt-0.5 text-xs text-muted">
                    Upload the client’s statement and the months fill in, or type them. The file is read and not kept.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-full border border-line-strong bg-soft p-0.5">
                    {(['AED', 'USD'] as const).map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCurrency(c)}
                        className={`rounded-full px-3 py-1 text-xs font-bold border-0 cursor-pointer ${
                          currency === c ? 'bg-[#2f5f8f] text-white' : 'bg-transparent text-muted'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <label className={`btn dark sm cursor-pointer ${reading ? 'opacity-60 pointer-events-none' : ''}`}>
                    <Upload size={13} /> {reading ? 'Reading the statement' : 'Read a bank statement'}
                    <input type="file" className="sr-only" accept=".pdf,.xlsx,.xls,.csv,.docx,image/*" disabled={reading} onChange={e => { void readStatementFile(e.target.files?.[0]); e.target.value = '' }} />
                  </label>
                  <button
                    type="button"
                    className="btn outline sm"
                    onClick={() => setCtoRows(prev => [...prev, { month: `Month ${prev.length + 1}`, credits: 45_000, minBalance: 16_000, avgBalance: 26_000 }])}
                  >
                    <Plus size={12} /> Add a month
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-soft text-left">
                    <tr>
                      <th className="p-2.5">Month</th>
                      <th className="p-2.5">Money in ({currency})</th>
                      <th className="p-2.5">Balance at month end ({currency})</th>
                      <th className="p-2.5">Average balance ({currency})</th>
                      <th className="p-2.5 w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {ctoRows.map((row, idx) => (
                      <tr key={idx} className="border-t border-line">
                        <td className="p-2">
                          <input
                            className="input h-8 text-xs"
                            value={row.month}
                            onChange={e => setCtoRows(prev => prev.map((r, i) => (i === idx ? { ...r, month: e.target.value } : r)))}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            className="input h-8 text-xs font-mono"
                            type="number"
                            min={0}
                            value={row.credits}
                            onChange={e => setCtoRows(prev => prev.map((r, i) => (i === idx ? { ...r, credits: Math.max(0, Number(e.target.value) || 0) } : r)))}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            className="input h-8 text-xs font-mono"
                            type="number"
                            min={0}
                            value={row.minBalance}
                            onChange={e => setCtoRows(prev => prev.map((r, i) => (i === idx ? { ...r, minBalance: Math.max(0, Number(e.target.value) || 0) } : r)))}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            className="input h-8 text-xs font-mono"
                            type="number"
                            min={0}
                            value={row.avgBalance}
                            onChange={e => setCtoRows(prev => prev.map((r, i) => (i === idx ? { ...r, avgBalance: Math.max(0, Number(e.target.value) || 0) } : r)))}
                          />
                        </td>
                        <td className="p-2">
                          {ctoRows.length > 1 && (
                            <button
                              type="button"
                              aria-label="Remove month"
                              onClick={() => setCtoRows(prev => prev.filter((_, i) => i !== idx))}
                              className="size-7 rounded-lg border border-line bg-soft text-muted hover:text-[#9f1239] grid place-items-center cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {statement && (
                <section aria-label="What the bank will ask about" className="rounded-2xl bg-soft p-4 text-[13px] text-ink space-y-2">
                  <h3 className="m-0 text-[14px] font-bold">What the bank will ask about</h3>
                  <p className="m-0">
                    {statement.salary ? `Salary found in ${statement.salary.months} months, about ${statement.currency} ${statement.salary.average.toLocaleString('en-US')} a month.` : 'No salary was found in this statement.'}{' '}
                    {statement.returnedCheques ? `${statement.returnedCheques} returned cheques.` : 'No returned cheques.'}
                    {statement.scanned ? ' This was a scan or photo, so compare the figures with the paper.' : ''}
                  </p>
                  <ul className="m-0 p-0 list-none space-y-1.5">
                    {statement.checks.map(c => (
                      <li key={c.key} className="flex gap-2">
                        <span className={`shrink-0 w-[52px] font-bold ${c.ok ? 'text-[#0a6b4d]' : 'text-[#a3341f]'}`}>{c.ok ? 'Good' : 'Check'}</span>
                        <span><b className="font-semibold">{c.label}.</b> {c.detail}</span>
                      </li>
                    ))}
                  </ul>
                  {statement.notes.map(n => <p key={n} className="m-0 text-muted">{n}</p>)}
                </section>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line text-xs">
                <label className="flex items-center gap-2 font-semibold text-ink">
                  <span>Self-employed: profit in % of money in</span>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    className="input h-8 w-20 text-xs font-mono"
                    value={profitMarginPct}
                    onChange={e => setProfitMarginPct(Math.max(5, Math.min(100, Number(e.target.value) || 25)))}
                  />
                </label>
                {currency === 'USD' && (
                  <span className="text-muted">Converted to AED automatically at CBUAE fixed peg (1 USD = {USD_AED_PEG} AED)</span>
                )}
              </div>
            </div>

            {/* Live CTO & Avg Balance Verdict Card */}
            <div className="lg:col-span-4 space-y-4">
              <div className="swk-gloss-black p-5 space-y-3 text-xs">
                <div className="text-[14px] font-bold text-white">
                  Result of {ctoSummary.monthsCount} months
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between"><span>Total money in</span><b className="font-mono text-white">{aed(ctoSummary.totalCreditsAed)}</b></div>
                  <div className="flex justify-between"><span>Money in, monthly average</span><b className="font-mono text-[#c9e9fb]">{aed(ctoSummary.avgMonthlyCreditsAed)} / mo</b></div>
                  <div className="flex justify-between"><span>Money in, one year</span><b className="font-mono text-white">{aed(ctoSummary.annualizedCtoAed)} / yr</b></div>
                  <div className="flex justify-between"><span>Income the bank counts ({profitMarginPct}%)</span><b className="font-mono text-emerald-300">{aed(ctoSummary.assessedMonthlyIncomeAed)} / mo</b></div>
                  <div className="flex justify-between pt-2 border-t border-white/15"><span>Lowest month-end balance</span><b className={`font-mono ${ctoSummary.lowestEndBalanceAed >= 15_000 ? 'text-emerald-300' : 'text-rose-300'}`}>{aed(ctoSummary.lowestEndBalanceAed)}</b></div>
                  <div className="flex justify-between"><span>Average balance</span><b className={`font-mono ${ctoSummary.overallAvgBalanceAed >= 25_000 ? 'text-emerald-300' : 'text-amber-300'}`}>{aed(ctoSummary.overallAvgBalanceAed)}</b></div>
                </div>
                <div className="pt-3 border-t border-white/15 space-y-2">
                  <div className="flex items-center justify-between">
                    <span>Self-employed, few papers</span>
                    <span className={`rounded-full px-2.5 py-0.5 font-bold ${ctoSummary.qualifiesLowDoc ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                      {ctoSummary.qualifiesLowDoc ? 'Yes, up to AED 2.0M' : 'Not enough yet'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Living abroad</span>
                    <span className={`rounded-full px-2.5 py-0.5 font-bold ${ctoSummary.qualifiesNonRes ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                      {ctoSummary.qualifiesNonRes ? 'Yes, up to AED 2.2M' : 'Not enough yet'}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-white/15 text-sm">
                    <span>Highest loan (50% debt limit)</span>
                    <b className="font-mono text-[#c9e9fb]">{aed(ctoSummary.dbrEligibleLoanAed)}</b>
                  </div>
                </div>
              </div>

              {/* Daily Average Balance Helper */}
              <div className="rounded-[24px] border border-line bg-card p-4 space-y-2.5">
                <h3 className="m-0 text-[13.5px] font-bold text-ink">Average balance by day</h3>
                <p className="m-0 text-[11.5px] text-muted">Paste the balance of each day, with a comma between them.</p>
                <textarea
                  className="input min-h-[66px] font-mono text-xs"
                  value={dailyBalancesRaw}
                  onChange={e => setDailyBalancesRaw(e.target.value)}
                  placeholder="25000, 26000, 24500..."
                />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-soft p-2.5">
                    <div className="text-[10px] uppercase text-muted">Days</div>
                    <div className="font-mono font-bold text-ink">{dailyAvg.count} days</div>
                  </div>
                  <div className="rounded-xl bg-soft p-2.5">
                    <div className="text-[10px] uppercase text-muted">Average (AED)</div>
                    <div className="font-mono font-bold text-[#096ca3]">{aed(dailyAvg.avgAed)}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Credit Card 5% DBR Optimizer + 7-Point Bank Statement Audit Checklist */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-[24px] border border-line bg-card p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-[15px] font-bold text-ink flex items-center gap-2">
                  <CreditCard size={16} className="text-[#096ca3]" /> Credit Card 5% DBR Limit Reduction Optimizer
                </h3>
                <button
                  type="button"
                  className="btn outline sm"
                  onClick={() => setCcCards(prev => [...prev, { bank: 'UAE Bank', oldLimit: 20_000, newLimit: 10_000 }])}
                >
                  <Plus size={12} /> Add Card
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-soft text-left">
                    <tr>
                      <th className="p-2">Bank</th>
                      <th className="p-2">Current Limit (AED)</th>
                      <th className="p-2">Target Reduced Limit (AED)</th>
                      <th className="p-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {ccCards.map((c, idx) => (
                      <tr key={idx} className="border-t border-line">
                        <td className="p-1.5">
                          <input className="input h-8 text-xs" value={c.bank} onChange={e => setCcCards(prev => prev.map((x, i) => (i === idx ? { ...x, bank: e.target.value } : x)))} />
                        </td>
                        <td className="p-1.5">
                          <input className="input h-8 text-xs font-mono" type="number" min={0} value={c.oldLimit} onChange={e => setCcCards(prev => prev.map((x, i) => (i === idx ? { ...x, oldLimit: Math.max(0, Number(e.target.value) || 0) } : x)))} />
                        </td>
                        <td className="p-1.5">
                          <input className="input h-8 text-xs font-mono" type="number" min={0} value={c.newLimit} onChange={e => setCcCards(prev => prev.map((x, i) => (i === idx ? { ...x, newLimit: Math.max(0, Number(e.target.value) || 0) } : x)))} />
                        </td>
                        <td className="p-1.5">
                          {ccCards.length > 1 && (
                            <button type="button" onClick={() => setCcCards(prev => prev.filter((_, i) => i !== idx))} className="size-7 rounded-lg border border-line bg-soft text-muted hover:text-[#9f1239] grid place-items-center cursor-pointer">
                              <Trash2 size={12} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid grid-cols-3 gap-2.5 pt-2 text-xs">
                <div className="rounded-xl bg-soft p-3"><div className="text-[10px] uppercase text-muted">Limit Reduced</div><div className="mt-0.5 font-mono font-bold text-ink">{aed(ccImpact.reduced)}</div></div>
                <div className="rounded-xl bg-soft p-3"><div className="text-[10px] uppercase text-muted">Monthly DBR Freed (5%)</div><div className="mt-0.5 font-mono font-bold text-[#166534]">{aed(ccImpact.monthlyFreed)} / mo</div></div>
                <div className="rounded-xl bg-soft p-3"><div className="text-[10px] uppercase text-muted">Extra Mortgage Capacity</div><div className="mt-0.5 font-mono font-bold text-[#096ca3]">+{aed(ccImpact.extraCapacity)}</div></div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-[24px] border border-line bg-card p-5 shadow-xs space-y-3">
              <h3 className="m-0 text-[15px] font-bold text-ink flex items-center gap-2">
                <ClipboardCheck size={16} className="text-[#166534]" /> Credit Analyst Bank Statement Checklist
              </h3>
              <div className="space-y-2">
                {CREDIT_ANALYST_CHECKS.map((chk, idx) => (
                  <label key={idx} className="flex items-start gap-2.5 rounded-xl border border-line bg-soft p-2.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0"
                      checked={Boolean(analystChecks[idx])}
                      onChange={e => setAnalystChecks(prev => ({ ...prev, [idx]: e.target.checked }))}
                    />
                    <span className={analystChecks[idx] ? 'line-through text-muted' : 'text-ink font-medium'}>{chk}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ TAB 3: LIVE UAE BANK RATES & UPDATE RATES + CALCULATOR */}
      {activeTab === 'bank-rates' && (
        <div className="space-y-6">
          {/* Live Bank Rate Matrix + Update Bank Rates Editor */}
          <div className="rounded-[24px] border border-line bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="m-0 text-[16px] font-bold text-ink flex items-center gap-2">
                  <Landmark size={17} className="text-[#096ca3]" /> Live UAE Partner Bank Mortgage Rates
                </h2>
                <p className="m-0 mt-0.5 text-xs text-muted">
                  1M EIBOR: <b className="text-ink">{ratesMeta.eibor_1m}</b> · 3M EIBOR: <b className="text-ink">{ratesMeta.eibor_3m}</b> · 6M EIBOR: <b className="text-ink">{ratesMeta.eibor_6m}</b>
                  {ratesMeta.updated_at ? ` · Updated ${String(ratesMeta.updated_at).slice(0, 10)} by ${ratesMeta.updated_by}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!editingRates ? (
                  <button type="button" onClick={() => setEditingRates(true)} className="btn sm">
                    <Edit3 size={13} /> Update Bank Rates
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn outline sm"
                      onClick={() =>
                        setDraftBanks(prev => [
                          ...prev,
                          {
                            bank: 'New UAE Bank',
                            type: 'Conventional / Islamic',
                            fixed_2y: '3.99%',
                            fixed_3y: '4.09%',
                            fixed_5y: '4.29%',
                            follow_on: '3M EIBOR + 1.50%',
                            max_ltv_res: '80%',
                            max_ltv_nonres: '60%',
                            valuation_fee: 'AED 2,625 + VAT',
                            sla_days: 7,
                            notes: '',
                          },
                        ])
                      }
                    >
                      <Plus size={12} /> Add Bank
                    </button>
                    <button type="button" className="btn outline sm" onClick={() => setEditingRates(false)}>Cancel</button>
                    <button type="button" disabled={savingRates} onClick={() => void saveBankRates()} className="btn green sm">
                      <Save size={13} /> {savingRates ? 'Saving…' : 'Save Live Rates'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {editingRates && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-2xl border border-[#35658f]/25 bg-soft p-3.5 text-xs">
                <label className="block"><span className="font-bold text-ink">1M EIBOR Benchmark</span><input className="input mt-1 h-9" value={draftEibor1m} onChange={e => setDraftEibor1m(e.target.value)} /></label>
                <label className="block"><span className="font-bold text-ink">3M EIBOR Benchmark</span><input className="input mt-1 h-9" value={draftEibor3m} onChange={e => setDraftEibor3m(e.target.value)} /></label>
                <label className="block"><span className="font-bold text-ink">6M EIBOR Benchmark</span><input className="input mt-1 h-9" value={draftEibor6m} onChange={e => setDraftEibor6m(e.target.value)} /></label>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-soft text-left">
                  <tr>
                    <th className="p-2.5">Bank</th>
                    <th className="p-2.5">Type</th>
                    <th className="p-2.5">2Y Fixed</th>
                    <th className="p-2.5">3Y Fixed</th>
                    <th className="p-2.5">5Y Fixed</th>
                    <th className="p-2.5">Follow-On</th>
                    <th className="p-2.5">Res / Non-Res LTV</th>
                    <th className="p-2.5">Val Fee</th>
                    <th className="p-2.5">SLA</th>
                    <th className="p-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(editingRates ? draftBanks : banks).map((b, idx) => (
                    <tr key={`${b.bank}-${idx}`} className="border-t border-line">
                      {editingRates ? (
                        <>
                          <td className="p-1.5"><input className="input h-8 text-xs min-w-[140px]" value={b.bank} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, bank: e.target.value } : x)))} /></td>
                          <td className="p-1.5"><input className="input h-8 text-xs min-w-[120px]" value={b.type} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, type: e.target.value } : x)))} /></td>
                          <td className="p-1.5"><input className="input h-8 text-xs w-20 font-mono" value={b.fixed_2y || ''} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, fixed_2y: e.target.value } : x)))} /></td>
                          <td className="p-1.5"><input className="input h-8 text-xs w-20 font-mono" value={b.fixed_3y} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, fixed_3y: e.target.value } : x)))} /></td>
                          <td className="p-1.5"><input className="input h-8 text-xs w-20 font-mono" value={b.fixed_5y || ''} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, fixed_5y: e.target.value } : x)))} /></td>
                          <td className="p-1.5"><input className="input h-8 text-xs min-w-[120px]" value={b.follow_on || ''} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, follow_on: e.target.value } : x)))} /></td>
                          <td className="p-1.5">
                            <div className="flex gap-1">
                              <input className="input h-8 text-xs w-14" value={b.max_ltv_res} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, max_ltv_res: e.target.value } : x)))} />
                              <input className="input h-8 text-xs w-14" value={b.max_ltv_nonres} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, max_ltv_nonres: e.target.value } : x)))} />
                            </div>
                          </td>
                          <td className="p-1.5"><input className="input h-8 text-xs min-w-[110px]" value={b.valuation_fee} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, valuation_fee: e.target.value } : x)))} /></td>
                          <td className="p-1.5"><input className="input h-8 text-xs w-14 font-mono" type="number" min={1} max={60} value={b.sla_days} onChange={e => setDraftBanks(p => p.map((x, i) => (i === idx ? { ...x, sla_days: Number(e.target.value) || 7 } : x)))} /></td>
                          <td className="p-1.5 text-right">
                            {draftBanks.length > 1 && (
                              <button type="button" onClick={() => setDraftBanks(p => p.filter((_, i) => i !== idx))} className="size-7 rounded-lg border border-line bg-soft text-muted hover:text-[#9f1239] inline-grid place-items-center cursor-pointer">
                                <Trash2 size={12} />
                              </button>
                            )}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="p-2.5 font-bold text-ink">{b.bank}</td>
                          <td className="p-2.5 text-muted">{b.type}</td>
                          <td className="p-2.5 font-mono font-bold text-[#096ca3]">{b.fixed_2y || '—'}</td>
                          <td className="p-2.5 font-mono font-bold text-[#166534]">{b.fixed_3y}</td>
                          <td className="p-2.5 font-mono text-ink">{b.fixed_5y || '—'}</td>
                          <td className="p-2.5 text-muted">{b.follow_on || '3M EIBOR + 1.50%'}</td>
                          <td className="p-2.5">{b.max_ltv_res} / {b.max_ltv_nonres}</td>
                          <td className="p-2.5">{b.valuation_fee}</td>
                          <td className="p-2.5"><span className="inline-flex items-center gap-1 font-semibold"><CheckCircle2 size={11} className="text-[#166534]" /> {b.sla_days}d</span></td>
                          <td className="p-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setRatePct(parseRatePct(b.fixed_3y, 3.99))
                                toast.ok(`Loaded ${b.bank} 3Y Fixed (${b.fixed_3y}) into calculator`)
                              }}
                              className="btn outline sm"
                            >
                              Use Rate
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* CBUAE Stress Test & Cash-to-Close Calculator */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6 rounded-[24px] border border-line bg-card p-5 shadow-xs space-y-4">
              <h3 className="m-0 text-[15px] font-bold text-ink flex items-center gap-2">
                <Calculator size={16} className="text-[#166534]" /> UAE CBUAE DBR Stress &amp; Cash-to-Close Calculator
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="block"><span className="text-muted font-semibold">Property Price (AED)</span><input className="input mt-1" type="number" min={0} value={propPrice} onChange={e => setPropPrice(Math.max(0, Number(e.target.value) || 0))} /></label>
                <label className="block"><span className="text-muted font-semibold">LTV % (Max 80% Res / 60% NR)</span><input className="input mt-1" type="number" min={0} max={85} value={ltvPct} onChange={e => setLtvPct(Math.min(85, Math.max(0, Number(e.target.value) || 0)))} /></label>
                <label className="block"><span className="text-muted font-semibold">Interest Rate (% p.a.)</span><input className="input mt-1" type="number" min={0} max={30} step="0.05" value={ratePct} onChange={e => setRatePct(Math.max(0, Number(e.target.value) || 0))} /></label>
                <label className="block"><span className="text-muted font-semibold">Tenor (Years)</span><input className="input mt-1" type="number" min={1} max={25} value={tenorYrs} onChange={e => setTenorYrs(Math.min(25, Math.max(1, Number(e.target.value) || 1)))} /></label>
                <label className="block"><span className="text-muted font-semibold">Monthly Income (AED)</span><input className="input mt-1" type="number" min={0} value={monthlyIncome} onChange={e => setMonthlyIncome(Math.max(0, Number(e.target.value) || 0))} /></label>
                <label className="block"><span className="text-muted font-semibold">Existing Liabilities / 5% CC</span><input className="input mt-1" type="number" min={0} value={existingEmi} onChange={e => setExistingEmi(Math.max(0, Number(e.target.value) || 0))} /></label>
              </div>
            </div>

            <div className="lg:col-span-6 swk-gloss-black p-6 flex flex-col justify-between gap-3 text-xs">
              <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#c9e9fb]">Instant CBUAE Summary</div>
              <div className="space-y-2.5">
                <div className="flex justify-between"><span>Loan Amount ({ltvPct}% LTV)</span><b className="font-mono text-[#e7f5fe]">{aed(calc.loan)}</b></div>
                <div className="flex justify-between"><span>Down Payment ({100 - ltvPct}%)</span><b className="font-mono text-white">{aed(calc.down)}</b></div>
                <div className="flex justify-between"><span>Monthly EMI (@ {ratePct}%)</span><b className="font-mono text-white">{aed(calc.emi)} / mo</b></div>
                <div className="flex justify-between"><span>CBUAE +2% Stress EMI (@ {(ratePct + 2).toFixed(2)}%)</span><b className="font-mono text-white">{aed(calc.stressEmi)} / mo</b></div>
                <div className="flex justify-between">
                  <span>CBUAE Stress DBR (50% Cap)</span>
                  <b className={calc.dbrPass ? 'text-emerald-400' : 'text-rose-400'}>{calc.dbrPct}% · {calc.dbrPass ? 'PASS' : 'EXCEEDS 50%'}</b>
                </div>
                <div className="flex justify-between"><span>DLD 4% Transfer + Trustee + Mortgage Reg</span><b className="font-mono text-white/90">{aed(calc.dld4 + calc.mortReg)}</b></div>
              </div>
              <div className="pt-3 border-t border-white/15 flex justify-between text-sm">
                <span>Total Cash-to-Close (incl. DLD &amp; Fees)</span>
                <b className="font-mono text-[#c9e9fb]">{aed(calc.cashToClose)}</b>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ TAB 4: VALUATIONS & RM FOLLOW-UP SCHEDULE */}
      {activeTab === 'schedules' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={createEvent} className="lg:col-span-5 rounded-[24px] border border-line bg-card p-5 space-y-3 shadow-xs">
            <h2 className="m-0 text-[16px] font-bold text-ink flex items-center gap-2">
              <CalendarClock size={17} className="text-[#096ca3]" /> Book Valuation / Deadline / RM Follow-Up
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <input className="input col-span-2" required placeholder="Client Name *" value={ev.client_name} onChange={e => setEv({ ...ev, client_name: e.target.value })} />
              <CustomSelect className="select" value={ev.event_type} onChange={e => setEv({ ...ev, event_type: e.target.value })}>
                {['Valuation Booking', 'Pre-Approval Deadline', 'Form F Expiry', 'FOL Signing', 'DLD Trustee Date', 'Bank RM Follow-up'].map(x => <option key={x} value={x}>{x}</option>)}
              </CustomSelect>
              <input className="input" type="date" required value={ev.due_date} onChange={e => setEv({ ...ev, due_date: e.target.value })} />
              <CustomSelect className="select" value={ev.bank_name} onChange={e => setEv({ ...ev, bank_name: e.target.value })}>
                {(banks.length ? banks.map(b => b.bank) : ['Emirates NBD', 'FAB', 'ADCB', 'Mashreq', 'DIB', 'CBD', 'HSBC', 'RAKBANK']).map(b => <option key={b} value={b}>{b}</option>)}
              </CustomSelect>
              <input className="input" type="number" placeholder="Loan Amount (AED)" value={ev.loan_amount_aed} onChange={e => setEv({ ...ev, loan_amount_aed: e.target.value })} />
              <input className="input" placeholder="Bank RM Name" value={ev.rm_name} onChange={e => setEv({ ...ev, rm_name: e.target.value })} />
              <input className="input" placeholder="Bank RM Phone" value={ev.rm_phone} onChange={e => setEv({ ...ev, rm_phone: e.target.value })} />
              <input className="input" placeholder="Valuation Firm (e.g. Cavendish)" value={ev.valuation_company} onChange={e => setEv({ ...ev, valuation_company: e.target.value })} />
              <input className="input" type="number" placeholder="Valuation Fee (AED)" value={ev.valuation_fee_aed} onChange={e => setEv({ ...ev, valuation_fee_aed: e.target.value })} />
            </div>
            <textarea className="input min-h-[60px]" placeholder="Schedule notes, access contact, trustee timing…" value={ev.notes} onChange={e => setEv({ ...ev, notes: e.target.value })} />
            <FormAttachmentField compact files={evFiles} onChange={setEvFiles} label="Attach FOL / Pre-Approval / Valuation PDF" />
            <button disabled={busy} type="submit" className="btn w-full justify-center">
              <Plus size={14} /> Schedule &amp; Track Follow-Up
            </button>
          </form>

          <div className="lg:col-span-7 rounded-[24px] border border-line bg-card p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 text-[16px] font-bold text-ink">Active Schedules, Deadlines &amp; Valuation Queue ({events.length})</h2>
              <Link to="/e/mortgage_cases" className="text-xs font-bold text-[#096ca3] no-underline">All Cases ({cases.length}) →</Link>
            </div>
            {events.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line p-8 text-center text-xs text-muted">
                No scheduled valuations or bank deadlines yet. Book your first valuation or RM follow-up on the left.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-auto">
                {events.map(item => (
                  <div key={item.id} className="rounded-2xl border border-line bg-soft p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#2f5f8f] px-2.5 py-0.5 text-[10.5px] font-bold text-[#e7f5fe]">{item.event_type}</span>
                        <b className="text-[13.5px] text-ink">{item.client_name}</b>
                        <span className="text-xs font-semibold text-[#096ca3]">{item.bank_name}</span>
                      </div>
                      <div className="mt-1 text-xs text-muted flex flex-wrap gap-3">
                        <span>Due: <b className="text-ink">{item.due_date}</b></span>
                        {item.loan_amount_aed > 0 && <span>Loan: <b>{aed(item.loan_amount_aed)}</b></span>}
                        {item.valuation_company && <span>Valuer: {item.valuation_company}</span>}
                        {item.rm_name && <span className="inline-flex items-center gap-1"><PhoneCall size={11} /> RM: {item.rm_name} {item.rm_phone || ''}</span>}
                      </div>
                      {Array.isArray(item._attachments) && item._attachments.length > 0 && (
                        <AttachmentChips attachments={item._attachments} compact />
                      )}
                    </div>
                    <CustomSelect
                      compact
                      className="select h-8 py-0 text-xs w-[158px]"
                      value={item.status}
                      onChange={async e => {
                        try {
                          await put(`/api/mortgage-desk/events/${item.id}`, { status: e.target.value })
                          toast.ok('Updated status')
                          void qc.invalidateQueries({ queryKey: ['mortgage-desk-overview'] })
                        } catch (err: any) {
                          toast.error(err?.message || 'Failed to update schedule status')
                        }
                      }}
                    >
                      {['Scheduled', 'Urgent', 'Overdue', 'Completed'].map(st => <option key={st} value={st}>{st}</option>)}
                    </CustomSelect>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
