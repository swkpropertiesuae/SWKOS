/** Which internet connections count as "in the office". The office Wi-Fi can change any day, so the Owner and the Admin can take the Wi-Fi they are on, or one that staff report, as the check-in point. */
import net from 'node:net'
import { config } from '../config'
import { q } from '../db'
import type { SessionUser } from '../engine'
import { isPrivateIp } from '../lib/net-guard'
import { notify } from '../notify'
import { getSetting, setSettings } from '../settings'
import { isAdminSwkUser, isOwnerSwkUser } from '../staff-access'
import { addDays, bad, forbidden, HttpError, nowIso, todayStr } from '../util'
import { people } from './permits'

export interface OfficeNetwork { network: string; name: string; by: string; at: string }

function expandIpv6Groups(raw: string): string[] | null {
  let s = raw.trim().toLowerCase()
  const zoneIdx = s.indexOf('%')
  if (zoneIdx !== -1) s = s.slice(0, zoneIdx)
  const lastColon = s.lastIndexOf(':')
  if (lastColon !== -1 && s.slice(lastColon + 1).includes('.')) {
    const v4 = s.slice(lastColon + 1).split('.').map(Number)
    if (v4.length !== 4 || v4.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null
    s = `${s.slice(0, lastColon)}:${((v4[0]! << 8) | v4[1]!).toString(16)}:${((v4[2]! << 8) | v4[3]!).toString(16)}`
  }
  const halves = s.split('::')
  if (halves.length > 2) return null
  const left = halves[0] ? halves[0].split(':').filter(Boolean) : []
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : []
  if (halves.length === 1 && left.length !== 8) return null
  if (halves.length === 2 && left.length + right.length >= 8) return null
  const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0
  const groups = [...left, ...Array(missing).fill('0'), ...right]
  if (groups.length !== 8 || groups.some(g => !/^[0-9a-f]{1,4}$/.test(g))) return null
  return groups.map(g => g.padStart(4, '0'))
}

/** An IPv6 phone gets a new address each time, so its network is the /64 prefix; an IPv4 network is the exact address. */
export function networkOf(ip: string): string {
  const groups = ip.includes(':') ? expandIpv6Groups(ip) : null
  return groups ? `${groups.slice(0, 4).join(':')}:` : ip
}

function ipv4InRange(ip: string, range: string): boolean {
  const [base, bitsRaw] = range.split('/')
  const bits = Number(bitsRaw)
  if (!net.isIPv4(ip) || !base || !net.isIPv4(base) || !Number.isInteger(bits) || bits < 8 || bits > 32) return false
  const num = (a: string) => a.split('.').reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0)
  const mask = (~0 << (32 - bits)) >>> 0
  return (num(ip) & mask) === (num(base) & mask)
}

export function ipMatchesConfiguredRule(cleanClientIp: string, rule: string): boolean {
  const r = rule.trim().toLowerCase()
  const c = cleanClientIp.trim().toLowerCase()
  if (!r || !c) return false
  if (c === r) return true
  if (r.includes('/')) return ipv4InRange(c, r)
  if (r.endsWith(':')) {
    const client = expandIpv6Groups(c)
    if (client) {
      const prefix = `${client.slice(0, 4).join(':')}:`
      const ruleGroups = expandIpv6Groups(r.endsWith('::') ? r : `${r}:`)
      return ruleGroups ? prefix === `${ruleGroups.slice(0, 4).join(':')}:` : prefix.startsWith(r)
    }
    return c.startsWith(r)
  }
  if (c.includes(':') && r.includes(':')) {
    const cg = expandIpv6Groups(c)
    const rg = expandIpv6Groups(r)
    if (cg && rg) return cg.join(':') === rg.join(':')
  }
  return false
}

const splitList = (v: unknown) => String(v ?? '').split(',').map(s => s.trim()).filter(Boolean)
export const officeWifiName = () => splitList(getSetting('office_wifi_ssid'))[0] || 'XAVIER BUSINESS'

