import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarCheck, FileWarning, Footprints, ListChecks, LogIn, PenLine, PhoneCall, Repeat, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { Modal } from '../../ui/kit'
import { get, post } from '../../lib/api'
import { fmtDate, fmtIsoStamp } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { Card, EmptyState, ModuleHeader, num, Pill, Segmented } from '../../swk/ui'

interface Person {
  id: number; name: string; designation: string; department: string; leaderId: number | null; leaderName: string; fixed: boolean; canLead: boolean
  checkIn: string | null; checkOut: string | null; attendance: string; calls: number; work: number; followUpsDue: number; leads: number; numbersLeft: number; lastSeen: string | null
}
interface People { today: string; me: number; canBuild: boolean; decides: boolean; categories: string[]; levels: string[]; people: Person[] }
interface TeamEvent { id: string; at: string; day: string; time: string; kind: string; title: string; detail: string }
interface Activity { userId: number; name: string; from: string; to: string; clientsHidden: boolean; canReport: boolean; kinds: { key: string; label: string; count: number }[]; total: number; events: TeamEvent[] }
interface Report { id: number; staffId: number; staff: string; by: string; category: string; status: string; createdAt: string; details: string; events: TeamEvent[]; ownerNote: string; reply: string; warningId: number | null; canReply: boolean }
interface Reports { decides: boolean; canWarn: boolean; levels: string[]; reports: Report[] }

const ICONS: Record<string, LucideIcon> = { login: LogIn, attendance: CalendarCheck, call: PhoneCall, followup: Repeat, work: ListChecks, lead: UserPlus, field: Footprints, change: PenLine }
const isoDaysAgo = (today: string, n: number) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10) }
type Period = 'today' | 'yesterday' | 'week' | 'month'
const span = (p: Period, today: string) => p === 'today' ? [today, today] : p === 'yesterday' ? [isoDaysAgo(today, 1), isoDaysAgo(today, 1)] : p === 'week' ? [isoDaysAgo(today, 6), today] : [`${today.slice(0, 8)}01`, today]

