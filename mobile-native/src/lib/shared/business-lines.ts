/**
 * The four SWK business lines and the Dubai pipeline each one runs on.
 * Every line uses the same 12 stage codes (so OS boards, reports and old deals keep working), but each
 * stage carries the words, exit gate and NOCs / permits that line actually needs.
 *
 * No imports: this file is copied byte-for-byte into the mobile app (mobile-native/src/lib/shared/business-lines.ts);
 * tests/business-lines-sync.ts fails if the two copies drift.
 */

export const BUSINESS_LINES = ['Leasing', 'Off-Plan', 'Secondary', 'Commercial'] as const
export type BusinessLine = (typeof BUSINESS_LINES)[number]

/** Older Sales Desk entries stored a purpose; they map onto a line. */
const LEGACY_PURPOSE: Record<string, BusinessLine> = { 'Off-plan sale': 'Off-Plan', 'Secondary sale': 'Secondary', Rent: 'Leasing' }

export const lineOf = (purpose: string | null | undefined): BusinessLine | null => {
  const p = String(purpose ?? '')
  return (BUSINESS_LINES as readonly string[]).includes(p) ? (p as BusinessLine) : LEGACY_PURPOSE[p] ?? null
}

export const isPurposeAccepted = (purpose: string) => lineOf(purpose) !== null

export interface LineStage {
  code: string
  step: number
  label: string
  /** What must be true before the deal moves on. */
  gate: string
}

const CODES = [
  '01_inventory', '02_marketing', '03_lead', '04_viewing', '05_offer', '06_form_f',
  '07_mortgage_val', '08_noc', '09_dld_transfer', '10_handover', '11_commission', '12_client_care',
] as const

const build = (rows: readonly (readonly [string, string])[]): LineStage[] =>
  rows.map(([label, gate], i) => ({ code: CODES[i]!, step: i + 1, label, gate }))

export const LINE_STAGES: Record<BusinessLine, LineStage[]> = {
  Leasing: build([
    ['Landlord listing', 'Form A signed, title deed and landlord ID on file'],
    ['Promote', 'Trakheesi permit live, listed on Bayut / PF / website'],
    ['Leads & conversation', 'Tenant requirement, move-in date and cheques agreed'],
    ['Viewings', 'Viewing done; other options shown if needed'],
    ['Offer to landlord', 'Rent, cheques and terms accepted in writing'],
    ['Token & tenancy contract', 'Security deposit / token received, contract signed'],
    ['Cheques collected', 'All rent cheques (PDC) collected and copied'],
    ['Move-in NOC', 'Building move-in NOC approved'],
    ['Ejari registered', 'Ejari certificate issued'],
    ['Keys handed over', 'Keys and inspection report signed'],
    ['Commission collected', 'Commission received in company account'],
    ['Renewal & referral', 'Renewal reminder set, review requested'],
  ]),
  'Off-Plan': build([
    ['Developer inventory', 'Allocation / price list received from developer'],
    ['Promote launch', 'Permit live, brochure and payment plan shared'],
    ['Leads & conversation', 'Budget, unit type and payment plan agreed'],
    ['Sales gallery / site visit', 'Client visited gallery or site; options compared'],
    ['Unit blocked (EOI)', 'EOI paid and unit held by developer'],
    ['Booking & SPA', 'Booking amount paid, SPA signed'],
    ['Payment plan', 'Down payment cleared per payment plan'],
    ['Developer approvals', 'Developer confirmation / KYC approved'],
    ['Oqood registered', 'Oqood certificate issued'],
    ['Handover', 'Unit handed over at completion'],
    ['Commission from developer', 'Developer commission invoiced and received'],
    ['Client care', 'Construction updates and resale / referral offer'],
  ]),
  Secondary: build([
    ['Seller listing', 'Form A signed, title deed and seller ID on file'],
    ['Promote', 'Trakheesi permit live, listed on portals'],
    ['Leads & conversation', 'Buyer budget and cash / mortgage confirmed'],
    ['Viewings', 'Viewing done; other options shown if needed'],
    ['Offer & negotiation', 'Price and terms agreed in writing'],
    ['Form F (MOU) & deposit', 'Form F signed, 10% deposit cheque held'],
    ['Mortgage & valuation', 'Bank final offer or cash proof received'],
    ['Developer NOC', 'Developer NOC issued, service charges cleared'],
    ['DLD transfer', 'Transfer done at trustee, new title deed issued'],
    ['Handover', 'Keys, access cards and DEWA moved'],
    ['Commission collected', 'Buyer / seller commission received'],
    ['Client care', 'Review requested, landlord / resale mandate offered'],
  ]),
  Commercial: build([
    ['Commercial listing', 'Mandate, title deed / affection plan on file'],
    ['Promote', 'Permit live, listed on portals'],
    ['Leads & conversation', 'Business activity, size and budget confirmed'],
    ['Viewings', 'Viewing done; other spaces shown if needed'],
    ['Offer / LOI', 'Letter of intent signed'],
    ['Lease / SPA signed', 'Contract signed, deposit received'],
    ['Licence approvals', 'Trade licence / DED-DET activity approved for the space'],
    ['Landlord & fit-out NOC', 'Landlord NOC and fit-out approval issued'],
    ['Ejari / DLD registered', 'Ejari or DLD registration complete'],
    ['Handover & fit-out', 'Space handed over for fit-out'],
    ['Commission collected', 'Commission received in company account'],
    ['Client care', 'Renewal / expansion follow-up set'],
  ]),
}

