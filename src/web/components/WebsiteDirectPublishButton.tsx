/**
 * One click from a property or unit to swkpropertiesuae.com, for the Owner, Admin and assigned website staff.
 * Says "Live" only when the public page opens. Homes for sale or rent are asked for their Trakheesi permit first.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowUpRight, CheckCircle2, Clock, EyeOff, Flame, Globe, Loader2, RefreshCw } from 'lucide-react'
import { get, post } from '../lib/api'
import { useToast } from '../lib/toast'
import { Modal } from '../ui/kit'

export type WebsiteEntity = 'properties' | 'units'
export type Permit = { permit_no: string; permit_expiry: string; permit_verified: boolean }
type Publish = Partial<Permit> & { hot_offer?: boolean; deploy_now?: boolean }
type RecordWebsiteStatus =
  | { canPublish: false }
  | {
      canPublish: true
      state: 'off' | 'blocked' | 'waiting' | 'live'
      reason: string | null
      hot_offer: boolean
      liveUrl: string | null
      purpose: string
      permit: { permitNumber: string; permitExpiry: string; verified: boolean }
    }

export const permitComplete = (p: Permit) => p.permit_no.trim().length >= 4 && !!p.permit_expiry && p.permit_verified

/** What became of the update, in words that stay true when the website did not take it. */
export function websiteOutcome(deploy: { status?: string; error?: string } | null | undefined): { ok: boolean; text: string } {
  if (deploy?.status === 'deployed') return { ok: true, text: 'Sent to swkpropertiesuae.com. The page opens in a few minutes.' }
  if (deploy?.status === 'unchanged') return { ok: true, text: 'The website already has the latest version.' }
  if (deploy?.status === 'not_connected') return { ok: false, text: 'Saved, but the website is not connected yet. An Admin saves the publishing key once in Website Studio, then it goes live by itself.' }
  if (deploy?.status === 'deploy_error') return { ok: false, text: `Saved, but the website did not take the update: ${deploy.error} SWK OS tries again every five minutes.` }
  return { ok: false, text: 'Saved. Automatic publishing is off: send it with "Publish & Deploy" in Website Studio.' }
}

export function PermitFields({ value, onChange }: { value: Permit; onChange: (p: Permit) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className="label">Trakheesi permit number</span>
        <input className="input" inputMode="numeric" value={value.permit_no} onChange={e => onChange({ ...value, permit_no: e.target.value, permit_verified: false })} />
      </label>
      <label className="block">
        <span className="label">Permit valid until</span>
        <input className="input" type="date" value={value.permit_expiry} onChange={e => onChange({ ...value, permit_expiry: e.target.value })} />
      </label>
      <label className="flex items-start gap-2.5 text-sm text-ink sm:col-span-2">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#35658f]" checked={value.permit_verified} onChange={e => onChange({ ...value, permit_verified: e.target.checked })} />
        <span>I checked this permit in Trakheesi. It is active and it is for this home.</span>
      </label>
    </div>
  )
}

