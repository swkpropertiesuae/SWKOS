import type { FlagshipShowcaseProfile } from './kyomi-by-anax'

interface PartnerCompactSeed {
  slug: string
  aliases?: string[]
  title: string
  shortName: string
  developerCode: string
  developerName: string
  community: string
  communityCode?: string
  emirate?: string
  tagline: string
  heroEmoji: string
  statusBadge: string
  fromPriceAed: number
  handover: string
  handoverDate: string
  paymentPlan: string
  paymentPlanSummary: string
  configuration: string
  totalUnitsLabel: string
  roiPercent: number
  unitMix: string
  furnishing?: string
  description: string
  highlights: string[]
  mediaDir?: string
  photos?: Array<{ url: string; title: string; category: string }>
  floorPlans?: Array<{ url: string; title: string; category: string }>
  units: Array<{
    cat: 'studio' | '1' | '2' | '3+' | 'ph' | 'villa'
    title: string
    subtitle: string
    areaMin: number
    areaMax?: number
    priceAed: number
    cashPriceAed?: number
    features?: string[]
    floorPlanUrl?: string
  }>
  milestones: Array<{ pct: number; label: string; timing: string; phase: 'book' | 'mid' | 'hand' | 'after' }>
  amenities: Array<{ key: string; label: string; items: string[] }>
  destinations: Array<{ name: string; mins: number; note: string }>
  dldProof: Array<{ metric: string; label: string; sub: string }>
  eoiTiers: Array<{ label: string; amount: string }>
  eoiNote: string
  mapCoords: [number, number] | null
  seedInOs?: boolean
  propertyType?: string
}

const FALLBACK_GALLERY = [
  { url: '/media/communities/dubai-hills-estate.webp', title: 'Dubai Master Community Skyline', category: 'Exterior' },
  { url: '/media/illustration/architectural-atrium.webp', title: 'Contemporary Architectural Atrium', category: 'Interior' },
  { url: '/media/illustration/management-lobby.webp', title: 'Signature Reception & Concierge Lobby', category: 'Interior' },
  { url: '/media/communities/dubai-creek-harbour.webp', title: 'Dubai Waterfront & Lifestyle Corridor', category: 'Lifestyle' },
]

function buildProfile(s: PartnerCompactSeed): FlagshipShowcaseProfile {
  const md = s.mediaDir ? `/media/launches/${s.mediaDir}` : null
  const photos = s.photos && s.photos.length ? s.photos : FALLBACK_GALLERY
  const floorPlans = s.floorPlans || []
  return {
    slug: s.slug,
    aliases: s.aliases,
    title: s.title,
    shortName: s.shortName,
    developerCode: s.developerCode,
    developerName: s.developerName,
    community: s.community,
    communityCode: s.communityCode,
    emirate: s.emirate || 'Dubai',
    tagline: s.tagline,
    heroEmoji: s.heroEmoji,
    statusBadge: s.statusBadge,
    promoHeadline: `${s.shortName} · From AED ${s.fromPriceAed.toLocaleString('en-US')} · ${s.paymentPlan} · ${s.handover}`,
    fromPriceAed: s.fromPriceAed,
    handover: s.handover,
    handoverDate: s.handoverDate,
    paymentPlan: s.paymentPlan,
    paymentPlanSummary: s.paymentPlanSummary,
    configuration: s.configuration,
    totalUnitsLabel: s.totalUnitsLabel,
    roiPercent: s.roiPercent,
    unitMix: s.unitMix,
    tenure: 'Freehold',
    furnishing: s.furnishing || 'Contemporary Turnkey Spec',
    description: s.description,
    highlights: s.highlights,
    photos,
    floorPlans,
    ogImage: md ? `${md}/og.jpg` : undefined,
    videoUrl: md ? `${md}/film.mp4` : null,
    reelUrl: md ? `${md}/reel.mp4` : null,
    brochureUrl: md ? `${md}/brochure.pdf` : null,
    paymentPlanPdfUrl: md ? `${md}/payment-plan.pdf` : null,
    pptUrl: md ? `${md}/presentation.pptx` : null,
    dldProof: s.dldProof,
    units: s.units.map((u, idx) => ({
      id: `${s.slug}-u-${idx + 1}`,
      category: u.cat,
      title: u.title,
      subtitle: u.subtitle,
      areaMinSqft: u.areaMin,
      areaMaxSqft: u.areaMax ?? u.areaMin,
      priceAed: u.priceAed,
      cashPriceAed: u.cashPriceAed,
      pricePerSqft: u.areaMin ? Math.round(u.priceAed / u.areaMin) : null,
      features: u.features || ['Freehold Ownership', '0% Buyer Commission', `${s.paymentPlan} Eligible`],
      floorPlans: u.floorPlanUrl ? [{ url: u.floorPlanUrl, label: `${u.title} (${u.areaMin.toLocaleString('en-US')} sq ft)`, areaSqft: u.areaMin }] : [],
    })),
    amenityGroups: s.amenities.map((g, i) => ({ ...g, image: photos[Math.min(i, photos.length - 1)]?.url || null })),
    milestones: s.milestones,
    dldFeePct: /abu\s*dhabi/i.test(s.emirate || 'Dubai') ? 2 : 4,
    mapCoords: s.mapCoords,
    locationSummary: `${s.community}, ${s.emirate || 'Dubai'} — curated off-plan allocation verified by SWK Properties LLC (RERA ORN 51517).`,
    locationHighlights: s.highlights.slice(0, 4),
    destinations: s.destinations,
    eoi: {
      headline: `Reserve at ${s.shortName}`,
      subtitle: `${s.paymentPlan} · Direct Developer Allocation · 0% Buyer Commission`,
      tiers: s.eoiTiers,
      priorityNote: s.eoiNote,
    },
    seedInOs: s.seedInOs ?? true,
    propertyType: s.propertyType || 'Apartment',
  }
}

const DXB_CENTRAL_DEST = [
  { name: 'Burj Khalifa & Dubai Mall', mins: 16, note: 'Downtown Dubai core' },
  { name: 'DIFC Financial Centre', mins: 18, note: 'Corporate & fine dining hub' },
  { name: 'Dubai International Airport (DXB)', mins: 20, note: 'Direct expressway link' },
  { name: 'Dubai Marina & Palm Jumeirah', mins: 24, note: 'Waterfront resorts & beaches' },
]

const DXB_SOUTH_DEST = [
  { name: 'Al Maktoum International Airport (DWC)', mins: 10, note: 'World’s future largest aviation hub' },
  { name: 'Expo City Dubai & Route 2020 Metro', mins: 14, note: 'Direct metro & exhibition corridor' },
  { name: 'Dubai Parks & Resorts', mins: 16, note: 'Entertainment & leisure hub' },
  { name: 'Dubai Marina & JBR', mins: 22, note: 'Beachfront lifestyle via E311' },
]

const DLRC_DEST = [
  { name: 'Dubai Silicon Oasis & Academic City', mins: 8, note: 'Tech freezone & 27+ universities' },
  { name: 'Global Village & IMG Worlds', mins: 12, note: 'Family entertainment corridor' },
  { name: 'Dubai International Airport (DXB)', mins: 18, note: 'Direct E66 / E311 link' },
  { name: 'Downtown Dubai & Burj Khalifa', mins: 20, note: 'Al Ain Road direct route' },
]

