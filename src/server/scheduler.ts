
import { processWorkflowQueue } from './automation'
import { runInDb } from './db'
import { getDemoDb } from './demo/workspace'
import { q } from './db'
import { addDays,todayStr } from './util'
import { notify,notifyRole } from './notify'
import { processOutbox } from './mailer'
import { getSetting } from './settings'
import { complianceDaily } from './domain/compliance'
import { remindNocExpiries } from './domain/nocs'
import { nowLocal } from './util'

export function startScheduler() {
  const workflowTick = async () => {
    try { await processWorkflowQueue();  const demo = getDemoDb(); if (demo) await runInDb(demo, async () => { await processWorkflowQueue();  }) } catch (e) { console.error('workflow queue', e) }
  }
  setInterval(() => void workflowTick(), 15000).unref()
  setTimeout(() => void workflowTick(), 2000).unref()
  const tick = () => { try { daily() } catch (e) { console.error('scheduler', e) } }
  setTimeout(tick, 8_000)
  setInterval(tick, 60 * 60 * 1000).unref()
  setInterval(() => { void processOutbox().catch(e => console.error('outbox', e)) }, 60 * 1000).unref()
  setInterval(() => { void periodic().catch(e => console.error('periodic', e)) }, 5 * 60 * 1000).unref()
  const planTick = () => { void import('./domain/dailyplan').then(m => m.dailyPlanSweep()).catch(e => console.error('daily-plan', e)) }
  setInterval(planTick, 60 * 1000).unref(); setTimeout(planTick, 15_000)
  // sticky-note alerts and alarms → phone / browser push, so they ring even when SWK OS is closed
  const alarmTick = () => { void import('./routes/home-board').then(m => m.stickyAlarmTick()).catch(e => console.error('note alarms', e)) }
  setInterval(alarmTick, 60 * 1000).unref(); setTimeout(alarmTick, 10_000)
  // an enquiry nobody answered within the hour is raised again
  const enquiryTick = () => { void import('./domain/enquiries').then(m => m.enquiryReminderTick()).catch(e => console.error('enquiries', e)) }
  setInterval(enquiryTick, 60 * 1000).unref(); setTimeout(enquiryTick, 12_000)
  // units with a Trakheesi permit or an advert that are closed: the Manager is told, the Owner after three hours without an answer
  const permitTick = () => { void import('./domain/permits').then(m => { m.closedUnitsWithAdverts(); m.alertTick() }).catch(e => console.error('permit alerts', e)) }
  setInterval(permitTick, 60 * 1000).unref(); setTimeout(permitTick, 14_000)
  setTimeout(() => { void periodic().catch(e => console.error('periodic', e)) }, 20_000)
}

const done = new Map<string, string>()
const once = (key: string, stamp: string) => { if (done.get(key) === stamp) return false; done.set(key, stamp); return true }
/** Record that a once-per-period scheduled task has already completed (e.g. demo rebuild at server boot). */
export function markScheduledDone(key: string, stamp = todayStr()) { done.set(key, stamp) }
/**
 * Once per day, remembered in the database: messages sent to people (Owner briefings, reminders) must not repeat when
 * the server restarts inside their time window (deploys, or the container waking from sleep).
 */
