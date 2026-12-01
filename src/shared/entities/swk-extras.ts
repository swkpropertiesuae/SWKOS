import type { EntityDef } from '../types'
import { T, TA, I, N, M, P, B, E, PH, S, R, D, DT, U, J } from '../dsl'

/** Portals SWK lists on. */
export const LISTING_PORTALS = ['Bayut', 'Property Finder', 'Dubizzle'] as const

/** Legal ways SWK pays an agent's commission (never cash to a personal account of a third party). */
export const COMMISSION_PAYMENT_METHODS = ['Bank transfer to agent IBAN', 'Company cheque', 'WPS salary run', 'Manager\'s cheque', 'Adjustment / set-off'] as const

export const WARNING_LEVELS = ['Verbal warning (recorded)', 'First written warning', 'Second written warning', 'Final written warning', 'Show-cause notice', 'Suspension notice'] as const

export const swkExtras: EntityDef[] = [
  {
    key: 'portal_listings', label: 'Portal listing', plural: 'Bayut & Property Finder listings', module: 'properties', icon: 'Globe',
    title: ['portal_ref', 'title'], titleSep: ' – ', panel: true, statusField: 'status',
    description: 'Every live advert on Bayut, Property Finder and Dubizzle, with the agent who owns it. Import the portal export (CSV/Excel) or add adverts one by one.',
    fields: [
      S('portal', 'Portal', [...LISTING_PORTALS], { required: true, default: 'Bayut', list: true, section: 'Advert' }),
      T('portal_ref', 'Portal reference', { list: true, search: true, help: 'The listing ID shown on Bayut / Property Finder' }),
      T('title', 'Advert title', { required: true, list: true, search: true, span: 2 }),
      U('listing_url', 'Link to the advert', { span: 2 }),
      U('image_url', 'Main photo (link)'),
      S('purpose', 'Purpose', ['Sale', 'Rent'], { default: 'Sale', list: true }),
      S('completion', 'Completion', ['Ready', 'Off-plan'], { default: 'Ready' }),
      S('property_type', 'Type', ['Apartment', 'Villa', 'Townhouse', 'Penthouse', 'Duplex', 'Studio', 'Office', 'Retail', 'Warehouse', 'Plot', 'Building'], { default: 'Apartment', list: true }),
      T('community', 'Community / area', { list: true, search: true, section: 'Property' }), T('building', 'Building / project', { search: true }),
      I('bedrooms', 'Bedrooms', { list: true }), I('bathrooms', 'Bathrooms'), N('size_sqft', 'Size (sq ft)'),
      M('price', 'Price (AED)', { list: true }), S('rent_frequency', 'Rent per', ['Year', 'Month', 'Week', 'Day'], { default: 'Year' }),
      T('permit_no', 'DLD / Trakheesi permit no.', { search: true }),
      R('agent_id', 'Agent', 'agents', { list: true, section: 'Agent' }), T('agent_name', 'Agent name (as on portal)', { list: true, search: true }),
      R('property_id', 'Linked property', 'properties'), R('unit_id', 'Linked unit', 'units'),
      S('status', 'Status', ['Live', 'Draft', 'Paused', 'Expired', 'Sold / rented', 'Rejected'], { default: 'Live', list: true, section: 'Performance' }),
      B('verified', 'Verified / TruCheck', { list: true }), B('featured', 'Featured / Premium'),
      I('quality_score', 'Quality score (0-100)'), I('views', 'Views'), I('leads', 'Leads / enquiries', { list: true }), I('calls', 'Calls'), I('whatsapp_clicks', 'WhatsApp clicks'),
      D('published_date', 'Published', { list: true }), D('expiry_date', 'Expires'),
      TA('notes', 'Notes'),
    ],
    defaultSort: { field: 'published_date', dir: 'desc' },
  },
  {
    key: 'commission_payments', label: 'Commission payment', plural: 'Commission payments', module: 'finance', icon: 'Banknote',
    title: ['payment_no'], panel: true, statusField: 'status', noDelete: true,
    numbering: { field: 'payment_no', pattern: 'CPY-{YY}{seq:5}' },
    description: 'Every payment made to an agent against a commission. Paying the full agent share marks the commission as Paid.',
    fields: [
      T('payment_no', 'Payment no.', { readonly: true, list: true, search: true, section: 'Payment' }),
      R('commission_id', 'Commission', 'agent_commissions', { required: true, list: true }),
      R('agent_id', 'Agent', 'agents', { list: true }),
      M('amount', 'Amount paid (AED)', { required: true, list: true }),
      D('payment_date', 'Payment date', { required: true, default: 'today', list: true }),
      S('method', 'Method', [...COMMISSION_PAYMENT_METHODS], { required: true, default: 'Bank transfer to agent IBAN', list: true }),
      T('reference', 'Bank / cheque reference', { list: true, search: true }),
      T('paid_from_bank', 'Paid from (company bank)'), T('agent_iban', 'Agent IBAN'),
      S('status', 'Status', ['Recorded', 'Cleared', 'Bounced', 'Reversed'], { default: 'Recorded', list: true }),
      R('recorded_by_id', 'Recorded by', 'users', { readonly: true }),
      TA('notes', 'Notes'),
    ],
    defaultSort: { field: 'payment_date', dir: 'desc' },
  },
  {
    key: 'employee_warnings', label: 'Warning', plural: 'Warning register', module: 'hr', icon: 'TriangleAlert',
    title: ['warning_no', 'employee_name'], titleSep: ' – ', panel: true, statusField: 'status', print: 'warning',
    numbering: { field: 'warning_no', pattern: 'WRN-{YY}{seq:4}' },
    description: 'Warnings issued by the Owner to staff. Only the Owner can issue, change or withdraw a warning; every change is in the audit log.',
    fields: [
      T('warning_no', 'Warning no.', { readonly: true, list: true, search: true, section: 'Warning' }),
      R('employee_id', 'Employee', 'employees', { list: true }),
      T('employee_name', 'Employee name', { required: true, list: true, search: true }),
      T('designation', 'Designation'), T('department', 'Department', { list: true }),
      S('level', 'Level', [...WARNING_LEVELS], { required: true, default: 'First written warning', list: true }),
      S('category', 'Reason category', ['Attendance & punctuality', 'Conduct & behaviour', 'Performance & targets', 'RERA / compliance breach', 'Client complaint', 'Company policy breach', 'Confidentiality / data', 'Personal account / cash handling', 'Other'], { required: true, list: true }),
      D('incident_date', 'Incident date', { list: true }), D('issue_date', 'Issued on', { required: true, default: 'today', list: true }),
      TA('description', 'What happened', { required: true }),
      TA('policy_reference', 'Policy / contract clause breached'),
      TA('expected_improvement', 'What must change'),
      TA('consequence', 'Consequence if repeated'),
      D('review_date', 'Review date', { section: 'Follow-up' }),
      S('status', 'Status', ['Issued', 'Acknowledged by employee', 'Employee disputes', 'Under review', 'Closed – improved', 'Escalated', 'Withdrawn'], { default: 'Issued', list: true }),
      DT('acknowledged_at', 'Acknowledged at'), TA('employee_response', 'Employee response'),
      T('issued_by_name', 'Issued by', { readonly: true, list: true }),
      TA('owner_notes', 'Internal notes (management)'),
    ],
    defaultSort: { field: 'issue_date', dir: 'desc' },
  },
  {
    key: 'custom_invoices', label: 'Custom invoice', plural: 'Custom invoices', module: 'finance', icon: 'ReceiptText',
    title: ['invoice_no', 'bill_to_company'], titleSep: ' – ', panel: true, statusField: 'status',
    numbering: { field: 'invoice_no', pattern: 'SWK-INV-{YY}{seq:5}' },
    description: 'Free-form UAE tax invoices with full bank and client account details. Built in the invoice designer.',
    fields: [
      T('invoice_no', 'Invoice no.', { readonly: true, list: true, search: true, section: 'Invoice' }),
      S('doc_type', 'Document', ['Tax Invoice', 'Commission Tax Invoice', 'Proforma Invoice', 'Simplified Tax Invoice', 'Credit Note', 'Quotation'], { default: 'Tax Invoice', list: true }),
      D('invoice_date', 'Invoice date', { required: true, default: 'today', list: true }), D('supply_date', 'Date of supply'), D('due_date', 'Due date', { list: true }),
      S('currency', 'Currency', ['AED', 'USD', 'EUR', 'GBP', 'INR', 'SAR', 'PKR', 'CNY'], { default: 'AED', list: true }), N('ex_rate', 'AED per 1 unit', { default: 1 }),
      T('bill_to_company', 'Client company / party', { required: true, list: true, search: true, section: 'Client' }), T('bill_to_contact', 'Concerned person', { list: true, search: true }),
      PH('bill_to_phone', 'Contact number'), E('bill_to_email', 'Email', { search: true }), T('bill_to_trn', 'Client TRN'), TA('bill_to_address', 'Address'),
      M('subtotal', 'Subtotal', { readonly: true, list: true }), M('vat_total', 'VAT', { readonly: true, list: true }), M('total', 'Total', { readonly: true, list: true }), M('total_aed', 'Total (AED)', { readonly: true }),
      S('status', 'Status', ['Draft', 'Issued', 'Sent', 'Part paid', 'Paid', 'Cancelled'], { default: 'Draft', list: true }),
      R('ledger_invoice_id', 'Posted to accounts as', 'invoices', { readonly: true, list: true, help: 'The tax invoice in the ledger and the VAT return. Set by "Post to accounts".' }),
      R('party_id', 'Customer in accounts', 'parties', { readonly: true }),
      J('data', 'Invoice layout & lines'),
    ],
    defaultSort: { field: 'invoice_date', dir: 'desc' },
  },
]
