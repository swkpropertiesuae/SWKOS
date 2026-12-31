import { useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Compass, Heart, Images, Maximize2, MessageCircle, Search, Sparkles } from 'lucide-react'
import type { PromoShowcasePayload } from '@shared/offplan-showcase'
import { safeExternalUrl } from '@/lib/format'
import { ShowcaseDialog } from './ShowcaseDialog'

interface AmenitiesAndGalleryProps {
  data: PromoShowcasePayload
  favorites: string[]
  onToggleFavorite: (item: string) => void
}

export function AmenitiesCard({ data, favorites, onToggleFavorite }: AmenitiesAndGalleryProps) {
  const groups = data.showcase.amenityGroups
  const [activeKey, setActiveKey] = useState<string>(groups[0]?.key || 'all')
  const [query, setQuery] = useState('')

  const activeGroup = groups.find(g => g.key === activeKey) || groups[0]
  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q) {
      return [...new Set(groups.flatMap(g => g.items))].filter(item => item.toLowerCase().includes(q))
    }
    return activeGroup?.items || []
  }, [groups, activeGroup, query])

  if (!groups.length) return null

  const favWhatsAppUrl = `https://wa.me/${data.promoter.whatsappDigits}?text=${encodeURIComponent(
    `Hi SWK Properties, I'm interested in ${data.project.title} — especially these amenities I shortlisted: ${favorites.join(', ')}. Please share live availability and floor plans.`,
  )}`

  return (
    <section id="amenities" className="swk-sc-card">
      <div className="swk-sc-pad space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="swk-sc-eyebrow">
              <Sparkles className="w-3.5 h-3.5" />
              LIFESTYLE &amp; AMENITIES
            </div>
            <h2 className="swk-sc-serif text-[27px] font-semibold text-[#0C2645] leading-tight mt-1">
              Curated Everyday Living
            </h2>
          </div>
          {favorites.length > 0 ? (
            <span className="swk-sc-mono shrink-0 inline-flex items-center gap-1 rounded-full bg-[#1273C5]/12 text-[#1273C5] px-2.5 py-1 text-[11px] font-semibold">
              <Heart className="w-3 h-3 fill-current" />
              {favorites.length} saved
            </span>
          ) : null}
        </div>

        {/* Category tabs */}
        {groups.length > 1 ? (
          <div className="swk-sc-scroll-x pb-0.5">
            {groups.map(g => (
              <button
                key={g.key}
                type="button"
                onClick={() => {
                  setActiveKey(g.key)
                  setQuery('')
                }}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  activeKey === g.key && !query
                    ? 'bg-[#0E1925] text-white'
                    : 'bg-[#F6F4EF] text-[#0C2645] hover:bg-[#0C2645]/10'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        ) : null}

        {/* Inline search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8997A4] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search amenities (e.g. pool, gym, cinema)..."
            aria-label="Search amenities"
            className="w-full rounded-2xl bg-[#F6F4EF] border border-[#0C2645]/10 pl-9 pr-3.5 py-2 text-xs text-[#0C2645] placeholder:text-[#8997A4] focus:outline-none focus:border-[#1273C5]"
          />
        </div>

        {/* Category hero thumbnail */}
        {activeGroup?.image && !query ? (
          <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-[#0E1925]">
            <img
              src={activeGroup.image}
              alt={`${data.project.title} — ${activeGroup.label}`}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E1925]/75 via-transparent to-transparent" />
            <span className="absolute bottom-2.5 left-3.5 text-xs font-semibold text-white">
              {activeGroup.label} · Tap items below to shortlist
            </span>
          </div>
        ) : null}

        {/* Interactive save-to-shortlist amenity pills */}
        <div className="flex flex-wrap gap-2">
          {visibleItems.map(item => {
            const saved = favorites.includes(item)
            return (
              <button
                key={item}
                type="button"
                aria-pressed={saved}
                onClick={() => onToggleFavorite(item)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                  saved
                    ? 'bg-[#0E1925] text-white border-[#B5A180]'
                    : 'bg-[#F6F4EF] text-[#0C2645] border-[#0C2645]/10 hover:border-[#1273C5]/50'
                }`}
              >
                {saved ? <Check className="w-3.5 h-3.5 text-[#60C6F4]" /> : <Heart className="w-3 h-3 text-[#8997A4]" />}
                <span>{item}</span>
              </button>
            )
          })}
        </div>

        {/* Pre-filled WhatsApp action when favorites shortlisted */}
        {favorites.length > 0 ? (
          <a
            href={favWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1273C5] hover:bg-[#2A92CE] text-white text-xs font-semibold px-4 py-2.5 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Ask Advisor About My {favorites.length} Shortlisted Features</span>
          </a>
        ) : null}
      </div>
    </section>
  )
}

