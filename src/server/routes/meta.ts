import type { FastifyInstance } from 'fastify'
import { ENTITY_LIST,NAV,MODULE_DEFS } from '../../shared/entities'
import { can,customFieldsFor } from '../engine'
import { getSetting,publicSettings } from '../settings'
import { ACTIONS } from '../../shared/types'
import { inDemo, q } from '../db'
import {
  canAccessDocumentTemplates,
  canViewEmployeeRecords,
  isOwnerSwkUser,
  isRestrictedStaffUser,
  RESTRICTED_HR_PII_ENTITIES,
  RESTRICTED_STAFF_ALLOWED_ENTITIES,
} from '../../shared/swk-staff-access'
import { canLookup } from './crud'
import { applyEntityLayout, readEntityLayouts } from './owner-custom'
import { isOwnerUser } from '../domain/owner-custom'

export default async function (app: FastifyInstance) {
  app.get('/api/meta', async (req) => {
    const user = req.user!
    if (q.val<number>('SELECT must_change_password FROM users WHERE id = ?', user.id)) {
      const s = publicSettings()
      return { entities: [], nav: [], modules: [], perms: {}, settings: { company_name: s.company_name, base_currency: s.base_currency } }
    }
    const isPortal = Boolean(user.party_id)
    const isRestricted = isRestrictedStaffUser(user)
    const isOwner = isOwnerSwkUser(user)
    const canReadRawSeal = isOwner || (inDemo() && String(user.email || '').trim().toLowerCase() === 'demo@swkpropertiesuae.com')
    const visibleEntities = ENTITY_LIST.filter(e => {
      if (RESTRICTED_HR_PII_ENTITIES.has(e.key) && !canViewEmployeeRecords(user)) return false
      if (e.key === 'doc_templates' && !canAccessDocumentTemplates(user)) return false
      if (isPortal) return e.module === 'masters' || can(user, e.module, 'view')
      if (isRestricted) return RESTRICTED_STAFF_ALLOWED_ENTITIES.has(e.key)
      return canLookup(user, e)
    })
    const layouts = readEntityLayouts()
    const entities = visibleEntities.map(e => applyEntityLayout(e, layouts[e.key])).map(e => ({ ...e, customFieldDefs: e.customFields ? customFieldsFor(e.key) : [], fields: e.fields.filter(f => !f.secret) }))
    const nav = NAV.map(g => ({ ...g, items: g.items.filter(i => !i.module || can(user, i.module, 'view')) })).filter(g => g.items.length)
    const perms: Record<string, string[]> = {}
    for (const [m] of MODULE_DEFS) perms[m] = ACTIONS.filter(a => can(user, m, a))
    const s = publicSettings()
    const baseSettings: Record<string, any> = {
      company_name: s.company_name,
      company_name_ar: s.company_name_ar,
      company_legal_form: s.company_legal_form,
      company_address: s.company_address,
      company_address_ar: s.company_address_ar,
      company_phone: s.company_phone,
      company_email: s.company_email,
      company_info_email: s.company_info_email,
      company_website: s.company_website,
      company_trn: s.company_trn,
      company_trade_license: s.company_trade_license,
      licence_authority: s.licence_authority,
      vat_registered: s.vat_registered,
      base_currency: s.base_currency,
      bank_details: s.bank_details,
      invoice_footer: s.invoice_footer,
      quote_terms: s.quote_terms,
      invoice_terms: s.invoice_terms,
      document_seal_default: s.document_seal_default,
      has_document_seal: Boolean(s.has_document_seal),
      has_document_signature: Boolean(s.has_document_signature),
      // Raw official Company Seal and Owner Signature images are NEVER sent to non-Owner accounts in production.
      document_seal: canReadRawSeal ? String(getSetting('document_seal') || '') : '',
      document_signature: canReadRawSeal ? String(getSetting('document_signature') || '') : '',
    }
    if (!isPortal && !isRestricted) {
      Object.assign(baseSettings, {
        licence_issue_date: s.licence_issue_date,
        licence_expiry_date: s.licence_expiry_date,
        establishment_card_no: s.establishment_card_no,
        establishment_card_expiry: s.establishment_card_expiry,
        ct_application_reference: s.ct_application_reference,
        ct_application_date: s.ct_application_date,
        ct_application_status: s.ct_application_status,
        dcci_no: s.dcci_no,
        commercial_register_no: s.commercial_register_no,
        quote_validity_days: s.quote_validity_days,
        min_margin_pct: s.min_margin_pct,
        weight_divisor_air: s.weight_divisor_air,
        free_days_default: s.free_days_default,
      })
    }
    return {
      entities,
      canCustomise: isOwnerUser(user),
      nav,
      modules: MODULE_DEFS.map(([key, label]) => ({ key, label })),
      perms,
      settings: baseSettings,
    }
  })
}
