/**
 * Sales Desk — each sales agent's own day in one place: deal board, inventory they took,
 * viewings, NOC applications and new contacts. Shared by the server, SWK OS web, the SWK OS app
 * and SWK Inside so every screen uses the same words.
 */
import { BUSINESS_LINES, LINE_PERMITS, PERMIT_STATUSES } from './business-lines'
import { PIPELINE_12_STAGES } from './swk-pipeline'

export type SalesDeskKind = 'deal' | 'inventory' | 'viewing' | 'noc' | 'contact'

export interface SalesDeskKindDef {
  kind: SalesDeskKind
  label: string
  plural: string
  /** One line telling the agent what this list is for. */
  hint: string
  statuses: readonly string[]
  defaultStatus: string
}

export const SALES_DESK_KINDS: readonly SalesDeskKindDef[] = [
  {
    kind: 'deal',
    label: 'Deal',
    plural: 'Deals',
    hint: 'Every client deal you are working, from first enquiry to handover.',
    statuses: ['Open', 'Won', 'Lost', 'On hold'],
    defaultStatus: 'Open',
  },
  {
    kind: 'inventory',
    label: 'Listing',
    plural: 'Inventory',
    hint: 'Units you secured from owners or developers, ready to market.',
    statuses: ['Available', 'Reserved', 'Sold', 'Rented', 'Off market'],
    defaultStatus: 'Available',
  },
  {
    kind: 'viewing',
    label: 'Viewing',
    plural: 'Viewings',
    hint: 'Property viewings you booked or completed, with the client feedback.',
    statuses: ['Scheduled', 'Done', 'No-show', 'Cancelled'],
    defaultStatus: 'Scheduled',
  },
  {
    kind: 'noc',
    label: 'NOC',
    plural: 'NOCs',
    hint: 'Developer NOCs, permits and approvals for your deals, with who is handling each one.',
    statuses: [...PERMIT_STATUSES],
    defaultStatus: 'Applied',
  },
  {
    kind: 'contact',
    label: 'Contact',
    plural: 'Contacts',
    hint: 'New people you met today: name, number and what they need.',
    statuses: ['New', 'Contacted', 'Qualified', 'Not interested'],
    defaultStatus: 'New',
  },
]

export const SALES_DESK_KIND_KEYS = SALES_DESK_KINDS.map(k => k.kind) as SalesDeskKind[]

export const salesDeskKind = (k: string): SalesDeskKindDef | undefined => SALES_DESK_KINDS.find(d => d.kind === k)

/** The business line of an entry (older entries may still hold 'Off-plan sale' / 'Secondary sale' / 'Rent'). */
export const SALES_DESK_PURPOSES = BUSINESS_LINES

export const SALES_DESK_PROPERTY_TYPES = ['Apartment', 'Villa', 'Townhouse', 'Penthouse', 'Studio', 'Office', 'Retail', 'Plot'] as const

export const SALES_DESK_NOC_TYPES: readonly string[] = [
  ...new Set([
    ...Object.values(LINE_PERMITS).flatMap(list => list.map(p => p.type)),
    'Developer NOC (mortgage)',
    'Lease / Ejari NOC',
    'Other permit',
  ]),
]

/** The deal board columns: the company's 12-step pipeline, shortened for a phone screen. */
export const SALES_DESK_STAGES = PIPELINE_12_STAGES.map(s => ({ code: s.code, label: s.shortLabel, step: s.step, color: s.color }))

export const DEFAULT_DEAL_STAGE = '03_lead'