const SEEDS: PartnerCompactSeed[] = [
  // ================= ANAX: V-SUITES =================
  {
    slug: 'v-suites-by-anax',
    aliases: ['v-suites', 'vsuites'],
    title: 'V-Suites by ANAX',
    shortName: 'V-Suites',
    developerCode: 'ANAX',
    developerName: 'ANAX Developments',
    community: 'Business Bay',
    communityCode: 'BBAY',
    tagline: 'Venetian Craftsmanship Meets Five-Star Business Bay Hospitality',
    heroEmoji: '🏙️',
    statusBadge: '5-YR POST-HANDOVER · VENETIAN ENRICO',
    fromPriceAed: 1_620_777,
    handover: 'Q4 2028',
    handoverDate: '2028-12-31',
    paymentPlan: '30/20/50',
    paymentPlanSummary: '30% Construction · 20% Handover · 50% Over 5 Years Post-Handover',
    configuration: '225 Branded Suites · The V Club',
    totalUnitsLabel: '156 Executive · 66 Signature · 2 Sterling · 1 Villa',
    roiPercent: 8.6,
    unitMix: 'Executive Suite, Signature Suite, Sterling Suite & The Villa',
    furnishing: 'Venetian Enrico Designer Suites',
    description:
      'Crafted in close collaboration with Venetian Enrico, V-Suites by ANAX brings 225 five-star hospitality suites to Business Bay — anchored by The V Club featuring acoustic office pods, a cold-plunge wellness spa, open-air cinema, and a rare 30/20/50 5-year post-handover payment plan.',
    highlights: ['30/20/50 5-Yr Post-Handover', 'Designed by Venetian Enrico', 'The V Club Business & Wellness', 'Cold Plunge & Ice Spa', 'Open-Air Cinema', 'Business Bay Core'],
    mediaDir: 'v-suites-by-anax',
    photos: [
      { url: '/media/launches/v-suites-by-anax/r02-exec-suite.webp', title: 'V-Suites by ANAX — Executive Suite Interior', category: 'Interior' },
      { url: '/media/launches/v-suites-by-anax/r03-1br-living.webp', title: 'Signature 1BR Suite', category: 'Interior' },
      { url: '/media/launches/v-suites-by-anax/r05-spa.webp', title: 'Cold Plunge & Wellness Spa', category: 'Amenities' },
      { url: '/media/launches/v-suites-by-anax/r06-gym.webp', title: 'Panoramic Gymnasium', category: 'Amenities' },
      { url: '/media/launches/v-suites-by-anax/r04-studio.webp', title: 'Designer Studio Suite', category: 'Interior' },
      { url: '/media/launches/v-suites-by-anax/r07-bookable-suite.webp', title: 'The V Club Bookable Suite', category: 'Amenities' },
      { url: '/media/launches/v-suites-by-anax/r08-bath.webp', title: 'Italian Marble Bathroom', category: 'Interior' },
      { url: '/media/launches/v-suites-by-anax/r01-tower-hero.webp', title: 'V-Suites by ANAX — Signature Emblem', category: 'Exterior' },
    ],
    floorPlans: [
      { url: '/media/launches/v-suites-by-anax/fp-executive.webp', title: 'Executive Suite (477 – 741 sq ft)', category: 'Executive Suite' },
      { url: '/media/launches/v-suites-by-anax/fp-signature.webp', title: 'Signature Suite (700 – 1,218 sq ft)', category: 'Signature Suite' },
      { url: '/media/launches/v-suites-by-anax/fp-sterling.webp', title: 'Sterling Suite (1,987 – 2,339 sq ft)', category: 'Sterling Suite' },
    ],
    units: [
      { cat: 'studio', title: 'Executive Suite', subtitle: '156 Suites · Venetian Enrico Finish · Business Bay Views', areaMin: 477, areaMax: 741, priceAed: 1_620_777, floorPlanUrl: '/media/launches/v-suites-by-anax/fp-executive.webp' },
      { cat: '1', title: 'Signature Suite', subtitle: '66 Suites · Full Living & Dining · En-Suite Master', areaMin: 700, areaMax: 1218, priceAed: 2_432_777, floorPlanUrl: '/media/launches/v-suites-by-anax/fp-signature.webp' },
      { cat: '2', title: 'Sterling Suite', subtitle: 'Only 2 Exclusive Suites · Panoramic Burj & Canal Aspect', areaMin: 1987, areaMax: 2339, priceAed: 5_265_777, floorPlanUrl: '/media/launches/v-suites-by-anax/fp-sterling.webp' },
      { cat: 'villa', title: 'The Villa (Sky Signature)', subtitle: '1-of-1 Bespoke Residence · 2,831 sq ft', areaMin: 2831, areaMax: 2831, priceAed: 6_855_777, floorPlanUrl: '/media/launches/v-suites-by-anax/fp-sterling.webp' },
    ],
    milestones: [
      { pct: 10, label: 'On Booking & Reservation', timing: 'Immediate', phase: 'book' },
      { pct: 10, label: 'Downpayment + 4% DLD', timing: 'Within 30 Days', phase: 'book' },
      { pct: 5, label: '1st Construction Milestone', timing: '6 Months', phase: 'mid' },
      { pct: 5, label: '2nd Construction Milestone', timing: '12 Months', phase: 'mid' },
      { pct: 20, label: 'On Completion & Handover', timing: 'Q4 2028', phase: 'hand' },
      { pct: 50, label: '5-Year Post-Handover Plan', timing: '60 Months Post-Handover', phase: 'after' },
    ],
    amenities: [
      { key: 'vclub', label: 'The V Club Business', items: ['Grand Atrium & Lobby Lounge', 'Co-Working Lounge & Acoustic Pods', 'Meeting & Conference Suites', 'Shareable Library & Business Café', 'Bookable Guest Suite'] },
      { key: 'wellness', label: 'Wellness & Spa', items: ['Male & Female Wellness Studios', 'Cold Plunge & Ice Plunge', 'Sauna & Steam Rooms', 'State-of-the-Art Gym', 'Zen & 6 Senses Meditation Gardens'] },
      { key: 'leisure', label: 'Leisure & Social', items: ['Resort Pools & On-Water Loungers', 'Pool Bar & Cabana Dining', 'Open-Air Cinema', 'Capri Al Fresco Terrace & BBQ', '24/7 Five-Star Concierge'] },
    ],
    destinations: [
      { name: 'Dubai Water Canal & Marasi Bay', mins: 5, note: 'Waterfront promenade' },
      { name: 'Burj Khalifa & Dubai Mall', mins: 7, note: 'Downtown core' },
      { name: 'DIFC Financial Centre', mins: 10, note: 'Corporate hub' },
      { name: 'Dubai International Airport (DXB)', mins: 15, note: 'Direct SZR link' },
    ],
    dldProof: [
      { metric: '30/20/50', label: '5-Year Post-Handover', sub: 'Half the price paid after handover' },
      { metric: '225 Suites', label: 'Boutique Business Bay Tower', sub: 'Venetian Enrico curated interiors' },
      { metric: 'ENBD Escrow', label: 'Verified Escrow Account', sub: '0% buyer fee via SWK Properties' },
    ],
    eoiTiers: [{ label: 'Executive Suite', amount: 'AED 50,000 EOI' }, { label: 'Signature & Sterling', amount: 'AED 100,000 EOI' }],
    eoiNote: 'Lock Burj Khalifa-side suite stacks with 10% booking and 5-year post-handover terms via SWK Properties.',
    mapCoords: [25.1852, 55.2683],
  },

  // ================= CRYSTAL / BINQBAL =================
  {
    slug: 'the-hudson-by-crystal',
    aliases: ['the-hudson', 'the-hudson-jvc', 'hudson-by-crystal', 'opal-the-hudson'],
    title: 'The Hudson by Crystal',
    shortName: 'The Hudson',
    developerCode: 'CRYSTAL',
    developerName: 'Crystal Developments',
    community: 'Jumeirah Village Circle (JVC)',
    communityCode: 'JVC',
    tagline: 'Opal by Crystal — Proportion, Simplicity & Purposeful JVC Living',
    heroEmoji: '🏡',
    statusBadge: 'OPAL BY CRYSTAL · JVC FLAGSHIP',
    fromPriceAed: 695_000,
    handover: 'Q4 2027',
    handoverDate: '2027-12-31',
    paymentPlan: '60/40',
    paymentPlanSummary: '20% Booking · 40% Construction · 40% Handover (Q4 2027)',
    configuration: 'Boutique Low-Rise · 22 Verified Unit Stacks',
    totalUnitsLabel: 'Studio, 1BR & 2BR Corner Residences',
    roiPercent: 8.6,
    unitMix: 'Studio, 1BR & 2BR Apartments',
    description:
      'The Hudson marks the defining residential launch of Opal by Crystal in Jumeirah Village Circle (JVC) — pairing clean architectural proportion with a rooftop pickleball court, basketball deck, double-height reception lobby, and sunlit gym across 22 verified floor-plan layouts.',
    highlights: ['Opal by Crystal Flagship', 'Rooftop Pickleball Court', 'Basketball & Kids BBQ Deck', 'Sunlit Panoramic Gym', 'Double-Height Lobby', 'JVC High-Yield Zone'],
    mediaDir: 'the-hudson-by-crystal',
    photos: [
      { url: '/media/launches/the-hudson-by-crystal/r02-facade-street.webp', title: 'The Hudson — Twilight Streetscape Facade', category: 'Exterior' },
      { url: '/media/launches/the-hudson-by-crystal/r01-facade-cover.webp', title: 'The Hudson — Architectural Elevation', category: 'Exterior' },
      { url: '/media/launches/the-hudson-by-crystal/r03-drone-aerial.webp', title: 'JVC Aerial Master Context', category: 'Exterior' },
      { url: '/media/launches/the-hudson-by-crystal/r04-pickleball-deck.webp', title: 'Rooftop Pickleball Deck', category: 'Amenities' },
      { url: '/media/launches/the-hudson-by-crystal/r05-fitness-gym.webp', title: 'Sunlit Fitness Studio', category: 'Amenities' },
      { url: '/media/launches/the-hudson-by-crystal/r06-grand-lobby.webp', title: 'Signature Reception Lobby', category: 'Interior' },
      { url: '/media/launches/the-hudson-by-crystal/r07-living-room.webp', title: 'Open-Plan Residence Living', category: 'Interior' },
      { url: '/media/launches/the-hudson-by-crystal/r08-studio-suite.webp', title: 'Studio Interior Finish', category: 'Interior' },
    ],
    floorPlans: [
      { url: '/media/launches/the-hudson-by-crystal/fp-studio.webp', title: 'Studio Residence — Unit 104 Stack', category: 'Studio' },
      { url: '/media/launches/the-hudson-by-crystal/fp-1br.webp', title: '1-Bedroom — 201–501 Stack', category: '1 Bedroom' },
      { url: '/media/launches/the-hudson-by-crystal/fp-2br.webp', title: '2-Bedroom — 202–502 Stack', category: '2 Bedroom' },
    ],
    units: [
      { cat: 'studio', title: 'Studio Residence (Unit 104 Stack)', subtitle: 'Efficient Layout · Equipped Kitchen · Private Balcony', areaMin: 412, areaMax: 445, priceAed: 695_000, floorPlanUrl: '/media/launches/the-hudson-by-crystal/fp-studio.webp' },
      { cat: '1', title: '1-Bedroom Residence (201–501 Stack)', subtitle: 'Generous Living & Dining · En-Suite Master · Balcony', areaMin: 745, areaMax: 810, priceAed: 1_085_000, floorPlanUrl: '/media/launches/the-hudson-by-crystal/fp-1br.webp' },
      { cat: '2', title: '2-Bedroom Corner (202–502 Stack)', subtitle: 'Dual-Aspect Family Suite · Deep Balcony Terrace', areaMin: 1185, areaMax: 1290, priceAed: 1_590_000, floorPlanUrl: '/media/launches/the-hudson-by-crystal/fp-2br.webp' },
    ],
    milestones: [
      { pct: 20, label: 'On Booking (+ 4% DLD)', timing: 'Immediate', phase: 'book' },
      { pct: 40, label: 'Construction Milestones', timing: '2026 – 2027', phase: 'mid' },
      { pct: 40, label: 'On Handover', timing: 'Q4 2027', phase: 'hand' },
    ],
    amenities: [
      { key: 'sport', label: 'Sport & Rooftop', items: ['Pickleball Court', 'Basketball Court', 'Resort Swimming Pool', 'BBQ & Family Terrace'] },
      { key: 'wellness', label: 'Fitness & Arrival', items: ['Panoramic Glass Gym', 'Designer Double-Height Lobby', 'Kids Play Pavilion', '24/7 Concierge & Security'] },
    ],
    destinations: [
      { name: 'Circle Mall JVC', mins: 3, note: 'Community retail & cinema' },
      { name: 'Dubai Hills Mall', mins: 10, note: 'Direct Al Khail Road link' },
      { name: 'Dubai Marina & JBR', mins: 16, note: 'Beachfront & dining' },
      { name: 'Downtown Dubai & Burj Khalifa', mins: 20, note: 'Direct expressway access' },
    ],
    dldProof: [
      { metric: '#1 JVC', label: 'Highest Volume Community', sub: 'Consistently top Dubai DLD transaction district' },
      { metric: '8.6%', label: 'Estimated JVC Gross Yield', sub: 'Strong long-term & holiday-home occupancy' },
      { metric: '22 Plans', label: 'Unit Floor Plans Verified', sub: 'Direct Opal by Crystal launch pack' },
    ],
    eoiTiers: [{ label: 'Studio & 1-Bedroom', amount: 'AED 30,000 EOI' }, { label: '2-Bedroom', amount: 'AED 50,000 EOI' }],
    eoiNote: 'Reserve directly with SWK Properties for full 22-stack floor plan access and 0% buyer fee.',
    mapCoords: [25.0598, 55.2094],
  },
  {
    slug: 'greenfield-dubai-south',
    aliases: ['greenfield-by-binqbal', 'greenfield-by-crystal'],
    title: 'Greenfield Dubai South',
    shortName: 'Greenfield',
    developerCode: 'CRYSTAL',
    developerName: 'Binqbal / Crystal Developments',
    community: 'Dubai South',
    communityCode: 'DSOUTH',
    tagline: 'Aviation-Corridor Residential Investment Near Al Maktoum International Airport',
    heroEmoji: '🌿',
    statusBadge: 'DUBAI SOUTH GROWTH CORRIDOR · EOI OPEN',
    fromPriceAed: 650_000,
    handover: 'Q4 2028',
    handoverDate: '2028-12-31',
    paymentPlan: '60/40',
    paymentPlanSummary: '20% Booking · 40% Construction · 40% Handover (Q4 2028)',
    configuration: 'Low-Rise Residential Community',
    totalUnitsLabel: 'Studio, 1BR & 2BR Apartments',
    roiPercent: 8.5,
    unitMix: 'Studio, 1BR & 2BR Residences',
    description:
      'Greenfield in Dubai South captures early-cycle appreciation next to Al Maktoum International Airport (DWC) and Expo City Dubai — offering accessible freehold apartments with landscaped courtyards, resort pool, and investor-friendly construction milestones.',
    highlights: ['Next to DWC Airport Expansion', 'Minutes to Expo City Metro', 'Resort Pool & Gym', 'High-Yield Dubai South Entry', 'Flexible 60/40 Plan', '0% Buyer Commission'],
    units: [
      { cat: 'studio', title: 'Studio Residence', subtitle: 'Smart Aviation-Corridor Investment Suite', areaMin: 400, areaMax: 440, priceAed: 650_000 },
      { cat: '1', title: '1-Bedroom Residence', subtitle: 'Bright Living & Balcony · Ideal Long-Term Tenant Layout', areaMin: 710, areaMax: 780, priceAed: 980_000 },
      { cat: '2', title: '2-Bedroom Family Apartment', subtitle: 'Dual-Bedroom Corner Suite · Covered Parking', areaMin: 1120, areaMax: 1240, priceAed: 1_450_000 },
    ],
    milestones: [
      { pct: 20, label: 'Booking & SPA (+ 4% DLD)', timing: 'Immediate', phase: 'book' },
      { pct: 40, label: 'Construction Milestones', timing: '2026 – 2028', phase: 'mid' },
      { pct: 40, label: 'On Handover', timing: 'Q4 2028', phase: 'hand' },
    ],
    amenities: [{ key: 'living', label: 'Community & Leisure', items: ['Resort Swimming Pool', 'Fitness Studio', 'Landscaped Courtyards', 'Kids Play Zone', 'Covered Parking & 24/7 Security'] }],
    destinations: DXB_SOUTH_DEST,
    dldProof: [{ metric: 'AED 128B', label: 'DWC Airport Expansion', sub: 'World’s future largest passenger & cargo hub' }, { metric: '8.5%', label: 'Target Gross Yield', sub: 'Rapid Dubai South workforce growth' }],
    eoiTiers: [{ label: 'Studio & 1BR', amount: 'AED 30,000 EOI' }, { label: '2BR', amount: 'AED 50,000 EOI' }],
    eoiNote: 'Request today’s live Dubai South inventory sheet and floor plans directly from SWK Properties.',
    mapCoords: [24.8968, 55.1614],
  },

  // ================= ALL 10 ZOYA DEVELOPMENTS PROJECTS (259 AUDITED LIVE UNITS) =================
  {
    slug: 'mirari-lagoons-by-zoya',
    aliases: ['mirari-lagoons'],
    title: 'Mirari Lagoons by Zoya',
    shortName: 'Mirari Lagoons',
    developerCode: 'ZOYA',
    developerName: 'Zoya Developments',
    community: 'Dubai South',
    communityCode: 'DSOUTH',
    tagline: '77 Audited Live Lagoon Units · 40% Off Full Cash (From AED 386.4K Net)',
    heroEmoji: '🌊',
    statusBadge: '40% OFF FULL CASH · 77 LIVE UNITS',
    fromPriceAed: 644_000,
    handover: 'Q4 2028',
    handoverDate: '2028-12-31',
    paymentPlan: '40% Cash Off / 15% PP Disc',
    paymentPlanSummary: '40% Off 100% Full Cash (From AED 386.4K) OR 5%–15% Off Flexible Payment Plans',
    configuration: 'Lagoon Residential Cluster · 77 Live Units',
    totalUnitsLabel: '4 Studios · 71 1BR · 2 2BR Live',
    roiPercent: 10.4,
    unitMix: 'Studio, 1BR & 2BR Lagoon Apartments',
    description:
      'Mirari Lagoons by Zoya is our highest-inventory Dubai South opportunity — 77 verified available units including Lagoon Studios from AED 386,400 net on the 40% full-cash festive allocation (list AED 644K), 1-Bedrooms from AED 566,400 cash, and 2-Bedrooms from AED 676,200 cash (or 5%–15% discounted payment plans).',
    highlights: ['40% Off Full Cash (List × 0.60)', 'Studios From AED 386.4K Cash', '5%–15% Off Payment Plan', '77 Live Audited Units', 'Dubai South Lagoon Living', '0% Buyer Commission'],
    mediaDir: 'mirari-lagoons-by-zoya',
    photos: [
      { url: '/media/launches/mirari-lagoons-by-zoya/r03-lifestyle.webp', title: 'Mirari Lagoons — Waterfront Lifestyle', category: 'Exterior' },
      { url: '/media/launches/mirari-lagoons-by-zoya/r04-lifestyle.webp', title: 'Architectural Interiors', category: 'Interior' },
      { url: '/media/launches/mirari-lagoons-by-zoya/r01-spotlight.webp', title: 'Mirari Lagoons — Unit #319 Cash Deal Card', category: 'Featured Unit' },
      { url: '/media/launches/mirari-lagoons-by-zoya/r02-spotlight.webp', title: 'Mirari Lagoons — Unit #127 2BR Deal Card', category: 'Featured Unit' },
    ],
    units: [
      { cat: 'studio', title: 'Lagoon Studio (#319 Series · 4 Avail)', subtitle: '40% Cash AED 386,400 · Discounted PP AED 611,800', areaMin: 364, areaMax: 516, priceAed: 644_000, cashPriceAed: 386_400 },
      { cat: '1', title: '1-Bedroom Lagoon (#216 Series · 71 Avail)', subtitle: '40% Cash AED 566,400 · Discounted PP AED 806,650', areaMin: 585, areaMax: 677, priceAed: 944_000, cashPriceAed: 566_400 },
      { cat: '2', title: '2-Bedroom Corner (#127 Series · 2 Avail)', subtitle: '40% Cash AED 676,200 · Discounted PP AED 957,950', areaMin: 795, areaMax: 940, priceAed: 1_127_000, cashPriceAed: 676_200 },
    ],
    milestones: [
      { pct: 20, label: 'Booking & Allocation (+ 4% DLD)', timing: 'Immediate (or 100% Cash for 40% Off)', phase: 'book' },
      { pct: 40, label: 'Construction Instalments', timing: '2026 – 2028', phase: 'mid' },
      { pct: 40, label: 'On Completion & Handover', timing: 'Q4 2028', phase: 'hand' },
    ],
    amenities: [{ key: 'resort', label: 'Lagoon & Wellness', items: ['Swimmable Lagoon Access', 'Resort Pool & Cabanas', 'Fitness & Yoga Pavilion', 'Kids Play Area & BBQ Deck', '24/7 Security & Parking'] }],
    destinations: DXB_SOUTH_DEST,
    dldProof: [
      { metric: 'AED 386.4K', label: '40% Off Net Cash Studio', sub: 'Verified List AED 644K × 0.60' },
      { metric: '77 Units', label: 'Live Audited Inventory', sub: 'Direct from Zoya availability sheet' },
      { metric: 'AED 851/sf', label: '2BR Net Cash PSF', sub: 'Deep arbitrage vs Dubai South peers' },
    ],
    eoiTiers: [{ label: '40% Off Full Cash', amount: 'From AED 386,400 Net' }, { label: 'Discounted Payment Plan', amount: '5% – 15% Off List' }],
    eoiNote: 'Request exact unit numbers (#319, #216, #127 and 74 more) from SWK Properties live Zoya desk.',
    mapCoords: [24.892, 55.168],
  },
  {
    slug: 'eterea-by-zoya',
    aliases: ['eterea'],
    title: 'Eterea by Zoya',
    shortName: 'Eterea',
    developerCode: 'ZOYA',
    developerName: 'Zoya Developments',
    community: 'Majan, Dubailand',
    communityCode: 'MAJAN',
    tagline: '55 Live Units · Longest 15% + 85×1% Monthly Plan to 2034 or 40% Cash Off',
    heroEmoji: '✨',
    statusBadge: '15% + 85×1% TO 2034 · 55 LIVE UNITS',
    fromPriceAed: 1_102_000,
    handover: 'Q4 2028',
    handoverDate: '2028-12-31',
    paymentPlan: '15% + 85×1% (to 2034)',
    paymentPlanSummary: '15% Down + 85 Monthly 1% Instalments Through 2034 OR 40% Off Full Cash (From AED 661.2K)',
    configuration: 'Majan Residential Tower · 55 Live Units',
    totalUnitsLabel: '39 1BR · 14 2BR · 2 3BR Live',
    roiPercent: 9.4,
    unitMix: '1BR, 2BR & 3BR Residences',
    description:
      'Eterea by Zoya in Majan offers Dubai’s longest 1% monthly schedule — 15% down plus 85 monthly instalments of 1% extending all the way to 2034 — or a 40% full-cash discount starting from AED 661,200 net across 55 audited available units.',
    highlights: ['15% + 85×1% Monthly to 2034', '40% Off Full Cash (From AED 661K)', '55 Live Audited Units', 'Majan E311 Corridor', '1BR, 2BR & 3BR Layouts', '0% Buyer Commission'],
    mediaDir: 'eterea-by-zoya',
    photos: [
      { url: '/media/launches/eterea-by-zoya/r03-lifestyle.webp', title: 'Eterea by Zoya — Green Community Vista', category: 'Exterior' },
      { url: '/media/launches/eterea-by-zoya/r04-lifestyle.webp', title: 'Modern Residential Atrium', category: 'Interior' },
      { url: '/media/launches/eterea-by-zoya/r01-spotlight.webp', title: 'Eterea by Zoya — Unit #110 Deal Card', category: 'Featured Unit' },
      { url: '/media/launches/eterea-by-zoya/r02-spotlight.webp', title: 'Zoya Signature Unit Finish', category: 'Featured Unit' },
    ],
    units: [
      { cat: '1', title: '1-Bedroom (#105 Series · 39 Avail)', subtitle: '40% Cash AED 661,200 · 15% + 85×1% Monthly Plan', areaMin: 552, areaMax: 597, priceAed: 1_102_000, cashPriceAed: 661_200 },
      { cat: '2', title: '2-Bedroom (#504 Series · 14 Avail)', subtitle: '40% Cash AED 816,600 · Extended Post-Handover', areaMin: 768, areaMax: 868, priceAed: 1_361_000, cashPriceAed: 816_600 },
      { cat: '3+', title: '3-Bedroom Signature (2 Avail)', subtitle: '40% Cash AED 2,461,200 · 1,826 – 1,956 sq ft', areaMin: 1826, areaMax: 1956, priceAed: 4_102_000, cashPriceAed: 2_461_200 },
    ],
    milestones: [
      { pct: 15, label: 'Down Payment (+ 4% DLD)', timing: 'On Booking', phase: 'book' },
      { pct: 35, label: '1% Monthly Construction Instalments', timing: '35 Months Pre-Handover', phase: 'mid' },
      { pct: 50, label: '1% Monthly Post-Handover to 2034', timing: '50 Months Post-Handover', phase: 'after' },
    ],
    amenities: [{ key: 'wellness', label: 'Lifestyle & Fitness', items: ['Resort Swimming Pool', 'Health Club & Yoga Deck', 'Landscaped Gardens', 'Kids Play Zone & BBQ', 'Covered Parking'] }],
    destinations: DLRC_DEST,
    dldProof: [
      { metric: '85×1%', label: 'Longest 1% Plan to 2034', sub: '15% down + 85 easy monthly 1% payments' },
      { metric: 'AED 661K', label: '40% Off Net Cash 1BR', sub: 'Instant equity below Majan market' },
      { metric: '55 Units', label: 'Audited Live Availability', sub: 'Floors 1 to 9 ready to reserve' },
    ],
    eoiTiers: [{ label: '1% Monthly Plan', amount: '15% Booking' }, { label: '40% Cash Promo', amount: 'From AED 661,200' }],
    eoiNote: 'Lock 15% + 85×1% to 2034 or 40% Full Cash pricing directly via SWK Properties.',
    mapCoords: [25.0912, 55.3178],
  },
  {
    slug: 'siana-by-zoya',
    aliases: ['siana'],
    title: 'Siana by Zoya',
    shortName: 'Siana',
    developerCode: 'ZOYA',
    developerName: 'Zoya Developments',
    community: 'Dubai Industrial City (DIC)',
    communityCode: 'DSOUTH',
    tagline: 'Earliest Zoya Handover (Q4 2027) · 1BR + Private Pool From AED 658/sq ft Cash',
    heroEmoji: '🏊',
    statusBadge: 'EARLIEST HANDOVER Q4 2027 · 40% CASH OFF',
    fromPriceAed: 785_000,
    handover: 'Q4 2027',
    handoverDate: '2027-12-31',
    paymentPlan: '40% Off Full Cash / Flexible PP',
    paymentPlanSummary: '40% Off Full Cash (From AED 471K Net · AED 658/sqft on #101) · Earliest Q4 2027 Key',
    configuration: 'Boutique Residence · Private Pool Layouts',
    totalUnitsLabel: 'Studio, 1BR+Pool & 2BR Live Units',
    roiPercent: 10.8,
    unitMix: 'Studio, 1BR + Private Pool & 2BR Residences',
    description:
      'Siana by Zoya delivers Zoya Developments’ earliest key handover in Q4 2027 at Dubai Industrial City — spotlighting Unit #101 (1BR + Private Pool) dropping to AED 658/sq ft on the 40% cash allocation and oversized 631 sq ft studios from AED 471,000 net.',
    highlights: ['Earliest Q4 2027 Handover', '1BR + Private Pool Options', 'Net Cash From AED 658/sq ft', '40% Off Full Cash Promo', 'Generous Floor Plates', '0% Buyer Commission'],
    mediaDir: 'siana-by-zoya',
    photos: [
      { url: '/media/launches/siana-by-zoya/r03-lifestyle.webp', title: 'Siana by Zoya — Community Boulevard', category: 'Exterior' },
      { url: '/media/launches/siana-by-zoya/r04-lifestyle.webp', title: 'Reception & Concierge', category: 'Interior' },
      { url: '/media/launches/siana-by-zoya/r01-spotlight.webp', title: 'Siana — Unit #101 1BR+Pool Deal Card', category: 'Featured Unit' },
      { url: '/media/launches/siana-by-zoya/r02-spotlight.webp', title: 'Siana — Unit #402 2BR Deal Card', category: 'Featured Unit' },
    ],
    units: [
      { cat: 'studio', title: 'Oversized Studio (632 sq ft)', subtitle: '40% Cash AED 471,000 · Q4 2027 Handover', areaMin: 632, priceAed: 785_000, cashPriceAed: 471_000 },
      { cat: '1', title: '1-Bedroom + Private Pool (#101)', subtitle: '40% Cash AED 533,400 · AED 658–852/sq ft Net', areaMin: 626, priceAed: 889_000, cashPriceAed: 533_400 },
      { cat: '2', title: '2-Bedroom Family Suite (#402 Series)', subtitle: '40% Cash AED 775,200 · ~1,000 sq ft', areaMin: 997, areaMax: 1002, priceAed: 1_292_000, cashPriceAed: 775_200 },
    ],
    milestones: [
      { pct: 20, label: 'Booking (+ 4% DLD)', timing: 'Immediate (or 100% Cash for 40% Off)', phase: 'book' },
      { pct: 40, label: 'Construction Milestones', timing: '2026 – 2027', phase: 'mid' },
      { pct: 40, label: 'Earliest Key Handover', timing: 'Q4 2027', phase: 'hand' },
    ],
    amenities: [{ key: 'pool', label: 'Pool & Wellness', items: ['Private Pool Unit Options', 'Resort Main Pool Deck', 'Fitness Studio & Yoga', 'Family Gardens & Parking'] }],
    destinations: DXB_SOUTH_DEST,
    dldProof: [
      { metric: 'Q4 2027', label: 'Earliest Zoya Delivery', sub: 'Fastest path to rental cashflow' },
      { metric: 'AED 471K', label: '632 sq ft Studio Cash', sub: '40% off list price (List AED 785K)' },
    ],
    eoiTiers: [{ label: '40% Full Cash', amount: 'From AED 471,000 Net' }, { label: 'Standard Booking', amount: 'AED 30,000 EOI' }],
    eoiNote: 'Limited Siana Q4 2027 inventory remaining — contact SWK Properties for immediate reservation.',
    mapCoords: [24.855, 55.075],
  },
  // Remaining 7 Zoya buildings from audited 259-unit matrix
  ...([
    ['volante-by-zoya', 'Volante by Zoya', 'Volante', 'Dubai South', 'DSOUTH', 659_000, 395_400, 'Q4 2028', '45 Live Units (37 Avail · 8 Hold) · Studios From AED 395.4K Cash', [
      { cat: 'studio' as const, title: 'Studio (7 Avail)', subtitle: '40% Cash AED 395,400 · Dubai South', areaMin: 396, areaMax: 398, priceAed: 659_000, cashPriceAed: 395_400 },
      { cat: '2' as const, title: '2-Bedroom (#109 Series · 34 Units)', subtitle: '40% Cash AED 766,200 · 806 – 950 sq ft', areaMin: 806, areaMax: 950, priceAed: 1_277_000, cashPriceAed: 766_200 },
    ]],
    ['cellista-by-zoya', 'Cellista by Zoya', 'Cellista', 'Al Furjan / Dubailand', 'FURJAN', 1_335_000, 801_000, 'Q4 2028', '43 Live 2BR Units · 40% Cash From AED 801K (AED 869–995/sqft)', [
      { cat: '2' as const, title: '2-Bedroom (#311 Series · 43 Avail)', subtitle: '40% Cash AED 801,000 · Up to 1,103 sq ft', areaMin: 814, areaMax: 1103, priceAed: 1_335_000, cashPriceAed: 801_000 },
    ]],
    ['elvora-by-zoya', 'Elvora by Zoya', 'Elvora', 'Dubai Land Residence Complex', 'DLRC', 1_264_000, 758_400, 'Q4 2028', '15 Live Units Still Open · 1BR From AED 758.4K Cash · 2BR From AED 971.4K Cash', [
      { cat: '1' as const, title: '1-Bedroom (#608 Series · 10 Avail)', subtitle: '40% Cash AED 758,400 · Spacious 802–872 sq ft', areaMin: 802, areaMax: 872, priceAed: 1_264_000, cashPriceAed: 758_400 },
      { cat: '2' as const, title: '2-Bedroom (5 Avail)', subtitle: '40% Cash AED 971,400 · 1,046–1,064 sq ft', areaMin: 1046, areaMax: 1064, priceAed: 1_619_000, cashPriceAed: 971_400 },
    ]],
    ['loriza-by-zoya', 'Loriza by Zoya', 'Loriza', 'Dubailand', 'DLRC', 1_193_000, 715_800, 'Q4 2028', '5 Remaining 2BR Units · 40% Cash AED 715.8K or 5% Off Payment Plan', [
      { cat: '2' as const, title: '2-Bedroom Residence (5 Avail)', subtitle: '40% Cash AED 715,800 · Disc PP AED 1,133,350', areaMin: 759, areaMax: 786, priceAed: 1_193_000, cashPriceAed: 715_800 },
    ]],
    ['izel-by-zoya', 'Izel by Zoya', 'Izel', 'Dubailand', 'DLRC', 1_126_000, 675_600, 'Q4 2028', 'Final 2 Oversized 1BR Units (800–852 sq ft) · 40% Cash AED 675.6K or 15% Off PP', [
      { cat: '1' as const, title: 'Oversized 1-Bedroom (#113 · 2 Avail)', subtitle: '40% Cash AED 675,600 · 15% Off PP AED 957,100', areaMin: 799, areaMax: 852, priceAed: 1_126_000, cashPriceAed: 675_600 },
    ]],
    ['nuve-by-zoya', 'Nuvé by Zoya', 'Nuvé', 'Dubai Land Residence Complex', 'DLRC', 879_000, 527_400, 'Q4 2028', '2 Secretly Available Oversized Studios (630–779 sq ft) · 40% Cash AED 527.4K', [
      { cat: 'studio' as const, title: 'Oversized Studio (#118 · 2 Avail)', subtitle: '40% Cash AED 527,400 · 15% Off PP AED 747,150', areaMin: 630, areaMax: 779, priceAed: 879_000, cashPriceAed: 527_400 },
    ]],
    ['miorah-maison-by-zoya', 'Miorah Maison by Zoya', 'Miorah Maison', 'Dubailand', 'DLRC', 1_420_000, 852_000, 'Q4 2028', 'Final 2 Boutique 2BR Suites (946–1,080 sq ft) · 40% Cash From AED 852K', [
      { cat: '2' as const, title: '2-Bedroom Boutique Suite (#414 · 2 Avail)', subtitle: '40% Cash AED 852,000 · 946–1,080 sq ft', areaMin: 946, areaMax: 1080, priceAed: 1_420_000, cashPriceAed: 852_000 },
    ]],
  ] as const).map(([slug, title, shortName, comm, commCode, fromPrice, cashPrice, handover, tagline, units]): PartnerCompactSeed => ({
    slug,
    title,
    shortName,
    developerCode: 'ZOYA',
    developerName: 'Zoya Developments',
    community: comm,
    communityCode: commCode,
    tagline,
    heroEmoji: '💎',
    statusBadge: `40% OFF FULL CASH · AUDITED ZOYA MATRIX`,
    fromPriceAed: fromPrice,
    handover,
    handoverDate: '2028-12-31',
    paymentPlan: '40% Off Cash / 5–15% PP Disc',
    paymentPlanSummary: `40% Off Full Cash (From AED ${cashPrice.toLocaleString('en-US')} Net) or Flexible Payment Plan`,
    configuration: `Zoya Developments · ${comm}`,
    totalUnitsLabel: `${units.map(u => u.title).join(' · ')}`,
    roiPercent: 9.8,
    unitMix: units.map(u => u.title.split(' (')[0]).join(', '),
    description: `${title} in ${comm}, Dubai — audited directly from Zoya Developments' 259-unit live inventory workbook. Full-cash allocations unlock 40% off list price (net from AED ${cashPrice.toLocaleString('en-US')}) with 0% buyer commission through SWK Properties.`,
    highlights: ['40% Off Full Cash (List × 0.60)', `Net Cash From AED ${Math.round(cashPrice / 1000)}K`, 'Audited Live Zoya Availability', 'Resort Pool & Fitness Deck', '0% Buyer Commission'],
    units: [...units],
    milestones: [
      { pct: 20, label: 'Booking (+ 4% DLD)', timing: 'Immediate (or 100% Cash for 40% Off)', phase: 'book' },
      { pct: 40, label: 'Construction Milestones', timing: '2026 – 2028', phase: 'mid' },
      { pct: 40, label: 'On Handover', timing: handover, phase: 'hand' },
    ],
    amenities: [{ key: 'living', label: 'Resort & Wellness', items: ['Swimming Pool & Sun Deck', 'Fitness Studio & Yoga Deck', 'Landscaped Courtyards', 'Kids Play Zone', '24/7 Security & Parking'] }],
    destinations: commCode === 'DSOUTH' ? DXB_SOUTH_DEST : DLRC_DEST,
    dldProof: [{ metric: '40% OFF', label: 'Festive Full-Cash Promo', sub: `Net entry AED ${cashPrice.toLocaleString('en-US')}` }, { metric: '259 Live', label: 'Zoya Master Audit', sub: 'Verified row-by-row availability' }],
    eoiTiers: [{ label: '40% Cash Allocation', amount: `From AED ${cashPrice.toLocaleString('en-US')}` }, { label: 'Payment Plan EOI', amount: 'AED 30,000' }],
    eoiNote: 'Direct Zoya availability held by SWK Properties — confirm unit lock before festive cash allocation closes.',
    mapCoords: commCode === 'DSOUTH' ? [24.895, 55.164] : [25.095, 55.375],
    seedInOs: slug !== 'nuve-by-zoya', // nuve-by-zoya already in LAUNCH_PAGES
  })),

  // ================= ACUBE: ZETA (LIWAN) =================
  {
    slug: 'zeta-by-acube',
    aliases: ['zeta', 'zeta-liwan', 'acube-zeta'],
    title: 'Zeta by Acube',
    shortName: 'Zeta',
    developerCode: 'ACUBE',
    developerName: 'Acube Developments',
    community: 'Liwan, Dubailand',
    communityCode: 'LIWAN',
    tagline: '1% Post-Handover Payment Plan · Fully Furnished Smart-Home Residences in Liwan',
    heroEmoji: '⚡',
    statusBadge: '1% POST-HANDOVER (40 MO) · FULLY FURNISHED',
    fromPriceAed: 591_000,
    handover: 'Q3 2028',
    handoverDate: '2028-09-30',
    paymentPlan: '60/40 (1% Post-Handover)',
    paymentPlanSummary: '1% Monthly Post-Handover for 40 Months · Fully Furnished Smart Homes · Q3 2028',
    configuration: 'Modern Smart Residential Tower · Liwan',
    totalUnitsLabel: 'Fully Furnished Studio, 1BR & 2BR Apartments',
    roiPercent: 8.8,
    unitMix: 'Studio, 1BR & 2BR Furnished Smart Apartments',
    furnishing: 'Fully Furnished + Smart Home Automation',
    description:
      'Discover Zeta by Acube Developments in the growing residential community of Liwan — delivering fully furnished, smart-home-equipped apartments with dedicated fitness, wellness, and entertainment amenities on an investor-favorite 1% monthly post-handover payment plan.',
    highlights: ['1% Monthly Post-Handover Plan', 'Fully Furnished Turnkey Units', 'Smart Home Equipped', 'Wellness & Fitness Club', 'Entertainment & Cinema Deck', 'Growing Liwan Community'],
    units: [
      { cat: 'studio', title: 'Furnished Smart Studio', subtitle: 'Turnkey Investment · 1% Monthly Post-Handover', areaMin: 395, areaMax: 445, priceAed: 591_000 },
      { cat: '1', title: 'Furnished Smart 1-Bedroom', subtitle: 'Full Kitchen Appliances · Smart Climate & Lighting', areaMin: 740, areaMax: 830, priceAed: 1_110_000 },
      { cat: '2', title: 'Furnished Smart 2-Bedroom', subtitle: 'Family Corner Plan · Dedicated Parking', areaMin: 1120, areaMax: 1260, priceAed: 1_580_000 },
    ],
    milestones: [
      { pct: 20, label: 'Booking & SPA (+ 4% DLD)', timing: 'On Reservation', phase: 'book' },
      { pct: 40, label: 'Construction Instalments', timing: '2026 – Q3 2028', phase: 'mid' },
      { pct: 40, label: '1% Monthly Post-Handover', timing: '40 Months After Handover', phase: 'after' },
    ],
    amenities: [
      { key: 'wellness', label: 'Fitness & Wellness', items: ['Resort Swimming Pool & Sun Deck', 'Fully Equipped Fitness Club', 'Sauna, Steam & Yoga Pavilion', 'Jogging Track & Landscaped Gardens'] },
      { key: 'fun', label: 'Entertainment & Smart Living', items: ['Indoor Cinema & Lounge', 'Games & Residents Clubhouse', 'Smart Home Automation Suite', 'Fully Furnished Turnkey Delivery'] },
    ],
    destinations: DLRC_DEST,
    dldProof: [
      { metric: '1% / mo', label: '40-Month Post-Handover', sub: 'Rental income offsets post-handover instalments' },
      { metric: 'Turnkey', label: 'Fully Furnished + Smart', sub: 'Ready for immediate leasing at Q3 2028 handover' },
    ],
    eoiTiers: [{ label: 'Studio & 1BR', amount: 'AED 30,000 EOI' }, { label: '2BR', amount: 'AED 50,000 EOI' }],
    eoiNote: 'Request today’s Zeta Liwan availability and 1% post-handover schedule from SWK Properties.',
    mapCoords: [25.1072, 55.3608],
  },

  // ================= IMTIAZ: THE ARCHIVE (DLRC) =================
  {
    slug: 'the-archive-by-imtiaz',
    aliases: ['the-archive', 'the-archive-dlrc'],
    title: 'The Archive by Imtiaz',
    shortName: 'The Archive',
    developerCode: 'IMTIAZ',
    developerName: 'Imtiaz Developments',
    community: 'Dubai Land Residence Complex (DLRC)',
    communityCode: 'DLRC',
    tagline: 'EOI Closing Soon — Architectural Two-Storey Library, Rooftop Pools & Turnkey Furnished Living',
    heroEmoji: '📚',
    statusBadge: 'EOI CLOSING SOON · UNIT ALLOCATION THIS WEEK',
    fromPriceAed: 666_000,
    handover: 'Q3 2028',
    handoverDate: '2028-09-30',
    paymentPlan: '50/50 & 60/40 PHP',
    paymentPlanSummary: '50/50 Standard OR 60/40 with 3-Year Post-Handover · Fully Furnished + Bosch & Alexa',
    configuration: 'Curated Design Tower · Two-Storey Signature Library',
    totalUnitsLabel: 'Furnished Studio, 1BR, 2BR & 3BR Residences',
    roiPercent: 8.7,
    unitMix: 'Studio, 1BR, 2BR & 3BR Furnished Residences',
    furnishing: 'Fully Furnished · Custom Italian Millwork · Bosch & Alexa',
    description:
      'THE ARCHIVE by Imtiaz in Dubai Land Residence Complex (DLRC) is collecting priority EOIs with only days left before unit allocations. Signature highlights include a soaring two-storey residents library, rooftop infinity pools, outdoor cinema, custom built-in furniture with Bosch appliances, and both 50/50 and 60/40 post-handover payment plans.',
    highlights: ['EOI Priority Allocation Live', 'Two-Storey Residents Library', 'Fully Furnished + Bosch & Alexa', 'Rooftop Infinity Pools', '50/50 or 60/40 Post-Handover', 'High-Velocity Imtiaz Delivery'],
    units: [
      { cat: 'studio', title: 'Furnished Studio', subtitle: 'Custom Furniture + Alexa Smart Home · EOI Open', areaMin: 390, areaMax: 440, priceAed: 666_000 },
      { cat: '1', title: 'Furnished 1-Bedroom', subtitle: 'Bosch Kitchen · Floor-to-Ceiling Windows', areaMin: 720, areaMax: 810, priceAed: 1_050_000 },
      { cat: '2', title: 'Furnished 2-Bedroom', subtitle: 'Corner Aspect · Dual Baths · Large Balcony', areaMin: 1120, areaMax: 1260, priceAed: 1_490_000 },
      { cat: '3+', title: 'Furnished 3-Bedroom', subtitle: 'Family Signature Plan · Panoramic Views', areaMin: 1580, areaMax: 1750, priceAed: 2_050_000 },
    ],
    milestones: [
      { pct: 20, label: 'Booking & SPA (+ 4% DLD)', timing: 'On Allocation', phase: 'book' },
      { pct: 30, label: 'Construction Milestones', timing: '2026 – 2028', phase: 'mid' },
      { pct: 50, label: 'On Handover (or 60/40 3-Yr PHP Option)', timing: 'Q3 2028', phase: 'hand' },
    ],
    amenities: [
      { key: 'signature', label: 'The Archive Signature', items: ['Two-Storey Architectural Library', 'Rooftop Infinity Pool & Sky Deck', 'Outdoor Twilight Cinema', 'Clubhouse & Co-Working Lounge'] },
      { key: 'turnkey', label: 'Imtiaz Turnkey Standard', items: ['Custom Bespoke Furniture Included', 'Bosch Kitchen Appliances', 'Alexa Smart Home Integration', 'EV Charging & Fitness Studio'] },
    ],
    destinations: DLRC_DEST,
    dldProof: [
      { metric: 'EOI Live', label: 'Days Left to Allocation', sub: 'Priority queue closes ahead of general release' },
      { metric: 'Turnkey', label: '100% Furnished + Bosch', sub: 'Zero post-handover furnishing capex' },
    ],
    eoiTiers: [{ label: 'Studio & 1-Bedroom', amount: 'AED 50,000 EOI' }, { label: '2-Bedroom & 3-Bedroom', amount: 'AED 100,000 EOI' }],
    eoiNote: 'Only days left until unit allocations — submit your refundable EOI through SWK Properties today.',
    mapCoords: [25.0955, 55.3792],
  },

  // ================= REEF LUXURY DEVELOPMENTS (995 - 1000) =================
  ...([
    ['reef-995-by-reef', 'Reef 995 by Reef', 'Reef 995', 'Dubai Land Residence Complex (DLRC)', 'DLRC', 753_000, 'Q4 2028', '2028-12-31', '60/40', 'Patented Outdoor-Cooled Sunken Balconies in DLRC · From AED 753K'],
    ['reef-996-by-reef', 'Reef 996 by Reef', 'Reef 996', 'Dubai Production City (IMPZ)', 'IMPZ', 790_000, 'Q3 2028', '2028-09-30', '60/40', 'Climate-Controlled Sunken Balconies in Production City · From AED 790K'],
    ['reef-997-by-reef', 'Reef 997 by Reef', 'Reef 997', 'Dubai Islands', 'DISLANDS', 2_970_000, 'Q1 2028', '2028-03-31', '60/40', 'Waterfront Luxury with Patented Sunken Cooled Balconies on Dubai Islands · From AED 2.97M'],
    ['reef-998-by-reef', 'Reef 998 by Reef', 'Reef 998', 'Dubai Land Residence Complex (DLRC)', 'DLRC', 815_000, 'Q2 2028', '2028-06-30', '70/30 PHP', 'Signature Sunken Cooled Balconies & Winter Garden · 30-Month Post-Handover · From AED 815K'],
    ['reef-999-by-reef', 'Reef 999 by Reef', 'Reef 999', 'Al Furjan (Jebel Ali Village)', 'FURJAN', 1_450_000, 'Q2 2027', '2027-06-30', '60/40', 'Near-Completion Q2 2027 Sunken Cooled Balconies & Villas in Al Furjan · From AED 1.45M'],
    ['reef-1000-by-reef', 'Reef 1000 by Reef', 'Reef 1000', 'Dubai Land Residence Complex (DLRC)', 'DLRC', 783_000, 'Q4 2027', '2027-12-31', '70/30 PHP', 'World-First Patented Climate-Controlled Sunken Balcony Residences · From AED 783K'],
  ] as const).map(([slug, title, shortName, comm, commCode, fromPrice, handover, hoDate, plan, tagline]): PartnerCompactSeed => ({
    slug,
    title,
    shortName,
    developerCode: 'REEF',
    developerName: 'Reef Developments',
    community: comm,
    communityCode: commCode,
    tagline,
    heroEmoji: '❄️',
    statusBadge: `PATENTED OUTDOOR-COOLED BALCONY · ${handover}`,
    fromPriceAed: fromPrice,
    handover,
    handoverDate: hoDate,
    paymentPlan: plan,
    paymentPlanSummary: `${plan} Flexible Investor Plan · Handover ${handover}`,
    configuration: `Reef Luxury Developments · ${comm}`,
    totalUnitsLabel: fromPrice > 2_000_000 ? '2BR, 3BR & 4BR Island Residences' : 'Studio, 1BR, 2BR & 3BR Residences',
    roiPercent: fromPrice > 2_000_000 ? 7.8 : 8.9,
    unitMix: fromPrice > 2_000_000 ? '2BR, 3BR & 4BR Waterfront Suites' : 'Studio, 1BR & 2BR Apartments',
    description: `${title} showcases Reef Developments' globally patented outdoor-cooled sunken balcony innovation in ${comm} — enabling year-round climate-controlled outdoor living in Dubai alongside resort pools, outdoor cinema, and German Bosch-grade kitchen finishes.`,
    highlights: ['Patented Sunken Cooled Balconies', 'Year-Round Outdoor Living', 'Resort Pool & Wellness Deck', 'Outdoor Cinema & Sports', `${plan} Payment Plan`, '0% Buyer Commission'],
    units: fromPrice > 2_000_000
      ? [
          { cat: '2', title: '2-Bedroom Island Residence', subtitle: 'Patented Cooled Sunken Balcony · Sea Horizon', areaMin: 1420, areaMax: 1650, priceAed: fromPrice },
          { cat: '3+', title: '3-Bedroom Panoramic Suite', subtitle: 'Wrap Sunken Lounge · Maid’s Room', areaMin: 2150, areaMax: 2480, priceAed: Math.round(fromPrice * 1.48) },
        ]
      : [
          { cat: 'studio', title: 'Studio with Sunken Balcony', subtitle: 'Climate-Controlled Outdoor Living Room', areaMin: 430, areaMax: 495, priceAed: fromPrice },
          { cat: '1', title: '1-Bedroom with Sunken Balcony', subtitle: 'Spacious Living + Outdoor Cooled Lounge', areaMin: 760, areaMax: 890, priceAed: Math.round(fromPrice * 1.45) },
          { cat: '2', title: '2-Bedroom with Sunken Balcony', subtitle: 'Family Corner Plan + Cooled Terrace', areaMin: 1180, areaMax: 1360, priceAed: Math.round(fromPrice * 2.05) },
        ],
    milestones: [
      { pct: 20, label: 'Booking & SPA (+ 4% DLD)', timing: 'Immediate', phase: 'book' },
      { pct: 40, label: 'Construction Instalments', timing: `To ${handover}`, phase: 'mid' },
      { pct: 40, label: plan.includes('PHP') ? 'Handover & 30-Mo Post-Handover' : 'On Handover', timing: handover, phase: plan.includes('PHP') ? 'after' : 'hand' },
    ],
    amenities: [{ key: 'reef', label: 'Patented Outdoor Lifestyle', items: ['Globally Patented Cooled Sunken Balconies', 'Resort Infinity Pool & Cabanas', 'Outdoor Cinema & Cricket / Padel', 'Technogym Wellness Studio', '24/7 Concierge & Covered Parking'] }],
    destinations: commCode === 'DLRC' ? DLRC_DEST : DXB_CENTRAL_DEST,
    dldProof: [{ metric: 'Patented', label: 'Outdoor-Cooled Sunken Balcony', sub: 'Unique rental premium during Dubai summers' }, { metric: handover, label: 'Scheduled Completion', sub: `${plan} payment plan` }],
    eoiTiers: [{ label: 'Studio & 1BR', amount: 'AED 50,000 EOI' }, { label: '2BR & Above', amount: 'AED 100,000 EOI' }],
    eoiNote: 'Request today’s Reef Luxury Developments unit availability & cooled-balcony demo sheet from SWK Properties.',
    mapCoords: commCode === 'DISLANDS' ? [25.302, 55.311] : [25.093, 55.376],
  })),

  // ================= TIGER PROPERTIES (ALL 12 PROJECTS FROM LIVE CRM SNAPSHOT) =================
  ...([
    ['lily-tower-by-tiger', 'Lily Tower by Tiger', 'Lily Tower', 'Tiger Downtown, Ajman', 'Ajman', 410_894, 'Q4 2029', '2029-12-31', '70/30 (2-Yr PHP)', '5%–20% Plan Discounts · 28 Live Units · Furnished Studios From AED 410.9K', [
      { cat: 'studio' as const, title: 'Studio (8 Live · 462–470 sq ft)', subtitle: 'List AED 410,894 · 5%–20% Discount Plans', areaMin: 462, areaMax: 470, priceAed: 410_894 },
      { cat: '1' as const, title: '1-Bedroom (7 Live · 777–922 sq ft)', subtitle: 'List AED 547,350 · 2-Yr Post-Handover Option', areaMin: 777, areaMax: 922, priceAed: 547_350 },
      { cat: '2' as const, title: '2-Bedroom (10 Live · 1,415–1,422 sq ft)', subtitle: 'List AED 922,296 · Expansive Family Plan', areaMin: 1415, areaMax: 1422, priceAed: 922_296 },
      { cat: '3+' as const, title: '3-Bedroom (3 Live · 1,725 sq ft)', subtitle: 'List AED 1,074,613', areaMin: 1725, areaMax: 1725, priceAed: 1_074_613 },
    ]],
    ['ananda-residences-by-tiger', 'Ananda Residences by Tiger', 'Ananda Residences', 'Motor City', 'Dubai', 926_164, 'Q2 2028', '2028-05-31', '60/40 (2-Yr PHP)', '34 Live Units in Motor City · Up to 25% Full-Cash Discount · Handover May 2028', [
      { cat: 'studio' as const, title: 'Studio (5 Live · 403 sq ft)', subtitle: 'From AED 926,164 · Up to 25% Cash Off', areaMin: 403, priceAed: 926_164 },
      { cat: '1' as const, title: '1-Bedroom (11 Live · 726–775 sq ft)', subtitle: 'From AED 1,428,506', areaMin: 726, areaMax: 775, priceAed: 1_428_506 },
      { cat: '2' as const, title: '2-Bedroom (17 Live · 1,110–1,162 sq ft)', subtitle: 'From AED 1,958,563', areaMin: 1110, areaMax: 1162, priceAed: 1_958_563 },
      { cat: '3+' as const, title: 'Duplex 3-Bedroom (1 Live · 1,992 sq ft)', subtitle: 'Unit 4703-A · AED 3,983,940', areaMin: 1992, priceAed: 3_983_940 },
    ]],
    ['al-ghaf-tower-by-tiger', 'Al Ghaf Tower by Tiger', 'Al Ghaf Tower', 'Al Khan, Sharjah', 'Sharjah', 831_620, 'Q4 2028', '2028-12-31', '60/40 (2-Yr PHP)', '31 Live Waterfront Units in Al Khan, Sharjah · Up to 25% Cash Off · Dec 2028', [
      { cat: '1' as const, title: '1-Bedroom (4 Live · 773–989 sq ft)', subtitle: 'From AED 831,620 · 2-Yr PHP or 25% Cash Off', areaMin: 773, areaMax: 989, priceAed: 831_620 },
      { cat: '2' as const, title: '2-Bedroom (17 Live · 1,274–1,609 sq ft)', subtitle: 'From AED 1,089,525', areaMin: 1274, areaMax: 1609, priceAed: 1_089_525 },
      { cat: '3+' as const, title: '3-Bedroom (7 Live · 1,791–2,082 sq ft)', subtitle: 'From AED 1,777,898', areaMin: 1791, areaMax: 2082, priceAed: 1_777_898 },
    ]],
    ['orchid-towers-by-tiger', 'Orchid Towers by Tiger', 'Orchid Towers', 'Tiger Downtown, Ajman', 'Ajman', 565_747, 'Q4 2028', '2028-11-30', '60/40 (2-Yr PHP)', '47 Live Units Across Orchid A/B/C · Up to 25% Cash Discount · Nov 2028', [
      { cat: 'studio' as const, title: 'Studio (503–513 sq ft)', subtitle: 'From AED 565,747', areaMin: 503, areaMax: 513, priceAed: 565_747 },
      { cat: '2' as const, title: '2-Bedroom Family Suite', subtitle: '2-Yr Post-Handover or 25% Cash Off', areaMin: 1250, priceAed: 1_180_000 },
    ]],
    ['faradis-tower-by-tiger', 'Faradis Tower by Tiger', 'Faradis Tower', 'Al Mamzar, Sharjah', 'Sharjah', 745_000, 'Q1 2027', '2027-02-28', '20/80 Handover', 'Near-Completion Feb 2027 · 20/80 Handover Plan or 10% Cash Off', [
      { cat: '1' as const, title: '1-Bedroom Sea-Corridor Suite', subtitle: '20% Booking · 80% Feb 2027 Handover', areaMin: 760, priceAed: 745_000 },
      { cat: '2' as const, title: '2-Bedroom Waterfront Apartment', subtitle: '10% Cash Discount Available', areaMin: 1220, priceAed: 1_195_000 },
    ]],
    ['tiger-sky-tower-by-tiger', 'Tiger Sky Tower by Tiger', 'Tiger Sky Tower', 'Business Bay', 'Dubai', 3_169_607, 'Q4 2028', '2028-12-31', '50/50 (4-Yr PHP)', '96 Live Units · Record-Setting Highest Rainforest & Infinity Pool · Up to 30% Cash Off', [
      { cat: '1' as const, title: '1-Bedroom (10 Live · 873–912 sq ft)', subtitle: 'From AED 3,169,607 · 4-Yr PHP or 30% Cash Off', areaMin: 873, areaMax: 912, priceAed: 3_169_607 },
      { cat: '2' as const, title: '2-Bedroom (54 Live · 1,400–1,570 sq ft)', subtitle: 'From AED 4,465,170', areaMin: 1400, areaMax: 1570, priceAed: 4_465_170 },
      { cat: '3+' as const, title: '3-Bedroom (29 Live · 1,914–2,576 sq ft)', subtitle: 'From AED 5,952,322', areaMin: 1914, areaMax: 2576, priceAed: 5_952_322 },
      { cat: 'ph' as const, title: 'Sky Penthouse (Unit 8502 · 11,999 sq ft)', subtitle: 'Floor 85 · AED 66,141,902', areaMin: 11999, priceAed: 66_141_902 },
    ]],
    ['volga-tower-by-tiger', 'Volga Tower by Tiger', 'Volga Tower', 'Jumeirah Village Triangle (JVT)', 'Dubai', 2_008_976, 'Q4 2026', '2026-12-31', '30/70 Ready/Near-Ready', '85 Live Units with Private Pools in JVT · Immediate / Dec 2026 Handover', [
      { cat: '1' as const, title: '1-Bedroom + Pool (15 Live · 784–887 sq ft)', subtitle: 'From AED 2,008,976', areaMin: 784, areaMax: 887, priceAed: 2_008_976 },
      { cat: '2' as const, title: '2-Bedroom + Pool (45 Live · 1,188–1,405 sq ft)', subtitle: 'From AED 2,947,083', areaMin: 1188, areaMax: 1405, priceAed: 2_947_083 },
      { cat: '3+' as const, title: '3-Bedroom + Pool (14 Live · 1,874–2,178 sq ft)', subtitle: 'From AED 4,123,746', areaMin: 1874, areaMax: 2178, priceAed: 4_123_746 },
    ]],
    ['sky-gate-tower-by-tiger', 'Sky Gate Tower by Tiger', 'Sky Gate Tower', 'Jumeirah Village Triangle (JVT)', 'Dubai', 803_216, 'Q1 2028', '2028-03-31', '50/50 (4-Yr PHP)', '35 Live Furnished Units in JVT · 4-Year Post-Handover or 20% Cash Off · Mar 2028', [
      { cat: 'studio' as const, title: 'Studio (4 Live · 308–382 sq ft)', subtitle: 'From AED 803,216', areaMin: 308, areaMax: 382, priceAed: 803_216 },
      { cat: '1' as const, title: '1-Bedroom (23 Live · 650–829 sq ft)', subtitle: 'From AED 1,307,523', areaMin: 650, areaMax: 829, priceAed: 1_307_523 },
      { cat: '2' as const, title: '2-Bedroom (6 Live · 1,215–1,218 sq ft)', subtitle: 'From AED 2,286,441', areaMin: 1215, areaMax: 1218, priceAed: 2_286_441 },
    ]],
    ['jade-tower-by-tiger', 'Jade Tower by Tiger', 'Jade Tower', 'Majan', 'Dubai', 1_264_599, 'Q1 2027', '2027-03-31', '50/50 (4-Yr PHP)', '25 Live Furnished Units in Majan · Near Handover Mar 2027 + 4-Yr Post-Handover', [
      { cat: '1' as const, title: '1-Bedroom (16 Live · 744–938 sq ft)', subtitle: 'From AED 1,264,599', areaMin: 744, areaMax: 938, priceAed: 1_264_599 },
      { cat: '2' as const, title: '2-Bedroom (9 Live · 1,262–1,319 sq ft)', subtitle: 'From AED 1,999,488', areaMin: 1262, areaMax: 1319, priceAed: 1_999_488 },
    ]],
    ['auresta-tower-by-tiger', 'Auresta Tower by Tiger', 'Auresta Tower', 'Jumeirah Village Circle (JVC)', 'Dubai', 821_632, 'Q4 2028', '2028-12-31', '50/50 (4-Yr PHP)', '25 Live High-Rise Units in JVC · 4-Yr Post-Handover or 25% Cash Off · Dec 2028', [
      { cat: 'studio' as const, title: 'Studio (8 Live · 329–371 sq ft)', subtitle: 'From AED 821,632', areaMin: 329, areaMax: 371, priceAed: 821_632 },
      { cat: '1' as const, title: '1-Bedroom (13 Live · 674–683 sq ft)', subtitle: 'From AED 1,470,104', areaMin: 674, areaMax: 683, priceAed: 1_470_104 },
      { cat: '2' as const, title: '2-Bedroom (2 Live · 1,139 sq ft)', subtitle: 'From AED 2,218,097', areaMin: 1139, priceAed: 2_218_097 },
      { cat: '3+' as const, title: 'Duplex 3-Bedroom (2 Live · 2,063 sq ft)', subtitle: 'From AED 4,136,727', areaMin: 2063, priceAed: 4_136_727 },
    ]],
    ['guzel-tower-by-tiger', 'Guzel Tower by Tiger', 'Guzel Tower', 'Jumeirah Village Triangle (JVT)', 'Dubai', 830_726, 'Q4 2027', '2027-12-31', '30/70 (20% Cash Off)', '21 Live Twin-Tower Units in JVT · 30/70 Handover Plan or 20% Cash Off · Dec 2027', [
      { cat: 'studio' as const, title: 'Studio (8 Live · 323–350 sq ft)', subtitle: 'From AED 830,726', areaMin: 323, areaMax: 350, priceAed: 830_726 },
      { cat: '1' as const, title: '1-Bedroom (7 Live · 678–753 sq ft)', subtitle: 'From AED 1,423,170', areaMin: 678, areaMax: 753, priceAed: 1_423_170 },
      { cat: '2' as const, title: '2-Bedroom (6 Live · 1,071–1,075 sq ft)', subtitle: 'From AED 2,191,449', areaMin: 1071, areaMax: 1075, priceAed: 2_191_449 },
    ]],
    ['red-square-by-tiger', 'Red Square Tower by Tiger', 'Red Square Tower', 'Jumeirah Village Triangle (JVT)', 'Dubai', 1_368_906, 'Q4 2026', '2026-12-31', '30/70 Near-Ready', 'Final 8 Furnished Units in JVT · Immediate / Dec 2026 Handover · 10% Cash Off', [
      { cat: '1' as const, title: '1-Bedroom (5 Live · 652–917 sq ft)', subtitle: 'From AED 1,368,906', areaMin: 652, areaMax: 917, priceAed: 1_368_906 },
      { cat: '2' as const, title: '2-Bedroom (3 Live · 915–923 sq ft)', subtitle: 'From AED 1,872,168', areaMin: 915, areaMax: 923, priceAed: 1_872_168 },
    ]],
  ] as const).map(([slug, title, shortName, comm, emirate, fromPrice, handover, hoDate, plan, tagline, units]): PartnerCompactSeed => ({
    slug,
    title,
    shortName,
    developerCode: 'TIGER',
    developerName: 'Tiger Properties',
    community: comm,
    emirate,
    tagline,
    heroEmoji: '🏙️',
    statusBadge: `LIVE TIGER INVENTORY · ${plan}`,
    fromPriceAed: fromPrice,
    handover,
    handoverDate: hoDate,
    paymentPlan: plan,
    paymentPlanSummary: `${plan} · Cash Discounts 10%–30% Off List · Handover ${handover}`,
    configuration: `Tiger Properties · ${comm}`,
    totalUnitsLabel: `${units.map(u => u.title.split(' (')[0]).join(', ')}`,
    roiPercent: 8.6,
    unitMix: units.map(u => u.title.split(' (')[0]).join(', '),
    furnishing: 'Fully Furnished',
    description: `${title} by Tiger Properties in ${comm}, ${emirate} — featuring live verified unit prices and multi-tier payment plans (including post-handover and up to 25%–30% full-cash discounts) curated exclusively with SWK Properties client support.`,
    highlights: ['Live Verified Unit Inventory', `${plan} Structure`, '10%–30% Cash Discount Options', 'Fully Furnished High-Rise', 'Health Club & Resort Pool', '0% Buyer Commission'],
    units: [...units],
    milestones: [
      { pct: 10, label: 'Booking Deposit (+ DLD/Reg)', timing: 'Immediate', phase: 'book' },
      { pct: 40, label: 'Construction Instalments', timing: `To ${handover}`, phase: 'mid' },
      { pct: 10, label: 'On Key Handover', timing: handover, phase: 'hand' },
      { pct: 40, label: 'Post-Handover Instalments (or Cash Discount)', timing: '2–4 Years Post-Handover', phase: 'after' },
    ],
    amenities: [{ key: 'tiger', label: 'Tower Lifestyle', items: ['Swimming Pool & Leisure Deck', 'Fully Equipped Health Club', 'Jogging Track & Kids Play Zone', 'Fully Furnished Turnkey Delivery', '24/7 Concierge & Security'] }],
    destinations: DXB_CENTRAL_DEST,
    dldProof: [{ metric: plan, label: 'Flexible Payment Options', sub: 'Multi-tier post-handover & cash discounts' }, { metric: handover, label: 'Target Handover', sub: 'Backed by 270+ delivered Tiger towers' }],
    eoiTiers: [{ label: 'Reservation Deposit', amount: '10% Booking' }, { label: 'Full Cash Promo', amount: '10% – 30% Discount' }],
    eoiNote: 'Confirm real-time unit availability and discount tier directly through SWK Properties (+971 55 155 4680).',
    mapCoords: emirate === 'Dubai' ? [25.061, 55.205] : [25.335, 55.388],
  })),

  // ================= WASL PROPERTIES (ALL LIVE DEC 2026 FREEHOLD PROJECTS) =================
  ...([
    ['nine-collective-by-wasl', 'Nine Collective by Wasl', 'Nine Collective', 'Wasl 1, Al Kifaf', 'AL_KIFAF', 4_498_000, 'Q4 2029', '2029-12-31', '60/40', 'Government-Backed Ultra-Spacious 2BR, 3BR & 4BR Residences Overlooking Zabeel Park', true, [
      { cat: '2' as const, title: '2-Bedroom Residence (1,949–2,153 sq ft)', subtitle: 'Type A1/A3/B1 · From AED 4,498,000', areaMin: 1949, areaMax: 2153, priceAed: 4_498_000 },
      { cat: '3+' as const, title: '3-Bedroom Residence', subtitle: 'Panoramic Zabeel Park & Skyline Views', areaMin: 2780, areaMax: 3120, priceAed: 8_480_000 },
      { cat: '3+' as const, title: '4-Bedroom Signature Residence', subtitle: 'Ultra-Prime Wasl 1 Collection', areaMin: 3850, areaMax: 4200, priceAed: 13_312_000 },
    ]],
    ['avenue-park-towers-by-wasl', 'Avenue Park Towers by Wasl', 'Avenue Park Towers', 'Wasl 1, Al Kifaf', 'AL_KIFAF', 2_118_777, 'Q3 2029', '2029-09-30', '60/40', 'Direct Metro & Zabeel Park Frontage · 1BR From AED 2.12M to 4BR Duplex AED 22.84M', true, [
      { cat: '1' as const, title: '1-Bedroom Type A (812 sq ft)', subtitle: '5% Downpayment · From AED 2,118,777', areaMin: 812, priceAed: 2_118_777 },
      { cat: '2' as const, title: '2-Bedroom & 2BR+Maid (1,174–1,430 sq ft)', subtitle: 'From AED 3,083,777', areaMin: 1174, areaMax: 1430, priceAed: 3_083_777 },
      { cat: '3+' as const, title: '3BR & 4BR Sky Duplexes', subtitle: 'Up to AED 22,844,777 · Iconic Park Views', areaMin: 2100, areaMax: 4800, priceAed: 6_250_000 },
    ]],
    ['avenue-park-towers-ii', 'Avenue Park Towers II by Wasl', 'Avenue Park Towers II', 'Wasl 1, Al Kifaf', 'AL_KIFAF', 1_931_777, 'Q4 2029', '2029-12-31', '60/40', 'Phase II Launch · 50+ Live Units · 1BR From AED 1.93M · Direct Max Metro Link', false, [
      { cat: '1' as const, title: '1-Bedroom Residence (857–1,506 sq ft)', subtitle: 'Live Units #510, #306, #308 · From AED 1,931,777', areaMin: 857, areaMax: 1506, priceAed: 1_931_777 },
      { cat: '2' as const, title: '2-Bedroom Residence', subtitle: 'From AED 3,010,000', areaMin: 1220, areaMax: 1480, priceAed: 3_010_000 },
      { cat: '3+' as const, title: '3BR & 4BR Duplex Collection', subtitle: 'Up to AED 17,769,777', areaMin: 2400, areaMax: 4400, priceAed: 6_850_000 },
    ]],
    ['cedarwood-estates-south-by-wasl', 'Cedarwood Estates South by Wasl', 'Cedarwood Estates South', 'Jumeirah Golf Estates', 'JGE', 12_800_000, 'Q1 2029', '2029-03-31', '50/50', 'Ultra-Prime 4, 5 & 6BR Standalone Golf Villas in JGE · 50/50 Plan · Q1 2029', true, [
      { cat: 'villa' as const, title: '4-Bedroom Golf Villa (6,085 BUA · 6,387 Plot)', subtitle: 'Unit V-126 Series · 10% Down · From AED 12,800,000', areaMin: 6085, areaMax: 6400, priceAed: 12_800_000 },
      { cat: 'villa' as const, title: '5-Bedroom Championship Villa', subtitle: 'Private Pool & Fairway Views', areaMin: 7400, areaMax: 8200, priceAed: 18_500_000 },
      { cat: 'villa' as const, title: '6-Bedroom Grand Estate Mansion', subtitle: 'Up to AED 28,690,000 · Prime JGE Plot', areaMin: 9800, areaMax: 11200, priceAed: 28_690_000 },
    ]],
    ['pinewood-estates-by-wasl', 'Pinewood Estate Homes by Wasl', 'Pinewood Estates', 'Jumeirah Golf Estates', 'JGE', 5_678_777, 'Q4 2028', '2028-12-31', '80/20', '3BR & 4BR Luxury Golf Townhouses in Jumeirah Golf Estates · From AED 5.68M', true, [
      { cat: 'villa' as const, title: '3-Bedroom Estate Townhouse (3,438 BUA)', subtitle: 'Unit S-TH002 Series · From AED 5,678,777', areaMin: 3438, areaMax: 3650, priceAed: 5_678_777 },
      { cat: 'villa' as const, title: '4-Bedroom Middle & Corner Townhouse', subtitle: 'Up to AED 9,094,777 · Private Garden', areaMin: 4100, areaMax: 4650, priceAed: 7_450_000 },
    ]],
    ['boulevard-park-1', 'Boulevard Park 1 by Wasl', 'Boulevard Park 1', 'Wasl Gate', 'WASLGATE', 1_414_000, 'Q2 2030', '2030-06-30', '60/40', 'Metro-Linked Wasl Gate Living Next to Festival Plaza · 1BR From AED 1.41M', false, [
      { cat: '1' as const, title: '1-Bedroom (840–1,013 sq ft)', subtitle: '10% Downpayment · From AED 1,414,000', areaMin: 840, areaMax: 1013, priceAed: 1_414_000 },
      { cat: '2' as const, title: '2-Bedroom & 2BR Duplex', subtitle: 'Up to AED 3,546,000', areaMin: 1240, areaMax: 1750, priceAed: 1_940_000 },
    ]],
    ['boulevard-park-2', 'Boulevard Park 2 by Wasl', 'Boulevard Park 2', 'Wasl Gate', 'WASLGATE', 1_569_000, 'Q4 2029', '2029-12-31', '60/40', 'Park-Facing 1BR, 2BR, Duplexes & 3BR Penthouses at Wasl Gate · From AED 1.57M', false, [
      { cat: '1' as const, title: '1-Bedroom (936–1,028 sq ft)', subtitle: '10% Downpayment · From AED 1,569,000', areaMin: 936, areaMax: 1028, priceAed: 1_569_000 },
      { cat: '2' as const, title: '2-Bedroom & 2BR Duplex (1,292+ sq ft)', subtitle: 'From AED 2,257,000', areaMin: 1292, areaMax: 1850, priceAed: 2_257_000 },
      { cat: '3+' as const, title: '3BR Duplex & Penthouse / 4BR Duplex', subtitle: 'Up to AED 8,359,000', areaMin: 2250, areaMax: 3600, priceAed: 4_850_000 },
    ]],
    ['hillside-residences-by-wasl', 'Hillside Residences by Wasl', 'Hillside Residences', 'Wasl Gate', 'WASLGATE', 2_310_000, 'Q3 2027', '2027-09-30', '40/60', '40/60 Handover Plan · Near-Delivery Q3 2027 · 2BR & 3BR Duplexes in Wasl Gate', true, [
      { cat: '2' as const, title: '2-Bedroom Residence (1,245–1,253 sq ft)', subtitle: '40/60 Plan · From AED 2,310,000', areaMin: 1245, areaMax: 1253, priceAed: 2_310_000 },
      { cat: '3+' as const, title: '2BR & 3BR Sky Duplex', subtitle: 'Up to AED 5,300,777 · Q3 2027 / Q1 2028', areaMin: 1950, areaMax: 2650, priceAed: 3_650_000 },
    ]],
    ['one-residences-by-wasl', '1 Residences by Wasl', '1 Residences', 'Wasl 1, Al Kifaf', 'AL_KIFAF', 2_357_755, 'Q4 2026', '2026-12-31', 'Ready / Post-Handover', 'Ready Iconic Twin Towers Directly Overlooking Zabeel Park & Max Metro · From AED 2.36M', true, [
      { cat: '1' as const, title: '1-Bedroom East Tower (924 sq ft)', subtitle: '10% Down · From AED 2,357,755', areaMin: 924, priceAed: 2_357_755 },
      { cat: '2' as const, title: '2-Bedroom East Tower (1,273 sq ft)', subtitle: 'From AED 3,281,203', areaMin: 1273, priceAed: 3_281_203 },
      { cat: '3+' as const, title: '3-Bedroom Panoramic Park Residence', subtitle: 'Up to AED 4,744,796', areaMin: 1850, priceAed: 4_744_796 },
    ]],
    ['park-gate-residences-by-wasl', 'Park Gate Residences by Wasl', 'Park Gate Residences', 'Wasl 1, Al Kifaf', 'AL_KIFAF', 3_336_777, 'Q4 2026', '2026-12-31', 'Ready / Developer Plan', 'Flagship Ready 2-Bedroom Residence (1,552 sq ft) Directly on Zabeel Park', true, [
      { cat: '2' as const, title: '2-Bedroom Block B (#1210 · 1,552 sq ft)', subtitle: 'Prime Zabeel Park Frontage · AED 3,336,777', areaMin: 1552, priceAed: 3_336_777 },
    ]],
  ] as const).map(([slug, title, shortName, comm, commCode, fromPrice, handover, hoDate, plan, tagline, seedInOs, units]): PartnerCompactSeed => ({
    slug,
    title,
    shortName,
    developerCode: 'WASL',
    developerName: 'Wasl Properties',
    community: comm,
    communityCode: commCode,
    tagline,
    heroEmoji: commCode === 'JGE' ? '⛳' : '🌳',
    statusBadge: `GOVERNMENT-BACKED WASL · LIVE FREEHOLD INVENTORY`,
    fromPriceAed: fromPrice,
    handover,
    handoverDate: hoDate,
    paymentPlan: plan,
    paymentPlanSummary: `${plan} Official Wasl Schedule · Handover ${handover}`,
    configuration: `Wasl Properties · ${comm}`,
    totalUnitsLabel: `${units.map(u => u.title.split(' (')[0]).join(' · ')}`,
    roiPercent: commCode === 'JGE' ? 7.2 : 8.1,
    unitMix: units.map(u => u.title.split(' (')[0]).join(', '),
    description: `${title} by Dubai government-backed master developer Wasl Properties in ${comm} — backed by live verified freehold inventory (Dec 2026 sheet) with direct Zabeel Park, Metro, or Jumeirah Golf Estates fairway frontage and 0% buyer fee through SWK Properties.`,
    highlights: ['Government-Backed Master Developer', 'Live Verified Freehold Inventory', commCode === 'JGE' ? 'Championship Earth & Fire Golf' : 'Direct Dubai Metro & Park Access', `${plan} Official Schedule`, '0% Buyer Commission'],
    units: [...units],
    milestones: plan === '40/60'
      ? [{ pct: 10, label: 'Booking (+ 4% DLD)', timing: 'Immediate', phase: 'book' }, { pct: 30, label: 'During Construction', timing: `To ${handover}`, phase: 'mid' }, { pct: 60, label: 'On Handover', timing: handover, phase: 'hand' }]
      : plan === '50/50'
        ? [{ pct: 10, label: 'Booking (+ 4% DLD)', timing: 'Immediate', phase: 'book' }, { pct: 40, label: 'During Construction', timing: `To ${handover}`, phase: 'mid' }, { pct: 50, label: 'On Handover', timing: handover, phase: 'hand' }]
        : [{ pct: 10, label: 'Booking (+ 4% DLD)', timing: 'Immediate', phase: 'book' }, { pct: 50, label: 'Construction Milestones', timing: `To ${handover}`, phase: 'mid' }, { pct: 40, label: 'On Handover', timing: handover, phase: 'hand' }],
    amenities: [{ key: 'wasl', label: 'Master Community', items: commCode === 'JGE' ? ['Championship Golf Courses', 'Private Clubhouse & Dining', 'Tennis & Wellness Academy', 'Gated Botanical Parks', '24/7 Estate Security'] : ['Direct Dubai Metro Station', 'Zabeel Park / Central Park Access', 'Resort Swimming Pool & Gym', 'Festival Plaza / Boulevard Retail', '24/7 Concierge & Parking'] }],
    destinations: [
      { name: commCode === 'JGE' ? 'Earth & Fire Golf Clubhouses' : 'Dubai Metro Station', mins: 3, note: 'Direct community connectivity' },
      { name: 'DIFC & Sheikh Zayed Road', mins: 10, note: 'Direct business corridor' },
      { name: 'Downtown Dubai & Dubai Mall', mins: 12, note: 'Central retail & landmarks' },
      { name: 'Dubai International Airport (DXB)', mins: 14, note: 'Fast international access' },
    ],
    dldProof: [{ metric: 'Gov-Backed', label: 'Wasl Asset Management', sub: 'Dubai’s flagship sovereign master developer' }, { metric: handover, label: 'Handover Target', sub: `${plan} official schedule` }],
    eoiTiers: [{ label: 'Booking Deposit', amount: '5% – 10% Downpayment' }, { label: 'DLD Registration', amount: '4% Oqood Fee' }],
    eoiNote: 'Request unit-level availability from Wasl’s latest Dec 2026 Freehold Inventory directly via SWK Properties.',
    mapCoords: commCode === 'JGE' ? [25.021, 55.206] : commCode === 'WASLGATE' ? [25.025, 55.119] : [25.236, 55.298],
    seedInOs,
    propertyType: commCode === 'JGE' ? 'Villa' : 'Apartment',
  })),
]

export const PARTNER_LAUNCH_PROFILES: readonly FlagshipShowcaseProfile[] = SEEDS.map(buildProfile)
