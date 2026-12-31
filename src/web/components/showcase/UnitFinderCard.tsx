import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Info, Layers, Maximize2, MessageCircle, Sparkles, ZoomIn, ZoomOut } from 'lucide-react'
import type { PromoShowcasePayload, ShowcaseUnit, ShowcaseUnitCategory } from '@shared/offplan-showcase'
import { ShowcaseDialog } from './ShowcaseDialog'

const CATEGORY_LABELS: Record<ShowcaseUnitCategory, string> = {
  studio: 'Studio',
  '1': '1 BR',
  '2': '2 BR',
  '3+': '3+ BR',
  ph: 'Penthouse',
  villa: 'Villa',
  retail: 'Retail',
  office: 'Office',
}

function fmtAed(n: number | null | undefined): string {
  if (!n || n <= 0) return 'On Request'
  return `AED ${Math.round(n).toLocaleString('en-US')}`
}

function fmtCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`
  return `${Math.round(n / 1000)}K`
}

interface UnitFinderCardProps {
  data: PromoShowcasePayload
  onSelectUnitForCalc: (unit: ShowcaseUnit) => void
  onEnquireUnit: (unitTitle: string) => void
}

export function UnitFinderCard({ data, onSelectUnitForCalc, onEnquireUnit }: UnitFinderCardProps) {
  const { showcase, project, promoter } = data
  const units = showcase.unitCatalog

  const categories = useMemo(() => {
    const order: ShowcaseUnitCategory[] = ['studio', '1', '2', '3+', 'ph', 'villa', 'retail', 'office']
    const present = new Set(units.map(u => u.category))
    return order.filter(c => present.has(c))
  }, [units])

  const views = useMemo(() => {
    const s = new Set(units.map(u => u.view).filter((v): v is string => Boolean(v)))
    return [...s]
  }, [units])

  const pricedValues = useMemo(
    () => units.map(u => u.priceAed).filter((n): n is number => typeof n === 'number' && n > 0),
    [units],
  )
  const minP = pricedValues.length ? Math.min(...pricedValues) : 0
  const maxP = pricedValues.length ? Math.max(...pricedValues) : 0

  const [cat, setCat] = useState<'all' | ShowcaseUnitCategory>('all')
  const [viewFilter, setViewFilter] = useState<string>('all')
  const [budgetCap, setBudgetCap] = useState<number>(maxP)
  const [expandedScheduleId, setExpandedScheduleId] = useState<string | null>(null)
  const [lightboxUnit, setLightboxUnit] = useState<ShowcaseUnit | null>(null)
  const [lightboxPlanIdx, setLightboxPlanIdx] = useState(0)
  const [zoomed, setZoomed] = useState(false)

  useEffect(() => {
    setCat('all')
    setViewFilter('all')
    setBudgetCap(maxP)
    setExpandedScheduleId(null)
    setLightboxUnit(null)
  }, [data.slug, maxP])

  const effectiveCap = budgetCap > 0 && budgetCap >= minP ? budgetCap : maxP

  const filtered = useMemo(() => {
    return units.filter(u => {
      if (cat !== 'all' && u.category !== cat) return false
      if (viewFilter !== 'all' && u.view !== viewFilter) return false
      if (maxP > minP && u.priceAed && u.priceAed > effectiveCap) return false
      return true
    })
  }, [units, cat, viewFilter, maxP, minP, effectiveCap])

  const avgFilteredPrice = useMemo(() => {
    const ps = filtered.map(u => u.priceAed).filter((n): n is number => typeof n === 'number' && n > 0)
    if (!ps.length) return null
    return Math.round(ps.reduce((a, b) => a + b, 0) / ps.length)
  }, [filtered])

  // 8-bin histogram across priced units
  const histogram = useMemo(() => {
    if (pricedValues.length < 2 || maxP <= minP) return []
    const bins = 8
    const counts = Array.from({ length: bins }, () => 0)
    for (const p of pricedValues) {
      const idx = Math.min(bins - 1, Math.floor(((p - minP) / (maxP - minP)) * bins))
      counts[idx]! += 1
    }
    const peak = Math.max(...counts, 1)
    return counts.map((count, i) => {
      const binMax = minP + ((i + 1) / bins) * (maxP - minP)
      return {
        heightPct: Math.max(16, Math.round((count / peak) * 100)),
        active: binMax <= effectiveCap + (maxP - minP) / bins,
      }
    })
  }, [pricedValues, minP, maxP, effectiveCap])

  const openLightbox = (unit: ShowcaseUnit) => {
    setLightboxUnit(unit)
    setLightboxPlanIdx(0)
    setZoomed(false)
  }

  const activePlan = lightboxUnit?.floorPlans[lightboxPlanIdx] || null

  return (
    <section id="units" className="swk-sc-card">
      <div className="swk-sc-pad space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="swk-sc-eyebrow">
              <Layers className="w-3.5 h-3.5" />
              INTERACTIVE UNIT FINDER
            </div>
            <h2 className="swk-sc-serif text-[27px] font-semibold text-[#0C2645] leading-tight mt-1">
              Residences &amp; Floor Plans
            </h2>
          </div>
          <span className="swk-sc-mono shrink-0 rounded-full bg-[#F6F4EF] border border-[#0C2645]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0C2645]">
            {filtered.length} {filtered.length === 1 ? 'Type' : 'Types'}
          </span>
        </div>

        {/* Mandatory DLD Registered Median disclosure badge when Option A applies */}
        {showcase.pricingDisclosure ? (
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-2xl bg-amber-50/90 border border-amber-300/70 px-3.5 py-2.5 text-[12px] text-amber-950"
          >
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">{showcase.pricingDisclosure}</strong>
              {showcase.pricingSource === 'dld_median' ? (
                <span className="block text-[11px] text-amber-900/80 mt-0.5">
                  Interactive price guide built from Dubai Land Department registered transactions over the last 12 months.
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Bedroom / Category segmented filter */}
        {categories.length > 1 ? (
          <div className="swk-sc-scroll-x pb-0.5" role="group" aria-label="Filter by unit type">
            <button
              type="button"
              aria-pressed={cat === 'all'}
              onClick={() => setCat('all')}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                cat === 'all'
                  ? 'bg-[#0E1925] text-white'
                  : 'bg-[#F6F4EF] text-[#0C2645] hover:bg-[#0C2645]/10'
              }`}
            >
              All ({units.length})
            </button>
            {categories.map(c => (
              <button
                key={c}
                type="button"
                aria-pressed={cat === c}
                onClick={() => setCat(c)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  cat === c
                    ? 'bg-[#1273C5] text-white'
                    : 'bg-[#F6F4EF] text-[#0C2645] hover:bg-[#0C2645]/10'
                }`}
              >
                {CATEGORY_LABELS[c]}
              </button>
            ))}
          </div>
        ) : null}

        {/* Optional View Aspect Filter */}
        {views.length > 1 ? (
          <div className="swk-sc-scroll-x pb-0.5">
            <button
              type="button"
              onClick={() => setViewFilter('all')}
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                viewFilter === 'all'
                  ? 'border-[#1273C5] bg-[#1273C5]/10 text-[#0C2645]'
                  : 'border-[#0C2645]/12 text-[#5A6B7C] hover:border-[#0C2645]/30'
              }`}
            >
              All Views
            </button>
            {views.map(v => (
              <button
                key={v}
                type="button"
                onClick={() => setViewFilter(v)}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  viewFilter === v
                    ? 'border-[#1273C5] bg-[#1273C5]/10 text-[#0C2645]'
                    : 'border-[#0C2645]/12 text-[#5A6B7C] hover:border-[#0C2645]/30'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        ) : null}

        {/* Price Distribution Histogram + Interactive Budget Slider */}
        {histogram.length > 0 && maxP > minP ? (
          <div className="rounded-2xl bg-[#F6F4EF] border border-[#0C2645]/8 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0C2645]">Max Budget Filter</span>
              <span className="swk-sc-mono font-bold text-[#1273C5]">
                Up to AED {fmtCompact(effectiveCap)}
              </span>
            </div>
            <div className="flex items-end gap-1.5 h-11 pt-1" aria-hidden="true">
              {histogram.map((b, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t-md transition-colors duration-200"
                  style={{
                    height: `${b.heightPct}%`,
                    backgroundColor: b.active ? '#1273C5' : 'rgba(12, 38, 69, 0.14)',
                  }}
                />
              ))}
            </div>
            <input
              type="range"
              aria-label="Maximum budget in AED"
              className="swk-sc-range"
              min={minP}
              max={maxP}
              step={Math.max(5000, Math.round((maxP - minP) / 40))}
              value={effectiveCap}
              onChange={e => setBudgetCap(Number(e.target.value))}
            />
            <div className="flex items-center justify-between text-[11px] text-[#5A6B7C] swk-sc-mono">
              <span>AED {fmtCompact(minP)}</span>
              {avgFilteredPrice ? <span>Avg: AED {fmtCompact(avgFilteredPrice)}</span> : null}
              <span>AED {fmtCompact(maxP)}</span>
            </div>
          </div>
        ) : null}

        {/* Unit Cards */}
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#0C2645]/20 p-6 text-center text-sm text-[#5A6B7C]">
              No unit types match the current filter.{' '}
              <button
                type="button"
                onClick={() => {
                  setCat('all')
                  setViewFilter('all')
                  setBudgetCap(maxP)
                }}
                className="text-[#1273C5] font-semibold underline cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            filtered.map(u => {
              const areaText =
                u.areaMinSqft && u.areaMaxSqft && u.areaMaxSqft !== u.areaMinSqft
                  ? `${u.areaMinSqft.toLocaleString('en-US')} – ${u.areaMaxSqft.toLocaleString('en-US')} sq ft`
                  : u.areaMinSqft
                    ? `${u.areaMinSqft.toLocaleString('en-US')} sq ft`
                    : null
              const hasSchedule = Boolean(u.schedule && u.schedule.length > 0)
              const isOpenSched = expandedScheduleId === u.id

              return (
                <article
                  key={u.id}
                  className="rounded-2xl border border-[#0C2645]/10 bg-white p-4 shadow-[0_2px_10px_rgba(14,25,37,0.03)] space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-semibold text-[15px] text-[#0C2645] leading-snug">{u.title}</h3>
                        {u.priceBasisLabel ? (
                          <span className="swk-sc-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {u.priceBasisLabel}
                          </span>
                        ) : null}
                      </div>
                      {u.subtitle ? <p className="text-xs text-[#5A6B7C] mt-0.5 leading-snug">{u.subtitle}</p> : null}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="swk-sc-mono text-[15px] font-bold text-[#0E1925]">{fmtAed(u.priceAed)}</div>
                      {u.pricePerSqft ? (
                        <div className="swk-sc-mono text-[10.5px] text-[#5A6B7C]">
                          AED {u.pricePerSqft.toLocaleString('en-US')}/sf
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Special Full-Cash Promo callout (e.g., Zoya 40% Off Cash!) */}
                  {u.cashPriceAed ? (
                    <div className="flex items-center justify-between rounded-xl bg-[#0E1925] text-white px-3 py-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#B5A180]">
                        <Sparkles className="w-3.5 h-3.5" />
                        {u.priceAed && u.priceAed > u.cashPriceAed
                          ? `${Math.round(((u.priceAed - u.cashPriceAed) / u.priceAed) * 100)}% Off Full-Cash Entry`
                          : 'Full-Cash Entry Price'}
                      </span>
                      <span className="swk-sc-mono font-bold text-[#60C6F4]">{fmtAed(u.cashPriceAed)}</span>
                    </div>
                  ) : null}

                  {/* Dimension & metadata strip */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5A6B7C]">
                    {areaText ? (
                      <span className="swk-sc-mono rounded-lg bg-[#F6F4EF] px-2 py-1 text-[#0C2645] font-medium">
                        {areaText}
                      </span>
                    ) : null}
                    {u.internalSqft && u.balconySqft ? (
                      <span className="swk-sc-mono rounded-lg bg-[#F6F4EF] px-2 py-1">
                        Int {u.internalSqft} + Balc {u.balconySqft} sf
                      </span>
                    ) : null}
                    {u.view ? <span className="rounded-lg bg-[#F6F4EF] px-2 py-1">{u.view}</span> : null}
                    {u.levels ? <span className="rounded-lg bg-[#F6F4EF] px-2 py-1">{u.levels}</span> : null}
                    {u.unitsCount ? (
                      <span className="swk-sc-mono rounded-lg bg-[#1273C5]/10 text-[#1273C5] px-2 py-1 font-semibold">
                        {u.unitsCount} units
                      </span>
                    ) : null}
                  </div>

                  {/* Feature tags */}
                  {u.features.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {u.features.slice(0, 4).map((f, idx) => (
                        <span
                          key={idx}
                          className="text-[10.5px] text-[#334155] bg-[#0C2645]/[0.04] rounded-full px-2.5 py-0.5"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {/* Action row */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {u.floorPlans.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => openLightbox(u)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0E1925] hover:bg-[#0C2645] text-white text-xs font-semibold px-3 py-2.5 transition-colors cursor-pointer"
                      >
                        <Maximize2 className="w-3.5 h-3.5 text-[#60C6F4]" />
                        <span>View Floor Plan</span>
                      </button>
                    ) : null}
                    {u.priceAed ? (
                      <button
                        type="button"
                        onClick={() => onSelectUnitForCalc(u)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#1273C5]/35 bg-[#1273C5]/8 hover:bg-[#1273C5]/15 text-[#0C2645] text-xs font-semibold px-3 py-2.5 transition-colors cursor-pointer"
                      >
                        <span>Estimate Plan</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onEnquireUnit(u.title)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#0C2645]/15 hover:bg-[#F6F4EF] text-[#0C2645] text-xs font-semibold px-3 py-2.5 transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-[#1273C5]" />
                      <span>Lock Unit</span>
                    </button>
                  </div>

                  {/* Optional expandable exact monthly schedule (Arts District & flagship plans) */}
                  {hasSchedule ? (
                    <div className="pt-1 border-t border-[#0C2645]/8">
                      <button
                        type="button"
                        aria-expanded={isOpenSched}
                        onClick={() => setExpandedScheduleId(isOpenSched ? null : u.id)}
                        className="w-full flex items-center justify-between text-xs font-semibold text-[#1273C5] py-1 cursor-pointer"
                      >
                        <span>{isOpenSched ? 'Hide Full Instalment Schedule' : 'View Exact Instalment Schedule'}</span>
                        <ChevronDown className={`w-4 h-4 transition-transform ${isOpenSched ? 'rotate-180' : ''}`} />
                      </button>
                      {isOpenSched ? (
                        <div className="mt-2 rounded-xl overflow-hidden border border-[#0C2645]/10">
                          <table className="w-full text-[11px]">
                            <thead className="bg-[#0E1925] text-[#B5A180]">
                              <tr>
                                <th className="text-left px-2.5 py-1.5 font-semibold">Date</th>
                                <th className="text-right px-2 py-1.5 font-semibold">%</th>
                                <th className="text-right px-2.5 py-1.5 font-semibold">AED</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#0C2645]/8">
                              {u.schedule!.map((row, idx) => (
                                <tr key={idx} className={row.highlight ? 'bg-[#F6F4EF] font-semibold' : 'bg-white'}>
                                  <td className="px-2.5 py-1.5 text-[#0C2645]">{row.date}</td>
                                  <td className="px-2 py-1.5 text-right swk-sc-mono text-[#1273C5]">{row.pct}</td>
                                  <td className="px-2.5 py-1.5 text-right swk-sc-mono text-[#0E1925]">
                                    {row.amountAed.toLocaleString('en-US')}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              )
            })
          )}
        </div>
      </div>

      {/* Native <dialog closedby="any"> Dark Zoomable Floor Plan Lightbox */}
      <ShowcaseDialog
        open={Boolean(lightboxUnit)}
        onClose={() => setLightboxUnit(null)}
        title={lightboxUnit?.title || 'Floor Plan'}
        subtitle={
          lightboxUnit
            ? `${project.title} · ${fmtAed(lightboxUnit.priceAed)}${lightboxUnit.areaMinSqft ? ` · ${lightboxUnit.areaMinSqft.toLocaleString('en-US')} sq ft` : ''}`
            : undefined
        }
      >
        {lightboxUnit && activePlan ? (
          <div className="p-4 space-y-4">
            <div className="relative rounded-2xl bg-white overflow-auto max-h-[56dvh] border border-white/15">
              <img
                src={activePlan.url}
                alt={activePlan.label}
                loading="lazy"
                className={`w-full h-auto block transition-transform duration-200 origin-top-left ${
                  zoomed ? 'scale-150 cursor-zoom-out' : 'scale-100 cursor-zoom-in'
                }`}
                onClick={() => setZoomed(z => !z)}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoomed(z => !z)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
                >
                  {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                  {zoomed ? 'Reset Zoom' : 'Zoom 1.5×'}
                </button>
                {lightboxUnit.floorPlans.length > 1 ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setLightboxPlanIdx(i => (i - 1 + lightboxUnit.floorPlans.length) % lightboxUnit.floorPlans.length)}
                      aria-label="Previous floor plan"
                      className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="swk-sc-mono text-xs text-white/80 px-1.5">
                      {lightboxPlanIdx + 1}/{lightboxUnit.floorPlans.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLightboxPlanIdx(i => (i + 1) % lightboxUnit.floorPlans.length)}
                      aria-label="Next floor plan"
                      className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : null}
              </div>
              <a
                href={`https://wa.me/${promoter.whatsappDigits}?text=${encodeURIComponent(
                  `Hi SWK Properties, I'd like availability and full pricing for ${lightboxUnit.title} at ${project.title}.`,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1273C5] hover:bg-[#2A92CE] text-white text-xs font-semibold px-3.5 py-2"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Request Unit Availability</span>
              </a>
            </div>
          </div>
        ) : null}
      </ShowcaseDialog>
    </section>
  )
}