export function GalleryAndTourCards({ data }: { data: PromoShowcasePayload }) {
  const photos = data.project.photos
  const [idx, setIdx] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const safeTour = safeExternalUrl(data.project.tourUrl)

  const current = photos[idx] || photos[0]

  return (
    <>
      {photos.length > 0 && current ? (
        <section id="gallery" className="swk-sc-card">
          <div className="swk-sc-pad space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="swk-sc-eyebrow">
                  <Images className="w-3.5 h-3.5" />
                  ARCHITECTURAL GALLERY
                </div>
                <h2 className="swk-sc-serif text-[26px] font-semibold text-[#0C2645] leading-tight mt-0.5">
                  Visual Perspective
                </h2>
              </div>
              <span className="swk-sc-mono rounded-full bg-[#0E1925] text-[#B5A180] px-2.5 py-1 text-[11px] font-semibold">
                {String(idx + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}
              </span>
            </div>

            <div className="relative aspect-[16/10] rounded-2xl overflow-hidden bg-[#0E1925] group">
              <img
                src={current.url}
                alt={current.title}
                loading="lazy"
                decoding="async"
                onClick={() => setLightboxOpen(true)}
                className="w-full h-full object-cover cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label="Open full-screen photo gallery"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-[#0E1925]/78 backdrop-blur-md text-white flex items-center justify-center hover:bg-[#1273C5] transition-colors cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              {photos.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={() => setIdx(i => (i - 1 + photos.length) % photos.length)}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#0E1925]/75 text-white flex items-center justify-center hover:bg-[#0E1925] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() => setIdx(i => (i + 1) % photos.length)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#0E1925]/75 text-white flex items-center justify-center hover:bg-[#0E1925] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              ) : null}
              <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-[#0E1925]/85 to-transparent px-3.5 py-2.5">
                <p className="text-xs font-medium text-white truncate">{current.title}</p>
              </div>
            </div>

            {photos.length > 1 ? (
              <div className="swk-sc-scroll-x pt-0.5">
                {photos.map((ph, i) => (
                  <button
                    key={ph.url + i}
                    type="button"
                    onClick={() => setIdx(i)}
                    aria-label={`View photo ${i + 1}`}
                    className={`shrink-0 w-16 h-12 rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                      i === idx ? 'border-[#1273C5] opacity-100' : 'border-transparent opacity-60 hover:opacity-90'
                    }`}
                  >
                    <img src={ph.url} alt="" loading="lazy" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <ShowcaseDialog
            open={lightboxOpen}
            onClose={() => setLightboxOpen(false)}
            title={current.title}
            subtitle={`${String(idx + 1).padStart(2, '0')} of ${String(photos.length).padStart(2, '0')} · ${data.project.title}`}
          >
            <div className="p-4 space-y-3">
              <img src={current.url} alt={current.title} className="w-full h-auto rounded-2xl max-h-[65dvh] object-contain bg-black" />
              {photos.length > 1 ? (
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setIdx(i => (i - 1 + photos.length) % photos.length)}
                    className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold px-3.5 py-2 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" /> Prev
                  </button>
                  <span className="swk-sc-mono text-xs text-[#B5A180]">
                    {idx + 1} / {photos.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIdx(i => (i + 1) % photos.length)}
                    className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold px-3.5 py-2 cursor-pointer"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : null}
            </div>
          </ShowcaseDialog>
        </section>
      ) : null}

      {/* Reusable Optional 3D Virtual Tour / Satellite Masterplan Card */}
      {safeTour ? (
        <section className="swk-sc-card">
          <div className="swk-sc-pad flex items-center justify-between gap-3">
            <div>
              <div className="swk-sc-eyebrow">
                <Compass className="w-3.5 h-3.5" />
                3D VIRTUAL EXPLORATION
              </div>
              <h3 className="swk-sc-serif text-2xl font-semibold text-[#0C2645] mt-0.5">
                Interactive 3D Masterplan &amp; Tour
              </h3>
              <p className="text-xs text-[#5A6B7C] mt-1">
                Inspect surrounding roads, skyline orientation, and district landmarks in 3D.
              </p>
            </div>
            <a
              href={safeTour}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center gap-1.5 rounded-2xl bg-[#0E1925] hover:bg-[#1273C5] text-white text-xs font-semibold px-4 py-2.5 transition-colors"
            >
              <span>Open 3D</span>
            </a>
          </div>
        </section>
      ) : null}
    </>
  )
}
