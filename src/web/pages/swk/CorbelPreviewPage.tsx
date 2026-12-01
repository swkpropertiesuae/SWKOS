import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Target } from 'lucide-react'
import CorbelDashboard, { type CorbelData, type CorbelPalette, type DealStatus } from '@/components/ui/corbel-sales-dashboard'
import { get, put } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { ErrorBox, Loading } from '../../ui/kit'
import { useToast } from '../../lib/toast'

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

interface TargetSettings { perAgent: number; minimum: number; sales: number | null; leasing: number | null }
type LiveData = CorbelData & { targetSettings?: TargetSettings; activeAgents?: { sales: number; leasing: number } }

/** Owner only: the monthly deals-closed target, per active agent or a fixed number per department. */
function TargetsPanel({ data, onClose }: { data: LiveData; onClose: () => void }) {
  const qc = useQueryClient(); const toast = useToast()
  const [t, setT] = useState<TargetSettings>(data.targetSettings ?? { perAgent: 2, minimum: 2, sales: null, leasing: null })
  const [busy, setBusy] = useState(false)
  const a = data.activeAgents ?? { sales: 0, leasing: 0 }
  const one = (n: number | null, agents: number) => n ?? Math.max(t.minimum, Math.round(t.perAgent * agents))
  const num = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v) || 0)))
  const save = async () => {
    setBusy(true)
    try { await put('/api/brokerage/targets', t); await qc.invalidateQueries({ queryKey: ['brokerage-insights'] }); toast.ok('Targets saved'); onClose() }
    catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="fixed bottom-36 left-4 z-50 grid w-[min(360px,calc(100vw-32px))] gap-3 rounded-[22px] bg-[var(--cb-float)] p-4 text-[13px] shadow-[var(--cb-shadow-pop),inset_0_0_0_1px_var(--cb-line-2)] lg:bottom-16 lg:left-[104px]" role="dialog" aria-label="Monthly deal targets">
      <b className="text-[15px]">Monthly deals-closed target</b>
      <label className="grid gap-1"><span className="label">Deals per active agent, per month</span><input className="input" type="number" min={0} max={100} step={0.5} value={t.perAgent} onChange={e => setT({ ...t, perAgent: Math.max(0, Number(e.target.value) || 0) })} /></label>
      <label className="grid gap-1"><span className="label">Minimum per department</span><input className="input" type="number" min={0} value={t.minimum} onChange={e => setT({ ...t, minimum: num(e.target.value) ?? 0 })} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1"><span className="label">Sales — fixed target</span><input className="input" type="number" min={0} placeholder="Automatic" value={t.sales ?? ''} onChange={e => setT({ ...t, sales: num(e.target.value) })} /></label>
        <label className="grid gap-1"><span className="label">Leasing — fixed target</span><input className="input" type="number" min={0} placeholder="Automatic" value={t.leasing ?? ''} onChange={e => setT({ ...t, leasing: num(e.target.value) })} /></label>
      </div>
      <p className="cbx-faint m-0">Sales: {a.sales} active agent{a.sales === 1 ? '' : 's'} → target {one(t.sales, a.sales)}. Leasing: {a.leasing} → {one(t.leasing, a.leasing)}. Whole brokerage: {one(t.sales, a.sales) + one(t.leasing, a.leasing)}. Leave a fixed target empty to use the per-agent rule.</p>
      <div className="flex gap-2"><button type="button" className="btn sm" disabled={busy} onClick={() => void save()}>Save targets</button><button type="button" className="btn outline sm" onClick={onClose}>Cancel</button></div>
    </div>
  )
}

/** The brokerage dashboard (Corbel UI) with live SWK OS figures: pipeline, commission, deals, leads, sources. */
export default function BrokerageDashboardPage() {
  const { me, meta } = useMeta()
  const nav = useNavigate(); const qc = useQueryClient()
  const dark = usePageDark()
  const [palette, setPalette] = useState<CorbelPalette>('mono')
  const [sample, setSample] = useState(false)
  const [targets, setTargets] = useState(false)
  const q = useQuery({ queryKey: ['brokerage-insights'], queryFn: () => get<LiveData>('/api/home/insights'), refetchInterval: 120_000 })
  if (q.isLoading) return <Loading label="Loading the brokerage figures…" />
  if (q.error) return <ErrorBox error={q.error} />
  return (
    <div className="relative h-full min-h-screen w-full overflow-y-auto">
      <div className="fixed bottom-24 left-4 z-50 flex flex-wrap items-center gap-2 lg:bottom-4 lg:left-[104px]">
        <label className="flex h-9 items-center gap-1.5 rounded-full bg-[var(--cb-float)] px-3 text-[12.5px] font-semibold shadow-[inset_0_0_0_1px_var(--cb-line-2)]"><input type="checkbox" checked={sample} onChange={e => setSample(e.target.checked)} /> Sample figures</label>
        <select className="select h-9 w-[110px]" value={palette} onChange={e => setPalette(PALETTES.find(p => p === e.target.value) ?? 'mono')} aria-label="Colour palette">{PALETTES.map(p => <option key={p}>{p}</option>)}</select>
        {meta?.canCustomise && <button type="button" className="btn outline sm" onClick={() => setTargets(v => !v)}><Target size={14} /> Targets</button>}
        <Link to="/home" className="btn outline sm no-underline"><ArrowLeft size={14} /> Back to SWK OS</Link>
      </div>
      {targets && q.data && <TargetsPanel data={q.data} onClose={() => setTargets(false)} />}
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
