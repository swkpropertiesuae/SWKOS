import { corporateFooterDetails } from '@shared/corporate-footer'
import type { DocumentCustomization } from '@shared/document-customization'
import { useMeta } from '../lib/meta'

/**
 * Official 3-column SWK Corporate Letterhead Footer matching SWK_Properties_Corporate_Letterhead.docx:
 *   - Horizontal #d3e4f0 divider with centered hollow #35658f diamond
 *   - 3 Columns: HEADQUARTERS | DIRECT CONTACT | REGULATORY
 *   - Optional custom note + Full-bleed reversed bottom architectural bar
 * Supports granular View / Hide / Edit overrides via `customization`.
 */
export function CorporateFooter({
  note,
  customization,
  includeBottomBar = false,
}: {
  note?: string
  customization?: DocumentCustomization
  includeBottomBar?: boolean
}) {
  const { meta } = useMeta()
  const base = corporateFooterDetails(meta?.settings ?? {})
  const show = customization?.show
  const ov = customization?.letterhead ?? {}

  const showFooter = show?.footer !== false
  const showDivider = showFooter && show?.footerDivider !== false
  const showHq = showFooter && show?.footerHq !== false
  const showContact = showFooter && show?.footerContact !== false
  const showReg = showFooter && show?.footerRegulatory !== false
  const showNote = show?.footerNote !== false
  const showBottom = includeBottomBar && show?.bottomBar !== false

  const companyName = (ov.companyName ?? '').trim() || base.name
  const addr1 = (ov.addressLine1 ?? '').trim() || base.addressLine1
  const addr2 = ov.addressLine2 !== undefined ? ov.addressLine2.trim() : base.addressLine2
  const phone = base.phone
  const email = (ov.email ?? '').trim() || base.email
  const website = (ov.website ?? '').trim() || base.primaryWebsite
  const tradeLicense = (ov.tradeLicense ?? '').trim() || base.tradeLicense
  const orn = (ov.orn ?? '').trim() || base.orn
  const resolvedNote = (ov.footerNote !== undefined ? ov.footerNote : note || '').trim()

  if (!showFooter && !showBottom) return null

  return (
    <div className="corporate-footer-wrap" data-notr="true">
      {showDivider && (
        <div className="swk-lh-footer-divider" aria-hidden="true">
          <div className="swk-lh-footer-divider-line" />
          <div className="swk-lh-footer-diamond" />
          <div className="swk-lh-footer-divider-line" />
        </div>
      )}
      {showFooter && (
        <div className="corporate-footer">
          <div className="corporate-footer-col">
            {showHq && (
              <>
                <span className="corporate-footer-heading">HEADQUARTERS</span>
                <span>{addr1}{addr2 ? ', ' : ''}</span>
                {addr2 && <span>{addr2}</span>}
              </>
            )}
          </div>
          <div className="corporate-footer-col center">
            {showContact && (
              <>
                <span className="corporate-footer-heading">DIRECT CONTACT: {base.contact.toUpperCase()}</span>
                <span>{[phone, email].filter(Boolean).join('  |  ')}</span>
                <span className="corporate-footer-web">{website}</span>
              </>
            )}
          </div>
          <div className="corporate-footer-col right">
            {showReg && (
              <>
                <span className="corporate-footer-heading">REGULATORY</span>
                <span>{companyName} · DED License: {tradeLicense}</span>
                <span>RERA ORN {orn}  |  Dubai, UAE</span>
              </>
            )}
          </div>
          {showNote && resolvedNote && (
            <div className="corporate-footer-note">{resolvedNote}</div>
          )}
        </div>
      )}
    </div>
  )
}