export function oncePerDayPersistent(key: string, day: string): boolean {
  if (!once(key, day)) return false
  const stamp = Number(day.replace(/-/g, ''))
  const k = `sched:${key}`
  try {
    const prev = Number(q.val(`SELECT value FROM sequences WHERE key = ?`, k) ?? 0)
    if (prev >= stamp) return false
    q.run(`INSERT INTO sequences(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, k, stamp)
  } catch (e) { console.error('scheduler marker', key, e) }
  return true
}

async function periodic() {
  const now = nowLocal(), hhmm = now.slice(11, 16), day = now.slice(0, 10)
  const safe = async (name: string, fn: () => Promise<unknown>) => { try { await fn() } catch (e) { console.error('periodic', name, e) } }
  if (getSetting('supabase_sync') && once('sb', now.slice(0, 15))) await safe('supabase', async () => (await import('./integrations/supabase')).syncToSupabase())
  await safe('sequences', async () => (await import('./domain/followups')).runSequences())
  await safe('lead-sla', async () => (await import('./domain/growth')).sweepLeadSla())
  await safe('unit-holds', async () => (await import('./domain/commercial')).expireHolds())
  await safe('website-sync', async () => (await import('./domain/website-sync')).syncWebsite())
  await safe('field-gps-expire', async () => (await import('./routes/field-gps')).autoExpireFieldSessions())
  if (once('ai', now.slice(0, 13))) await safe('agents', async () => (await import('./ai/agents')).runDueAgents())
  if (hhmm >= '03:00' && hhmm < '05:00' && once('demo-rebuild', day)) await safe('demo', async () => (await import('./demo/workspace')).rebuildDemoWorkspace())
  if (hhmm >= '02:00' && hhmm < '05:00' && once('voice-retention', day)) await safe('voice-retention', async () => (await import('./integrations/voice')).purgeVoiceData())
  if (hhmm >= '02:00' && hhmm < '05:00' && once('gps-retention', day)) await safe('gps-retention', async () => (await import('./routes/field-gps')).purgeOldGpsBatches())
  if (hhmm >= '02:00' && hhmm < '05:00' && once('checkin-retention', day)) await safe('checkin-retention', async () => { (await import('./domain/office-network')).purgeOldTries(); await (await import('./domain/check-in')).purgeOldCheckinPhotos() })
  if (process.uptime() >= 60 && hhmm >= '01:00' && hhmm < '06:00' && oncePerDayPersistent('permit-night', day)) await safe('permit-night', async () => (await import('./domain/permit-night')).nightCheck())
  if (hhmm >= '07:00' && hhmm < '12:00') await safe('permit-morning', async () => (await import('./domain/permit-night')).morningNote())
  // Morning & Night Complete Company Briefings (Dubai time, configurable by Owner)
  const officeClosed = new Date(`${day}T12:00:00Z`).getUTCDay() === 0 // Sunday: office closed (Mon–Fri 10–7, Sat 10–4)
  const morningTime = String(getSetting('wa_brief_morning_time') || '08:30').trim()
  const nightTime = String(getSetting('wa_brief_night_time') || '20:30').trim()
  if (getSetting('wa_brief_morning_enabled') && hhmm >= morningTime && hhmm < '12:00' && oncePerDayPersistent('wa-complete-morning', day)) {
    await safe('wa-complete-morning', async () => (await import('./integrations/owner-briefings')).sendOwnerCompleteBrief('morning'))
  }
  if (getSetting('wa_brief_night_enabled') && hhmm >= nightTime && hhmm <= '23:55' && oncePerDayPersistent('wa-complete-night', day)) {
    await safe('wa-complete-night', async () => (await import('./integrations/owner-briefings')).sendOwnerCompleteBrief('night'))
  }
  if (!officeClosed && getSetting('wa_brief_include_1030_attendance') && hhmm >= '10:30' && hhmm < '13:00' && oncePerDayPersistent('swk-att-1030', day)) {
    await safe('swk-att-1030', async () => (await import('./routes/swk-ops')).sendOwner1030AttendanceReport())
  }
  if (hhmm >= '06:00' && once('swk-dld-daily', day)) await safe('swk-dld-daily', async () => (await import('./routes/swk-ops')).syncDailyDldTransactionsAndNews())
  if (hhmm >= '10:00' && oncePerDayPersistent('wa-overdue', day)) await safe('wa-overdue', async () => (await import('./integrations/whatsapp')).overdueReminders())
  if (process.uptime() >= 60 && hhmm >= '02:30' && hhmm < '05:00' && once('swk-daily-full-backup', day)) await safe('swk-daily-full-backup', async () => {
    const eb = await import('./domain/excel-backup')
    await eb.runDailyFullBackup('daily-auto')
  })
}

export function daily() {
  const today = todayStr()
  q.run(`UPDATE quotations SET status = 'Expired' WHERE status = 'Sent' AND valid_until < ? AND deleted_at IS NULL`, today)
  q.run(`UPDATE contracts SET status = 'Expired' WHERE status = 'Active' AND end_date < ? AND deleted_at IS NULL`, today)
  for (const t of q.all(`SELECT id, title, assignee_id, due_date FROM tasks WHERE status <> 'Done' AND deleted_at IS NULL AND assignee_id IS NOT NULL AND due_date <= ?`, today))
    notify(t.assignee_id, t.due_date < today ? `Overdue: ${t.title}` : `Due today: ${t.title}`, `Due ${t.due_date}`, `/e/tasks/${t.id}`, 'task', `task-${t.id}-${today}`)
  const due = q.val<number>(`SELECT COUNT(*) FROM invoices WHERE status IN ('Posted','Partially paid') AND doc_type IN ('Tax Invoice','Debit Note') AND balance > 0 AND due_date < ? AND deleted_at IS NULL`, today) ?? 0
  if (due) notifyRole('finance', `${due} invoices are overdue`, 'Review the receivables ageing report', '/reports?r=ar_aging', 'info', `overdue-${today}`)
  // Lease expiries
  const exp = q.all(`SELECT l.id, l.unit_id, l.unit_title, l.end_date, p.name as tenant, u.id as agent_user_id FROM leases l JOIN parties p ON p.id = l.tenant_id LEFT JOIN agents a ON a.id = l.agent_id LEFT JOIN employees e ON e.id = a.employee_id LEFT JOIN users u ON u.id = COALESCE(e.user_id, l.prepared_by_id) WHERE l.status IN ('Active','Ejari Registered') AND l.end_date BETWEEN ? AND ? AND l.deleted_at IS NULL`, today, addDays(today, 90))
  for (const l of exp) { if (l.agent_user_id) notify(Number(l.agent_user_id), `Lease expiring: Unit ${l.unit_title || l.unit_id}`, `Expires ${l.end_date} for ${l.tenant}`, `/e/leases/${l.id}`, 'info', `lease-exp-${l.id}-${l.end_date}`) }
  // Fixed mortgage rates about to end: the advisor calls the client before the bank's higher rate starts
  for (const m of q.all(`SELECT id, client_name, bank, owner_id, fixed_rate_ends FROM mortgage_cases WHERE status = 'Disbursed' AND owner_id IS NOT NULL AND fixed_rate_ends BETWEEN ? AND ? AND deleted_at IS NULL`, today, addDays(today, 90)))
    for (const days of [90, 30]) if (m.fixed_rate_ends <= addDays(today, days)) notify(m.owner_id, `Fixed rate ends soon: ${m.client_name}`, `${m.bank || 'Bank'}, ${m.fixed_rate_ends.split('-').reverse().join('/')}. Call the client about a better rate or another bank.`, `/e/mortgage_cases/${m.id}`, 'info', `rate-end-${m.id}-${m.fixed_rate_ends}-${days}`)
  // Contract expiries
  const cexp = q.all(`SELECT id, title, end_date FROM contracts WHERE status = 'Active' AND end_date BETWEEN ? AND ? AND deleted_at IS NULL`, today, addDays(today, 60))
  for (const c of cexp) notifyRole('sales', `Contract expiring: ${c.title}`, `Ends ${c.end_date}`, `/e/contracts/${c.id}`, 'info', `contract-exp-${c.id}-${c.end_date}`)
  complianceDaily()
  remindNocExpiries()
}
