export interface FooterCompany {
  company_name?: string; company_address?: string; company_phone?: string
  company_email?: string; company_info_email?: string; company_website?: string
  company_trade_license?: string
}

export const SWK_COMPANY_NAME = 'SWK Properties LLC'
export const SWK_COMPANY_ADDRESS_LINE1 = '25th Floor, Al Saqr Business Tower'
export const SWK_COMPANY_ADDRESS_LINE2 = 'Sheikh Zayed Road, Dubai, UAE'
export const SWK_COMPANY_ADDRESS_LINE2_FULL = 'Sheikh Zayed Road, Dubai, United Arab Emirates'
export const SWK_COMPANY_ADDRESS = `${SWK_COMPANY_ADDRESS_LINE1}, ${SWK_COMPANY_ADDRESS_LINE2}`
export const SWK_COMPANY_PHONE = '+971 56 433 0448'
export const SWK_COMPANY_EMAIL = 'info@swkpropertiesuae.com'
export const SWK_COMPANY_PRIMARY_WEBSITE = 'www.swkpropertiesuae.com'
// Mirrors swkpropertiesuae.com (src/lib/swk.ts SITE.hours) and the attendance rules in docs/ATTENDANCE.md.
export const SWK_COMPANY_HOURS = 'Mon–Fri 10:00 AM – 7:00 PM · Sat 10:00 AM – 4:00 PM GST · Sun closed'
export const SWK_RERA_ORN = '51517'
export const SWK_TRADE_LICENSE = '1511391'

/** Official SWK Properties Corporate Letterhead & Brand Identity Palette. */
export const SWK_BRAND_COLORS = {
  midnight: '#071324',
  navy: '#0A192F',
  blue: '#144272',
  steel: '#2C74B3',
  glacier: '#72BFE8',
  white: '#FFFFFF',
  ink: '#1A202C',
  slate: '#4A5568',
  rule: '#D5E3EE',
  sigRule: '#B4C0CC',
  softBg: '#F4F7FA',
} as const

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

/** Splits a comma-separated address into 2 clean letterhead lines (matching SWK_Properties_Corporate_Letterhead.docx). */
export function splitAddressLines(address: string): [string, string] {
  const clean = (address || '').trim()
  if (!clean) return [SWK_COMPANY_ADDRESS_LINE1, SWK_COMPANY_ADDRESS_LINE2]
  if (clean === SWK_COMPANY_ADDRESS) return [SWK_COMPANY_ADDRESS_LINE1, SWK_COMPANY_ADDRESS_LINE2]
  const parts = clean.split(',').map(p => p.trim()).filter(Boolean)
  if (parts.length >= 3) {
    return [parts.slice(0, 2).join(', '), parts.slice(2).join(', ')]
  }
  if (parts.length === 2) return [parts[0]!, parts[1]!]
  return [clean, '']
}

