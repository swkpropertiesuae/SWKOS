import fs from 'node:fs'
import type { FastifyInstance } from 'fastify'
import { q, tx } from '../db'
import { listNocs, nocFile, nocFiles, nocPage, setCurrentPapers } from '../domain/nocs'
import { can, getDef, getRecord, updateRecord } from '../engine'
import { notify } from '../notify'
import { bad, forbidden, HttpError, notFound } from '../util'
import { nocStatus } from '../../shared/nocs'
import { body, idOf, need } from './helpers'
import { sendStoredAttachment } from './files'

/** Building NOCs for the web and the app. Every staff member may read them; adding and replacing needs edit access to Company Records. */
export default async function (app: FastifyInstance) {
  const staff = (req: any) => {
    if (!req.user) throw new HttpError(401, 'Please sign in')
    if (req.user.party_id || req.user.apiKey) throw forbidden('Company staff access required')
    return req.user
  }
  const paper = (req: any) => {
    staff(req)
    const f = nocFile(idOf(req.params.id))
    if (!f) throw notFound('This NOC paper was removed')
    return f
  }

  app.get('/api/nocs', async (req) => {
    const canEdit = can(staff(req), 'masters', 'edit')
    return { can_edit: canEdit, nocs: await listNocs(canEdit) }
  })

  app.get('/api/nocs/files/:id', async (req, reply) => sendStoredAttachment(paper(req), req, reply))

  app.get('/api/nocs/files/:id/page/:page', async (req, reply) => {
    const f = paper(req), page = await nocPage(f, idOf((req.params as any).page))
    if (!page) throw notFound('This page does not exist')
    reply.header('cache-control', 'private, max-age=604800') // a paper never changes; a new NOC is a new file
    if ('self' in page) return sendStoredAttachment(f, req, reply)
    return reply.type('image/jpeg').send(fs.createReadStream(page.file))
  })

  /** Puts uploaded papers in front of the staff: saves the new dates, keeps the replaced papers as old ones and tells everyone. */
  app.post('/api/nocs/:id/publish', async (req) => {
    const u = staff(req), id = idOf((req.params as any).id), b = body(req), def = getDef('property_nocs')
    need(req, 'masters', 'edit')
    const current = (Array.isArray(b.file_ids) ? b.file_ids : []).map(Number)
    const files = nocFiles(id)
    if (!current.length) throw bad('Add the NOC file first')
    if (!current.every((n: number) => files.some(f => Number(f.id) === n))) throw bad('One of the files does not belong to this NOC. Add it again.')
    const isNew = !files.some(f => f.category === 'NOC')
    const noc = tx(() => {
      const saved = b.fields && typeof b.fields === 'object' ? updateRecord(def, id, b.fields, req.ctx) : getRecord(def, id, req.ctx)
      setCurrentPapers(id, current)
      return saved
    })
    const text = [noc.areas, nocStatus(noc.expiry_date).label].filter(Boolean).join(' · ')
    for (const s of q.all<{ id: number }>(`SELECT id FROM users WHERE deleted_at IS NULL AND active = 1 AND party_id IS NULL AND id <> ?`, u.id)) {
      notify(s.id, `${isNew ? 'New NOC' : 'NOC updated'}: ${noc.name}`, text, `/nocs?id=${id}`)
    }
    return { ok: true }
  })
}
