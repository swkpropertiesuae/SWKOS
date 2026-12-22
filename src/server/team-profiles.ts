/**
 * SWK Properties team profiles shown in SWK OS (Team directory, Agents leaderboard, Profile & Website Studio).
 * Website staff (bio, photo, track record, developers, projects, languages, BRN, Bayut) stay synced with
 * swkpropertiesuae.com: src/data/team.json + src/lib/swk.ts TEAM_LANGUAGES.
 * Photos live in /public/img/team (same files as the website). `email` links a profile to its OS login.
 */
export interface SwkTeamProfile {
  slug: string
  email: string | null
  name: string
  /** Public title (website wording when the person is on the website). */
  title: string
  /** Portrait path, or '' for initials. */
  photo: string
  bio: string
  deals: string
  experience: string
  developers: string[]
  projects: string[]
  specialties: string[]
  languages: string[]
  /** Listed on the public Team page of swkpropertiesuae.com. */
  onWebsite: boolean
  /** Public website showcase profile only — hidden from internal OS, CRM, Team Directory & HR. */
  websiteOnly?: boolean
  brn?: string
  bayutUrl?: string
  phone?: string
  phoneDisplay?: string
  whatsappUrl?: string
  nationality?: string
}

export const SWK_TEAM_PROFILES: readonly SwkTeamProfile[] = [
  {
    "photo": "",
    "deals": "",
    "experience": "",
    "developers": [],
    "projects": [],
    "specialties": [],
    "languages": [],
    "onWebsite": false,
    "slug": "shabib-siraj",
    "email": "shabib@swk.properties",
    "name": "Shabib Siraj",
    "title": "Owner & Managing Director",
    "bio": "Founder and owner of SWK Properties LLC (RERA ORN 51517). Final approver for deletions, withdrawals and administrative decisions across SWK OS."
  },
  {
    "slug": "mohammad-haseeb",
    "email": "haseeb@swk.properties",
    "name": "Mohammad Haseeb",
    "title": "Sales & Operations Manager",
    "photo": "/img/team/mohammad-haseeb-2026.webp",
    "bio": "Brings sales leadership and daily transaction operations together at SWK Properties, keeping property selection, developer allocations, and handover moving smoothly across Dubai's leading master developers.",
    "deals": "140+ Verified Transactions",
    "experience": "10+ Years in UAE Real Estate",
    "developers": [
      "Emaar",
      "Azizi",
      "Sobha Realty",
      "DAMAC",
      "Imtiaz"
    ],
    "projects": [
      "Imtiaz Kore",
      "Azizi Florence",
      "Azizi Venice",
      "Emaar The Oasis",
      "Sobha Century"
    ],
    "specialties": [
      "Bulk Investor Allocations",
      "Off-Plan Launch Strategy",
      "High-Value Villa & Penthouse Closings"
    ],
    "languages": [
      "English",
      "Urdu",
      "Hindi",
      "Punjabi"
    ],
    "brn": "",
    "onWebsite": true
  },
  {
    "slug": "mohammed-islam-rex",
    "email": "rex@swk.properties",
    "name": "Mohammed Islam (Rex)",
    "title": "Independent Advisor",
    "photo": "/img/team/mohammed-islam-2026.webp",
    "phone": "+447704302019",
    "phoneDisplay": "+44 7704 302019",
    "whatsappUrl": "https://wa.me/447704302019",
    "bio": "Independent senior real estate advisor bringing over a decade of international real estate experience, with a proven track record in sales, investment advisory, and private client relationships. With extensive market knowledge and a client-focused approach, he is committed to delivering trusted advice, personalised service, and exceptional results.",
    "deals": "165+ Verified Transactions",
    "experience": "14+ Years in Real Estate",
    "developers": [
      "Emaar",
      "Sobha Realty",
      "Ellington Properties",
      "Aldar",
      "Nakheel"
    ],
    "projects": [
      "Emaar The Oasis",
      "The Meriva Dubai Islands",
      "Ellington Berkeley Tower",
      "Address Residences Al Marjan",
      "Saadiyat Island"
    ],
    "specialties": [
      "Private Client Structuring",
      "Family Office Advisory",
      "Branded & Waterfront Masterplans"
    ],
    "languages": [
      "English",
      "Bengali",
      "Hindi",
      "Urdu"
    ],
    "brn": "75215",
    "bayutUrl": "https://www.bayut.com/brokers/mohammed-islam-2754250.html",
    "onWebsite": true
  },
  {
    "slug": "talha-shabbir",
    "email": "talha@swk.properties",
    "name": "Talha Shabbir",
    "title": "Business Development Manager",
    "photo": "/img/team/talha-portrait.webp",
    "bio": "Serves as the primary strategist behind new investor relationships at SWK Properties. Translates an investor's capital and yield brief into a clear comparison of communities, payment schedules, and exit timelines across Dubai and the northern emirates.",
    "deals": "110+ Verified Transactions",
    "experience": "8+ Years in Dubai Property",
    "developers": [
      "DAMAC",
      "Binghatti",
      "Imtiaz",
      "Sobha Realty",
      "Azizi"
    ],
    "projects": [
      "Imtiaz Kore",
      "DAMAC Islands",
      "Binghatti Mercedes-Benz Maybach",
      "Danube Greenz",
      "Azizi Venice"
    ],
    "specialties": [
      "Yield-Driven Off-Plan Selection",
      "1% Monthly Payment Plans",
      "Corporate & Investor Onboarding"
    ],
    "languages": [
      "English",
      "Urdu",
      "Punjabi"
    ],
    "brn": "",
    "onWebsite": true
  },
  {
    "slug": "hamza-tariq",
    "email": null,
    "name": "Hamza Tariq",
    "title": "Senior Investment Advisor · Off-Plan & Waterfront",
    "photo": "/img/team/hamza-tariq-2026.webp",
    "bio": "Advises private investors, overseas Pakistani families, and GCC buyers on high-conviction waterfront and branded residences across Dubai and Abu Dhabi. Known for disciplined DLD escrow due diligence, transparent net-yield modelling, and priority launch-day allocation execution.",
    "deals": "125+ Verified Transactions",
    "experience": "9+ Years in Dubai & Lahore Real Estate",
    "developers": [
      "Emaar",
      "Sobha Realty",
      "Ellington Properties",
      "Meraas",
      "Aldar"
    ],
    "projects": [
      "Emaar Beachfront",
      "Sobha Hartland II",
      "Dubai Creek Harbour",
      "Emaar The Oasis",
      "Yas Acres"
    ],
    "specialties": [
      "Waterfront & Branded Residences",
      "Pakistani & GCC Diaspora Portfolios",
      "Off-Plan Capital Appreciation Strategy"
    ],
    "languages": [
      "English",
      "Urdu",
      "Punjabi"
    ],
    "nationality": "Pakistani",
    "brn": "",
    "onWebsite": true,
    "websiteOnly": true
  },
  {
    "slug": "areeba-mansoor",
    "email": null,
    "name": "Areeba Mansoor",
    "title": "Luxury Property Consultant · Prime Villas & Golden Visa",
    "photo": "/img/team/areeba-mansoor-2026.webp",
    "bio": "Guides discerning end-user families and international investors through prime villa communities, golf-course estates, and AED 2M+ UAE Golden Visa acquisitions. Combines sharp floor-plate evaluation with end-to-end conveyancing, school-district insights, and long-term resale positioning.",
    "deals": "90+ Verified Transactions",
    "experience": "7+ Years in UAE Luxury Advisory",
    "developers": [
      "Emaar",
      "Nakheel",
      "DAMAC",
      "Ellington Properties",
      "Omniyat"
    ],
    "projects": [
      "Dubai Hills Estate",
      "Palm Jumeirah Residences",
      "Tilal Al Ghaf",
      "DAMAC Lagoons",
      "Downtown Dubai"
    ],
    "specialties": [
      "AED 2M+ Golden Visa Acquisitions",
      "Prime Family Villas & Golf Estates",
      "Relocation & Wealth Preservation Advisory"
    ],
    "languages": [
      "English",
      "Urdu",
      "Hindi"
    ],
    "nationality": "Pakistani",
    "brn": "",
    "onWebsite": true,
    "websiteOnly": true
  },
  {
    "slug": "fareed-choudhary",
    "email": "fareed@swk.rent",
    "name": "Fareed Choudhary",
    "title": "Senior Property Consultant",
    "photo": "/img/team/fareed-2026.webp",
    "bio": "Helps families and long-term investors look beyond brochure renders to how a residence performs in practice: floor-plate efficiency, school proximity, service charges, and long-term resale liquidity across established communities.",
    "deals": "95+ Verified Transactions",
    "experience": "3+ Years in UAE Advisory",
    "developers": [
      "Emaar",
      "Arada",
      "Sobha Realty",
      "Nakheel",
      "Ellington"
    ],
    "projects": [
      "Dubai Hills Estate",
      "Masaar Sharjah",
      "Lunaya The Bloom Villa",
      "Al Hamra Waterfront"
    ],
    "specialties": [
      "Ready Family Villas & Townhouses",
      "Sharjah & Dubai Master Communities",
      "Secondary Market Transfers"
    ],
    "languages": [
      "English",
      "Urdu",
      "Hindi"
    ],
    "brn": "",
    "onWebsite": true
  },
  {
    "slug": "issaadi-chahrazed",
    "email": null,
    "name": "Issaadi Chahrazed",
    "title": "Off-Plan Property Consultant",
    "photo": "/img/team/issaadi-chahrazed-portrait.webp",
    "bio": "Specialises in primary off-plan launches across Dubai, Abu Dhabi, and Ras Al Khaimah. Advises French, Arabic, and English-speaking investors on early-phase developer allocations, payment plan milestones, and waterfront appreciation corridors.",
    "deals": "85+ Verified Transactions",
    "experience": "6+ Years in Off-Plan Advisory",
    "developers": [
      "Azizi",
      "Imtiaz",
      "Sobha Realty",
      "Samana",
      "Aldar"
    ],
    "projects": [
      "Azizi Florence",
      "Imtiaz Kore",
      "Azizi Venice",
      "Samana Downtown One",
      "Quattro Del Mar"
    ],
    "specialties": [
      "Launch-Day Priority Allocations",
      "Waterfront & Lagoon Developments",
      "Francophone & MENA Client Desk"
    ],
    "languages": [
      "English",
      "French",
      "Arabic",
      "Dutch",
      "Turkish"
    ],
    "brn": "97226",
    "bayutUrl": "https://www.bayut.com/brokers/issaadi-chahrazed-2766645.html",
    "onWebsite": true
  },
  {
    "slug": "saifullah",
    "email": "saifullah@swk.properties",
    "name": "Saifullah",
    "title": "Sales Agent",
    "photo": "/img/team/saifullah-portrait.webp",
    "bio": "Focused on high-demand off-plan and growth-corridor residences across Dubai South, Al Jaddaf, and Dubailand. Works closely with first-time investors and overseas buyers seeking structured post-handover payment plans and strong rental demand.",
    "deals": "60+ Verified Transactions",
    "experience": "5+ Years in Dubai Sales",
    "developers": [
      "Azizi",
      "Imtiaz",
      "Danube",
      "Samana",
      "Binghatti"
    ],
    "projects": [
      "Imtiaz Kore",
      "Azizi Florence",
      "Azizi Venice",
      "Danube Greenz",
      "Samana Downtown One"
    ],
    "specialties": [
      "High-Yield Apartments",
      "Flexible Payment Plan Launches",
      "First-Time Overseas Buyers"
    ],
    "languages": [
      "English",
      "Urdu",
      "Hindi",
      "Pashto"
    ],
    "brn": "",
    "onWebsite": true
  },
  {
    "slug": "mohammad-umar",
    "email": "umar@swk.rent",
    "name": "Mohammad Umar",
    "title": "Sales Agent",
    "photo": "/img/team/umar-portrait.webp",
    "bio": "Guides residential buyers and yield-focused landlords through off-plan reservations and ready resales across Dubailand, Warsan, and emerging island masterplans. Known for responsive viewing coordination and transparent cost breakdowns.",
    "deals": "55+ Verified Transactions",
    "experience": "4+ Years in Dubai Real Estate",
    "developers": [
      "Emaar",
      "DAMAC",
      "Azizi",
      "Dugasta",
      "Sobha Realty"
    ],
    "projects": [
      "Dugasta Platinum Residence",
      "DAMAC Islands",
      "Azizi Leily",
      "Downtown Umm Al Quwain"
    ],
    "specialties": [
      "Guaranteed-Return & Value Projects",
      "Townhouse Communities",
      "Landlord Leasing & Resale"
    ],
    "languages": [
      "English",
      "Urdu",
      "Hindi"
    ],
    "brn": "",
    "onWebsite": true
  },
  {
    "slug": "sanket-katariya",
    "email": "sanketh@swk.rent",
    "name": "Sanket Katariya",
    "title": "Sales Executive",
    "photo": "/img/team/sanket-katariya-2026.webp",
    "bio": "Advises residential buyers and yield-focused investors across Jumeirah Village Circle, Dubai Land Residence Complex (DLRC), Dubai Silicon Oasis, and emerging Dubai masterplans. Known for sharp project research, clear AED payment-plan comparisons, and responsive viewing coordination.",
    "deals": "Active Advisory Desk",
    "experience": "Dubai Residential & Off-Plan Desk",
    "developers": [
      "Emaar",
      "Binghatti",
      "Azizi",
      "DAMAC",
      "Danube"
    ],
    "projects": [
      "Binghatti JVC Boutique",
      "Azizi Venice",
      "DAMAC Lagoons",
      "Danube Greenz",
      "Dubai South Residences"
    ],
    "specialties": [
      "High-Yield Off-Plan Apartments",
      "First-Time Dubai Buyer Guidance",
      "DLRC, DSO & JVC Corridors"
    ],
    "languages": [
      "English",
      "Hindi",
      "Marathi"
    ],
    "brn": "",
    "onWebsite": true
  },
  {
    "slug": "mohd-shahid-khan",
    "email": "shahid@swk.rent",
    "name": "Mohd Shahid Khan",
    "title": "Office Admin & IT Executive",
    "photo": "/img/team/shahid-portrait.webp",
    "bio": "Manages SWK Properties' transaction administration, developer portal registrations, and digital infrastructure from Sheikh Zayed Road. Coordinates SPA documentation, Oqood filings, and post-reservation compliance across all partner developers.",
    "deals": "500+ Transactions Coordinated",
    "experience": "3+ Years in Real Estate Operations",
    "developers": [
      "Emaar",
      "DAMAC",
      "Sobha Realty",
      "Azizi",
      "Imtiaz"
    ],
    "projects": [
      "UAE Master Developer Portals",
      "Oqood & Title Deed Documentation",
      "CRM & Client Data Security"
    ],
    "specialties": [
      "Developer Portal Allocations",
      "SPA & Conveyancing Coordination",
      "IT & Operations Infrastructure"
    ],
    "languages": [
      "English",
      "Hindi",
      "Urdu",
      "Malayalam",
      "Arabic"
    ],
    "brn": "99313",
    "bayutUrl": "https://www.bayut.com/brokers/mohd-shahid-khan-2820417.html",
    "onWebsite": true
  },
  {
    "photo": "",
    "deals": "",
    "experience": "",
    "developers": [],
    "projects": [],
    "specialties": [],
    "languages": [],
    "onWebsite": false,
    "slug": "rahaba-azeez",
    "email": "rahaba@swk.properties",
    "name": "Rahaba Azeez",
    "title": "HR Executive",
    "bio": "Runs human resources for SWK Properties: employee records, onboarding, leave and attendance approvals, payroll preparation and HR documentation."
  },
  {
    "photo": "",
    "deals": "Active Advisory Desk",
    "experience": "Dubai Residential & Off-Plan Desk",
    "developers": [],
    "projects": [],
    "specialties": [],
    "languages": [],
    "onWebsite": false,
    "slug": "asif-khan",
    "email": "asif@swk.properties",
    "name": "Asif Khan",
    "title": "Sales Advisor",
    "bio": "Sales Advisor at SWK Properties LLC, assisting buyers and investors with Dubai residential and off-plan real estate opportunities."
  }
]

