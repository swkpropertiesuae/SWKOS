import type {
  LegacyPromoTypology,
  ShowcaseAmenityGroup,
  ShowcaseDestination,
  ShowcaseMilestone,
  ShowcaseUnit,
} from '../../../shared/offplan-showcase'

export interface FlagshipShowcaseProfile {
  slug: string
  aliases?: string[]
  title: string
  shortName: string
  developerCode: string
  developerName: string
  community: string
  communityCode?: string
  emirate: string
  tagline: string
  heroEmoji: string
  statusBadge: string
  promoHeadline: string
  fromPriceAed: number
  handover: string
  handoverDate: string
  paymentPlan: string
  paymentPlanSummary: string
  configuration: string
  totalUnitsLabel: string
  totalUnits?: number
  dldProjectNo?: string | null
  constructionPct?: number | null
  roiPercent: number
  unitMix: string
  tenure?: string
  furnishing?: string
  description: string
  highlights: string[]
  photos: Array<{ url: string; title: string; category: string }>
  floorPlans: Array<{ url: string; title: string; category: string }>
  ogImage?: string
  videoUrl: string | null
  reelUrl?: string | null
  brochureUrl: string | null
  paymentPlanPdfUrl: string | null
  pptUrl: string | null
  tourUrl?: string | null
  dldProof: Array<{ metric: string; label: string; sub: string }>
  units: ShowcaseUnit[]
  legacyTypologies?: LegacyPromoTypology[]
  amenityGroups: ShowcaseAmenityGroup[]
  milestones: ShowcaseMilestone[]
  dldFeePct?: number
  adminFeeNote?: string
  goldenVisaBundle?: {
    enabled: boolean
    title: string
    subtitle: string
    totalPriceAed: number
    items: string[]
    note: string
  } | null
  mapCoords: [number, number] | null
  locationSummary: string
  locationHighlights: string[]
  destinations: ShowcaseDestination[]
  eoi: {
    headline: string
    subtitle: string
    tiers: Array<{ label: string; amount: string }>
    priorityNote: string
  }
  /** If true, seed into `properties` via seedShowcaseLaunches() when not already present (preserving project_page_url = null). */
  seedInOs?: boolean
  propertyType?: string
}

const P = '/media/launches/kyomi-by-anax'

