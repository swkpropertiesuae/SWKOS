/**
 * Unified Mobile-First SWK Properties 2026–2027 Off-Plan Deal Room (`/p/:slug`)
 *
 * Serves every off-plan project in SWK OS (KYOMI by ANAX, The Arts District by Binghatti,
 * V-Suites, The Hudson, all 10 Zoya buildings, Zeta by Acube, The Archive by Imtiaz,
 * Reef 995–1000, Tiger 12 towers, Wasl freehold launches, all 202+ UAE catalog projects,
 * and every newly created staff off-plan project `/p/os-<id>`).
 */
import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertCircle, Building2, MessageCircle } from 'lucide-react'
import { BRAND } from '@/lib/brand'
import { get } from '@/lib/api'
import type { PromoShowcasePayload, ShowcaseUnit } from '@shared/offplan-showcase'
import '@/components/showcase/showcase.css'
import { ShowcaseHero, ShowcaseNav } from '@/components/showcase/ShowcaseNavAndHero'
import { UnitFinderCard } from '@/components/showcase/UnitFinderCard'
import { AmenitiesCard, GalleryAndTourCards } from '@/components/showcase/AmenitiesAndGalleryCards'
import { DownloadsVaultCard, FilmsCard, PaymentCalculatorCard } from '@/components/showcase/FilmsAndPaymentCards'
import {
  AdvisoryFooterCard,
  EoiCard,
  FloatingDock,
  LocationCard,
  ShareBroadcastModal,
} from '@/components/showcase/LocationEoiFooterCards'

