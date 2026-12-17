/**
 * One-click "Publish to Main Website" button for OS Property, Unit, and Project Ecosystem pages.
 * Automatically visible to Owner (Shabib), Admin, and any staff role or person assigned for Website Listings.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, CheckCircle2, EyeOff, Flame, Globe, Loader2, RefreshCw } from 'lucide-react'
import { get, post } from '../lib/api'
import { useToast } from '../lib/toast'

type RecordWebsiteStatus = {
  linked: boolean
  published: boolean
  hot_offer?: boolean
  canPublish: boolean
  listing: {
    id: number
    reference: string
    slug: string
    title: string
    published: boolean
    hot_offer: boolean
    liveUrl: string
    updated_at: string
  } | null
}

export function WebsiteDirectPublishButton({
  entity,
  recordId,
  variant = 'outline',
}: {
  entity: string
  recordId: number
  variant?: 'outline' | 'dark'
}) {
  const toast = useToast()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const valid = (entity === 'properties' || entity === 'units') && Number.isInteger(recordId) && recordId > 0

  const q = useQuery({
    queryKey: ['website-rec-status', entity, recordId],
    queryFn: () => get<RecordWebsiteStatus>(`/api/website/record-status/${entity}/${recordId}`),
    enabled: valid,
    staleTime: 30_000,
  })

  if (!valid || !q.data?.canPublish) return null

  const st = q.data
  const isLive = st.linked && st.published

  const publish = async (opts: { hot_offer?: boolean; deploy_now?: boolean } = {}) => {
    setBusy(true)
    setMenuOpen(false)
    try {
      const r = await post<any>('/api/website/publish-record', {
        entity,
        record_id: recordId,
        ...opts,
      })
      const dep = r.deploy?.status
      if (dep === 'deployed') toast.ok(`Published & deployed live to swkpropertiesuae.com!`)
      else if (dep === 'deploy_error') toast.error(`Synced to Website Studio, but deploy failed: ${r.deploy.error}`)
      else toast.ok(`Synced to Main Website (${r.action}). Live in OS CMS feed.`)
      await qc.invalidateQueries({ queryKey: ['website-rec-status', entity, recordId] })
      await qc.invalidateQueries({ queryKey: ['website'] })
    } catch (e: any) {
      toast.error(String(e?.message || e || 'Failed to publish to website'))
    } finally {
      setBusy(false)
    }
  }

  const unpublish = async () => {
    setBusy(true)
    setMenuOpen(false)
    try {
      await post('/api/website/unpublish-record', { entity, record_id: recordId })
      toast.ok('Hidden from main website')
      await qc.invalidateQueries({ queryKey: ['website-rec-status', entity, recordId] })
      await qc.invalidateQueries({ queryKey: ['website'] })
    } catch (e: any) {
      toast.error(String(e?.message || e || 'Failed to unpublish'))
    } finally {
      setBusy(false)
    }
  }

  const baseCls =
    variant === 'dark'
      ? isLive
        ? 'inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-sm font-medium text-emerald-200 hover:bg-emerald-500/30'
        : 'inline-flex items-center gap-1.5 rounded-lg border border-sky-300/40 bg-sky-500/15 px-3 py-1.5 text-sm font-medium text-sky-200 hover:bg-sky-500/25'
      : isLive
        ? 'btn outline !border-emerald-600/40 !text-emerald-800'
        : 'btn outline'

  return (
    <div className="relative inline-block">
      <button
        type="button"
        disabled={busy}
        onClick={() => (isLive ? setMenuOpen(o => !o) : void publish({}))}
        className={baseCls}
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : isLive ? <CheckCircle2 size={14} /> : <Globe size={14} />}
        {isLive ? 'Live on Website' : 'Publish to Website'}
      </button>

      {menuOpen && isLive && (
        <div className="absolute right-0 z-50 mt-1.5 w-60 rounded-xl border border-black/15 bg-white p-1.5 text-sm text-slate-900 shadow-xl">
          <button
            type="button"
            onClick={() => void publish({ deploy_now: true })}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-black/5"
          >
            <RefreshCw size={14} /> Sync &amp; Deploy Update
          </button>
          <button
            type="button"
            onClick={() => void publish({ hot_offer: !st.hot_offer, deploy_now: true })}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-black/5"
          >
            <Flame size={14} className={st.hot_offer ? 'text-amber-600' : ''} />
            {st.hot_offer ? 'Remove Hot Offer' : 'Promote as Hot Offer'}
          </button>
          {st.listing?.liveUrl && (
            <a
              href={st.listing.liveUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => setMenuOpen(false)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-blue-700 hover:bg-black/5"
            >
              <ArrowUpRight size={14} /> View on swkpropertiesuae.com
            </a>
          )}
          <div className="my-1 border-t border-black/10" />
          <button
            type="button"
            onClick={() => void unpublish()}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[#9f1239] hover:bg-rose-50"
          >
            <EyeOff size={14} /> Hide from Website
          </button>
        </div>
      )}
    </div>
  )
}
