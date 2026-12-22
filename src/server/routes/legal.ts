import fs from 'node:fs'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { HttpError, notFound } from '../util'

/** The software licence and the open-source notices, for anyone signed in. The build copies src/server/legal to dist/server/legal. */
const DOCS: Record<string, string> = { licence: 'SOFTWARE-LICENCE.md', notices: 'OPEN-SOURCE-NOTICES.txt' }

export default async function (app: FastifyInstance) {
  app.get('/api/legal/:doc', async (req, reply) => {
    if (!req.user) throw new HttpError(401, 'Sign in first')
    const name = DOCS[String((req.params as any).doc)]
    const file = name && ['dist/server/legal', 'src/server/legal'].map(d => path.resolve(d, name)).find(f => fs.existsSync(f))
    if (!file) throw notFound('Document not found')
    return reply.type('text/plain; charset=utf-8').send(fs.createReadStream(file))
  })
}
