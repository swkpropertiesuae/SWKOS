import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import CorbelDashboard, { type CorbelData, type CorbelPalette, type DealStatus } from '@/components/ui/corbel-sales-dashboard'
import { get, put } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { ErrorBox, Loading } from '../../ui/kit'

/** Opens light, then follows the page's dark theme only when it changes. */
function usePageDark() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const html = document.documentElement
    const isDark = () => html.classList.contains('dark') || html.dataset.theme === 'dark'
    let last = isDark()
    const mo = new MutationObserver(() => { const now = isDark(); if (now !== last) { last = now; setDark(now) } })
    mo.observe(html, { attributes: true, attributeFilter: ['class', 'data-theme'] })
    return () => mo.disconnect()
  }, [])
  return dark
}

const PALETTES: CorbelPalette[] = ['mono', 'pastel', 'ocean', 'sage']
const STAGE_BACK: Record<DealStatus, string> = { lead: 'Prospecting', viewing: 'Qualification', offer: 'Quotation', contract: 'Negotiation', closed: 'Won' }

/** The brokerage dashboard (Corbel UI) with live SWK OS figures: pipeline, commission, deals, leads, sources. */
export default function BrokerageDashboardPage() {
  const { me, meta } = useMeta()
  const nav = useNavigate(); const qc = useQueryClient()
  const dark = usePageDark()
  const [palette, setPalette] = useState<CorbelPalette>('mono')
  const [sample, setSample] = useState(false)
  const q = useQuery({ queryKey: ['brokerage-insights'], queryFn: () => get<CorbelData>('/api/home/insights'), refetchInterval: 120_000 })
  if (q.isLoading) return <Loading label="Loading the brokerage figures…" />
  if (q.error) return <ErrorBox error={q.error} />
  return (
    <div className="relative h-full min-h-screen w-full overflow-y-auto">
      <div className="fixed bottom-24 left-4 z-50 flex flex-wrap items-center gap-2 lg:bottom-4 lg:left-[104px]">
        <label className="flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-float)] px-3 text-[12.5px] font-semibold shadow-[inset_0_0_0_1px_var(--cb-line-2)]"><input type="checkbox" checked={sample} onChange={e => setSample(e.target.checked)} /> Sample figures</label>
        <select className="select h-9 w-[110px]" value={palette} onChange={e => setPalette(PALETTES.find(p => p === e.target.value) ?? 'mono')} aria-label="Colour palette">{PALETTES.map(p => <option key={p}>{p}</option>)}</select>
        <Link to="/home" className="btn outline sm no-underline"><ArrowLeft size={14} /> Back to SWK OS</Link>
      </div>
      <CorbelDashboard
        storeName={meta?.settings?.company_name ?? 'SWK Properties L.L.C.'}
        ownerName={me?.name ?? 'Owner'}
        palette={palette}
        theme={dark ? 'dark' : 'light'}
        data={sample ? undefined : q.data}
        onNavigate={path => nav(path)}
        onAdvanceDeal={async (deal, next) => {
          if (!deal.recordId) throw new Error('This deal has no record in SWK OS')
          await put(`/api/e/opportunities/${deal.recordId}`, { stage: STAGE_BACK[next], version: deal.recordVersion })
          void qc.invalidateQueries({ queryKey: ['brokerage-insights'] })
        }}
      />
    </div>
  )
}
