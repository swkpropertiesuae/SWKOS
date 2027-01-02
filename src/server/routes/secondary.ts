import type { FastifyInstance, FastifyReply } from 'fastify'
import { HttpError } from '../util'
import { need } from './helpers'
import { sendStoredAttachment } from './files'
import { sharePhoto, websitePhoto } from '../website'
import { gallery, galleryFile, isPdf, openSecondary, publicSecondary, secondaryPhotos, secondaryPlans, secondaryRow, secondaryVideo, staffSecondary } from '../domain/secondary'

const limit = (max: number) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } })
const none = () => new HttpError(404, 'File not found')
const picture = (reply: FastifyReply, file: Buffer | null | undefined | false, type: string) => {
  if (!file) throw none()
  return reply.header('content-type', type).header('cache-control', 'public, max-age=3600').header('cross-origin-resource-policy', 'cross-origin').send(file)
}

/** Secondary homes: the list for the team, and the page on projects.swk.properties (src/server/domain/secondary.ts decides what is in it). */
export default async function (app: FastifyInstance) {
  app.get('/api/secondary', async req => { need(req, 'properties', 'view'); return staffSecondary(req.user) })

  /** Pictures, film and floor plans for the whole team. Papers are never in the gallery. */
  app.get('/api/secondary/:id/file/:n', async (req, reply) => {
    need(req, 'properties', 'view')
    const { id, n } = req.params as { id: string; n: string }
    const row = /^\d{1,9}$/.test(id) ? secondaryRow(Number(id)) : undefined
    const file = row && /^\d{1,3}$/.test(n) ? galleryFile(row, gallery(row)[Number(n)]) : undefined
    if (!file) throw none()
    return sendStoredAttachment(file, req, reply)
  })

  app.get('/api/public/secondary', limit(120), async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=60')
    return publicSecondary()
  })
  const open = (id: string) => { const r = /^\d{1,9}$/.test(id) ? openSecondary(Number(id)) : undefined; if (!r) throw none(); return r }
  app.get('/api/public/secondary/:id/photo/:n', limit(600), async (req, reply) => {
    const { id, n } = req.params as { id: string; n: string }
    const photo = /^\d{1,2}$/.test(n) ? secondaryPhotos(open(id))[Number(n)] : undefined
    return picture(reply, photo && (await websitePhoto(photo.url)), 'image/webp')
  })
  app.get('/api/public/secondary/:id/share.jpg', limit(600), async (req, reply) => {
    const photo = secondaryPhotos(open((req.params as { id: string }).id))[0]
    return picture(reply, photo && (await sharePhoto(photo.url)), 'image/jpeg')
  })
  // the name of a stored file can hold the owner's name or the unit number, so it goes out under another one
  const send = (row: Record<string, any>, item: Parameters<typeof galleryFile>[1], name: string, req: any, reply: FastifyReply) => {
    const file = galleryFile(row, item)
    if (!file) throw none()
    reply.header('cross-origin-resource-policy', 'cross-origin')
    return sendStoredAttachment({ ...file, file_name: `${name}${/\.\w+$/.exec(String(file.file_name))?.[0].toLowerCase() ?? ''}` }, req, reply, { cachePublic: true })
  }
  app.get('/api/public/secondary/:id/plan/:n', limit(300), async (req, reply) => {
    const { id, n } = req.params as { id: string; n: string }
    const row = open(id), plan = /^\d$/.test(n) ? secondaryPlans(row)[Number(n)] : undefined
    if (!plan) throw none()
    if (plan.attachment_id && isPdf(plan)) return send(row, plan, 'floor-plan', req, reply)
    return picture(reply, await websitePhoto(plan.url), 'image/webp')
  })
  app.get('/api/public/secondary/:id/video', limit(600), async (req, reply) => {
    const row = open((req.params as { id: string }).id)
    return send(row, secondaryVideo(row), 'video', req, reply)
  })
}
