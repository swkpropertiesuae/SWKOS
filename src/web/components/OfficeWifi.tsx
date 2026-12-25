import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MapPin, Trash2, Wifi } from 'lucide-react'
import { get, post } from '../lib/api'
import { fmtIsoStamp } from '../lib/format'
import { getVerifiedDeviceFix } from '../lib/mobileBridge'
import { useToast } from '../lib/toast'
import { ErrorBox, Loading, useDialogs } from '../ui/kit'

export const onMobileData = () => (navigator as any).connection?.type === 'cellular'
const metres = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`)

/** Owner and Admin: which Wi-Fi counts as the office. Use the one this device is on, or accept one that staff tried. */
export function OfficeWifi() {
  const toast = useToast(), dialogs = useDialogs(), qc = useQueryClient(), [busy, setBusy] = useState(false), [name, setName] = useState('')
  const q = useQuery({ queryKey: ['office-wifi'], queryFn: () => get<any>('/api/swk-ops/attendance-setup') })
  if (q.error) return <ErrorBox error={q.error} />
  if (!q.data) return <Loading />
  const c = q.data, here = c.ip_matches_office, any = c.networks.length > 0
  const act = async (body: any, done: string) => {
    setBusy(true)
    try { qc.setQueryData(['office-wifi'], await post('/api/swk-ops/attendance-setup', body)); toast.ok(done); setName('') } catch (e: any) { toast.error(e?.message || 'Could not save') } finally { setBusy(false) }
  }
  const useThis = async (keep: boolean) => {
    if (onMobileData()) { toast.error('This phone is on mobile data. Connect it to the office Wi-Fi first.'); return }
    const ok = await dialogs.confirm({
      title: keep ? 'Add this Wi-Fi as a second check-in point?' : 'Make this Wi-Fi the check-in point?',
      message: `Everyone on this connection (${c.detected_client_ip}) can check in at the office.${any && !keep ? ' The Wi-Fi used until now stops working for check-in.' : ''} Do this only in the office, on the office Wi-Fi, with mobile data off.`,
      ok: keep ? 'Add this Wi-Fi' : 'Use this Wi-Fi',
    })
    if (ok) await act({ lock_current_ip: true, keep, name }, 'Staff can check in on this Wi-Fi now')
  }
  const accept = async (s: any, keep: boolean) => {
    const ok = await dialogs.confirm({ title: keep ? 'Accept this Wi-Fi next to the old one?' : 'Accept this Wi-Fi as the new office Wi-Fi?', message: `${s.staff.join(', ')} tried to check in from it.${s.distance_m === null ? ' No phone shared its place, so ask them first.' : s.distance_m > 1000 ? ` The nearest phone was ${metres(s.distance_m)} from the office: this looks like a home or a cafe.` : ` The nearest phone was ${metres(s.distance_m)} from the office.`}`, danger: s.distance_m > 1000, ok: 'Accept' })
    if (ok) await act({ accept_network: s.network, keep, name }, 'Accepted. The staff who tried can check in now.')
  }
  const placeHere = async () => {
    const fix = await getVerifiedDeviceFix(12_000)
    if (!fix) { toast.error('This device did not share its place. Allow location and try again.'); return }
    if (await dialogs.confirm({ title: 'Is this device in the office now?', message: `The OS then measures every distance from here (exact to about ${fix.accuracy_m} m).`, ok: 'Yes, this is the office' })) await act({ use_current_gps: true, gps_lat: fix.lat, gps_lng: fix.lng }, 'Office place saved')
  }
  return (
    <div className="grid gap-4 text-[14px]">
      <div className="grid gap-2">
        <b>Accepted office Wi-Fi</b>
        {!any && <span className="text-[var(--cb-down)]">None yet: nobody can check in at the office.</span>}
        {c.networks.map((n: any) => (
          <div key={n.network} className="flex flex-wrap items-center gap-2 rounded-[12px] bg-[var(--cb-well)] p-3">
            <Wifi size={16} aria-hidden="true" /><span className="min-w-0 flex-1"><b>{n.name}</b> <span className="cbx-muted break-all">{n.network}{n.by ? `, chosen by ${n.by} on ${fmtIsoStamp(n.at)}` : ''}</span></span>
            {c.can_change && <button type="button" className="btn outline sm" disabled={busy} onClick={() => void dialogs.confirm({ title: `Remove ${n.name}?`, message: c.networks.length === 1 ? 'It is the only one: nobody can check in at the office until you choose another.' : 'Nobody can check in on it any more.', danger: true, ok: 'Remove' }).then(ok => { if (ok) void act({ remove_network: n.network }, 'Removed') })}><Trash2 size={14} /> Remove</button>}
          </div>
        ))}
      </div>
      {c.can_change && <>
        <label className="grid gap-1 text-[13.5px]"><span className="font-semibold">Name of the Wi-Fi, as the staff see it</span><input className="input max-w-sm" value={name} onChange={e => setName(e.target.value)} placeholder={c.ssid} maxLength={60} /></label>
        <div className="grid gap-2">
          <b>The Wi-Fi this device is on</b>
          <span className="cbx-muted">{c.detected_client_ip}{here ? `: accepted (${c.ssid})` : ': not accepted'}</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" disabled={busy} onClick={() => void useThis(false)}><Wifi size={15} /> Use this Wi-Fi as the check-in point</button>
            {any && !here && <button type="button" className="btn outline" disabled={busy} onClick={() => void useThis(true)}>Add as a second Wi-Fi</button>}
          </div>
        </div>
        <div className="grid gap-2">
          <b>Suggested: Wi-Fi that staff tried</b>
          {!c.suggestions.length && <span className="cbx-muted">Nothing now. When the office Wi-Fi changes, the first refused check-ins show up here.</span>}
          {c.suggestions.map((s: any) => (
            <div key={s.network} className="grid gap-2 rounded-[12px] bg-[var(--cb-well)] p-3">
              <span><b className="break-all">{s.network}</b><br />{s.staff.join(', ')}, first at {fmtIsoStamp(s.first_at)}. {s.distance_m === null ? 'No phone shared its place.' : `${metres(s.distance_m)} from the office.`}</span>
              <div className="flex flex-wrap gap-2"><button type="button" className="btn sm" disabled={busy} onClick={() => void accept(s, false)}>Accept as the office Wi-Fi</button>{any && <button type="button" className="btn outline sm" disabled={busy} onClick={() => void accept(s, true)}>Accept as a second one</button>}</div>
            </div>
          ))}
        </div>
        <button type="button" className="btn outline justify-self-start" disabled={busy} onClick={() => void placeHere()}><MapPin size={15} /> The office moved: save this place</button>
      </>}
    </div>
  )
}
