import { ArrowDown, Building2, Download, MessageCircle, Share2, ShieldCheck, Sparkles } from 'lucide-react'
import { BRAND } from '@/lib/brand'
import type { PromoShowcasePayload } from '@shared/offplan-showcase'

interface ShowcaseNavAndHeroProps {
  data: PromoShowcasePayload
  onOpenShare: () => void
  onJumpTo: (id: string) => void
  whatsappHref: string
}

export function ShowcaseNav({ data, onOpenShare, onJumpTo }: Omit<ShowcaseNavAndHeroProps, 'whatsappHref'>) {
  const navItems = [
    { id: 'units', label: 'Units' },
    { id: 'amenities', label: 'Amenities' },
    { id: 'films', label: 'Films' },
    { id: 'payment', label: 'Plan' },
    { id: 'downloads', label: 'Kit' },
    { id: 'location', label: 'Map' },
  ]

  return (
    <header className="swk-sc-nav-wrap">
      <nav className="swk-sc-nav" aria-label="Project sections">
        <a
          href="#top"
          onClick={e => {
            e.preventDefault()
            const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
            window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
          }}
          className="shrink-0 flex items-center pr-2 border-r border-white/15"
          aria-label="SWK Properties"
        >
          <img
            src={BRAND.logoWhite}
            alt="SWK Properties"
            className="h-6 w-auto object-contain"
            width={92}
            height={24}
          />
        </a>
        <div className="swk-sc-nav-pills">
          {navItems.map(item => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={e => {
                e.preventDefault()
                onJumpTo(item.id)
              }}
              className="swk-sc-nav-pill"
            >
              {item.label}
            </a>
          ))}
        </div>
        <button
          type="button"
          onClick={onOpenShare}
          title={`Share ${data.project.title} WhatsApp Broadcast`}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#1273C5] hover:bg-[#2A92CE] text-white text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Share</span>
        </button>
      </nav>
    </header>
  )
}