export function officeNetworks(): OfficeNetwork[] {
  const about = getSetting<Record<string, Omit<OfficeNetwork, 'network'>>>('office_wifi_names') ?? {}
  return splitList(getSetting('office_wifi_public_ips')).map(network => ({ network, name: about[network]?.name || officeWifiName(), by: about[network]?.by || '', at: about[network]?.at || '' }))
}

/** On the live server a private address is the server's own proxy, never a person: if it counted, every phone in the world would be "in the office". */
const seesRealAddress = (ip: string) => !config.isProd || !isPrivateIp(ip)

/** The accepted office network this connection belongs to, or null. */
export function officeNetworkFor(ip: string): OfficeNetwork | null {
  const list = officeNetworks()
  if (!config.isProd && (ip === '127.0.0.1' || ip === '::1')) return list[0] ?? null // a developer's own computer
  return (seesRealAddress(ip) && list.find(n => ipMatchesConfiguredRule(ip, n.network))) || null
}

export const canSetOfficeNetwork = (u: SessionUser | null | undefined) => isOwnerSwkUser(u) || isAdminSwkUser(u)

function save(list: OfficeNetwork[]) {
  setSettings({
    office_wifi_public_ips: list.map(n => n.network).join(', '),
    office_wifi_names: Object.fromEntries(list.map(({ network, ...about }) => [network, about])),
    ...(list[0] ? { office_wifi_ssid: list[0].name } : {}),
  })
}

/** Owner or Admin: make a network the check-in point. It takes the place of the old ones, or with `keep` it joins them. */
export function acceptNetwork(u: SessionUser, ipOrNetwork: string, name = '', keep = false) {
  if (!canSetOfficeNetwork(u)) throw forbidden('Only the Owner or the Admin can choose the office Wi-Fi.')
  const network = networkOf(ipOrNetwork)
  if (!network || !seesRealAddress(network.replace(/:$/, '::'))) throw bad('The server cannot see the internet address of this connection, so it cannot tell the office from any other place. Check BEHIND_CLOUDFLARE and TRUST_PROXY on the server.')
  const label = name.trim().replace(/,/g, ' ').slice(0, 60) || officeWifiName()
  const others = keep ? officeNetworks().filter(n => n.network !== network) : []
  if (others.length >= 10) throw bad('There are already 10 office networks. Remove one first.')
  save([...others, { network, name: label, by: u.name, at: nowIso() }])
  // The check-in point is worth a look by the other of the two: whoever controls it controls who counts as present.
  for (const id of people(p => isOwnerSwkUser(p) || isAdminSwkUser(p))) if (id !== u.id) notify(id, `Office Wi-Fi ${keep ? 'added' : 'changed'}: ${label}`, `${u.name} made it the check-in point.`, '/check-ins', 'info', `office-net-set-${network}-${nowIso().slice(0, 16)}`)
  for (const t of q.all<{ user_id: number }>(`SELECT user_id FROM office_network_tries WHERE work_date = ? AND network = ? AND user_id NOT IN (SELECT user_id FROM attendance_events WHERE work_date = ? AND user_id IS NOT NULL AND deleted_at IS NULL)`, todayStr(), network, todayStr())) {
    notify(Number(t.user_id), 'The office Wi-Fi is accepted: check in now', 'The time of your first try today counts.', '/reception-qr', 'info', `office-net-ok-${todayStr()}-${network}`)
  }
}
export function removeNetwork(u: SessionUser, network: string) {
  if (!canSetOfficeNetwork(u)) throw forbidden('Only the Owner or the Admin can choose the office Wi-Fi.')
  save(officeNetworks().filter(n => n.network !== network))
}

