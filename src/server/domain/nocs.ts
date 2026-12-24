/** Building NOCs: page pictures that open on any phone, the first set of papers, and the expiry reminders. */
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { config, dirs } from '../config'
import { inDemo, q, tx } from '../db'
import { getDef, insertRow } from '../engine'
import { openStored, persistUpload } from '../integrations/storage'
import { notifyLeadership } from '../notify'
import { INLINE_MEDIA_MIMES } from '../routes/files'
import { addDays, daysBetween, nowIso, todayStr } from '../util'
import type { Noc, NocFile } from '../../shared/nocs'
import { expiryMilestoneBucket } from './compliance'

const execFileAsync = promisify(execFile)
const PAGES = path.join(dirs.data, 'noc-pages')
const OLD = 'Old NOC'
/** Uploaded but not published yet: staff do not see it. */
export const DRAFT = 'NOC draft'

interface Stored { id: number; link_id: number; file_name: string; mime: string | null; stored_name: string; category: string | null }

// ------------------------------------------------------------------ page pictures
const isPdf = (f: Stored) => /pdf/i.test(f.mime ?? '') || /\.pdf$/i.test(f.file_name)
const drawing = new Map<string, Promise<string[]>>()

/** The pages of a PDF as JPEG files, drawn once and kept on disk. The stored name is random and never reused, so a page can never go stale. */
export function pagePictures(f: Stored): Promise<string[]> {
  let p = drawing.get(f.stored_name)
  if (!p) {
    p = drawPages(f.stored_name).catch(e => {
      drawing.delete(f.stored_name)
      console.warn(`[nocs] ${f.file_name}: page pictures not made:`, (e as Error).message)
      return []
    })
    drawing.set(f.stored_name, p)
  }
  return p
}

async function drawPages(storedName: string): Promise<string[]> {
  const dir = path.join(PAGES, crypto.createHash('sha1').update(storedName).digest('hex'))
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(PAGES, { recursive: true })
    const tmp = fs.mkdtempSync(path.join(PAGES, 'tmp-'))
    try {
      const body = await openStored(storedName)
      if (!body) throw new Error('the stored file is missing')
      const pdf = path.join(tmp, 'source')
      await pipeline(body, fs.createWriteStream(pdf))
      await execFileAsync('pdftoppm', ['-r', '150', '-l', '30', '-jpeg', '-jpegopt', 'quality=80', '--', pdf, path.join(tmp, 'p')], { timeout: 120_000 })
      fs.rmSync(pdf)
      fs.renameSync(tmp, dir)
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true })
      throw e
    }
  }
  return fs.readdirSync(dir).sort().map(n => path.join(dir, n))
}

// ------------------------------------------------------------------ reading
const FILES = `SELECT id, link_id, file_name, mime, stored_name, category FROM attachments WHERE link_entity = 'property_nocs' AND deleted_at IS NULL`

export const nocFile = (id: number) => q.get<Stored>(`${FILES} AND id = ? AND link_id IN (SELECT id FROM property_nocs WHERE deleted_at IS NULL)`, id)
export const nocFiles = (nocId: number) => q.all<Stored>(`${FILES} AND link_id = ? ORDER BY id`, nocId)

