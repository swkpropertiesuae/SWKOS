import type { EntityDef } from '../types'
import { T,TA,M,P,B,S,R,D } from '../dsl'

const DEAL_STATUS = ['Lead', 'Active Mandate', 'Offer Submitted', 'Offer Accepted', 'Contract Signed', 'DLD Submitted', 'DLD Approved', 'Title Deed Issued', 'Completed', 'Cancelled', 'On Hold']
const DEAL_TYPES = ['Sale', 'Lease', 'Off-Plan Sale', 'Commercial Lease', 'Staff Housing', 'Bulk Deal']

export const jobs: EntityDef[] = [
  {
    key: 'jobs', label: 'Deal file', plural: 'Deal files', module: 'sales', icon: 'FileSignature',
    title: ['job_no', 'deal_name'], titleSep: ' – ',
    numbering: { field: 'job_no', pattern: 'DL-{YY}{seq:5}' },
    panel: true, statusField: 'job_status', customFields: true, print: 'deal_file',
    children: [
      { key: 'charges', label: 'Charges', entity: 'job_charges', fk: 'job_id', columns: ['kind', 'charge_code_id', 'description', 'party_id', 'qty', 'rate', 'currency', 'ex_rate', 'vat_code_id', 'amount', 'status'] },
      { key: 'events', label: 'Timeline', entity: 'job_events', fk: 'job_id', columns: ['event_at', 'event_type', 'description', 'user_id'] },
    ],
    fields: [
      T('job_no', 'Deal No.', { readonly: true, list: true, search: true, section: 'Deal', key: true }),
      T('deal_name', 'Deal Name', { required: true, list: true, search: true, span: 2 }),
      S('department_division', 'Department', ['Sales of Off-Plan Projects', 'Secondary Projects', 'Leasing'], { default: 'Secondary Projects', list: true }),
      S('deal_type', 'Deal Type', DEAL_TYPES, { required: true, list: true }),
      S('job_status', 'Status', DEAL_STATUS, { default: 'Lead', list: true, key: true }),
      R('branch_id', 'Branch', 'branches', { required: true, list: true }),
      R('property_id', 'Property', 'properties', { list: true, search: true }),
      R('unit_id', 'Unit', 'units', { list: true }),
      R('client_id', 'Client (Buyer/Tenant)', 'parties', { refFilter: { is_customer: 1 }, list: true, search: true, key: true }),
      R('owner_id', 'Owner or landlord', 'parties', { list: true }),
      R('agent_id', 'Listing Agent', 'agents', { list: true }),
      R('buyer_agent_id', 'Buyer Agent', 'agents', { list: true }),
      B('is_third_party_agent', 'Another agency involved (A2A)', { default: false, list: true }),
      T('external_agency_name', 'Other agency name', { list: true }),
      T('external_agent_name', 'Other agent name', { list: true }),
      P('a2a_commission_split_pct', 'Other agency share %', { default: 0, min: 0, max: 100 }),
      M('a2a_commission_amount', 'Other agency commission (AED)', { default: 0, list: true }),
      M('company_50_share', 'Company share 50% (AED)', { computed: true, list: true }),
      M('advisor_50_share', 'Agent share 50% (AED)', { computed: true, list: true }),
      S('buyer_finance_type', 'Cash or mortgage (buyer)', ['Cash', 'Mortgaged', 'Mortgage Pre-Approved', 'Off-Plan Payment Plan', 'Annual / Multi-Cheque Lease'], { default: 'Cash', list: true }),
      S('legal_payment_mode', 'How the client pays (UAE)', ['SWK Company Bank Account (AED/FX)', 'Developer DLD Escrow Account', 'Manager Cheque (In Seller/Developer Name)', 'Post-Dated Cheques (PDC to Landlord/Company)', 'Worldwide Currency Exchange (Licensed UAE Exchange House)', 'UAE-Permitted Crypto / USDT (VARA-Licensed Gateway to Company Account)'], { default: 'SWK Company Bank Account (AED/FX)', list: true }),
      D('deal_date', 'Deal Date', { required: true, default: 'today', list: true }),
      M('deal_value', 'Deal Value', { list: true }),
      P('commission_pct', 'Commission %', { min: 0, max: 10, list: true }),
      M('commission_amount', 'Commission (AED)', { computed: true, list: true }),
      D('target_close', 'Target Close Date', { list: true }),
      D('actual_close', 'Actual Close Date', { list: true }),
      S('operational_status', 'Stage', ['Inquiry', 'Viewing', 'Offer', 'Negotiation', 'Contract', 'DLD Process', 'Handover', 'Closed'], { section: 'Pipeline', list: true, key: true }),
      S('stage_12', 'Deal steps', ['01_inventory', '02_marketing', '03_lead', '04_viewing', '05_offer', '06_form_f', '07_mortgage_val', '08_noc', '09_dld_transfer', '10_handover', '11_commission', '12_client_care'], { section: 'Pipeline', default: '03_lead', list: true }),
      M('total_revenue', 'Revenue (AED)', { computed: true, key: true }), M('total_cost', 'Cost (AED)', { computed: true, key: true }), M('profit', 'Profit (AED)', { computed: true, key: true }),
      R('sales_contract_id', 'Sales Contract', 'sales_contracts'),
      R('lease_id', 'Tenancy contract', 'leases'),
      R('mandate_id', 'Form A', 'mandates'),
      TA('notes', 'Internal Notes', { span: 3 }),
    ],
    defaultSort: { field: 'deal_date', dir: 'desc' },
    calendar: { field: 'target_close' },
  },
]
