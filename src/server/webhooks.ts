import crypto from 'node:crypto'
import { q, inDemo, currentDb, runInDb } from './db'
import { nowIso } from './util'
import { decryptSecret } from './settings'
import { assertSafeExternalUrl, isPrivateIp, isBlockedHostname, readBoundedText } from './lib/net-guard'

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!h || isBlockedHostname(h)) return true
  if (/^[\da-f:.%]+$/i.test(h) && isPrivateIp(h)) return true
  return false
}

function matches(spec: string, event: string): boolean {
  return spec.split(',').map(s => s.trim()).filter(Boolean).some(s => s === '*' || s === event || (s.endsWith('.*') && event.startsWith(s.slice(0, -1))) || (s.endsWith('*') && event.startsWith(s.slice(0, -1))))
}

export function emitWebhooks(event: string, payload: any) {
  if (inDemo()) return
  const workspaceDb = currentDb()
  let hooks: any[] = []
  try { hooks = q.all(`SELECT * FROM webhooks WHERE active = 1 AND deleted_at IS NULL`) } catch { return }
  for (const h of hooks) {
    if (!matches(h.events ?? '*', event)) continue
    setImmediate(() => { void runInDb(workspaceDb, () => deliver(h, event, payload)) })
  }
}

async function deliver(h: any, event: string, payload: any) {
  if (inDemo()) return
  const body = JSON.stringify({ event, at: nowIso(), data: payload })
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-swk-event': event }
  const secret = h.secret ? decryptSecret(String(h.secret)) : ''
  if (secret) headers['x-swk-signature'] = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex')
  let status = 0, ok = 0, response = ''
  try {
    const { url } = await assertSafeExternalUrl(String(h.url ?? ''), { allowHttpInDev: true, label: 'Webhook URL' })
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 7000)
    const res = await fetch(url.toString(), { method: 'POST', headers, body, signal: ctl.signal, redirect: 'error' })
    clearTimeout(t)
    status = res.status; ok = res.ok ? 1 : 0; response = (await readBoundedText(res, 16 * 1024)).slice(0, 300)
  } catch (e: any) { response = String(e?.message ?? e).slice(0, 300) }
  try {
    q.run(`INSERT INTO webhook_deliveries(webhook_id, event, status, ok, response, at) VALUES (?,?,?,?,?,?)`, h.id, event, status, ok, response, nowIso())
    q.run(`UPDATE webhooks SET last_delivery_at = ?, last_status = ? WHERE id = ?`, nowIso().slice(0, 16), ok ? `OK ${status}` : `Failed ${status || response.slice(0, 40)}`, h.id)
  } catch { /* ignore */ }
}