export function corporateFooterDetails(s: FooterCompany = {}) {
  const address = (s.company_address || '').trim() || SWK_COMPANY_ADDRESS
  const [addressLine1, addressLine2] = splitAddressLines(address)
  const rawWebsite = (s.company_website || '').replace(/^https?:\/\//, '').replace(/\/$/, '').trim()
  const primaryWebsite = rawWebsite && !rawWebsite.includes('·') ? rawWebsite : SWK_COMPANY_PRIMARY_WEBSITE
  return {
    name: normalizeSwkCompanyName(s.company_name),
    address,
    addressLine1,
    addressLine2,
    phone: (s.company_phone || '').trim() || SWK_COMPANY_PHONE,
    email: (s.company_info_email || s.company_email || '').trim() || SWK_COMPANY_EMAIL,
    website: normalizeSwkWebsitesText(s.company_website),
    primaryWebsite,
    websites: [...SWK_OFFICIAL_WEBSITES],
    orn: SWK_RERA_ORN,
    tradeLicense: (s.company_trade_license || '').trim() || SWK_TRADE_LICENSE,
  }
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface CorporatePdfFooterOptions {
  pageNumbers?: boolean
  footerText?: string
  showFooter?: boolean
  showFooterDivider?: boolean
  showFooterHq?: boolean
  showFooterContact?: boolean
  showFooterRegulatory?: boolean
  showBottomBar?: boolean
  overrides?: {
    companyName?: string
    addressLine1?: string
    addressLine2?: string
    phone?: string
    email?: string
    website?: string
    tradeLicense?: string
    orn?: string
    footerNote?: string
  }
}

/**
 * Chromium PDF repeated footer template styled identically to SWK_Properties_Corporate_Letterhead.docx:
 *  - Horizontal #D5E3EE divider with centered hollow #144272 architectural diamond
 *  - 3-column structured footer: HEADQUARTERS | DIRECT CONTACT | REGULATORY
 *  - Optional note + Page X of Y
 *  - Full-bleed reversed architectural bottom bar (#144272 33% / diagonal cut / #0A192F 67%)
 */
export function corporatePdfFooter(s: FooterCompany, opts: CorporatePdfFooterOptions = {}) {
  if (opts.showFooter === false && opts.showBottomBar === false && opts.pageNumbers === false) {
    return '<span></span>'
  }
  const base = corporateFooterDetails(s)
  const ov = opts.overrides ?? {}
  const name = (ov.companyName ?? '').trim() || base.name
  const addr1 = (ov.addressLine1 ?? '').trim() || base.addressLine1
  const addr2 = ov.addressLine2 !== undefined ? ov.addressLine2.trim() : base.addressLine2
  const phone = (ov.phone ?? '').trim() || base.phone
  const email = (ov.email ?? '').trim() || base.email
  const website = (ov.website ?? '').trim() || base.primaryWebsite
  const tradeLicense = (ov.tradeLicense ?? '').trim() || base.tradeLicense
  const orn = (ov.orn ?? '').trim() || base.orn
  const note = (ov.footerNote !== undefined ? ov.footerNote : opts.footerText || '').trim()

  const showFooter = opts.showFooter !== false
  const showDivider = showFooter && opts.showFooterDivider !== false
  const showHq = showFooter && opts.showFooterHq !== false
  const showContact = showFooter && opts.showFooterContact !== false
  const showReg = showFooter && opts.showFooterRegulatory !== false
  const showBottomBar = opts.showBottomBar !== false
  const showPageNumbers = opts.pageNumbers !== false

  const dividerHtml = showDivider
    ? `<div style="display:flex;align-items:center;margin-bottom:6px"><div style="flex:1;height:1px;background:#D5E3EE"></div><div style="width:7px;height:7px;border:1.5px solid #144272;transform:rotate(45deg);margin:0 8px;background:#FFFFFF;box-sizing:border-box"></div><div style="flex:1;height:1px;background:#D5E3EE"></div></div>`
    : ''

  const colsHtml = showFooter
    ? `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
        ${showHq ? `<div style="flex:1.5;text-align:left">
          <div style="font-size:6.2px;font-weight:700;letter-spacing:0.9px;color:#0A192F;text-transform:uppercase;margin-bottom:1.5px">HEADQUARTERS</div>
          <div style="font-size:6.5px;color:#4A5568;white-space:nowrap">${esc(addr1)}${addr2 ? `, ${esc(addr2)}` : ''}</div>
          <div style="font-size:6.3px;color:#64748B">United Arab Emirates</div>
        </div>` : '<div style="flex:1.5"></div>'}
        ${showContact ? `<div style="flex:1.15;text-align:center">
          <div style="font-size:6.2px;font-weight:700;letter-spacing:0.9px;color:#0A192F;text-transform:uppercase;margin-bottom:1.5px">DIRECT CONTACT</div>
          <div style="font-size:6.5px;color:#4A5568;white-space:nowrap">${esc([phone, email].filter(Boolean).join('  |  '))}</div>
          <div style="font-size:6.5px;font-weight:700;color:#144272">${esc(website)}</div>
        </div>` : '<div style="flex:1.15"></div>'}
        ${showReg ? `<div style="flex:1.15;text-align:right">
          <div style="font-size:6.2px;font-weight:700;letter-spacing:0.9px;color:#0A192F;text-transform:uppercase;margin-bottom:1.5px">REGULATORY</div>
          <div style="font-size:6.5px;color:#4A5568;white-space:nowrap">${esc(name)} · DED License: ${esc(tradeLicense)}</div>
          <div style="font-size:6.5px;color:#4A5568">RERA ORN: ${esc(orn)}  |  Dubai, UAE</div>
        </div>` : '<div style="flex:1.15"></div>'}
      </div>`
    : ''

  const metaLineHtml = (note || showPageNumbers)
    ? `<div style="display:flex;justify-content:space-between;gap:12px;padding-top:3px;font-size:6.5px;color:#64748B"><span>${esc(note)}</span><span>${showPageNumbers ? 'Page <span class="pageNumber"></span> of <span class="totalPages"></span>' : ''}</span></div>`
    : ''

  const bottomBarHtml = showBottomBar
    ? `<div style="width:100%;height:11px;margin-top:5px;background:linear-gradient(135deg,#144272 0%,#144272 32.8%,#FFFFFF 32.8%,#FFFFFF 33.4%,#0A192F 33.4%,#0A192F 100%);-webkit-print-color-adjust:exact;print-color-adjust:exact"></div>`
    : ''

  return `<div style="width:100%;box-sizing:border-box;font-family:Lato,'Helvetica Neue',Arial,sans-serif;line-height:1.38;-webkit-print-color-adjust:exact;print-color-adjust:exact"><div style="padding:0 14mm">${dividerHtml}${colsHtml}${metaLineHtml}</div>${bottomBarHtml}</div>`
}