export async function listNocs(withOld: boolean): Promise<Noc[]> {
  const rows = q.all<any>(`SELECT id, name, company, buildings, areas, allowed_for, reference, issue_date, expiry_date, validity, notes, contact FROM property_nocs WHERE deleted_at IS NULL ORDER BY lower(name)`)
  const byNoc = new Map<number, Stored[]>()
  for (const f of q.all<Stored>(`${FILES} ORDER BY id`)) byNoc.set(Number(f.link_id), [...(byNoc.get(Number(f.link_id)) ?? []), f])
  const out: Noc[] = []
  for (const r of rows) {
    const files: NocFile[] = [], old: NocFile[] = []
    // One PDF at a time: the first opening after an upload must not load the whole server.
    for (const f of byNoc.get(Number(r.id)) ?? []) {
      if (f.category === DRAFT || (f.category === OLD && !withOld)) continue
      const item = { id: Number(f.id), name: f.file_name, mime: f.mime ?? '', pages: isPdf(f) ? (await pagePictures(f)).length : /^image\//.test(f.mime ?? '') ? 1 : 0 }
      ;(f.category === OLD ? old : files).push(item)
    }
    out.push({ ...r, id: Number(r.id), buildings: r.buildings ?? '', areas: r.areas ?? '', files, old_files: old })
  }
  return out
}

/** One page as a picture on disk, or null when the page is the stored picture itself. */
export async function nocPage(f: Stored, page: number): Promise<{ file: string } | { self: true } | null> {
  if (!isPdf(f)) return page === 1 && /^image\//.test(f.mime ?? '') ? { self: true } : null
  const file = (await pagePictures(f))[page - 1]
  return file ? { file } : null
}

/** The papers in `current` are what staff see from now on; every other paper of this NOC is kept as an old one. */
export function setCurrentPapers(nocId: number, current: number[]) {
  for (const f of nocFiles(nocId)) q.run(`UPDATE attachments SET category = ?, updated_at = ? WHERE id = ?`, current.includes(Number(f.id)) ? 'NOC' : OLD, nowIso(), f.id)
}

// ------------------------------------------------------------------ the first set of papers
const SEEDED = 'seed:property_nocs_2026_12'

/** Loads the NOCs collected up to December 2026, once. Later changes are made in the OS. */
export async function seedPropertyNocs() {
  if (inDemo() || q.val(`SELECT 1 FROM settings WHERE key = ?`, SEEDED)) return
  const dir = ['dist/server/nocs', 'src/server/seed/nocs'].map(d => path.resolve(d)).find(d => fs.existsSync(path.join(d, 'catalogue.json')))
  if (!dir) return
  const list: (Record<string, any> & { name: string; files: string[] })[] = JSON.parse(fs.readFileSync(path.join(dir, 'catalogue.json'), 'utf8'))
  const month = todayStr().slice(0, 7)
  fs.mkdirSync(path.join(dirs.uploads, month), { recursive: true })
  let added = 0
  for (const { files, ...noc } of list) {
    // A start that stopped half-way continues here instead of adding the same NOC twice.
    if (q.val(`SELECT 1 FROM property_nocs WHERE name = ?`, noc.name)) continue
    const papers: Record<string, any>[] = []
    for (const name of files) {
      const ext = path.extname(name).slice(1), stored = path.join(month, `${crypto.randomBytes(16).toString('hex')}.${ext}`)
      fs.copyFileSync(path.join(dir, name), path.join(dirs.uploads, stored))
      const mime = INLINE_MEDIA_MIMES[ext]!
      papers.push({ file_name: name, size: fs.statSync(path.join(dir, name)).size, mime, stored_name: await persistUpload(stored, mime) })
    }
    tx(() => {
      const id = insertRow(getDef('property_nocs'), noc)
      for (const p of papers) insertRow(getDef('attachments'), { ...p, category: 'NOC', link_entity: 'property_nocs', link_id: id, link_label: noc.name, doc_version: 1 })
    })
    added++
  }
  q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO NOTHING`, SEEDED, nowIso())
  if (added) console.log(`Building NOCs loaded (${added}).`)
  // Draw the pages now, so the first person at a building does not wait for them.
  if (config.isProd) void listNocs(false).catch(() => {})
}

// ------------------------------------------------------------------ expiry reminders
/** Owner, Admin and Manager hear 60, 30, 14 and 7 days before a NOC ends, on the last days, and every week after it ended until it is renewed. */
export function remindNocExpiries(today = todayStr()): number {
  const due = q.all<{ id: number; name: string; company: string; expiry_date: string }>(
    `SELECT id, name, company, expiry_date FROM property_nocs WHERE deleted_at IS NULL AND expiry_date IS NOT NULL AND expiry_date <> '' AND expiry_date <= ?`, addDays(today, 60))
  for (const n of due) {
    const left = daysBetween(today, n.expiry_date)
    notifyLeadership(
      left < 0 ? `NOC expired: ${n.name}` : left === 0 ? `NOC ends today: ${n.name}` : `NOC ends in ${left} day${left === 1 ? '' : 's'}: ${n.name}`,
      `${n.company} · ${left < 0 ? 'Ended' : 'Valid until'} ${n.expiry_date}. Ask for a new NOC and add it in Building NOCs.`,
      `/nocs?id=${n.id}`, left <= 14 ? 'alert' : 'warning', `noc-exp-${n.id}-${expiryMilestoneBucket(left, n.expiry_date, today, false)}`)
  }
  return due.length
}