export function PromoterShowcasePage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const [searchParams] = useSearchParams()
  const byParam = searchParams.get('by')
  const refParam = searchParams.get('ref')

  const apiUrl = useMemo(() => {
    const qs = new URLSearchParams()
    if (byParam) qs.set('by', byParam)
    if (refParam) qs.set('ref', refParam)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return `/api/public/promo/${encodeURIComponent(slug)}${suffix}`
  }, [slug, byParam, refParam])

  const { data, isLoading, error } = useQuery<PromoShowcasePayload>({
    queryKey: ['public-promo-showcase', slug, byParam || '', refParam || ''],
    queryFn: () => get<PromoShowcasePayload>(apiUrl),
    enabled: Boolean(slug),
    retry: 1,
  })

  const [favorites, setFavorites] = useState<string[]>([])
  const [selectedUnitId, setSelectedUnitId] = useState<string>('')
  const [selectedPriceAed, setSelectedPriceAed] = useState<number>(0)
  const [selectedUnitLabel, setSelectedUnitLabel] = useState<string>('')
  const [shareOpen, setShareOpen] = useState(false)

  // Reset selection & favorites when navigating between projects
  useEffect(() => {
    setFavorites([])
    setSelectedUnitLabel('')
    setSelectedUnitId('')
    setSelectedPriceAed(0)
  }, [slug])

  // Initialize calculator defaults when payload arrives
  useEffect(() => {
    if (!data) return
    document.title = `${data.project.title} — SWK Properties Dubai`
    const firstPriced = data.showcase.unitCatalog.find(u => u.priceAed && u.priceAed > 0)
    if (firstPriced?.priceAed) {
      setSelectedUnitId(firstPriced.id)
      setSelectedPriceAed(firstPriced.priceAed)
    } else if (data.project.fromPrice) {
      setSelectedPriceAed(data.project.fromPrice)
    }
  }, [data])

  const jumpTo = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }

  const toggleFavorite = (item: string) => {
    setFavorites(prev => (prev.includes(item) ? prev.filter(x => x !== item) : [...prev, item]))
  }

  const handleSelectUnitForCalc = (u: ShowcaseUnit) => {
    setSelectedUnitId(u.id)
    if (u.priceAed) setSelectedPriceAed(u.priceAed)
    setSelectedUnitLabel(u.title)
    jumpTo('payment')
  }

  const handleEnquireUnit = (unitTitle: string) => {
    setSelectedUnitLabel(unitTitle)
    jumpTo('enquire')
  }

  if (isLoading) {
    return (
      <div className="min-h-dvh bg-[#0E1925] text-white flex flex-col items-center justify-center p-6 text-center gap-5">
        <img src={BRAND.logoWhite} alt="SWK Properties" className="h-11 w-auto object-contain" />
        <div className="w-40 h-0.5 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full w-1/2 bg-gradient-to-r from-[#1273C5] to-[#B5A180] motion-safe:animate-pulse" />
        </div>
        <p className="swk-sc-mono text-[11px] uppercase tracking-[0.2em] text-[#B5A180]">
          Preparing Private Client Deal Room…
        </p>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="min-h-dvh bg-[#F6F4EF] text-[#0E1925] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#0C2645]/10 p-7 text-center space-y-4 shadow-lg">
          <img src={BRAND.logoLight} alt="SWK Properties" className="h-9 w-auto mx-auto" />
          <div className="w-12 h-12 rounded-2xl bg-[#0E1925]/5 text-[#1273C5] flex items-center justify-center mx-auto">
            {error ? <AlertCircle className="w-6 h-6" /> : <Building2 className="w-6 h-6" />}
          </div>
          <h1 className="swk-sc-serif text-3xl font-semibold text-[#0C2645]">Showcase Unavailable</h1>
          <p className="text-sm text-[#5A6B7C]">
            This off-plan project link may have been archived or moved. Speak directly with SWK Properties for live Dubai &amp; UAE launches.
          </p>
          <a
            href="https://wa.me/971551554680?text=Hi%20SWK%20Properties%2C%20please%20share%20live%20off-plan%20launches."
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1273C5] hover:bg-[#2A92CE] text-white text-sm font-semibold px-5 py-3"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Message SWK Properties</span>
          </a>
        </div>
      </div>
    )
  }

  const whatsappDirectHref = `https://wa.me/${data.promoter.whatsappDigits}?text=${encodeURIComponent(
    `Hi SWK Properties, I'd like live availability, floor plans & payment details for ${data.project.title} (${data.project.community}).`,
  )}`

  return (
    <div className="swk-sc-root">
      <ShowcaseNav data={data} onOpenShare={() => setShareOpen(true)} onJumpTo={jumpTo} />

      <main className="swk-sc-shell">
        <ShowcaseHero
          data={data}
          onOpenShare={() => setShareOpen(true)}
          onJumpTo={jumpTo}
          whatsappHref={whatsappDirectHref}
        />

        <UnitFinderCard
          data={data}
          onSelectUnitForCalc={handleSelectUnitForCalc}
          onEnquireUnit={handleEnquireUnit}
        />

        <AmenitiesCard data={data} favorites={favorites} onToggleFavorite={toggleFavorite} />

        <GalleryAndTourCards data={data} />

        <FilmsCard data={data} />

        <PaymentCalculatorCard
          data={data}
          selectedPriceAed={selectedPriceAed}
          onChangePriceAed={setSelectedPriceAed}
          selectedUnitId={selectedUnitId}
          onSelectUnitId={setSelectedUnitId}
        />

        <DownloadsVaultCard data={data} />

        <LocationCard data={data} />

        <EoiCard
          data={data}
          refToken={refParam}
          favorites={favorites}
          selectedUnitLabel={selectedUnitLabel}
          onChangeUnitLabel={setSelectedUnitLabel}
        />

        <AdvisoryFooterCard data={data} />
      </main>

      <FloatingDock
        whatsappHref={whatsappDirectHref}
        phone={data.promoter.phone}
        onOpenShare={() => setShareOpen(true)}
        onJumpEnquire={() => jumpTo('enquire')}
      />

      <ShareBroadcastModal open={shareOpen} onClose={() => setShareOpen(false)} data={data} />
    </div>
  )
}

export default PromoterShowcasePage
