export interface FooterCompany {
  company_name?: string; company_address?: string; company_phone?: string
  company_email?: string; company_info_email?: string; company_website?: string
  company_trade_license?: string
}

export const SWK_COMPANY_NAME = 'SWK Properties LLC'
export const SWK_COMPANY_ADDRESS = '25th Floor, Al Saqr Business Tower, Sheikh Zayed Road, Dubai, UAE'
export const SWK_COMPANY_PHONE = '+971 56 433 0448'
export const SWK_COMPANY_EMAIL = 'info@swkpropertiesuae.com'
// Mirrors swkpropertiesuae.com (src/lib/swk.ts SITE.hours) and the attendance rules in docs/ATTENDANCE.md.
export const SWK_COMPANY_HOURS = 'Mon–Fri 10:00 AM – 7:00 PM · Sat 10:00 AM – 4:00 PM GST · Sun closed'
export const SWK_RERA_ORN = '51517'
export const SWK_TRADE_LICENSE = '1511391'

/** Phone desks as published on swkpropertiesuae.com (SITE.salesPhone / SITE.phone / SITE.ukAdvisoryPhone). */
export const SWK_DESKS = {
  sales: { label: 'Sales Desk', scope: 'Off-plan, secondary, handover & mortgages', phone: '+971 55 155 4680', whatsapp: 'https://wa.me/971551554680' },
  general: { label: 'General & Leasing Desk', scope: 'Rentals, landlords, management & general enquiries', phone: SWK_COMPANY_PHONE, whatsapp: 'https://wa.me/971564330448' },
  uk: { label: 'UK & International', scope: 'UK & international buyers', phone: '+44 7704 302019', whatsapp: 'https://wa.me/447704302019' },
} as const

/** Official public profiles, as listed on swkpropertiesuae.com (SITE.socials). */
export const SWK_SOCIALS = {
  instagram: 'https://www.instagram.com/swk_properties_dubai/',
  linkedin: 'https://www.linkedin.com/company/swk-properties-llc/',
  facebook: 'https://www.facebook.com/p/SWK-Properties-61578332025615/',
  bayut: 'https://www.bayut.com/companies/s-w-k-properties-109232/',
  dubizzle: 'https://uae.dubizzle.com/property-agencies/s-w-k-properties-300493/',
} as const

export const SWK_OFFICIAL_WEBSITES = [
  'www.swkpropertiesuae.com',
  'www.swk.properties',
  'www.swk.rent',
] as const

export const SWK_OFFICIAL_WEBSITES_TEXT = SWK_OFFICIAL_WEBSITES.join(' · ')

export function normalizeSwkCompanyName(raw?: string | null): string {
  const trimmed = (raw || '').trim()
  if (!trimmed || trimmed.toUpperCase() === 'SWK OS' || trimmed === 'SWK Properties L.L.C') {
    return SWK_COMPANY_NAME
  }
  return trimmed
}

export function normalizeSwkWebsitesText(raw?: string | null): string {
  const cleaned = (raw || '').replace(/^https?:\/\//, '').replace(/\/$/, '').trim()
  if (!cleaned) return SWK_OFFICIAL_WEBSITES_TEXT
  const lower = cleaned.toLowerCase()
  if (SWK_OFFICIAL_WEBSITES.every(domain => lower.includes(domain))) return cleaned
  return SWK_OFFICIAL_WEBSITES_TEXT
}

export function corporateFooterDetails(s: FooterCompany = {}) {
  return {
    name: normalizeSwkCompanyName(s.company_name),
    address: ((s.company_address || '').trim() || SWK_COMPANY_ADDRESS).replace(/Al Saqr Building/i, 'Al Saqr Business Tower'),
    phone: (s.company_phone || '').trim() || SWK_COMPANY_PHONE,
    email: (s.company_info_email || s.company_email || '').trim() || SWK_COMPANY_EMAIL,
    website: normalizeSwkWebsitesText(s.company_website),
    websites: [...SWK_OFFICIAL_WEBSITES],
    orn: SWK_RERA_ORN,
    tradeLicense: (s.company_trade_license || '').trim() || SWK_TRADE_LICENSE,
  }
}

/** The address as the letterhead prints it: building on the first line, street and city on the second. */
export function letterheadAddressLines(address: string): [string, string] {
  const parts = address.split(',').map(p => p.trim()).filter(Boolean)
  const cut = parts.findIndex(p => /road|street|st\.|avenue|boulevard|dubai|abu dhabi|sharjah/i.test(p))
  const at = cut > 0 ? cut : Math.ceil(parts.length / 2)
  return [parts.slice(0, at).join(', '), parts.slice(at).join(', ')]
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface LetterheadArt { topBand?: string; bottomBand?: string; footerRule?: string }

/** Chromium header template (every PDF page): the navy / brand-blue band of the letterhead. Images must be data: URIs. */
export function corporatePdfHeader(art: LetterheadArt = {}) {
  return art.topBand ? `<div style="width:100%;margin:0;padding:0;line-height:0"><img src="${art.topBand}" style="display:block;width:100%;height:5.2mm" /></div>` : '<span></span>'
}

/** Chromium footer template (every PDF page), matching the corporate letterhead: diamond rule, three columns, bottom band. */
export function corporatePdfFooter(s: FooterCompany, opts: { pageNumbers?: boolean; footerText?: string; art?: LetterheadArt } = {}) {
  const c = corporateFooterDetails(s)
  const [a1, a2] = letterheadAddressLines(c.address)
  const art = opts.art ?? {}
  const head = 'font-size:6.6px;font-weight:800;letter-spacing:1.6px;color:#101823;text-transform:uppercase;margin-bottom:1px'
  const site = c.websites[0] ?? c.website
  const rule = art.footerRule ? `<img src="${art.footerRule}" style="display:block;width:100%;height:2.4mm;margin-bottom:4px" />` : '<div style="border-top:1px solid #d6dee6;margin-bottom:6px"></div>'
  const band = art.bottomBand ? `<img src="${art.bottomBand}" style="display:block;width:100%;height:4.2mm;margin-top:5px" />` : ''
  const extra = [c.name ? `<b style="color:#101823">${esc(c.name)}</b>` : '', opts.footerText ? esc(opts.footerText) : '', opts.pageNumbers !== false ? 'Page <span class="pageNumber"></span> of <span class="totalPages"></span>' : ''].filter(Boolean).join(' &nbsp;·&nbsp; ')
  return `<div style="width:100%;box-sizing:border-box;font-family:Inter,Arial,Helvetica,sans-serif;font-size:7.4px;color:#4c5a65;line-height:1.5;-webkit-print-color-adjust:exact"><div style="padding:0 14mm">${rule}<div style="display:flex;justify-content:space-between;gap:12px"><div style="flex:1"><div style="${head}">Headquarters</div><div>${esc(a1)}</div><div>${esc(a2)}</div></div><div style="flex:1;text-align:center"><div style="${head}">Direct contact</div><div>${esc([c.phone, c.email].filter(Boolean).join('  |  '))}</div><div style="font-weight:700;color:#235576">${esc(site)}</div></div><div style="flex:1;text-align:right"><div style="${head}">Regulatory</div><div>DED License: ${esc(c.tradeLicense)}</div><div>RERA ORN: ${esc(c.orn)}  |  Dubai, UAE</div></div></div>${extra ? `<div style="text-align:center;padding-top:3px;color:#6b7782">${extra}</div>` : ''}</div>${band}</div>`
}
