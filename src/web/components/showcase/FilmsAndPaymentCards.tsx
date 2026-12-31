import { useEffect, useState } from 'react'
import { Award, Calculator, Download, FileSpreadsheet, FileText, Film, Pause, Play, Presentation, Smartphone, Volume2, VolumeX } from 'lucide-react'
import type { PromoShowcasePayload } from '@shared/offplan-showcase'

function fmtAed(n: number): string {
  return `AED ${Math.round(n).toLocaleString('en-US')}`
}

export function FilmsCard({ data }: { data: PromoShowcasePayload }) {
  const { films } = data.showcase
  const hasLaunch = Boolean(films.launchUrl)
  const hasReel = Boolean(films.reelUrl)
  const [mode, setMode] = useState<'launch' | 'reel'>(hasLaunch ? 'launch' : 'reel')
  const [muted, setMuted] = useState(false)
  const [slideIdx, setSlideIdx] = useState(0)
  const [paused, setPaused] = useState(false)

  // Reduced-motion aware Story Reel fallback for projects without MP4 video yet
  useEffect(() => {
    if (hasLaunch || hasReel || paused || films.slides.length <= 1) return
    const mq = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
    if (mq?.matches) return
    const t = window.setInterval(() => setSlideIdx(i => (i + 1) % films.slides.length), 4500)
    return () => window.clearInterval(t)
  }, [hasLaunch, hasReel, paused, films.slides.length])

  const activeUrl = mode === 'reel' && hasReel ? films.reelUrl! : films.launchUrl
  const activeSlide = films.slides[slideIdx] || { url: films.posterUrl, caption: data.project.title }

  return (
    <section id="films" className="swk-sc-card-dark">
      <div className="swk-sc-pad space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="swk-sc-eyebrow">
              <Film className="w-3.5 h-3.5" />
              {films.narrated ? 'STUDIO NARRATED LAUNCH FILM' : hasLaunch ? 'OFFICIAL PROJECT FILM' : 'ARCHITECTURAL STORY REEL'}
            </div>
            <h2 className="swk-sc-serif text-[27px] font-semibold text-white leading-tight mt-0.5">
              Watch {data.showcase.shortName}
            </h2>
          </div>
          {hasLaunch && hasReel ? (
            <div className="inline-flex rounded-full bg-white/10 p-0.5 border border-white/15 shrink-0">
              <button
                type="button"
                onClick={() => setMode('launch')}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  mode === 'launch' ? 'bg-[#1273C5] text-white' : 'text-white/75'
                }`}
              >
                <Film className="w-3 h-3" /> 16:9
              </button>
              <button
                type="button"
                onClick={() => setMode('reel')}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  mode === 'reel' ? 'bg-[#1273C5] text-white' : 'text-white/75'
                }`}
              >
                <Smartphone className="w-3 h-3" /> 9:16
              </button>
            </div>
          ) : null}
        </div>

        {activeUrl ? (
          <div className={`relative rounded-2xl overflow-hidden bg-black border border-[#B5A180]/30 ${mode === 'reel' && hasReel ? 'max-w-[300px] mx-auto aspect-[9/16]' : 'aspect-video'}`}>
            <video
              key={activeUrl}
              src={activeUrl}
              poster={mode === 'reel' && films.reelPosterUrl ? films.reelPosterUrl : films.posterUrl}
              controls
              playsInline
              muted={muted}
              onVolumeChange={e => setMuted(e.currentTarget.muted)}
              preload="metadata"
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={() => setMuted(m => !m)}
              aria-label={muted ? 'Unmute film' : 'Mute film'}
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#0E1925]/80 text-white border border-white/20 flex items-center justify-center hover:bg-[#1273C5] cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        ) : (
          <div className="relative aspect-video rounded-2xl overflow-hidden bg-[#0A131E] border border-[#B5A180]/30">
            <img
              src={activeSlide.url}
              alt={activeSlide.caption}
              loading="lazy"
              className={`w-full h-full object-cover swk-sc-kenburns ${paused ? 'is-paused' : ''}`}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E1925]/90 via-transparent to-[#0E1925]/35" />
            <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2">
              <div className="min-w-0">
                <span className="swk-sc-mono text-[10px] text-[#60C6F4] uppercase tracking-wider">SWK STORY REEL</span>
                <p className="text-sm font-medium text-white truncate">{activeSlide.caption}</p>
              </div>
              <button
                type="button"
                onClick={() => setPaused(p => !p)}
                aria-label={paused ? 'Play story reel' : 'Pause story reel'}
                className="shrink-0 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between text-[11px] text-white/70">
          <span>
            {films.narrated
              ? 'British Executive Narration · SWK Properties Brand Edition'
              : 'Presented by SWK Properties LLC · RERA ORN 51517'}
          </span>
          {activeUrl ? (
            <a
              href={activeUrl}
              download
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#60C6F4] hover:text-white font-semibold"
            >
              <Download className="w-3.5 h-3.5" /> Save MP4
            </a>
          ) : null}
        </div>
      </div>
    </section>
  )
}