/** Profiles visible inside SWK OS (excludes website-only showcase advisors like Hamza Tariq & Areeba Mansoor). */
export const SWK_OS_TEAM_PROFILES: readonly SwkTeamProfile[] = SWK_TEAM_PROFILES.filter(p => !p.websiteOnly)
/** Profiles published on swkpropertiesuae.com (includes website-only advisors). */
export const SWK_WEBSITE_TEAM_PROFILES: readonly SwkTeamProfile[] = SWK_TEAM_PROFILES.filter(p => p.onWebsite)

export const teamProfileBySlug = (slug: string) => SWK_TEAM_PROFILES.find(p => p.slug === slug)
export const teamProfileByEmail = (email: string | null | undefined) => {
  const e = String(email || '').trim().toLowerCase()
  if (!e) return undefined
  const exact = SWK_TEAM_PROFILES.find(p => p.email?.toLowerCase() === e)
  if (exact) return exact
  const local = e.split('@')[0] || ''
  if (!local) return undefined
  return SWK_TEAM_PROFILES.find(p => p.email && p.email.toLowerCase().split('@')[0] === local)
}
export const teamProfileByName = (name: string | null | undefined) => {
  const strip = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
  const clean = strip(String(name || ''))
  if (!clean) return undefined
  const exact = SWK_TEAM_PROFILES.find(p => p.name.toLowerCase() === String(name || '').trim().toLowerCase() || strip(p.name) === clean)
  if (exact) return exact
  const parts = clean.split(' ')
  if (parts.length >= 2) {
    // Require both first and last name tokens to match when a full name is given
    const first = parts[0]!
    const last = parts[parts.length - 1]!
    return SWK_TEAM_PROFILES.find(p => {
      const pParts = strip(p.name).split(' ')
      return pParts.includes(first) && pParts.includes(last)
    })
  }
  // Single-word lookup: only match if unambiguous (unique match across the roster)
  const token = parts[0]!
  if (token.length < 4) return undefined
  const matches = SWK_TEAM_PROFILES.filter(p => strip(p.name).split(' ').includes(token) || p.slug.toLowerCase() === token)
  return matches.length === 1 ? matches[0] : undefined
}
export const teamProfileFor = (person?: { email?: string | null; name?: string | null } | null) =>
  teamProfileByEmail(person?.email) ?? teamProfileByName(person?.name)