export function ShowcaseHero({ data, onJumpTo, whatsappHref }: ShowcaseNavAndHeroProps) {
  const { project, showcase, dldProof } = data
  const heroImg = project.photos[0]?.url || showcase.films.posterUrl

  return (
    <section id="top" className="swk-sc-card">
      {/* Full-bleed architectural hero image (LCP optimized with fetchPriority="high") */}
      <div className="relative aspect-[4/3] bg-[#0E1925] overflow-hidden">
        <img
          src={heroImg}
          alt={`${project.title} — ${project.community}`}
          fetchPriority="high"
          decoding="async"
          className="w-full h-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(14,25,37,0.58) 0%, rgba(14,25,37,0.12) 40%, rgba(14,25,37,0.92) 100%)',
          }}
        />

        {/* Top status pill + RERA trust pill */}
        <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#0E1925]/82 backdrop-blur-md border border-[#B5A180]/35 px-3 py-1 text-[10.5px] font-semibold tracking-wider uppercase text-white max-w-[72%] truncate">
            <span className="swk-sc-pulse" />
            <span className="truncate">{showcase.statusBadge}</span>
          </span>
          <span className="swk-sc-mono shrink-0 rounded-full bg-[#0E1925]/82 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[10px] font-medium text-[#B5A180]">
            ORN {data.promoter.reraOrn}
          </span>
        </div>

        {/* Bottom render badges & title lockup */}
        <div className="absolute bottom-3.5 left-4 right-4">
          <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
            <span className="rounded-full bg-[#0E1925]/76 backdrop-blur-md border border-white/25 px-2.5 py-0.5 text-[10.5px] font-medium text-white">
              {project.developer}
            </span>
            <span className="rounded-full bg-[#0E1925]/76 backdrop-blur-md border border-[#60C6F4]/35 px-2.5 py-0.5 text-[10.5px] font-medium text-[#88D8FA]">
              {project.community}
            </span>
            {showcase.dldProjectNo ? (
              <span className="swk-sc-mono rounded-full bg-[#0E1925]/78 backdrop-blur-md border border-[#B5A180]/55 px-2.5 py-0.5 text-[10px] font-semibold text-[#F6F4EF]">
                DLD #{showcase.dldProjectNo}
              </span>
            ) : null}
          </div>
          <h1 className="swk-sc-serif text-[32px] sm:text-[36px] leading-[1.04] font-semibold text-white">
            {project.title}
          </h1>
          <p className="text-[13px] text-white/84 mt-1.5 leading-snug line-clamp-2">{showcase.tagline}</p>
        </div>
      </div>

      {/* KPI Strip + Highlights + Primary CTAs */}
      <div className="swk-sc-pad space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {showcase.kpis.slice(0, 3).map((kpi, i) => (
            <div
              key={i}
              className="rounded-2xl bg-[#F6F4EF] border border-[#0C2645]/8 px-2.5 py-3 text-center"
            >
              <div className="swk-sc-mono text-[14px] sm:text-[15px] font-bold text-[#0C2645] leading-tight">
                {kpi.value}
              </div>
              <div className="text-[10.5px] font-semibold text-[#1273C5] mt-1 leading-tight">{kpi.label}</div>
              {kpi.sub ? (
                <div className="text-[9.5px] text-[#5A6B7C] mt-0.5 truncate">{kpi.sub}</div>
              ) : null}
            </div>
          ))}
        </div>

        {/* Construction & config pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5A6B7C]">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#0C2645]/5 px-2.5 py-1 font-medium text-[#0C2645]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1273C5]" />
            0% Buyer Commission
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#0C2645]/5 px-2.5 py-1 font-medium text-[#0C2645]">
            <Building2 className="w-3.5 h-3.5 text-[#1273C5]" />
            {project.tenure}
          </span>
          {showcase.configuration ? (
            <span className="rounded-full bg-[#0C2645]/5 px-2.5 py-1 font-medium text-[#0C2645]">
              {showcase.configuration}
            </span>
          ) : null}
          {showcase.constructionPct != null ? (
            <span className="swk-sc-mono rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 font-semibold">
              {showcase.constructionPct}% Built (DLD)
            </span>
          ) : null}
        </div>

        <p className="text-[13.5px] leading-relaxed text-[#334155]">{project.description}</p>

        {/* Primary Dual CTA Row */}
        <div className="grid grid-cols-2 gap-2.5 pt-0.5">
          <button
            type="button"
            onClick={() => onJumpTo('units')}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0E1925] hover:bg-[#0C2645] text-white text-[13px] font-semibold px-4 py-3 transition-colors cursor-pointer"
          >
            <ArrowDown className="w-4 h-4 text-[#60C6F4]" />
            <span>Explore Units</span>
          </button>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1273C5] hover:bg-[#2A92CE] text-white text-[13px] font-semibold px-4 py-3 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>WhatsApp Desk</span>
          </a>
        </div>

        {/* Quick Executive Kit shortcut bar */}
        <button
          type="button"
          onClick={() => onJumpTo('downloads')}
          className="w-full flex items-center justify-between rounded-2xl bg-[#0E1925]/[0.035] hover:bg-[#1273C5]/10 border border-[#0C2645]/10 px-3.5 py-2.5 text-left transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 text-xs font-semibold text-[#0C2645]">
            <Download className="w-4 h-4 text-[#1273C5]" />
            Download SWK Brochure PDF, Payment Plan &amp; Editable PPTX
          </span>
          <Sparkles className="w-3.5 h-3.5 text-[#B5A180] shrink-0" />
        </button>

        {/* Optional DLD / Investment Proof Strip */}
        {dldProof.length > 0 ? (
          <div className="pt-2 border-t border-[#0C2645]/10">
            <div className="swk-sc-eyebrow mb-2.5">VERIFIED MARKET &amp; LAUNCH PROOF</div>
            <div className="grid grid-cols-2 gap-2">
              {dldProof.slice(0, 4).map((p, i) => (
                <div
                  key={i}
                  className="rounded-2xl bg-gradient-to-br from-[#0E1925] to-[#162436] text-white p-3 border border-[#B5A180]/25"
                >
                  <div className="swk-sc-mono text-base font-bold text-[#60C6F4] leading-tight">{p.metric}</div>
                  <div className="text-[11.5px] font-semibold text-white mt-1 leading-snug">{p.label}</div>
                  <div className="text-[10px] text-white/65 mt-0.5 leading-snug">{p.sub}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}
