import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, MapPin, Smartphone, TriangleAlert, X } from 'lucide-react'
import { get, post, useAuthObjectUrl } from '../../lib/api'
import { cls, fmtDate, fmtIsoStamp, todayIso } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { ModuleHeader } from '../../swk/ui'
import { OfficeWifi } from '../../components/OfficeWifi'
import { StaffPhoto } from '../../components/ui/staff-photo'
import { EmptyState, ErrorBox, Loading, useDialogs } from '../../ui/kit'

interface Card {
  id: number; name: string; email: string; field: boolean; day: string; time: string; late_minutes: number; time_agreed: boolean; review: string; reason: string; place: string; near: string; map_url: string; accuracy_m: number | null
  from_office: string; flags: string[]; pose: string; photo: boolean; phone: string; viewings: string[]; decided_by: string; answer: string; mine: boolean
}
interface NewPhone { id: number; name: string; label: string; asked_at: string; current_phone: string | null; mine: boolean }
interface Device { id: number; name: string; label: string | null; status: string; last_seen: string; checkin_since: string | null }
interface Board { day: string; waiting: Card[]; checked: Card[]; phones: NewPhone[]; devices: Device[]; can_set_wifi: boolean }

function CheckInPicture({ c, className }: { c: Card; className: string }) {
  const src = useAuthObjectUrl(c.photo ? `/api/attendance/checkin-photo/${c.id}` : null)
  return src ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={`Check-in photo of ${c.name}`} className={className} loading="lazy" /></a> : <span className={cls(className, 'grid place-items-center bg-[var(--cb-well)] text-center text-[12px]')}>No photo</span>
}

