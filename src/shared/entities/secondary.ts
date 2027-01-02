import type { EntityDef } from '../types'
import { T,TA,N,M,S,R,D,E,PH,J,F,YES_NO } from '../dsl'

/**
 * Secondary (resale) homes, with the form the Owner gave on 02/01/2027. Separate from the off-plan projects.
 * Whole records are seen by the advisor, his Manager, the Owner and Admin only (src/server/domain/deal-scope.ts).
 * What everybody else and projects.swk.properties see comes from src/server/domain/secondary.ts.
 */
export const secondary: EntityDef[] = [
  {
    key: 'secondary_listings', label: 'Secondary property', plural: 'Secondary properties', module: 'properties', icon: 'KeyRound',
    title: ['project_name', 'building_name', 'unit_no'], titleSep: ' · ',
    numbering: { field: 'listing_no', pattern: 'SEC-{YY}{seq:5}' },
    panel: true, statusField: 'status',
    defaultSort: { field: 'id', dir: 'desc' },
    fields: [
      T('listing_no', 'Secondary No.', { readonly: true, list: true, search: true, section: 'Advisor' }),
      R('advisor_id', 'Advisor name', 'users', { required: true, default: 'me', list: true, key: true }),
      PH('advisor_phone', 'Advisor number', { help: 'Leave empty to use the number on the advisor’s profile. Clients always get the company number.' }),

      S('sale_type', 'Resale ready or off-plan resale', ['Resale ready', 'Off-plan resale'], { required: true, list: true, section: 'Property' }),
      S('status', 'Status', ['Available', 'Under offer', 'Reserved', 'Sold', 'Withdrawn'], { default: 'Available', list: true, key: true }),
      T('project_name', 'Project name', { required: true, list: true, search: true }),
      S('bedrooms', 'Unit', ['Studio', '1 Bedroom', '2 Bedroom', '3 Bedroom', '4 Bedroom', '5 Bedroom', '6 Bedroom', '7 Bedroom', '8 Bedroom'], { list: true, key: true }),
      S('unit_type', 'Unit type', ['Apartment', 'Townhouse', 'Villa', 'Plot', 'Building'], { list: true }),
      S('usage', 'Residential, commercial or retail', ['Residential', 'Commercial', 'Retail']),
      T('developer_name', 'Developer name', { search: true }),
      T('building_name', 'Building name', { search: true }),
      T('community', 'Community', { list: true, search: true }),
      TA('full_address', 'Full address', { search: true }),

      T('owner_name', 'Owner name', { search: true, section: 'Owner' }),
      PH('owner_phone', 'Owner number', { search: true }),
      E('owner_email', 'Owner email'),

      T('third_party_name', 'Third party name', { search: true, section: 'Third party and A to A' }),
      PH('third_party_phone', 'Third party number', { search: true }),
      E('third_party_email', 'Third party email'),
      S('a2a', 'A to A', YES_NO, { help: 'If yes, attach the signed copy below.' }),
      F('a2a_file', 'A to A copy (attached)', { category: 'A to A copy' }),

      T('unit_no', 'Unit No.', { search: true, section: 'Unit details' }),
      N('area_sqft', 'Sq ft', { min: 0, list: true, help: 'Fill in one of the two; the other is worked out when you save.' }),
      N('area_sqm', 'Sq m', { min: 0 }),
      N('bathrooms', 'Total bathrooms', { min: 0 }),
      N('balconies', 'Total balconies', { min: 0 }),
      S('maid_study', 'Maid room / study room', ['None', 'Maid room', 'Study room', 'Maid and study room']),
      S('store_laundry', 'Store room / laundry room', ['None', 'Store room', 'Laundry room', 'Store and laundry room']),
      N('parking', 'Total parking', { min: 0 }),
      T('floor', 'Floor'),
      S('row_position', 'Single row / back to back', ['Single row', 'Back to back']),
      T('view', 'View'),
      T('completion', 'Building completion date / year', { placeholder: 'e.g. 2018 or 31/12/2027' }),
      S('floor_plan_received', 'Floor plan received', YES_NO),

      M('service_charge', 'Service charge (AED a year)', { min: 0, section: 'Service charge and rent' }),
      S('rented', 'Currently rented', YES_NO, { list: true }),
      M('rent_amount', 'Rented amount (AED a year)', { min: 0 }),
      D('rent_expiry', 'Rent expires on'),

      M('asking_price', 'Asking price (AED)', { min: 0, list: true, key: true, section: 'Prices and payments' }),
      M('purchase_price', 'Purchase price (AED)', { min: 0 }),
      M('last_price', 'Last price (AED)', { min: 0, help: 'The lowest the owner accepts. Never shown to clients.' }),
      T('discount', 'Discount', { placeholder: 'e.g. 5% or AED 50,000' }),
      S('finance', 'Mortgaged or fully paid', ['Mortgaged', 'Fully paid']),
      M('paid_to_developer', 'Paid to the developer (AED)', { min: 0 }),
      M('remaining_to_developer', 'Remaining to the developer (AED)', { min: 0 }),
      M('remaining_to_owner', 'Remaining to the owner (AED)', { min: 0 }),

      F('title_deed_file', 'Title deed (attached)', { category: 'Title deed' }, { section: 'Papers and forms', span: 1 }),
      F('oqood_file', 'Oqood, initial contract (attached)', { category: 'Oqood' }, { span: 1 }),
      S('form_a', 'Form A signed', YES_NO, { list: true, help: 'The home goes on projects.swk.properties only after the owner signed Form A.' }),
      S('form_b', 'Form B signed', YES_NO),
      T('form_f_no', 'Form F number', { search: true }),
      T('permit_no', 'Trakheesi permit number', { search: true, help: 'Our own permit for this home. It is shown on the website page.' }),

      F('photo_files', 'Photos (attached)', { media: 'photo' }, { section: 'Photos, video and floor plan' }),
      F('video_files', 'Video (attached)', { media: 'video' }, { span: 1 }),
      F('floor_plan_files', 'Floor plan (attached)', { media: 'floorplan' }, { span: 1 }),
      S('on_site', 'Show on projects.swk.properties', YES_NO, { default: 'Yes' }),

      TA('comments', 'Comments', { search: true, section: 'Comments and other' }),
      TA('other', 'Other'),
      J('media', 'Pictures, film and floor plan'),
    ],
  },
]
