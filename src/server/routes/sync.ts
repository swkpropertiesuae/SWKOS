import type { FastifyInstance } from 'fastify'
import { can } from '../engine'
import { inDemo, q } from '../db'
import { recordScopeSql } from '../domain/deal-scope'
import { headSeq, oldestSeq, waitForChanges, type Change } from '../changefeed'
import {
  canAccessDocumentTemplates,
  canViewEmployeeRecords,
  isRestrictedStaffUser,
  recordVisibility,
  RESTRICTED_HR_PII_ENTITIES,
  RESTRICTED_STAFF_ALLOWED_ENTITIES,
  RESTRICTED_STAFF_SELF_SCOPED_ENTITIES,
} from '../../shared/swk-staff-access'

export default async function (app: FastifyInstance) {
  // Long-poll: returns immediately if events exist, otherwise holds up to `wait` seconds (max 25).
  app.get('/api/sync/changes', { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } }, async (req) => {
    const u = req.user!, qs = req.query as any, demo = inDemo()
    const wait = Math.min(25, Math.max(0, Number(qs.wait) || 0)) * 1000
    const head = headSeq()
    if (qs.since === undefined || qs.since === '') return { seq: head, events: [], reset: false }
    const since = Math.max(0, Number(qs.since) || 0)
    if (since > head || since < oldestSeq() - 1) return { seq: head, events: [], reset: true } // server restarted or client fell behind: refresh everything
    const isPortal = u.party_id != null
    const isRestricted = !isPortal && isRestrictedStaffUser(u)
    const canHrPii = canViewEmployeeRecords(u)
    const canDocTpl = canAccessDocumentTemplates(u)
    const visible = (c: Change) => {
      if (c.demo !== demo) return false
      if (c.uid != null && c.uid !== u.id) return false
      // Portal accounts only receive events explicitly targeted to their user id (never broadcast other customers' IDs/ops).
      if (isPortal) return c.uid === u.id
      if (c.entity && RESTRICTED_HR_PII_ENTITIES.has(c.entity) && !canHrPii) return false
      if (c.entity && (c.entity === 'doc_templates' || c.entity === 'studio_documents') && !canDocTpl) return false
      // Leads, deals and the rest of a person's pipeline: only pings about their own records.
      const scope = c.entity && c.id && recordVisibility(u) === 'own' ? recordScopeSql(u, c.entity) : null
      if (scope && c.uid !== u.id) return Boolean(q.val(`SELECT 1 FROM ${c.entity} WHERE id = ? AND ${scope}`, c.id))
      if (c.entity === 'social_media') return true
      if (isRestricted && c.uid !== u.id) {
        if (!c.entity || !RESTRICTED_STAFF_ALLOWED_ENTITIES.has(c.entity)) return false
        if (RESTRICTED_STAFF_SELF_SCOPED_ENTITIES.has(c.entity)) return false
      }
      return !c.module || can(u, c.module, 'view')
    }
    const events = await waitForChanges(since, visible, wait, () => (req.raw as any).destroyed === true)
    return { seq: Math.max(headSeq(), since), events: events.map(({ entity, id, op, seq, at }) => ({ seq, entity, id, op, at })), reset: false }
  })
}