/** Owner, Admin and Manager: who checked in, with the photo, and everything that waits for a decision. */
export default function CheckInsPage() {
  const toast = useToast(), dialogs = useDialogs(), qc = useQueryClient(), [params, setParams] = useSearchParams(), [busy, setBusy] = useState(false)
  const day = params.get('day') || todayIso(), key = ['check-ins', day]
  const q = useQuery({ queryKey: key, queryFn: () => get<Board>('/api/swk-ops/attendance-control', { day }), refetchInterval: 60_000 })
  const act = async (url: string, body: object, done: string) => {
    setBusy(true)
    try { await post(`/api/swk-ops/attendance-control/${url}`, body); toast.ok(done); await qc.invalidateQueries({ queryKey: ['check-ins'] }) } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  const refuse = async (c: Card) => {
    const reason = await dialogs.prompt({ title: `Do not accept the check-in of ${c.name}?`, label: 'Why? They read this.', required: true, ok: 'Do not accept', placeholder: 'The photo does not show you' })
    if (reason) await act(`field/${c.id}`, { approve: false, reason }, `${c.name} has been told`)
  }
  const block = async (id: number, name: string) => { if (await dialogs.confirm({ title: `Block this phone of ${name}?`, message: 'It can no longer check in and is signed out of the OS.', danger: true, ok: 'Block' })) await act(`device/${id}`, { approve: false }, 'Phone blocked') }
  const d = q.data
  return (
    <div className="cbx-page grid gap-5">
      <ModuleHeader title="Check-ins" subtitle="Compare the photo of a field sign-in with the person, then approve what waits. A check-in on the office Wi-Fi has no photo." actions={<label className="flex items-center gap-2 text-[13.5px] font-semibold">Day <input type="date" className="input w-auto" max={todayIso()} value={day} onChange={e => setParams(e.target.value && e.target.value !== todayIso() ? { day: e.target.value } : {})} /></label>} />
      {q.error ? <ErrorBox error={q.error} /> : !d ? <Loading /> : <>
        <section className="grid gap-3" aria-label="Waiting for approval">
          <h2 className="m-0 text-[17px] font-semibold">Waiting for approval ({d.waiting.length + d.phones.length})</h2>
          {!d.waiting.length && !d.phones.length && <EmptyState title="Nothing waits" description="Field sign-ins, new phones and check-ins that look odd show up here." />}
          <div className="grid gap-3 lg:grid-cols-2">
            {d.waiting.map(c => (
              <article key={c.id} className="cbx-pane grid content-start gap-3 p-4 text-[14px]">
                <div className="flex gap-3">
                  <CheckInPicture c={c} className="h-40 w-32 shrink-0 rounded-[12px] object-cover" />
                  <div className="grid min-w-0 flex-1 content-start gap-1.5">
                    <div className="flex items-start gap-2"><StaffPhoto email={c.email} name={c.name} className="size-11 shrink-0 rounded-full object-cover" fallback={null} /><span className="min-w-0"><b className="block text-[16px] leading-snug">{c.name}</b>{c.field ? 'Starts outside the office' : 'At the office'}</span></div>
                    <span><b>{c.day === todayIso() ? '' : `${fmtDate(c.day)}, `}{c.time}</b>{c.late_minutes > 0 ? <span className="text-[var(--cb-down)]"> {c.late_minutes} min late</span> : ', on time'}</span>
                    {c.pose && <span>The photo must show: <b>{c.pose}</b></span>}
                    {c.phone && c.phone !== 'Phone' && <span className="cbx-muted">Phone: {c.phone}</span>}
                  </div>
                </div>
                {c.field && <div className="grid gap-1">
                  <span><b>{c.reason}</b>: {c.place}</span>
                  <span>GPS: {[c.near, c.from_office && `${c.from_office} from the office`, c.accuracy_m && `exact to ${c.accuracy_m} m`].filter(Boolean).join(', ')}</span>
                  <span>{c.viewings.length ? `Booked for that day: ${c.viewings.join('; ')}` : 'No viewing is booked for that day.'}</span>
                </div>}
                {c.flags.map(f => <span key={f} className="flex items-start gap-1.5 text-[var(--cb-warn)]"><TriangleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {f}</span>)}
                <div className="flex flex-wrap gap-2">
                  {c.mine ? <span className="cbx-muted">The Owner or the Admin decides about your own check-in.</span> : <>
                    <button type="button" className="btn" disabled={busy} onClick={() => void act(`field/${c.id}`, { approve: true }, 'Approved')}><Check size={15} /> {c.late_minutes > 0 ? 'Approve as late' : 'Approve'}</button>
                    {c.late_minutes > 0 && <button type="button" className="btn outline" disabled={busy} onClick={() => void act(`field/${c.id}`, { approve: true, time_agreed: true }, 'Approved, not late')}>Approve, the time was agreed</button>}
                    <button type="button" className="btn outline" disabled={busy} onClick={() => void refuse(c)}><X size={15} /> Do not accept</button>
                  </>}
                  {c.map_url && <a className="btn outline no-underline" href={c.map_url} target="_blank" rel="noreferrer"><MapPin size={15} /> Map</a>}
                </div>
              </article>
            ))}
            {d.phones.map(p => (
              <article key={`p${p.id}`} className="cbx-pane grid content-start gap-2 p-4 text-[14px]">
                <span className="flex items-start gap-2"><Smartphone size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><span><b className="block text-[16px] leading-snug">{p.name} has a new phone</b>{p.label}, asked {fmtIsoStamp(p.asked_at)}</span></span>
                <span>Until now: {p.current_phone || 'another phone'}. After approval only the new one works. Ask the person first: this is how somebody could check in for a colleague.</span>
                {p.mine ? <span className="cbx-muted">The Owner or the Admin decides about your own phone.</span> : <div className="flex flex-wrap gap-2"><button type="button" className="btn" disabled={busy} onClick={() => void act(`device/${p.id}`, { approve: true }, 'New phone approved')}><Check size={15} /> Approve the new phone</button><button type="button" className="btn outline" disabled={busy} onClick={() => void block(p.id, p.name)}>Block it</button></div>}
              </article>
            ))}
          </div>
        </section>

        <section className="grid gap-3" aria-label="Checked in">
          <h2 className="m-0 text-[17px] font-semibold">Checked in {day === todayIso() ? 'today' : `on ${fmtDate(day)}`} ({d.checked.filter(c => c.review !== 'Rejected').length})</h2>
          {!d.checked.length && <span className="cbx-muted text-[14px]">Nobody yet.</span>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {d.checked.map(c => (
              <article key={c.id} className="cbx-pane flex gap-3 p-3 text-[13.5px]">
                <CheckInPicture c={c} className="h-28 w-22 shrink-0 rounded-[10px] object-cover" />
                <div className="grid min-w-0 flex-1 content-start gap-1">
                  <b className="text-[15px]">{c.name}</b>
                  <span>{c.time}, {c.field ? `field: ${c.place}` : 'office'}{c.late_minutes > 0 ? <span className="text-[var(--cb-down)]">, {c.late_minutes} min late</span> : ''}{c.time_agreed ? ', time agreed' : ''}</span>
                  {c.pose && <span className="cbx-muted">Must show {c.pose}</span>}
                  {c.review === 'Rejected' ? <span className="text-[var(--cb-down)]">Not accepted by {c.decided_by}. {c.answer}</span> : c.decided_by && <span className="cbx-muted">Approved by {c.decided_by}</span>}
                  {c.review !== 'Rejected' && !c.mine && <button type="button" className="btn outline sm justify-self-start" disabled={busy} onClick={() => void refuse(c)}>Do not accept</button>}
                  {c.review === 'Rejected' && !c.mine && <button type="button" className="btn outline sm justify-self-start" disabled={busy} onClick={() => void act(`field/${c.id}`, { approve: true }, 'Approved')}>Accept after all</button>}
                </div>
              </article>
            ))}
          </div>
        </section>

        {d.can_set_wifi && <section className="cbx-pane grid gap-3 p-4" aria-label="Office Wi-Fi"><h2 className="m-0 text-[17px] font-semibold">Office Wi-Fi</h2><OfficeWifi /></section>}

        <details className="cbx-pane p-4 text-[14px]"><summary className="cursor-pointer font-semibold">Registered phones ({d.devices.length})</summary>
          <ul className="m-0 mt-3 grid list-none gap-2 p-0">
            {d.devices.map(x => <li key={x.id} className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1"><b>{x.name}</b>: {x.label || 'phone'}{x.checkin_since ? `, checks in with it since ${fmtIsoStamp(x.checkin_since).slice(0, 10)}` : ''}</span><span className={cls('cbx-chip', x.status === 'Blocked' ? 'down' : x.checkin_since ? 'up' : '')}>{x.status === 'Blocked' ? 'Blocked' : x.checkin_since ? 'Check-in phone' : 'Signed in only'}</span>
              {x.status === 'Blocked' ? <button type="button" className="btn outline sm" disabled={busy} onClick={() => void act(`device/${x.id}`, { approve: true }, 'Phone allowed again')}>Allow for check-in</button> : <button type="button" className="btn outline sm" disabled={busy} onClick={() => void block(x.id, x.name)}>Block</button>}</li>)}
          </ul>
        </details>
      </>}
    </div>
  )
}