interface PaymentCalculatorProps {
  data: PromoShowcasePayload
  selectedPriceAed: number
  onChangePriceAed: (price: number) => void
  selectedUnitId: string
  onSelectUnitId: (id: string) => void
}

export function PaymentCalculatorCard({
  data,
  selectedPriceAed,
  onChangePriceAed,
  selectedUnitId,
  onSelectUnitId,
}: PaymentCalculatorProps) {
  const { paymentSchedule, unitCatalog, goldenVisaBundle } = data.showcase
  const [goldenVisaMode, setGoldenVisaMode] = useState(false)

  const pricedUnits = unitCatalog.filter(u => u.priceAed && u.priceAed > 0)
  const effectivePrice =
    goldenVisaMode && goldenVisaBundle?.enabled
      ? goldenVisaBundle.totalPriceAed
      : selectedPriceAed || data.project.fromPrice || 1_000_000

  const minSlider = Math.max(250_000, Math.round((data.project.fromPrice || 500_000) * 0.85))
  const maxSlider = Math.max(minSlider + 1_000_000, Math.round(Math.max(...pricedUnits.map(u => u.priceAed!), effectivePrice) * 1.4))

  const barColors: Record<string, string> = {
    book: '#B5A180',
    mid: '#1273C5',
    hand: '#60C6F4',
    after: '#34D399',
  }

  const dldFee = Math.round((effectivePrice * (paymentSchedule.dldFeePct || 4)) / 100)

  return (
    <section id="payment" className="swk-sc-card-dark">
      <div className="swk-sc-pad space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="swk-sc-eyebrow">
              <Calculator className="w-3.5 h-3.5" />
              INTERACTIVE PAYMENT CALCULATOR
            </div>
            <h2 className="swk-sc-serif text-[27px] font-semibold text-white leading-tight mt-0.5">
              {paymentSchedule.label} Payment Plan
            </h2>
          </div>
          <span className="swk-sc-mono shrink-0 rounded-full bg-white/10 border border-[#B5A180]/35 px-2.5 py-1 text-[11px] font-semibold text-[#B5A180]">
            {data.project.handover}
          </span>
        </div>

        <p className="text-xs text-white/75 leading-relaxed">{paymentSchedule.headline}</p>

        {/* Visual Milestone Split Bar */}
        <div className="flex h-7 rounded-xl overflow-hidden border border-white/15">
          {paymentSchedule.milestones.map((m, i) => (
            <div
              key={i}
              style={{ width: `${m.pct}%`, backgroundColor: barColors[m.phase] || '#1273C5' }}
              className="flex items-center justify-center swk-sc-mono text-[10.5px] font-bold text-[#0E1925]"
              title={`${m.pct}% — ${m.label}`}
            >
              {m.pct >= 8 ? `${m.pct}%` : ''}
            </div>
          ))}
        </div>

        {/* Reusable Optional Golden Visa Bundle Toggle (Arts District AED 2.15M / KYOMI AED 2.16M) */}
        {goldenVisaBundle?.enabled ? (
          <div className="rounded-2xl bg-[#B5A180]/14 border border-[#B5A180]/45 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Award className="w-4 h-4 text-[#B5A180] shrink-0" />
                <span className="text-xs font-semibold text-white truncate">{goldenVisaBundle.title}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={goldenVisaMode}
                onClick={() => setGoldenVisaMode(v => !v)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  goldenVisaMode ? 'bg-[#B5A180] text-[#0E1925]' : 'bg-white/15 text-white'
                }`}
              >
                {goldenVisaMode ? 'Bundle Active' : 'Enable Bundle'}
              </button>
            </div>
            <p className="text-[11px] text-white/80 leading-snug">{goldenVisaBundle.subtitle}</p>
            {goldenVisaMode ? (
              <div className="text-[11px] text-[#60C6F4] pt-1 border-t border-white/10 space-y-0.5">
                {goldenVisaBundle.items.map((it, idx) => (
                  <div key={idx}>• {it}</div>
                ))}
                <div className="text-white/75 pt-1">{goldenVisaBundle.note}</div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Estimate For Unit Dropdown + Price Slider */}
        <div className="rounded-2xl bg-white/[0.06] border border-white/12 p-3.5 space-y-3">
          {pricedUnits.length > 0 && !goldenVisaMode ? (
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#B5A180] uppercase tracking-wider">Estimate For Unit</span>
              <select
                value={selectedUnitId}
                onChange={e => {
                  const id = e.target.value
                  onSelectUnitId(id)
                  const match = pricedUnits.find(u => u.id === id)
                  if (match?.priceAed) onChangePriceAed(match.priceAed)
                }}
                className="w-full rounded-xl bg-[#0E1925] border border-white/20 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#60C6F4]"
              >
                {pricedUnits.map(u => (
                  <option key={u.id} value={u.id}>
                    {u.title} — {fmtAed(u.priceAed!)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <div className="flex items-baseline justify-between">
            <span className="text-xs text-white/75">Purchase Price</span>
            <span className="swk-sc-mono text-lg font-bold text-[#60C6F4]">{fmtAed(effectivePrice)}</span>
          </div>
          {!goldenVisaMode ? (
            <input
              type="range"
              aria-label="Custom unit purchase price in AED"
              className="swk-sc-range"
              min={minSlider}
              max={maxSlider}
              step={10_000}
              value={Math.min(maxSlider, Math.max(minSlider, effectivePrice))}
              onChange={e => onChangePriceAed(Number(e.target.value))}
            />
          ) : null}
        </div>

        {/* Animated Milestone Breakdown Table */}
        <div className="rounded-2xl overflow-hidden border border-white/12 divide-y divide-white/10">
          {paymentSchedule.milestones.map((m, idx) => (
            <div key={idx} className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white/[0.03]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="swk-sc-mono text-xs font-bold px-1.5 py-0.5 rounded bg-white/10"
                    style={{ color: barColors[m.phase] || '#60C6F4' }}
                  >
                    {m.pct}%
                  </span>
                  <span className="text-xs font-medium text-white truncate">{m.label}</span>
                </div>
                {m.timing ? <div className="text-[10.5px] text-white/55 mt-0.5">{m.timing}</div> : null}
              </div>
              <div className="swk-sc-mono text-xs font-bold text-white shrink-0">
                {fmtAed((effectivePrice * m.pct) / 100)}
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white/[0.06]">
            <div>
              <span className="text-xs font-medium text-[#B5A180]">
                + {paymentSchedule.dldFeePct || 4}%{' '}
                {/abu\s*dhabi/i.test(data.project.emirate)
                  ? 'ADM Registration'
                  : /dubai/i.test(data.project.emirate)
                    ? 'DLD Registration'
                    : `${data.project.emirate} Land Dept Fee`}
              </span>
              <span className="block text-[10px] text-white/55">
                {/abu\s*dhabi/i.test(data.project.emirate)
                  ? 'Paid to Abu Dhabi Municipality (ADM)'
                  : /dubai/i.test(data.project.emirate)
                    ? 'Paid to Dubai Land Department'
                    : `Paid to ${data.project.emirate} Land Department`}
              </span>
            </div>
            <span className="swk-sc-mono text-xs font-bold text-[#B5A180]">{fmtAed(dldFee)}</span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-3 bg-[#1273C5]/22">
            <span className="text-xs font-bold text-white">
              Total Purchase + {/abu\s*dhabi/i.test(data.project.emirate) ? 'ADM' : /dubai/i.test(data.project.emirate) ? 'DLD' : 'Reg. Fee'}
            </span>
            <span className="swk-sc-mono text-sm font-bold text-[#60C6F4]">{fmtAed(effectivePrice + dldFee)}</span>
          </div>
        </div>

        {paymentSchedule.adminFeeNote ? (
          <p className="text-[10.5px] text-white/55 leading-relaxed">{paymentSchedule.adminFeeNote}</p>
        ) : null}
      </div>
    </section>
  )
}

export function DownloadsVaultCard({ data }: { data: PromoShowcasePayload }) {
  const { downloads } = data.showcase
  const regShort = /abu\s*dhabi/i.test(data.project.emirate) ? '2% ADM' : /dubai/i.test(data.project.emirate) ? '4% DLD' : 'Registration'
  const items = [
    {
      label: 'SWK Executive Brochure',
      sub: 'Official Branded PDF · Layouts & Amenities',
      href: downloads.brochurePdf,
      badge: 'PDF',
      icon: FileText,
    },
    {
      label: 'Payment Plan Schedule',
      sub: `Milestone Breakdown & ${regShort} Summary`,
      href: downloads.paymentPlanPdf,
      badge: 'PDF',
      icon: FileSpreadsheet,
    },
    {
      label: 'Client Pitch Presentation',
      sub: 'Editable 16:9 Executive PowerPoint Deck',
      href: downloads.presentationPptx,
      badge: 'PPTX',
      icon: Presentation,
    },
    ...(downloads.launchFilm
      ? [
          {
            label: 'Launch Cinema Film (16:9)',
            sub: data.showcase.films.narrated ? 'British Voiceover + Architectural Motion' : 'HD Project Launch Film',
            href: downloads.launchFilm,
            badge: 'MP4',
            icon: Film,
          },
        ]
      : []),
    ...(downloads.verticalReel
      ? [
          {
            label: 'WhatsApp & Social Reel (9:16)',
            sub: 'Mobile-Ready Vertical Narrated Reel',
            href: downloads.verticalReel,
            badge: 'REEL',
            icon: Smartphone,
          },
        ]
      : []),
  ]

  return (
    <section id="downloads" className="swk-sc-card">
      <div className="swk-sc-pad space-y-3.5">
        <div>
          <div className="swk-sc-eyebrow">
            <Download className="w-3.5 h-3.5" />
            EXECUTIVE DOWNLOADS VAULT
          </div>
          <h2 className="swk-sc-serif text-[27px] font-semibold text-[#0C2645] leading-tight mt-0.5">
            Brochure, PPT &amp; Payment Kit
          </h2>
          <p className="text-xs text-[#5A6B7C] mt-1">
            Client-ready SWK Properties collateral — zero third-party links, instant download.
          </p>
        </div>

        <div className="space-y-2.5">
          {items.map(item => {
            const Icon = item.icon
            return (
              <a
                key={item.label}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#0C2645]/10 bg-[#F6F4EF]/70 hover:bg-[#1273C5]/10 hover:border-[#1273C5]/40 px-3.5 py-3 transition-colors group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#0E1925] text-[#60C6F4] flex items-center justify-center shrink-0 group-hover:bg-[#1273C5] group-hover:text-white transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#0C2645] truncate">{item.label}</div>
                    <div className="text-[11px] text-[#5A6B7C] truncate">{item.sub}</div>
                  </div>
                </div>
                <span className="swk-sc-mono shrink-0 inline-flex items-center gap-1 rounded-full bg-white border border-[#0C2645]/12 px-2.5 py-1 text-[10.5px] font-bold text-[#0C2645]">
                  {item.badge}
                  <Download className="w-3 h-3 text-[#1273C5]" />
                </span>
              </a>
            )
          })}
        </div>
      </div>
    </section>
  )
}
