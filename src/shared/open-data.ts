/**
 * The Dubai Land Department data sets on Data.Dubai.
 *   market: sales and leases, the newest ones are added to the DLD transactions every night.
 *   keep:   small enough to copy every night, so search answers at once.
 *   ask:    millions of rows, asked live when somebody looks something up.
 */
export type OpenDataUse = 'market' | 'keep' | 'ask'
export interface OpenDataSet { path: string; label: string; what: string; use: OpenDataUse }
const dld = (code: string, label: string, what: string, use: OpenDataUse): OpenDataSet => ({ path: `dld/dld_${code}-open-api`, label, what, use })
export const DLD_PERMITS = 'dld/dld_real_estate_permits-open-api'
export const DLD_TRANSACTIONS = 'dld/dld_transactions-open-api'
export const DLD_RENTS = 'dld/dld_rent_contracts-open-api'
export const OPEN_DATA_SETS: OpenDataSet[] = [
  dld('transactions', 'Sales, mortgages and gifts', 'Every registered transaction with project, size, rooms and value', 'market'),
  dld('rent_contracts', 'Rent contracts (Ejari)', 'Registered leases with project, size and rent', 'market'),
  dld('real_estate_permits', 'Trakheesi permits', 'Advertising permits with status and dates. SWK permits are checked every night', 'ask'),
  dld('units', 'Units', 'Registered units with unit number, building and size', 'ask'),
  dld('buildings', 'Buildings', 'Registered buildings with floors, parking and units', 'ask'),
  dld('land_registry', 'Land registry', 'Plots with area, use and size', 'ask'),
  dld('projects', 'Projects', 'Off-plan and finished projects with developer, progress and end date', 'keep'),
  dld('developers', 'Developers', 'Registered developers with licence', 'keep'),
  dld('brokers', 'Brokers', 'Registered brokers with card number and end date', 'keep'),
  dld('offices', 'Brokerage offices', 'Registered real estate offices', 'keep'),
  dld('real_estate_licenses', 'Real estate licences', 'Licences for real estate activities', 'keep'),
  dld('accredited_escrow_agents', 'Escrow agents', 'Banks allowed to hold project escrow accounts', 'keep'),
  dld('licenced_owner_associations', 'Owner associations', 'Licensed owner association managers', 'keep'),
  dld('valuator_licensing', 'Valuators', 'Licensed property valuators', 'keep'),
  dld('free_zone_companies_licensing', 'Free zone companies', 'Free zone companies registered to own property', 'keep'),
  dld('oa_service_charges', 'Service charges', 'Approved service charges per project and year', 'ask'),
  dld('valuation', 'Valuations', 'Valuations done by DLD', 'ask'),
  dld('map_requests', 'Map requests', 'Requests for site maps', 'ask'),
]
