/** What the inventory, permit and open-data screens receive from the server, and how they word it. */
export interface StockUnit {
  id: number; unit_no: string; project: string; project_id: number; area: string | null; unit_type: string | null; status: string; offered: 'Sale' | 'Rent'; bedrooms: number | null; area_sqft: number | null
  sale_price: number | null; rent_annual: number | null; service_charge_annual: number | null; floor_no: number | null; view: string | null; furnishing: string | null; parking: string | null
  source: string | null; list_date: string | null; details: Record<string, string>; contacts?: Record<string, string>
  permits: { id: number; permit_no: string; expiry_date: string | null }[]; adverts: { portal: string; url: string | null }[]
}
export interface Stock { can_edit: boolean; waiting: number; total: number; offset: number; projects: { id: number; name: string; units: number }[]; units: StockUnit[] }
export interface ListRow {
  id: number; source_name: string; source_kind: string; offered: 'Sale' | 'Rent'; received_date: string; status: 'Reading' | 'To check' | 'In use' | 'Replaced' | 'Discarded' | 'Not readable'; full_list: boolean; file_names: string
  units_read: number; not_read_count: number; units_new: number | null; units_changed: number | null; units_closed: number | null; error: string | null; uploaded_name: string | null; applied_name: string | null; applied_at: string | null
}
export type ListField = 'unit_no' | 'building' | 'project' | 'bedrooms' | 'unit_type' | 'area_sqft' | 'sale_price' | 'rent_annual' | 'service_charge_annual' | 'status' | 'floor_no' | 'view'
export type ListUnit = { unit_no: string; at: string; project?: string; more?: Record<string, string> } & Partial<Record<Exclude<ListField, 'unit_no' | 'building' | 'project'>, string | number | null>>
export interface Unread { at: string; unit: number | null; unit_no?: string; field?: ListField; column: string; value: string; why: string; pic?: string }
export interface ListCheck {
  list: ListRow; files: { id: number; name: string }[]
  read?: { units: ListUnit[]; not_read: Unread[]; left_out: { at: string; text: string; why: string }[]; columns: { name: string; as: string }[]; notes: string[]; lines_total: number; by_ai?: boolean }
  buildings?: { name: string; units: number; property_id: number | null; new_title: string; sure: boolean }[]
  projects?: { id: number; title: string }[]
}
export interface ListPlan {
  units: number; new_units: number; same: number
  changed: { id: number; unit_no: string; project: string; changes: Record<string, [unknown, unknown]> }[]
  gone: { id: number; unit_no: string; project: string; status: string; permits: string[] }[]
  absent: { property_id: number; project: string; units: number }[]
}
export interface PermitRow {
  id: number; permit_no: string; unit_id: number | null; unit_no: string | null; project: string | null; unit_status: string | null; unit_label: string | null; purpose: 'Sale' | 'Rent'; issue_date: string | null; expiry_date: string | null
  status: 'Active' | 'Expired' | 'Closed' | 'Cancelled'; agent_id: number | null; agent_name: string | null; notes: string | null; dld_status: string | null; dld_checked_at: string | null
  adverts: { id: number; portal: string; url: string | null; status: string; website: boolean; link_check: string | null; link_checked_at: string | null }[]
}
export interface PermitAlert {
  id: number; title: string; details: string; kind: 'Inventory list' | 'DLD record' | 'Permit ended'; sure: boolean; status: 'Open' | 'Adverts removed' | 'Still available' | 'Back on the list'; permit_id: number | null; permit_no: string | null
  raised_at: string; manager_alerted_at: string | null; owner_alerted_at: string | null; answered_name: string | null; answered_at: string | null; answer_note: string | null
}
export interface PermitsPage { can_edit: boolean; portals: string[]; permits: PermitRow[]; alerts: PermitAlert[]; agents?: { id: number; name: string }[] }
export interface Night { running: boolean; last: { at: string; steps: { name: string; ok: boolean; text: string; list?: string[] }[] } | null }

export const FIELD_LABEL: Record<string, string> = { unit_no: 'Unit', project: 'Building', building: 'Building', bedrooms: 'Bedrooms', unit_type: 'Use', area_sqft: 'Size (sq ft)', sale_price: 'Sale price', rent_annual: 'Rent for a year', service_charge_annual: 'Service charge', status: 'Status', floor_no: 'Floor', view: 'View' }
export const aed = (n: unknown) => (Number(n) > 0 ? `AED ${Math.round(Number(n)).toLocaleString('en-US')}` : '')
export const beds = (n: unknown) => (n === null || n === undefined || n === '' ? '' : Number(n) === 0 ? 'Studio' : `${Number(n)} bed`)
export const showValue = (field: string, v: unknown) => (v === null || v === undefined || v === '' ? 'empty' : field === 'bedrooms' ? beds(v) : /price|rent|charge/.test(field) ? aed(v) : field === 'area_sqft' ? `${Number(v).toLocaleString('en-US')} sq ft` : String(v))
/** The price that counts for this unit, or that there is none. */
export const priceOf = (u: Pick<StockUnit, 'offered' | 'sale_price' | 'rent_annual'>) => (u.offered === 'Rent' ? (aed(u.rent_annual) ? `${aed(u.rent_annual)} a year` : '') : aed(u.sale_price)) || 'Price on request'
