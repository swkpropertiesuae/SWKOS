import type { StageDef } from './types';

// Mirrors PIPELINE_12_STAGES in SWK OS (src/shared/swk-pipeline.ts) 1:1.
export const STAGES: StageDef[] = [
  { order: 1, code: '01_inventory', label: '01. Inventory & Mandate', shortLabel: 'Inventory', ownerDesk: 'Listings / Advisory', slaHours: 24, requiredEvidence: 'Unit verified + Seller / Developer mandate active', accentHex: '#64748b' },
  { order: 2, code: '02_marketing', label: '02. Marketing & Portals', shortLabel: 'Marketing', ownerDesk: 'Marketing / Listings', slaHours: 24, requiredEvidence: 'Live listing URL + Trakheesi permit active', accentHex: '#144272' },
  { order: 3, code: '03_lead', label: '03. Lead & Qualification', shortLabel: 'Lead Qualify', ownerDesk: 'Sales Advisory', slaHours: 2, requiredEvidence: 'Budget + financing profile + Form B / KYC logged', accentHex: '#1b5288' },
  { order: 4, code: '04_viewing', label: '04. Viewing & Field GPS', shortLabel: 'Viewing GPS', ownerDesk: 'Sales Advisory', slaHours: 48, requiredEvidence: 'Field GPS viewing checked-in + client feedback logged', accentHex: '#246090' },
  { order: 5, code: '05_offer', label: '05. Offer & Negotiation', shortLabel: 'Offer / A2A', ownerDesk: 'Advisory / Ops', slaHours: 24, requiredEvidence: 'Price, deposit cheque & payment terms agreed in writing', accentHex: '#1e4b7a' },
  { order: 6, code: '06_form_f', label: '06. Form F / SPA & Deposit', shortLabel: 'Form F / SPA', ownerDesk: 'Operations (Haseeb / Rex)', slaHours: 48, requiredEvidence: 'Signed Form F/SPA + verified escrow/company deposit receipt', accentHex: '#144272' },
  { order: 7, code: '07_mortgage_val', label: '07. Mortgage & Valuation', shortLabel: 'Mortgage / Val', ownerDesk: 'Mortgage Desk', slaHours: 120, requiredEvidence: 'Bank FOL signed or Cash Manager Cheque proof confirmed', accentHex: '#2b73aa' },
  { order: 8, code: '08_noc', label: '08. Developer NOC & Clearance', shortLabel: 'Dev NOC', ownerDesk: 'Operations', slaHours: 72, requiredEvidence: 'Valid Developer NOC uploaded to Client Vault', accentHex: '#b45309' },
  { order: 9, code: '09_dld_transfer', label: '09. DLD Transfer / Oqood', shortLabel: 'DLD Transfer', ownerDesk: 'Operations / Trustee', slaHours: 48, requiredEvidence: 'New Title Deed / Oqood / Ejari certificate issued', accentHex: '#0f766e' },
  { order: 10, code: '10_handover', label: '10. Handover & Keys', shortLabel: 'Handover', ownerDesk: 'Operations / Advisory', slaHours: 48, requiredEvidence: 'Signed handover & snagging protocol archived', accentHex: '#059669' },
  { order: 11, code: '11_commission', label: '11. Commission & 50/50 Split', shortLabel: 'Commission', ownerDesk: 'Accounts / Finance', slaHours: 72, requiredEvidence: 'Commission received in corporate bank + 5% VAT recorded', accentHex: '#047857' },
  { order: 12, code: '12_client_care', label: '12. Client Care & Referral', shortLabel: 'Client Care', ownerDesk: 'Advisory / Care', slaHours: 168, requiredEvidence: 'Client review logged + referral / repeat mandate scheduled', accentHex: '#3b82c4' },
];

export const stageOf = (code: string) => STAGES.find((s) => s.code === code) ?? STAGES[0];
export const nextStageOf = (code: string) => STAGES.find((s) => s.order === stageOf(code).order + 1) ?? null;