// ------------------------------------------------------------------ suggested networks
/** Someone tried to check in from a network that is not the office. When it looks as if the office Wi-Fi changed, the Owner and the Admin hear about it. */
export function noteTry(u: SessionUser, ip: string, distanceM: number | null, saysOffice = false) {
  if (!seesRealAddress(ip)) return
  const day = todayStr(), network = networkOf(ip), mine = q.val<number>(`SELECT COUNT(*) FROM office_network_tries WHERE user_id = ? AND work_date = ?`, u.id, day) ?? 0
  if (mine >= 10 && !q.get(`SELECT 1 FROM office_network_tries WHERE user_id = ? AND work_date = ? AND network = ?`, u.id, day, network)) return
  q.run(
    `INSERT INTO office_network_tries(user_id, work_date, network, distance_m, tried_at) VALUES (?,?,?,?,?)
     ON CONFLICT(user_id, work_date, network) DO UPDATE SET distance_m = COALESCE(excluded.distance_m, office_network_tries.distance_m)`,
    u.id, day, network, distanceM, nowIso())
  // Two people who share a flat are not a new office: only tries near the office, or without a place, count here.
  const staff = q.val<number>(`SELECT COUNT(*) FROM office_network_tries WHERE work_date = ? AND network = ? AND (distance_m IS NULL OR distance_m <= 1000)`, day, network) ?? 0
  const none = !officeNetworks().length
  if (!saysOffice && !none && staff < 2) return
  const where = distanceM === null ? 'The phone did not share its place' : distanceM < 1000 ? `${distanceM} m from the office` : `${(distanceM / 1000).toFixed(1)} km from the office`
  for (const id of people(p => isOwnerSwkUser(p) || isAdminSwkUser(p))) {
    notify(id, none ? 'Choose the office Wi-Fi: nobody can check in yet' : 'The office Wi-Fi may have changed', `${staff > 1 ? `${staff} staff` : u.name} tried to check in from a new network. ${where}. Open to accept it.`, '/check-ins', 'approval', `office-net-${day}-${network}`)
  }
}

export interface NetworkSuggestion { network: string; staff: string[]; first_at: string; last_day: string; distance_m: number | null }
/** Networks staff tried today or yesterday that are not accepted yet, the most likely office first. */
export function networkSuggestions(): NetworkSuggestion[] {
  const accepted = officeNetworks()
  const found = new Map<string, NetworkSuggestion>()
  for (const t of q.all<any>(`SELECT t.*, u.name FROM office_network_tries t JOIN users u ON u.id = t.user_id WHERE t.work_date >= ? ORDER BY t.tried_at`, addDays(todayStr(), -1))) {
    if (accepted.some(n => n.network === t.network)) continue
    const s: NetworkSuggestion = found.get(t.network) ?? { network: t.network, staff: [], first_at: t.tried_at, last_day: t.work_date, distance_m: null }
    if (!s.staff.includes(t.name)) s.staff.push(t.name)
    s.last_day = t.work_date
    if (t.distance_m !== null) s.distance_m = Math.min(s.distance_m ?? Infinity, Number(t.distance_m))
    found.set(t.network, s)
  }
  return [...found.values()].sort((a, b) => Number((b.distance_m ?? 1e9) <= 1000) - Number((a.distance_m ?? 1e9) <= 1000) || b.staff.length - a.staff.length).slice(0, 10)
}

/** When this person first stood on this network today, before it was accepted: nobody is late because the Wi-Fi changed. */
export const firstTryToday = (userId: number, ip: string) => q.val<string>(`SELECT tried_at FROM office_network_tries WHERE user_id = ? AND work_date = ? AND network = ?`, userId, todayStr(), networkOf(ip)) ?? null
/** Old tries hold where a phone was: they go after 30 days. */
export const purgeOldTries = () => q.run(`DELETE FROM office_network_tries WHERE work_date < ?`, addDays(todayStr(), -30))

export const officeRefusal = (ip: string) => officeNetworks().length
  ? new HttpError(403, `Connect to the office Wi-Fi (${officeNetworks().map(n => n.name).filter((n, i, a) => a.indexOf(n) === i).join(' or ')}) to check in. Your connection (${ip}) is not the office network. Mobile data and other Wi-Fi are refused.`, { reason: 'office_network' })
  : new HttpError(403, 'Check-in is not set up yet: the office Wi-Fi is not chosen. The Owner or the Admin chooses it on the Check-ins page.', { reason: 'office_network' })