export const KYOMI_BY_ANAX_PROFILE: FlagshipShowcaseProfile = {
  slug: 'kyomi-by-anax',
  aliases: ['kyomi', 'kyomi-residences', 'kyomi-residences-by-anax'],
  title: 'KYOMI Residences by ANAX',
  shortName: 'KYOMI Residences',
  developerCode: 'ANAX',
  developerName: 'ANAX Developments',
  community: 'Warsan Fourth (International City Phase 2)',
  communityCode: 'ICITY',
  emirate: 'Dubai',
  tagline: 'Live Close to Everything — Boutique Modern Living in Warsan Fourth, Dubai',
  heroEmoji: '🏙️',
  statusBadge: 'OFFICIAL LAUNCH · EOI OPEN · DLD #3575',
  promoHeadline: 'Studios from AED 560K · 1BR from AED 921.5K · 2BR from AED 1.60M · 30/70 Launch Plan',
  fromPriceAed: 560_000,
  handover: 'Q4 2027',
  handoverDate: '2027-12-31',
  paymentPlan: '30/70',
  paymentPlanSummary: '30/70 Launch Plan · 10% Booking · 10% Month 1 · 5% Mar 2027 · 5% Sep 2027 · 70% Handover (Q4 2027)',
  configuration: 'G + P + 6 Boutique Tower',
  totalUnitsLabel: '120 Residences + 3 Ground Retail',
  totalUnits: 123,
  dldProjectNo: '3575',
  constructionPct: null,
  roiPercent: 8.6,
  unitMix: 'Studio, 1BR, 2BR Residences & Ground Retail',
  tenure: 'Freehold',
  furnishing: 'Fully Equipped Kitchens · Smart Living',
  description:
    'KYOMI Residences by ANAX Developments is a low-density G+P+6 boutique residential and mixed-use address in Warsan Fourth (International City Phase 2), Dubai (DLD Registered Project #3575). Comprising 120 contemporary Studio, 1-Bedroom, and 2-Bedroom apartments plus 3 ground-floor retail outlets, KYOMI blends Japanese-inspired calm with sunlit architectural geometry, a landscaped courtyard resort pool, rooftop twilight cinema, panoramic glass gym, and an investor-friendly 30/70 payment plan ahead of Q4 2027 handover.',
  highlights: [
    'Resort Swimming Pool & Pergola Deck',
    'Rooftop Open-Air Amphitheatre & Cinema',
    'Panoramic Glass Indoor & Outdoor Gym',
    'Outdoor Yoga Deck & Zen Garden',
    '5 Min to Upcoming Blue Line Metro',
    'Only 30% During Construction (30/70 Plan)',
    'Grand Marble Lobby',
    '3 Ground-Level Retail Outlets',
  ],
  photos: [
    { url: `${P}/r01-facade-day.webp`, title: 'KYOMI Residences — Architectural Daylight Facade', category: 'Exterior' },
    { url: `${P}/r02-facade-twilight.webp`, title: 'Twilight Illuminated Elevation', category: 'Exterior' },
    { url: `${P}/r03-courtyard-pool.webp`, title: 'Courtyard & Poolside Facade', category: 'Exterior' },
    { url: `${P}/r04-pool-deck.webp`, title: 'Resort Pool, Kids Pool & Timber Pergola', category: 'Amenities' },
    { url: `${P}/r05-rooftop-cinema.webp`, title: 'Twilight Rooftop Amphitheatre & Cinema', category: 'Amenities' },
    { url: `${P}/r06-fitness-gym.webp`, title: 'Panoramic Glass Fitness Studio', category: 'Amenities' },
    { url: `${P}/r07-grand-lobby.webp`, title: 'Grand Marble Reception Lobby', category: 'Arrival' },
    { url: `${P}/r08-residents-lounge.webp`, title: 'Designer Residents Lounge', category: 'Arrival' },
    { url: `${P}/r09-living-kitchen.webp`, title: 'Open-Plan Living & Equipped Kitchen', category: 'Interiors' },
    { url: `${P}/r10-balcony-living.webp`, title: 'Full-Height Glazing & Deep Balcony', category: 'Interiors' },
    { url: `${P}/r11-master-bedroom.webp`, title: 'Master Suite & Illuminated Wardrobe', category: 'Interiors' },
    { url: `${P}/r12-spa-bathroom.webp`, title: 'Travertine & Matte-Black Spa Bath', category: 'Interiors' },
  ],
  floorPlans: [
    { url: `${P}/fp-studio-1.webp`, title: 'Studio — Type 1 (385 – 430 sq ft)', category: 'Studio' },
    { url: `${P}/fp-studio-2.webp`, title: 'Studio — Type 2 (411 – 540 sq ft)', category: 'Studio' },
    { url: `${P}/fp-1br-1.webp`, title: '1 Bedroom — Type 1 (796 – 899 sq ft)', category: '1 Bedroom' },
    { url: `${P}/fp-1br-2.webp`, title: '1 Bedroom — Type 2 (971 – 1,151 sq ft)', category: '1 Bedroom' },
    { url: `${P}/fp-1br-3.webp`, title: '1 Bedroom — Type 3 (776 – 802 sq ft)', category: '1 Bedroom' },
    { url: `${P}/fp-1br-4.webp`, title: '1 Bedroom — Type 4 (768 – 1,140 sq ft · Wrap Balcony)', category: '1 Bedroom' },
    { url: `${P}/fp-1br-5.webp`, title: '1 Bedroom — Type 5 (803 sq ft · Limited 1-of-1)', category: '1 Bedroom' },
    { url: `${P}/fp-1br-6.webp`, title: '1 Bedroom — Type 6 (912 sq ft · 6th Floor Terrace)', category: '1 Bedroom' },
    { url: `${P}/fp-2br-1.webp`, title: '2 Bedroom — Type 1 (1,295 sq ft · Corner)', category: '2 Bedroom' },
    { url: `${P}/fp-2br-2.webp`, title: '2 Bedroom — Type 2 (1,363 sq ft · Flagship Corner)', category: '2 Bedroom' },
    { url: `${P}/fp-retail.webp`, title: 'Ground Retail Outlets 1–3 (1,348 sq ft)', category: 'Retail' },
  ],
  ogImage: `${P}/og.jpg`,
  videoUrl: `${P}/film.mp4`,
  reelUrl: `${P}/reel.mp4`,
  brochureUrl: `${P}/brochure.pdf`,
  paymentPlanPdfUrl: `${P}/payment-plan.pdf`,
  pptUrl: `${P}/presentation.pptx`,
  tourUrl: null,
  dldProof: [
    { metric: 'DLD #3575', label: 'Registered Escrow Project', sub: 'Officially registered with Dubai Land Department (June 2026)' },
    { metric: '30 / 70', label: 'Investor-Weighted Plan', sub: 'Only 30% during construction · 70% payable on Q4 2027 handover' },
    { metric: '5 Min', label: 'Blue Line Metro Corridor', sub: 'Positioned in Warsan Fourth beside 30+ Academic City universities' },
    { metric: 'AED 560K', label: 'Accessible Freehold Entry', sub: 'Boutique 120-residence building with 0% primary buyer fee' },
  ],
  units: [
    {
      id: 'studio-t1',
      category: 'studio',
      title: 'Studio — Type 1',
      subtitle: 'Efficient boutique residence with deep curved balcony & equipped kitchen',
      view: 'Pool & Community View',
      levels: 'Floors 1 – 6',
      areaMinSqft: 385,
      areaMaxSqft: 430,
      internalSqft: 318,
      balconySqft: 67,
      priceAed: 560_000,
      pricePerSqft: 1455,
      unitsCount: 55,
      features: ['Fully Equipped Kitchen', 'Curved Balcony', 'Full-Height Glazing', 'Smart Storage'],
      floorPlans: [{ url: `${P}/fp-studio-1.webp`, label: 'Studio Type 1 (385–430 sq ft)', areaSqft: 385, internalSqft: 318, balconySqft: 67, view: 'Pool & Community View' }],
    },
    {
      id: 'studio-t2',
      category: 'studio',
      title: 'Studio — Type 2',
      subtitle: 'Expanded studio layout with generous outdoor terrace',
      view: 'Skyline & Community View',
      levels: 'Floors 1 – 6',
      areaMinSqft: 411,
      areaMaxSqft: 540,
      internalSqft: 345,
      balconySqft: 115,
      priceAed: 595_000,
      pricePerSqft: 1448,
      unitsCount: 7,
      features: ['Expanded Terrace', 'Equipped Kitchen', 'Built-in Wardrobes', 'High Ceilings'],
      floorPlans: [{ url: `${P}/fp-studio-2.webp`, label: 'Studio Type 2 (411–540 sq ft)', areaSqft: 411, internalSqft: 345, balconySqft: 115, view: 'Skyline & Community View' }],
    },
    {
      id: '1br-t1',
      category: '1',
      title: '1 Bedroom — Type 1',
      subtitle: 'Bright open-plan 1-bedroom suite with dual living zones',
      view: 'Community View',
      levels: 'Floors 1 – 6',
      areaMinSqft: 796,
      areaMaxSqft: 899,
      internalSqft: 585,
      balconySqft: 211,
      priceAed: 921_500,
      pricePerSqft: 1158,
      unitsCount: 7,
      features: ['Equipped Kitchen', 'Powder Room', 'Deep Balcony', 'En-Suite Bedroom'],
      floorPlans: [{ url: `${P}/fp-1br-1.webp`, label: '1BR Type 1 (796–899 sq ft)', areaSqft: 796, internalSqft: 585, balconySqft: 211, view: 'Community View' }],
    },
    {
      id: '1br-t2',
      category: '1',
      title: '1 Bedroom — Type 2',
      subtitle: 'Signature oversized 1-bedroom with walk-in closet & wide terrace',
      view: 'Pool View',
      levels: 'Floors 1 – 6',
      areaMinSqft: 971,
      areaMaxSqft: 1151,
      internalSqft: 725,
      balconySqft: 246,
      priceAed: 1_045_000,
      pricePerSqft: 1076,
      unitsCount: 20,
      features: ['Walk-in Closet', 'Oversized Layout', '2 Bathrooms', 'Pool Aspect'],
      floorPlans: [{ url: `${P}/fp-1br-2.webp`, label: '1BR Type 2 (971–1,151 sq ft)', areaSqft: 971, internalSqft: 725, balconySqft: 246, view: 'Pool View' }],
    },
    {
      id: '1br-t3',
      category: '1',
      title: '1 Bedroom — Type 3',
      subtitle: 'Smartly proportioned 1-bedroom ideal for high-yield rental demand',
      view: 'Skyline View',
      levels: 'Floors 1 – 6',
      areaMinSqft: 776,
      areaMaxSqft: 802,
      internalSqft: 565,
      balconySqft: 211,
      priceAed: 921_500,
      pricePerSqft: 1188,
      unitsCount: 21,
      features: ['2 Bathrooms', 'Open Kitchen', 'Full-Height Glazing', 'High Yield Layout'],
      floorPlans: [{ url: `${P}/fp-1br-3.webp`, label: '1BR Type 3 (776–802 sq ft)', areaSqft: 776, internalSqft: 565, balconySqft: 211, view: 'Skyline View' }],
    },
    {
      id: '1br-t4',
      category: '1',
      title: '1 Bedroom — Type 4 (Wrap Balcony)',
      subtitle: 'Architectural corner 1BR with 10.3m wrap-around balcony & powder room',
      view: 'Skyline & Community View',
      levels: 'Floors 1 – 6',
      areaMinSqft: 768,
      areaMaxSqft: 1140,
      internalSqft: 539,
      balconySqft: 230,
      priceAed: 935_000,
      pricePerSqft: 1217,
      unitsCount: 6,
      features: ['10.3m Wrap Balcony', 'Guest Powder Room', 'Equipped Kitchen', 'Corner Aspect'],
      floorPlans: [{ url: `${P}/fp-1br-4.webp`, label: '1BR Type 4 (768–1,140 sq ft)', areaSqft: 768, internalSqft: 539, balconySqft: 230, view: 'Skyline & Community View' }],
    },
    {
      id: '1br-t5',
      category: '1',
      title: '1 Bedroom — Type 5',
      subtitle: 'Exclusive single-stack 1-bedroom residence',
      view: 'Pool View',
      levels: 'Upper Level',
      areaMinSqft: 803,
      areaMaxSqft: 803,
      internalSqft: 612,
      balconySqft: 191,
      priceAed: 950_000,
      pricePerSqft: 1183,
      unitsCount: 1,
      features: ['Limited 1-of-1 Layout', 'Equipped Kitchen', 'Private Balcony', 'High Ceilings'],
      floorPlans: [{ url: `${P}/fp-1br-5.webp`, label: '1BR Type 5 (803 sq ft)', areaSqft: 803, internalSqft: 612, balconySqft: 191, view: 'Pool View' }],
    },
    {
      id: '1br-t6',
      category: '1',
      title: '1 Bedroom — Type 6 (6th Floor)',
      subtitle: 'Top-floor 6th-level 1-bedroom residence with 252 sq ft panoramic terrace',
      view: 'Skyline View',
      levels: '6th Floor',
      areaMinSqft: 912,
      areaMaxSqft: 912,
      internalSqft: 660,
      balconySqft: 252,
      priceAed: 995_000,
      pricePerSqft: 1091,
      unitsCount: 1,
      features: ['Top-Floor 6th Level', '252 sq ft Terrace', 'Equipped Kitchen', '2 Bathrooms'],
      floorPlans: [{ url: `${P}/fp-1br-6.webp`, label: '1BR Type 6 (912 sq ft)', areaSqft: 912, internalSqft: 660, balconySqft: 252, view: 'Skyline View' }],
    },
    {
      id: '2br-t1',
      category: '2',
      title: '2 Bedroom — Type 1',
      subtitle: 'Rare boutique 2-bedroom corner family residence (1 of only 2 in tower)',
      view: 'Pool & Skyline View',
      levels: '6th Floor',
      areaMinSqft: 1295,
      areaMaxSqft: 1295,
      internalSqft: 985,
      balconySqft: 310,
      priceAed: 1_600_000,
      pricePerSqft: 1236,
      unitsCount: 1,
      features: ['1 of Only 2 in Tower', 'Twin En-Suite Baths', 'Wrap Terrace', 'Equipped Kitchen'],
      floorPlans: [{ url: `${P}/fp-2br-1.webp`, label: '2BR Type 1 (1,295 sq ft)', areaSqft: 1295, internalSqft: 985, balconySqft: 310, view: 'Pool & Skyline View' }],
    },
    {
      id: '2br-t2',
      category: '2',
      title: '2 Bedroom — Type 2 (Flagship Corner)',
      subtitle: 'Largest residence in KYOMI with sweeping dual-aspect views & walk-in wardrobe',
      view: 'Panoramic Skyline View',
      levels: '6th Floor',
      areaMinSqft: 1363,
      areaMaxSqft: 1363,
      internalSqft: 1035,
      balconySqft: 328,
      priceAed: 1_640_000,
      pricePerSqft: 1203,
      unitsCount: 1,
      features: ['Largest Residence (1,363 sq ft)', 'Walk-in Wardrobe', 'Guest Powder Room', '6th Floor Corner'],
      floorPlans: [{ url: `${P}/fp-2br-2.webp`, label: '2BR Type 2 (1,363 sq ft)', areaSqft: 1363, internalSqft: 1035, balconySqft: 328, view: 'Panoramic Skyline View' }],
    },
    {
      id: 'retail-g',
      category: 'retail',
      title: 'Ground-Level Retail Space',
      subtitle: 'High-visibility street-front retail serving 120+ residences & Warsan Fourth',
      view: 'Boulevard Frontage',
      levels: 'Ground Floor',
      areaMinSqft: 1348,
      areaMaxSqft: 1348,
      internalSqft: 1348,
      balconySqft: 0,
      priceAed: null,
      unitsCount: 3,
      features: ['Street-Front Exposure', 'High Ceiling Shell', 'Dedicated Drop-off', 'Limited 3 Units'],
      floorPlans: [{ url: `${P}/fp-retail.webp`, label: 'Ground Retail 1–3 (1,348 sq ft)', areaSqft: 1348, view: 'Boulevard Frontage' }],
    },
  ],
  amenityGroups: [
    {
      key: 'pool',
      label: 'Pool & Leisure',
      image: `${P}/r04-pool-deck.webp`,
      items: ['Resort Swimming Pool', 'Dedicated Kids Pool', 'Sun Lounger Deck', 'Timber Pergola Dining Lounge', 'Poolside Showers & Changing Rooms'],
    },
    {
      key: 'fitness',
      label: 'Fitness & Wellness',
      image: `${P}/r06-fitness-gym.webp`,
      items: ['Panoramic Glass Indoor Gym', 'Outdoor Fitness Station', 'Outdoor Yoga Deck', 'Landscaped Zen Garden', 'Jogging & Walking Path'],
    },
    {
      key: 'social',
      label: 'Social & Cinema',
      image: `${P}/r05-rooftop-cinema.webp`,
      items: ['Rooftop Open-Air Amphitheatre', 'Outdoor Twilight Cinema', 'Designer Residents Lounge', 'Children’s Play Zone'],
    },
    {
      key: 'living',
      label: 'Arrival & Living',
      image: `${P}/r07-grand-lobby.webp`,
      items: ['Grand Marble Reception Lobby', 'Bronze Lift Lobby', '3 Ground-Level Retail Outlets', 'Fully Equipped Kitchens', 'High Ceilings & Full-Height Glazing', '24/7 Security & Covered Parking'],
    },
  ],
  milestones: [
    { pct: 10, label: 'On Booking', timing: 'Immediate reservation (+ 4% DLD)', phase: 'book' },
    { pct: 10, label: '2nd Instalment', timing: '1 Month After Booking', phase: 'mid' },
    { pct: 5, label: 'Construction Milestone', timing: 'March 2027', phase: 'mid' },
    { pct: 5, label: 'Construction Milestone', timing: 'September 2027', phase: 'mid' },
    { pct: 70, label: 'On Completion & Key Handover', timing: 'Q4 2027 (Mortgage Eligible)', phase: 'hand' },
  ],
  dldFeePct: 4,
  adminFeeNote: '4% Dubai Land Department fee + AED 5,000 developer admin + AED 1,100 registration fee payable on booking.',
  goldenVisaBundle: {
    enabled: true,
    title: '10-Year UAE Golden Visa Portfolio Strategy',
    subtitle: 'Combine 2× 1-Bedroom Suites or 1× 2BR + 1× Studio (≥ AED 2.0M Total)',
    totalPriceAed: 2_160_000,
    items: ['2-Bedroom Type 1 (1,295 sq ft · AED 1,600,000)', 'Studio Type 1 (385–430 sq ft · AED 560,000)'],
    note: 'Total portfolio AED 2,160,000 clears the AED 2M UAE 10-Year Golden Visa threshold with just 30% (AED 648,000) paid during construction.',
  },
  mapCoords: [25.1545, 55.4175],
  locationSummary:
    "Master-developed by Nakheel in Warsan Fourth, sitting directly beside Academic City's 30+ universities with immediate access to Sheikh Mohammed Bin Zayed Road (E311), Ras Al Khor Road, and the upcoming Dubai Metro Blue Line station just 5 minutes away.",
  locationHighlights: [
    '5 Min to Blue Line Metro Station',
    'Direct E311 & Ras Al Khor Access',
    '30+ Academic City Universities Next Door',
    'Nakheel Master Community',
  ],
  destinations: [
    { name: 'Life Medical Center, International City', mins: 3, category: 'Healthcare' },
    { name: 'Upcoming Dubai Metro Blue Line Station', mins: 5, category: 'Transport' },
    { name: 'Union Coop, International City', mins: 10, category: 'Retail' },
    { name: 'University of Birmingham, Dubai', mins: 11, category: 'Education' },
    { name: 'Dragon Mart', mins: 11, category: 'Retail' },
    { name: 'Fakeeh University Hospital', mins: 11, category: 'Healthcare' },
    { name: 'Aster Speciality Clinic', mins: 11, category: 'Healthcare' },
    { name: 'City Centre Mirdif', mins: 12, category: 'Retail' },
    { name: 'NMC DIC Clinic & Pharmacy', mins: 12, category: 'Healthcare' },
    { name: 'GEMS Wellington Academy', mins: 16, category: 'Education' },
    { name: 'University of Dubai', mins: 17, category: 'Education' },
    { name: 'Our Own High School, Al Warqa', mins: 17, category: 'Education' },
    { name: 'Dubai Safari Park', mins: 18, category: 'Leisure' },
    { name: 'IMG Worlds of Adventure', mins: 19, category: 'Leisure' },
    { name: 'Dubai International Airport (DXB)', mins: 25, category: 'Transport' },
    { name: 'Dubai Mall & Downtown Dubai', mins: 26, category: 'Retail' },
    { name: 'Global Village', mins: 26, category: 'Leisure' },
    { name: 'Dubai International Financial Centre (DIFC)', mins: 31, category: 'Transport' },
    { name: 'Kite Beach', mins: 40, category: 'Leisure' },
    { name: 'Al Maktoum International Airport (DWC)', mins: 45, category: 'Transport' },
  ],
  eoi: {
    headline: 'Reserve Priority Allocation',
    subtitle: 'Submit your Expression of Interest directly through SWK Properties with 0% buyer commission and escrow-protected DLD registration.',
    tiers: [
      { label: 'Studio & 1 Bedroom', amount: 'AED 50,000' },
      { label: '2 Bedroom Corner & Retail', amount: 'AED 100,000' },
    ],
    priorityNote:
      'Pay 10% on booking and lock priority floor & view selection ahead of handover in Q4 2027.',
  },
  seedInOs: true,
  propertyType: 'Apartment',
}