/** Asks for the permit, then publishes. */
export function PublishWithPermit({ entity, recordId, title, start, onClose, onDone }: { entity: WebsiteEntity; recordId: number; title?: string; start?: Permit; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [permit, setPermit] = useState<Permit>(start ?? { permit_no: '', permit_expiry: '', permit_verified: false })
  const [busy, setBusy] = useState(false)
  const publish = async () => {
    setBusy(true)
    try {
      const { ok, text } = websiteOutcome((await post<any>('/api/website/publish-record', { entity, record_id: recordId, ...permit, permit_no: permit.permit_no.trim() })).deploy)
      toast[ok ? 'ok' : 'error'](text)
      onDone()
      onClose()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={title ? `Publish ${title}` : 'Publish to website'}
      footer={<>
        <button type="button" className="btn outline" onClick={onClose}>Cancel</button>
        <button type="button" className="btn green" disabled={busy || !permitComplete(permit)} onClick={() => void publish()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />} Publish to website
        </button>
      </>}
    >
      <p className="m-0 mb-3 text-sm text-muted">Homes for sale or rent may be advertised only with an active Trakheesi permit. The advert comes off the website by itself when the permit ends.</p>
      <PermitFields value={permit} onChange={setPermit} />
    </Modal>
  )
}

const LOOK = {
  off: { label: 'Publish to website', icon: Globe },
  blocked: { label: 'Not on the website', icon: AlertTriangle },
  waiting: { label: 'Waiting for the website', icon: Clock },
  live: { label: 'Live on website', icon: CheckCircle2 },
}
const ITEM = 'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-black/5'

/** `detail` writes the reason and the address under the button: for the screen that comes after adding a home. */
export function WebsiteDirectPublishButton({ entity, recordId, variant = 'outline', detail = false }: { entity: string; recordId: number; variant?: 'outline' | 'dark'; detail?: boolean }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const valid = (entity === 'properties' || entity === 'units') && Number.isInteger(recordId) && recordId > 0

  const q = useQuery({
    queryKey: ['website-rec-status', entity, recordId],
    queryFn: () => get<RecordWebsiteStatus>(`/api/website/record-status/${entity}/${recordId}`),
    enabled: valid,
    staleTime: 30_000,
    refetchInterval: s => (s.state.data?.canPublish && s.state.data.state === 'waiting' ? 20_000 : false),
  })
  const st = q.data
  if (!valid || !st?.canPublish) return null

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['website-rec-status', entity, recordId] }),
    qc.invalidateQueries({ queryKey: ['website'] }),
  ])
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setMenuOpen(false)
    try {
      await work()
      await refresh()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }
  const publish = (opts: Publish = {}) => {
    if (st.purpose !== 'off-plan' && !(st.permit.verified && st.permit.permitExpiry)) { setMenuOpen(false); setAsking(true); return }
    void run(async () => {
      const { ok, text } = websiteOutcome((await post<any>('/api/website/publish-record', { entity, record_id: recordId, ...opts })).deploy)
      toast[ok ? 'ok' : 'error'](text)
    })
  }
  const hide = () => run(async () => {
    const { ok, text } = websiteOutcome((await post<any>('/api/website/unpublish-record', { entity, record_id: recordId })).deploy)
    if (ok) toast.ok('Taken off the website. The page closes in a few minutes.')
    else toast.error(text)
  })

  const { label, icon: Icon } = LOOK[st.state]
  const look = variant === 'dark'
    ? `inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${{
        off: 'border-sky-300/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25',
        blocked: 'border-amber-300/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30',
        waiting: 'border-sky-300/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25',
        live: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30',
      }[st.state]}`
    : `btn outline ${{ off: '', blocked: '!border-amber-600/50 !text-amber-800', waiting: '', live: '!border-emerald-600/40 !text-emerald-800' }[st.state]}`

  return (
    <>
      <div className="relative inline-block">
        <button type="button" disabled={busy} aria-expanded={st.state === 'off' ? undefined : menuOpen} onClick={() => (st.state === 'off' ? publish() : setMenuOpen(o => !o))} className={look}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Icon size={14} />} {busy ? 'One moment…' : label}
        </button>

        {menuOpen && (
          <div className={`mt-1.5 w-72 rounded-xl border border-black/15 bg-white p-1.5 text-sm text-slate-900 ${detail ? '' : 'absolute right-0 z-50 shadow-xl'}`}>
            {!detail && st.reason && <p className="m-0 mb-1 rounded-lg bg-slate-100 px-2.5 py-2 text-[13px] text-slate-800">{st.state === 'blocked' ? `Not shown: ${st.reason}.` : st.reason}</p>}
            <button type="button" onClick={() => publish({ deploy_now: true })} className={ITEM}><RefreshCw size={14} /> Send the latest details now</button>
            <button type="button" onClick={() => publish({ hot_offer: !st.hot_offer, deploy_now: true })} className={ITEM}>
              <Flame size={14} className={st.hot_offer ? 'text-amber-600' : ''} /> {st.hot_offer ? 'Remove from hot offers' : 'Show first, as a hot offer'}
            </button>
            {st.state === 'live' && st.liveUrl && (
              <a href={st.liveUrl} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)} className={`${ITEM} text-blue-700`}><ArrowUpRight size={14} /> Open the page</a>
            )}
            <div className="my-1 border-t border-black/10" />
            <button type="button" onClick={() => void hide()} className={`${ITEM} text-[#9f1239]`}><EyeOff size={14} /> Take off the website</button>
          </div>
        )}
      </div>
      {detail && st.reason && <p className="m-0 mt-2 text-sm text-muted">{st.state === 'blocked' ? `Not shown: ${st.reason}.` : st.reason}</p>}
      {detail && st.state === 'live' && st.liveUrl && <p className="m-0 mt-2 break-all text-sm"><a className="text-blue-700 underline" href={st.liveUrl} target="_blank" rel="noreferrer">{st.liveUrl}</a></p>}
      {asking && (
        <PublishWithPermit
          entity={entity as WebsiteEntity}
          recordId={recordId}
          start={{ permit_no: st.permit.permitNumber, permit_expiry: st.permit.permitExpiry, permit_verified: false }}
          onClose={() => setAsking(false)}
          onDone={() => void refresh()}
        />
      )}
    </>
  )
}
