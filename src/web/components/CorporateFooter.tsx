import { corporateFooterDetails, letterheadAddressLines } from '@shared/corporate-footer'
import { useMeta } from '../lib/meta'
import { BRAND } from '../lib/brand'

/** The letterhead footer, one identity across Studio, print preview and browser printing:
 *  diamond rule, Headquarters / Direct contact / Regulatory, and the navy-blue bottom band. */
export function CorporateFooter({ note }: { note?: string }) {
  const { meta } = useMeta()
  const c = corporateFooterDetails(meta?.settings ?? {})
  const [a1, a2] = letterheadAddressLines(c.address)
  return <div className="corporate-footer" data-notr="true" data-doc-part="footer">
    <img src={BRAND.letterhead.footerRule} alt="" className="swk-lf-rule" />
    <div className="swk-lf-cols">
      <div><b>Headquarters</b><span>{a1}</span><span>{a2}</span></div>
      <div><b>Direct contact</b><span>{[c.phone, c.email].filter(Boolean).join('  |  ')}</span><strong>{c.websites[0]}</strong></div>
      <div><b>Regulatory</b><span>DED License: {c.tradeLicense}</span><span>RERA ORN: {c.orn}  |  Dubai, UAE</span></div>
    </div>
    {note && <div className="corporate-footer-note">{note}</div>}
    <img src={BRAND.letterhead.bottomBand} alt="" className="swk-lf-band" />
  </div>
}