/** Teams and their day, one person's complete record, the team builder and reports to the Owner. */
export default function MyTeamPage() {
  const [sp, setSp] = useSearchParams()
  const person = Number(sp.get('person')) || null
  const tab = sp.get('tab') === 'reports' ? 'reports' : 'team'
  const [building, setBuilding] = useState(false)
  const { data, error } = useQuery({ queryKey: ['my-team'], queryFn: () => get<People>('/api/v1/team/people'), refetchInterval: 60_000 })
  if (person) return <PersonRecord key={person} id={person} data={data} back={() => setSp({})} />
  const leaders = [...new Set((data?.people ?? []).map(p => p.leaderId).filter((id): id is number => !!id))]
  const inside = new Set((data?.people ?? []).map(p => p.id))
  const groups = (data ? [
    ...leaders.map(id => ({ id, leader: data.people.find(p => p.id === id), title: `${data.people.find(p => p.id === id)?.name ?? data.people.find(p => p.leaderId === id)!.leaderName}’s team`, members: data.people.filter(p => p.leaderId === id) })),
    { id: 0, leader: undefined, title: 'Not in a team', members: data.people.filter(p => !p.leaderId && !leaders.includes(p.id)) },
  ] : []).filter(g => g.members.length)
  return (
    <div className="mx-auto max-w-[1280px] grid gap-4 [&>*]:min-w-0">
      <ModuleHeader title="My team" subtitle="Choose a name to see everything that person did." icon={<Users size={24} />}
        actions={<>
          <Segmented value={tab} onChange={v => setSp(v === 'reports' ? { tab: v } : {})} layoutId="my-team" options={[{ value: 'team', label: 'Team' }, { value: 'reports', label: 'Reports to Owner' }]} />
          {data?.canBuild && <button type="button" className="btn" onClick={() => setBuilding(true)}><UserPlus size={15} /> Create a team</button>}
        </>} />
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      {tab === 'reports' ? <ReportsList focus={Number(sp.get('report')) || null} /> : groups.map(g => (
        <Card key={g.id} title={g.title} subtitle={g.leader && inside.has(g.leader.id) ? `${g.leader.designation || 'Team leader'} · ${g.members.length} ${g.members.length === 1 ? 'person' : 'people'}` : `${g.members.length} ${g.members.length === 1 ? 'person' : 'people'}`}>
          <div className="overflow-x-auto"><table className="swk-table text-[13px]">
            <thead><tr><th>Name</th><th>Attendance today</th><th className="text-right">Calls</th><th className="text-right">Work logged</th><th className="text-right">Follow-ups due</th><th className="text-right">Open leads</th><th className="text-right">Numbers to call</th><th>Last active</th></tr></thead>
            <tbody>{[...(g.leader ? [g.leader] : []), ...g.members].map(p => (
              <tr key={p.id}>
                <td className="min-w-40"><button type="button" className="border-0 bg-transparent p-0 text-left cursor-pointer" onClick={() => setSp({ person: String(p.id) })}><b className="text-ink underline underline-offset-2">{p.name}</b><span className="block text-xs text-muted">{p.id === g.leader?.id ? 'Team leader' : p.designation}</span></button></td>
                <td className="whitespace-nowrap">{p.checkIn ? <Pill tone={p.attendance === 'Late' ? 'dune' : 'oasis'}>{p.attendance === 'Late' ? 'Late' : 'In'} {p.checkIn}{p.checkOut ? `, out ${p.checkOut}` : ''}</Pill> : <Pill tone="grey">{p.attendance || 'Not checked in'}</Pill>}</td>
                {[p.calls, p.work, p.followUpsDue, p.leads, p.numbersLeft].map((n, i) => <td key={i} className="text-right tabular-nums">{num(n)}</td>)}
                <td className="whitespace-nowrap text-muted">{p.lastSeen ? fmtIsoStamp(p.lastSeen) : 'Never'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
      ))}
      {building && data && <TeamBuilder people={data.people} onClose={() => setBuilding(false)} />}
    </div>
  )
}

/** The leader and everyone under them, saved together. */
function TeamBuilder({ people, onClose }: { people: Person[]; onClose: () => void }) {
  const qc = useQueryClient(), toast = useToast()
  const [leader, setLeader] = useState(0)
  const [members, setMembers] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const choose = (id: number) => { setLeader(id); setMembers(people.filter(p => p.leaderId === id).map(p => p.id)) }
  const nameOf = (id: number | null) => people.find(p => p.id === id)?.name
  const save = async () => {
    setBusy(true)
    try { await post('/api/v1/team/build', { leaderId: leader, memberIds: members }); toast.ok(`${nameOf(leader)}’s team is saved`); await qc.invalidateQueries({ queryKey: ['my-team'] }); onClose() } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal open onClose={onClose} title="Create a team" width={620} footer={<><span className="text-sm text-muted">{leader ? `${members.length} chosen` : 'Choose the leader first'}</span><div className="flex-1" /><button type="button" className="btn outline" onClick={onClose}>Cancel</button><button type="button" className="btn" disabled={busy || !leader} onClick={() => void save()}>Save team</button></>}>
      <div className="grid gap-4">
        <label className="grid gap-1 text-[13px] text-ink">Team leader
          <select className="input" value={leader} onChange={e => choose(Number(e.target.value))}><option value={0}>Choose a person</option>{people.filter(p => p.canLead).map(p => <option key={p.id} value={p.id}>{p.name}{p.designation ? `, ${p.designation}` : ''}</option>)}</select>
        </label>
        {leader > 0 && (
          <fieldset className="m-0 grid gap-1.5 border-0 p-0"><legend className="mb-1.5 p-0 text-[13px] text-ink">People in this team</legend>
            {people.filter(p => !p.fixed && p.id !== leader).map(p => (
              <label key={p.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-[13.5px] cursor-pointer">
                <input type="checkbox" checked={members.includes(p.id)} onChange={e => setMembers(e.target.checked ? [...members, p.id] : members.filter(x => x !== p.id))} />
                <span className="flex-1 text-ink">{p.name}<span className="block text-xs text-muted">{p.designation}</span></span>
                {p.leaderId && p.leaderId !== leader && <span className="text-xs text-muted">Now with {nameOf(p.leaderId) ?? p.leaderName}</span>}
              </label>
            ))}
            <p className="m-0 mt-1 text-xs text-muted">Anyone you take out goes back to the Operations Manager. Each person is told about the change.</p>
          </fieldset>
        )}
      </div>
    </Modal>
  )
}

function PersonRecord({ id, data: team, back }: { id: number; data?: People; back: () => void }) {
  const today = team?.today ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Dubai' })
  const [period, setPeriod] = useState<Period>('today')
  const [kind, setKind] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [reporting, setReporting] = useState(false)
  const [from, to] = span(period, today)
  const { data, error } = useQuery({ queryKey: ['my-team-activity', id, from, to, kind], queryFn: () => get<Activity>(`/api/v1/team/activity/${id}`, { from, to, kind }), refetchInterval: 60_000 })
  const p = team?.people.find(x => x.id === id)
  const days = [...new Set((data?.events ?? []).map(e => e.day))]
  return (
    <div className="mx-auto max-w-[1080px] grid gap-4 [&>*]:min-w-0">
      <button type="button" className="btn outline sm w-fit" onClick={back}><ArrowLeft size={15} /> My team</button>
      <ModuleHeader title={data?.name ?? p?.name ?? 'Loading…'} subtitle={[p?.designation, p?.leaderId ? `Reports to ${team!.people.find(x => x.id === p.leaderId)?.name ?? p.leaderName}` : '', p?.lastSeen ? `Last active ${fmtIsoStamp(p.lastSeen)}` : ''].filter(Boolean).join(' · ')}
        actions={<>
          <Segmented value={period} onChange={v => { setPeriod(v); setPicked([]) }} layoutId="my-team-period" options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: 'week', label: '7 days' }, { value: 'month', label: 'This month' }]} />
          {data?.canReport && <button type="button" className="btn" onClick={() => setReporting(true)}><FileWarning size={15} /> Report to Owner{picked.length ? ` (${picked.length})` : ''}</button>}
        </>} />
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      <div className="flex flex-wrap gap-2">
        <Link className="btn outline sm" to={`/daily-work?userId=${id}`}>Daily work and plan for tomorrow</Link>
        <Link className="btn outline sm" to={`/my-calls?user=${id}`}>Numbers to call</Link>
      </div>
      <Card title="Activity" subtitle={data?.clientsHidden ? 'Client names and phone numbers are hidden for HR.' : data?.canReport ? 'Tick anything you want to attach to a report to the Owner.' : undefined}>
        <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="What to show">
          <button type="button" aria-pressed={!kind} className={`btn sm ${kind ? 'outline' : ''}`} onClick={() => setKind('')}>Everything</button>
          {data?.kinds.map(k => <button key={k.key} type="button" aria-pressed={kind === k.key} className={`btn sm ${kind === k.key ? '' : 'outline'}`} onClick={() => setKind(k.key)}>{k.label} {num(k.count)}</button>)}
        </div>
        {data && !data.events.length && <EmptyState title="Nothing recorded" hint="Choose a longer period." />}
        {days.map(d => (
          <section key={d} className="mb-4"><h3 className="m-0 mb-2 text-[13px] font-semibold text-muted">{fmtDate(d)}</h3>
            <ul className="m-0 grid gap-0 p-0 list-none">{data!.events.filter(e => e.day === d).map(e => {
              const Icon = ICONS[e.kind] ?? PenLine
              return (
                <li key={e.id} className="flex items-start gap-3 border-0 border-t border-solid border-line py-2.5 text-[13.5px]">
                  {data!.canReport && <input type="checkbox" className="mt-1" aria-label={`Attach: ${e.title}`} checked={picked.includes(e.id)} onChange={x => setPicked(x.target.checked ? [...picked, e.id] : picked.filter(i => i !== e.id))} />}
                  <span className="w-[72px] flex-none tabular-nums text-muted">{e.time}</span>
                  <Icon size={16} className="mt-0.5 flex-none text-muted" aria-hidden />
                  <span className="min-w-0 break-words text-ink">{e.title}{e.detail && <span className="block text-[12.5px] text-muted">{e.detail}</span>}</span>
                </li>
              )
            })}</ul>
          </section>
        ))}
        {data && data.total > data.events.length && <p className="m-0 text-sm text-muted">Showing the latest {data.events.length} of {num(data.total)}. Choose one kind or a shorter period to see the rest.</p>}
      </Card>
      {reporting && data && <ReportForm data={data} categories={team?.categories ?? []} picked={picked} onClose={sent => { setReporting(false); if (sent) setPicked([]) }} />}
    </div>
  )
}

function ReportForm({ data, categories, picked, onClose }: { data: Activity; categories: string[]; picked: string[]; onClose: (sent?: boolean) => void }) {
  const qc = useQueryClient(), toast = useToast()
  const [category, setCategory] = useState(''), [details, setDetails] = useState(''), [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try { await post('/api/v1/team/reports', { userId: data.userId, category, details, eventIds: picked, from: data.from, to: data.to }); toast.ok('Sent to the Owner'); void qc.invalidateQueries({ queryKey: ['my-team-reports'] }); onClose(true) } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal open onClose={() => onClose()} title={`Report ${data.name} to the Owner`} width={560} footer={<><div className="flex-1" /><button type="button" className="btn outline" onClick={() => onClose()}>Cancel</button><button type="button" className="btn" disabled={busy || !category || details.trim().length < 5} onClick={() => void send()}>Send to Owner</button></>}>
      <div className="grid gap-4">
        <label className="grid gap-1 text-[13px] text-ink">Reason<select className="input" value={category} onChange={e => setCategory(e.target.value)}><option value="">Choose a reason</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="grid gap-1 text-[13px] text-ink">What happened<textarea className="input min-h-28" maxLength={4000} value={details} onChange={e => setDetails(e.target.value)} /></label>
        <p className="m-0 text-[13px] text-muted">{picked.length ? `${picked.length} recorded ${picked.length === 1 ? 'action goes' : 'actions go'} with this report.` : 'To attach proof, tick actions in the list before you report.'} {data.name} does not see the report unless the Owner asks for an explanation.</p>
      </div>
    </Modal>
  )
}

const TONE: Record<string, 'dune' | 'sky' | 'oasis' | 'grey' | 'navy'> = { 'With Owner': 'dune', 'Explanation asked': 'sky', Explained: 'navy', 'Warning issued': 'dune', Closed: 'grey' }

function ReportsList({ focus }: { focus: number | null }) {
  const qc = useQueryClient(), toast = useToast()
  const { data, error } = useQuery({ queryKey: ['my-team-reports'], queryFn: () => get<Reports>('/api/v1/team/reports') })
  const [open, setOpen] = useState<number | null>(focus)
  const [text, setText] = useState(''), [level, setLevel] = useState(''), [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try { await fn(); toast.ok(done); setText(''); await qc.invalidateQueries({ queryKey: ['my-team-reports'] }) } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const decide = (r: Report, action: 'explain' | 'warn' | 'close', done: string) => void run(() => post(`/api/v1/team/reports/${r.id}/decision`, { action, note: text, level: level || undefined }), done)
  return (
    <Card title="Reports to the Owner" subtitle={data?.decides ? 'Ask for an explanation, issue a warning or close the report.' : 'Reports you sent, and anything the Owner asks you to explain.'}>
      {error && <div role="alert" className="text-sm text-red-700">{(error as Error).message}</div>}
      {data && !data.reports.length && <EmptyState title="No reports" hint="Open a person in My team and choose Report to Owner." />}
      <ul className="m-0 grid gap-3 p-0 list-none">{data?.reports.map(r => (
        <li key={r.id} className="rounded-xl border border-solid border-line p-4">
          <button type="button" aria-expanded={open === r.id} className="flex w-full flex-wrap items-center gap-3 border-0 bg-transparent p-0 text-left cursor-pointer" onClick={() => { setOpen(open === r.id ? null : r.id); setText('') }}>
            <span className="min-w-0 flex-1"><b className="text-ink">{r.staff}</b><span className="block text-[13px] text-muted">{r.category}{r.by && ` · reported by ${r.by}`} · {fmtIsoStamp(r.createdAt)}</span></span>
            <Pill tone={TONE[r.status] ?? 'grey'}>{r.status}</Pill>
          </button>
          {open === r.id && (
            <div className="mt-3 grid gap-3 text-[13.5px] text-ink">
              {r.details && <p className="m-0 whitespace-pre-wrap">{r.details}</p>}
              {r.events.length > 0 && <ul className="m-0 grid gap-1.5 rounded-lg bg-soft p-3 list-none">{r.events.map(e => <li key={e.id}><span className="tabular-nums text-muted">{fmtDate(e.day)} {e.time}</span> {e.title}{e.detail && <span className="text-muted"> · {e.detail}</span>}</li>)}</ul>}
              {r.ownerNote && <p className="m-0"><b>Owner:</b> {r.ownerNote}</p>}
              {r.reply && <p className="m-0"><b>{r.staff}:</b> {r.reply}</p>}
              {r.warningId && data.decides && <Link to={`/warnings?id=${r.warningId}`} className="underline underline-offset-2">Open the warning</Link>}
              {data.decides && !['Closed', 'Warning issued'].includes(r.status) && <>
                <label className="grid gap-1 text-[13px]">Your note<textarea className="input min-h-20" maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder="Write the question, or the warning in full" /></label>
                {data.canWarn && <label className="grid gap-1 text-[13px]">Warning level<select className="input" value={level} onChange={e => setLevel(e.target.value)}>{['', ...data.levels].map(l => <option key={l} value={l}>{l || 'First written warning'}</option>)}</select></label>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn" disabled={busy || text.trim().length < 3} onClick={() => decide(r, 'explain', 'Explanation asked')}>Ask for an explanation</button>
                  {data.canWarn && <button type="button" className="btn outline" disabled={busy || text.trim().length < 3} onClick={() => window.confirm(`Issue a warning to ${r.staff}? They are told at once.`) && decide(r, 'warn', 'Warning issued')}>Issue a warning</button>}
                  <button type="button" className="btn outline" disabled={busy} onClick={() => decide(r, 'close', 'Report closed')}>Close, no action</button>
                </div>
              </>}
              {r.canReply && <>
                <label className="grid gap-1 text-[13px]">Your explanation<textarea className="input min-h-24" maxLength={4000} value={text} onChange={e => setText(e.target.value)} /></label>
                <button type="button" className="btn w-fit" disabled={busy || text.trim().length < 3} onClick={() => void run(() => post(`/api/v1/team/reports/${r.id}/reply`, { reply: text }), 'Sent to the Owner')}>Send to Owner</button>
              </>}
            </div>
          )}
        </li>
      ))}</ul>
    </Card>
  )
}