export const stageFor = (line: BusinessLine | null, code: string): LineStage | undefined =>
  LINE_STAGES[line ?? 'Secondary'].find(s => s.code === code)

export interface LinePermit {
  type: string
  /** Who issues it. */
  authority: string
  /** Stage code where it is normally applied for. */
  stage: string
}

export const LINE_PERMITS: Record<BusinessLine, LinePermit[]> = {
  Leasing: [
    { type: 'Form A (listing agreement)', authority: 'DLD / RERA', stage: '01_inventory' },
    { type: 'Trakheesi advertising permit', authority: 'DLD / RERA', stage: '02_marketing' },
    { type: 'Move-in / move-out NOC', authority: 'Building management', stage: '08_noc' },
    { type: 'Ejari registration', authority: 'Ejari (DLD)', stage: '09_dld_transfer' },
    { type: 'DEWA connection', authority: 'DEWA', stage: '10_handover' },
  ],
  'Off-Plan': [
    { type: 'Trakheesi advertising permit', authority: 'DLD / RERA', stage: '02_marketing' },
    { type: 'EOI / unit block confirmation', authority: 'Developer', stage: '05_offer' },
    { type: 'Developer booking approval', authority: 'Developer', stage: '08_noc' },
    { type: 'Oqood registration', authority: 'DLD', stage: '09_dld_transfer' },
  ],
  Secondary: [
    { type: 'Form A (listing agreement)', authority: 'DLD / RERA', stage: '01_inventory' },
    { type: 'Trakheesi advertising permit', authority: 'DLD / RERA', stage: '02_marketing' },
    { type: 'Form F (MOU) registration', authority: 'DLD / RERA', stage: '06_form_f' },
    { type: 'Mortgage liability / release letter', authority: 'Bank', stage: '07_mortgage_val' },
    { type: 'Developer NOC (transfer)', authority: 'Developer', stage: '08_noc' },
    { type: 'DLD transfer appointment', authority: 'Trustee office (DLD)', stage: '09_dld_transfer' },
    { type: 'DEWA transfer', authority: 'DEWA', stage: '10_handover' },
  ],
  Commercial: [
    { type: 'Trakheesi advertising permit', authority: 'DLD / RERA', stage: '02_marketing' },
    { type: 'Trade licence activity approval', authority: 'DET (DED) / free zone', stage: '07_mortgage_val' },
    { type: 'Landlord NOC', authority: 'Landlord', stage: '08_noc' },
    { type: 'Fit-out NOC', authority: 'Building management / developer', stage: '08_noc' },
    { type: 'Civil Defence approval', authority: 'Dubai Civil Defence', stage: '10_handover' },
    { type: 'Ejari registration', authority: 'Ejari (DLD)', stage: '09_dld_transfer' },
  ],
}

export const PERMIT_STATUSES = ['To apply', 'Applied', 'In review', 'Approved', 'Rejected', 'Expired'] as const

export const COMMISSION_FROM: Record<BusinessLine, string[]> = {
  Leasing: ['Tenant', 'Landlord', 'Tenant & landlord'],
  'Off-Plan': ['Developer'],
  Secondary: ['Buyer', 'Seller', 'Buyer & seller'],
  Commercial: ['Tenant', 'Landlord', 'Buyer', 'Seller'],
}

export const COMMISSION_STATUSES = ['Expected', 'Invoiced', 'Received', 'Paid to agent'] as const

export const LOST_REASONS = [
  'Client not interested',
  'Budget mismatch',
  'Chose another unit / agent',
  'Unit taken by someone else',
  'Postponed decision',
  'No response',
  'Cheques / finance not agreed',
] as const
