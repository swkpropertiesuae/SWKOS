import { documentNotice, documentRecipient, useDocumentSeal } from '@shared/document-presentation'
import { corporateFooterDetails } from '@shared/corporate-footer'
import {
  createDefaultCustomization,
  mergeDocCustomization,
  splitHtmlIntoBlocks,
  type DocumentCustomization,
  type DocumentShowFlags,
} from '@shared/document-customization'
import { CorporateFooter } from '../components/CorporateFooter'
import { DocumentCustomizePanel } from '../components/DocumentCustomizePanel'
import { DocumentPrinter } from '../components/ui/document-printer'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useIsFetching, useQuery } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { ArrowLeft, Eye, FileDown, FileEdit, Mail, Printer, SlidersHorizontal } from 'lucide-react'
import { buildClientHeaders, get, getFetchCredentials, resolveApiUrl } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'
import { ErrorBox } from '../ui/kit'
import { fmtDate, fmtMoney, fmtNum, fmtRoe, todayIso } from '../lib/format'
import { amountInWords } from '@shared/words'
import { canRequestCompanySeal, canUseCompanySealDirectly } from '@shared/swk-staff-access'
import { StudioDoc } from '../pages/StudioPage'
import { EmailPdfDialog } from '../pages/EntityPages'
import { SealApprovalPanel, type SealApprovalStatus } from '../components/SealApprovalPanel'
import { BRAND } from '@/lib/brand'

const S = () => useMeta().meta!.settings

export function LetterheadTopBar({ customization }: { customization?: DocumentCustomization }) {
  if (customization?.show?.topBar === false) return null
  return (
    <div className="swk-lh-top-bar" aria-hidden="true">
      <div className="swk-lh-top-bar-band" />
      <div className="swk-lh-top-bar-rule" />
    </div>
  )
}

export function LetterheadBottomBar({ customization }: { customization?: DocumentCustomization }) {
  if (customization?.show?.bottomBar === false) return null
  return <div className="swk-lh-bottom-bar" aria-hidden="true" />
}

export function LetterheadWatermark({ customization }: { customization?: DocumentCustomization }) {
  if (customization?.show?.watermark === false) return null
  return <img src={BRAND.watermark} alt="" aria-hidden="true" className="swk-lh-watermark" />
}

/**
 * Official SWK Properties Corporate Letterhead matching SWK_Properties_Corporate_Letterhead.docx:
 *  - Left: Single official horizontal SWK | PROPERTIES lockup (LightBG Primary)
 *  - Right: SWK PROPERTIES LLC, 25th Floor Al Saqr Business Tower, Sheikh Zayed Road Dubai UAE, www.swkpropertiesuae.com
 *  - Bottom: 17% Brand Architectural Blue (#235576) accent bar transitioning into full #D6DEE6 hairline
 */
export function Letterhead({ customization }: { customization?: DocumentCustomization }) {
  const s = S()
  const base = corporateFooterDetails(s)
  const show = customization?.show
  const ov = customization?.letterhead ?? {}

  const showLogo = show?.logo !== false
  const showDetails = show?.headerDetails !== false
  const showDivider = show?.headerDivider !== false

  const companyName = (ov.companyName ?? '').trim() || base.name
  const addr1 = (ov.addressLine1 ?? '').trim() || base.addressLine1
  const addr2 = ov.addressLine2 !== undefined ? ov.addressLine2.trim() : base.addressLine2
  const website = (ov.website ?? '').trim() || base.primaryWebsite

  if (!showLogo && !showDetails && !showDivider) return null

  return (
    <div className="swk-letterhead-wrap" data-notr="true">
      {(showLogo || showDetails) && (
        <header className="swk-letterhead">
          <div className="swk-letterhead-brand">
            {showLogo && (
              <img src={BRAND.letterheadLogo} alt={companyName} className="swk-letterhead-logo" />
            )}
          </div>
          {showDetails && (
            <div className="swk-letterhead-details">
              <b>{companyName}</b>
              <span>{addr1}</span>
              {addr2 && <span>{addr2}</span>}
              <span className="swk-letterhead-web">{website}</span>
            </div>
          )}
        </header>
      )}
      {showDivider && (
        <div className="swk-lh-header-divider" aria-hidden="true">
          <div className="swk-lh-header-divider-accent" />
          <div className="swk-lh-header-divider-rule" />
        </div>
      )}
    </div>
  )
}

interface PresentationCtx {
  entity: string
  record?: any
  seal: boolean
  signature: boolean
  customization: DocumentCustomization
  editMode: boolean
  setField: (key: string, val: string) => void
  onUpdateBodyHtml?: (nextHtml: string) => void
}

const Presentation = createContext<PresentationCtx>({
  entity: '',
  seal: false,
  signature: false,
  customization: createDefaultCustomization(),
  editMode: false,
  setField: () => {},
})

function usePres() {
  return useContext(Presentation)
}

/** Inline WYSIWYG editable text span: editable in Edit Mode, pure static text in Final Preview / Print / PDF. */
function EditableText({
  fieldKey,
  value,
  as: Tag = 'span',
  className,
  style,
}: {
  fieldKey: string
  value: string
  as?: 'span' | 'div' | 'h1' | 'strong' | 'p'
  className?: string
  style?: React.CSSProperties
}) {
  const { customization, editMode, setField } = usePres()
  const resolved = customization.fields[fieldKey] !== undefined ? customization.fields[fieldKey]! : value
  if (!editMode) {
    return <Tag className={className} style={style}>{resolved}</Tag>
  }
  return (
    <Tag
      className={className}
      style={style}
      data-editable-field={fieldKey}
      contentEditable
      suppressContentEditableWarning
      onBlur={(e: any) => {
        const next = String(e.currentTarget?.innerText ?? '')
        if (next !== resolved) setField(fieldKey, next)
      }}
    >
      {resolved}
    </Tag>
  )
}

function SectionWrap({
  flag,
  children,
}: {
  flag: keyof DocumentShowFlags
  children: ReactNode
}) {
  const { customization, editMode } = usePres()
  const visible = customization.show[flag] !== false
  if (!visible && !editMode) return null
  return <div className={!visible ? 'doc-section-hidden' : undefined}>{children}</div>
}

const Title = ({
  children,
  fieldKey = 'title',
  sub,
  watermark,
}: {
  children: string
  fieldKey?: string
  sub?: ReactNode
  watermark?: string
}) => {
  const { customization, editMode } = usePres()
  const showTitle = customization.show.titleBlock !== false
  const showWm = customization.show.statusWatermark !== false
  if (!showTitle && !editMode) return null
  return (
    <div className={`flex items-end justify-between mb-3 relative ${!showTitle ? 'doc-section-hidden' : ''}`}>
      <EditableText fieldKey={fieldKey} value={children} as="h1" />
      <div style={{ textAlign: 'right' }}>{sub}</div>
      {watermark && showWm && (
        <div
          style={{
            position: 'absolute',
            left: '28%',
            top: 40,
            transform: 'rotate(-12deg)',
            fontSize: 54,
            fontWeight: 800,
            color: '#a3263a',
            opacity: 0.12,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          {watermark}
        </div>
      )}
    </div>
  )
}

const Box = ({
  label,
  fieldKey,
  value,
  children,
  className,
}: {
  label: string
  fieldKey?: string
  value?: string
  children?: ReactNode
  className?: string
}) => (
  <div className={`box ${className ?? ''}`}>
    <div className="lbl">{label}</div>
    {fieldKey !== undefined && value !== undefined ? (
      <EditableText fieldKey={fieldKey} value={value || '\u00A0'} as="div" style={{ whiteSpace: 'pre-line' }} />
    ) : (
      <div style={{ whiteSpace: 'pre-line' }}>{children || '\u00A0'}</div>
    )}
  </div>
)

const Grid = ({ cols = 3, children }: { cols?: number; children: ReactNode }) => (
  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 8, marginBottom: 10 }}>
    {children}
  </div>
)

const Kv = ({ items, prefix = 'meta' }: { items: [string, ReactNode][]; prefix?: string }) => {
  const { customization, editMode } = usePres()
  const hiddenSet = new Set(customization.hiddenMetaKeys)
  const filtered = items.filter(([k, v]) => {
    if (v === null || v === undefined || v === '') return false
    if (hiddenSet.has(k) && !editMode) return false
    return true
  })
  if (!filtered.length) return null
  return (
    <div className="box" style={{ padding: 0 }}>
      <table style={{ margin: 0 }}>
        <tbody>
          {filtered.map(([k, v]) => {
            const isHidden = hiddenSet.has(k)
            const fk = `${prefix}:${k}`
            const strVal = typeof v === 'string' || typeof v === 'number' ? String(v) : null
            return (
              <tr key={k} className={isHidden ? 'doc-section-hidden' : undefined}>
                <td className="lbl" style={{ width: '42%', border: 0, padding: '3px 10px' }}>{k}</td>
                <td style={{ border: 0, padding: '3px 10px', fontWeight: 600 }}>
                  {strVal !== null ? <EditableText fieldKey={fk} value={strVal} /> : v}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const R = ({ children }: { children: ReactNode }) => <td style={{ textAlign: 'right' }}>{children}</td>

function Sign({ labels }: { labels: string[] }) {
  const { customization, editMode } = usePres()
  labels = labels.filter(l => !['For SWK Properties L.L.C.', 'Prepared by', 'Reviewed by', 'Approved by', 'Received by'].includes(l))
  if (!labels.length) return null
  const show = customization.show.signatures !== false
  if (!show && !editMode) return null
  return (
    <div
      className={!show ? 'doc-section-hidden' : undefined}
      style={{ display: 'grid', gridTemplateColumns: `repeat(${labels.length}, 1fr)`, gap: 28, marginTop: 42 }}
    >
      {labels.map((l, idx) => (
        <div key={l} style={{ borderTop: '1px solid #b4c0cc', paddingTop: 5, fontSize: 10, textAlign: 'center', color: '#4a5568' }}>
          <EditableText fieldKey={`sig:${idx}`} value={l} />
        </div>
      ))}
    </div>
  )
}

function Foot({ children }: { children?: ReactNode }) {
  const settings = S()
  const pres = usePres()
  const showIssuance = pres.customization.show.issuanceNotice !== false
  const footer = children ?? settings.invoice_footer
  const defaultNotice = documentNotice(pres.entity, pres.record)

  return (
    <footer className="document-footer">
      {(showIssuance || pres.editMode) && (
        <div className={!showIssuance ? 'doc-section-hidden' : undefined}>
          {footer && footer !== 'This is a computer-generated document.' && (
            <div>
              {typeof footer === 'string' ? (
                <EditableText fieldKey="footerExtra" value={footer} />
              ) : (
                footer
              )}
            </div>
          )}
          <div className="document-issuance">
            <div>
              <EditableText fieldKey="issuanceNotice" value={defaultNotice} as="strong" />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16 }}>
              {pres.signature && settings.document_signature && (
                <img
                  className="document-signature"
                  src={settings.document_signature}
                  alt="SWK Properties L.L.C. owner signature"
                  style={{ maxHeight: 58, maxWidth: 168, objectFit: 'contain' }}
                />
              )}
              {pres.seal && settings.document_seal && (
                <img className="document-seal" src={settings.document_seal} alt="SWK Properties L.L.C. company seal" />
              )}
            </div>
          </div>
        </div>
      )}
      <CorporateFooter customization={pres.customization} />
    </footer>
  )
}

function Recipient({ record }: { record: any }) {
  const { customization, editMode } = usePres()
  const show = customization.show.recipient !== false
  if (!show && !editMode) return null
  return (
    <div className={`document-recipient ${!show ? 'doc-section-hidden' : ''}`}>
      <span>To</span>
      <EditableText fieldKey="recipient" value={documentRecipient(record)} as="strong" />
      {record?._labels?.contact_id && (
        <div>
          Attention: <EditableText fieldKey="recipientAttn" value={String(record._labels.contact_id)} />
        </div>
      )}
    </div>
  )
}

const addr = (p: any) => [p?.address1, p?.address2, [p?.city, p?.state].filter(Boolean).join(', '), p?._labels?.country_id, p?.po_box && `PO Box ${p.po_box}`].filter(Boolean).join('\n')
const party = (p: any, includeTrn = false) => p ? `${p.name}\n${addr(p)}${includeTrn && p.trn ? `\nTRN ${p.trn}` : ''}${p.phone ? `\nTel ${p.phone}` : ''}${p.email ? `\nEmail ${p.email}` : ''}` : ''

function InvoiceDoc({ r }: { r: any }) {
  const s = S()
  const { customization, editMode } = usePres()
  const p = useQuery({ queryKey: ['print-party', r.party_id], queryFn: async () => (await get<any>(`/api/print/invoices/${r.id}/parties`))[r.party_id] })
  const bank = useQuery({ queryKey: ['print-bank', r.bank_account_id], enabled: !!r.bank_account_id, queryFn: () => get<any>(`/api/e/bank_accounts/${r.bank_account_id}`) })
  if (p.error || bank.error) return <ErrorBox error={p.error || bank.error} />
  const lines = r.children.lines as any[]
  const credit = r.doc_type === 'Credit Note'
  const fx = lines.some(l => l.line_ccy)
  const taxed = lines.some(l => Number(l.vat_pct) > 0) || r.vat_total > 0
  const includeTrn = s.vat_registered !== false && ['Tax Invoice', 'Credit Note', 'Debit Note'].includes(r.doc_type)
  const title = r.doc_type === 'Tax Invoice' ? (s.vat_registered === false ? 'INVOICE' : 'TAX INVOICE') : r.doc_type.toUpperCase()
  const hiddenRows = new Set(customization.hiddenRowIndexes)
  const paymentText = bank.data
    ? `${bank.data.name}\n${bank.data.bank_name ?? ''}\nIBAN ${bank.data.iban ?? ''}  SWIFT ${bank.data.swift ?? ''}\nCurrency ${bank.data.currency}`
    : (s.bank_details || '')

  return (
    <>
      <Title
        watermark={r.status === 'Draft' ? 'DRAFT' : r.status === 'Void' ? 'VOID' : undefined}
        sub={
          <>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#101823' }}>
              <EditableText fieldKey="docNo" value={String(r.invoice_no ?? '')} />
            </div>
            <div style={{ color: '#4a5568' }}>
              <EditableText fieldKey="docDate" value={`${fmtDate(r.invoice_date)}${r.status !== 'Posted' ? ` · ${r.status}` : ''}`} />
            </div>
          </>
        }
      >
        {title}
      </Title>

      <Grid cols={2}>
        <SectionWrap flag="partyBox">
          <Box label="Bill to" fieldKey="billTo" value={p.data ? party(p.data, includeTrn) : String(r._labels.party_id ?? '')} />
        </SectionWrap>
        <SectionWrap flag="metaTable">
          <Kv
            items={[
              ['Document no.', r.invoice_no],
              ['Date', fmtDate(r.invoice_date)],
              ['Date of supply', r.supply_date ? fmtDate(r.supply_date) : ''],
              ['Due date', fmtDate(r.due_date)],
              ['Currency', r.currency],
              ['Our deal ref.', r._labels.job_id],
              ['Customer ref.', r.reference],
              ['Against invoice', r._labels.original_invoice_id],
              ['Reason', r.credit_reason],
              ['Exchange rate', r.currency !== 'AED' ? `1 ${r.currency} = ${fmtRoe(r.ex_rate)} AED` : ''],
              ['Supplier TRN', includeTrn ? s.company_trn : ''],
            ]}
          />
        </SectionWrap>
      </Grid>

      <SectionWrap flag="lineItems">
        <table>
          <thead>
            <tr>
              <th style={{ width: 24 }}>#</th>
              <th>Charge description</th>
              {fx ? (
                <>
                  <th>Ccy</th>
                  <th style={{ textAlign: 'right' }}>Unit rate</th>
                  <th style={{ textAlign: 'right' }}>Qty</th>
                  <th style={{ textAlign: 'right' }}>ROE</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </>
              ) : (
                <>
                  <th style={{ textAlign: 'right' }}>Qty</th>
                  <th>Unit</th>
                  <th style={{ textAlign: 'right' }}>Rate</th>
                  <th style={{ textAlign: 'right' }}>Net</th>
                </>
              )}
              <th style={{ textAlign: 'right' }}>VAT %</th>
              {taxed && <th style={{ textAlign: 'right' }}>VAT</th>}
              <th style={{ textAlign: 'right' }}>Total {r.currency}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const hidden = hiddenRows.has(i)
              if (hidden && !editMode) return null
              return (
                <tr key={l.id ?? i} className={hidden ? 'doc-section-hidden' : undefined}>
                  <td>{i + 1}</td>
                  <td><EditableText fieldKey={`row:${i}:desc`} value={String(l.description ?? '')} /></td>
                  {fx ? (
                    <>
                      <td>{l.line_ccy || r.currency}</td>
                      <R>{fmtMoney(l.rate)}</R>
                      <R>{fmtNum(l.qty)}</R>
                      <R>{l.line_ccy ? fmtRoe(l.line_roe) : ''}</R>
                      <R>{fmtMoney(l.line_ccy ? Math.round(l.qty * l.rate * 100) / 100 : l.amount)}</R>
                    </>
                  ) : (
                    <>
                      <R>{fmtNum(l.qty)}</R>
                      <td>{l.unit}</td>
                      <R>{fmtMoney(l.rate)}</R>
                      <R>{fmtMoney(l.amount)}</R>
                    </>
                  )}
                  <R>{fmtNum(l.vat_pct)}%</R>
                  {taxed && <R>{fmtMoney(l.vat_amount)}</R>}
                  <R>{fmtMoney(l.line_total)}</R>
                </tr>
              )
            })}
          </tbody>
        </table>
      </SectionWrap>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 18, marginTop: 10, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, fontSize: 11 }}>
          <SectionWrap flag="amountInWords">
            <div className="lbl">Amount in words</div>
            <EditableText fieldKey="amountInWords" value={amountInWords(r.total, r.currency)} as="div" style={{ fontWeight: 600, marginTop: 2, color: '#101823' }} />
          </SectionWrap>
        </div>
        <div style={{ width: '46%' }}>
          <SectionWrap flag="totals">
            <table>
              <tbody>
                <tr><td>{credit ? 'Total credit' : 'Total charges'} ({r.currency})</td><R>{fmtMoney(r.subtotal)}</R></tr>
                <tr><td>VAT amount ({r.currency})</td><R>{fmtMoney(r.vat_total)}</R></tr>
                {r.currency !== 'AED' && r.vat_total > 0 && <tr><td>VAT in AED @ {fmtRoe(r.ex_rate)}</td><R>{fmtMoney(r.vat_total * r.ex_rate)}</R></tr>}
                {!!r.rounding && <tr><td>Rounding adjustment ({r.currency})</td><R>{fmtMoney(r.rounding)}</R></tr>}
                <tr className="total-highlight"><td>{credit ? 'TOTAL CREDIT' : 'TOTAL DUE'} {r.currency}</td><R>{fmtMoney(r.total)}</R></tr>
                {r.currency !== 'AED' && <tr><td style={{ color: '#4a5568' }}>Total in AED @ {fmtRoe(r.ex_rate)}</td><R>{fmtMoney(r.base_total)}</R></tr>}
                {r.paid_amount > 0 && <tr><td>Paid</td><R>{fmtMoney(r.paid_amount)}</R></tr>}
                {r.balance > 0 && r.paid_amount > 0 && <tr style={{ fontWeight: 700 }}><td>Balance</td><R>{fmtMoney(r.balance)}</R></tr>}
              </tbody>
            </table>
          </SectionWrap>
        </div>
      </div>

      <Grid cols={2}>
        <SectionWrap flag="paymentDetails">
          {(bank.data || s.bank_details) ? <Box label="Payment details" fieldKey="paymentDetails" value={paymentText} /> : null}
        </SectionWrap>
        <SectionWrap flag="termsNotes">
          <Box label="Terms & notes" fieldKey="termsNotes" value={[r.notes, r.terms].filter(Boolean).join('\n\n')} />
        </SectionWrap>
      </Grid>
      <Foot />
    </>
  )
}

function QuoteDoc({ r }: { r: any }) {
  const { customization, editMode } = usePres()
  const p = useQuery({ queryKey: ['print-party', r.customer_id], queryFn: async () => (await get<any>(`/api/print/quotations/${r.id}/parties`))[r.customer_id] })
  if (p.error) return <ErrorBox error={p.error} />
  const lines = r.children.lines as any[]
  const L = r._labels
  const hiddenRows = new Set(customization.hiddenRowIndexes)

  return (
    <>
      <Title
        watermark={r.status === 'Draft' ? 'DRAFT' : undefined}
        sub={
          <>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#101823' }}>
              <EditableText fieldKey="docNo" value={String(r.quote_no ?? '')} />
            </div>
            <div style={{ color: '#4a5568' }}>Revision {r.revision}</div>
          </>
        }
      >
        QUOTATION
      </Title>
      <Grid cols={2}>
        <SectionWrap flag="partyBox">
          <Box
            label="Prepared for"
            fieldKey="preparedFor"
            value={`${p.data ? party(p.data) : (L.customer_id || '')}${L.contact_id ? `\nAttn: ${L.contact_id}` : ''}`}
          />
        </SectionWrap>
        <SectionWrap flag="metaTable">
          <Kv items={[['Date', fmtDate(r.quote_date)], ['Valid until', fmtDate(r.valid_until)], ['Service', r.mode], ['Prepared by', L.salesperson_id], ['Currency', r.currency]]} />
        </SectionWrap>
      </Grid>
      {r.notes && (
        <SectionWrap flag="termsNotes">
          <Grid cols={1}><Box label="Scope & notes" fieldKey="scopeNotes" value={String(r.notes)} /></Grid>
        </SectionWrap>
      )}
      <SectionWrap flag="lineItems">
        <table>
          <thead>
            <tr><th>Charge description</th><th>Basis</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Rate</th><th style={{ textAlign: 'right' }}>Amount</th><th style={{ textAlign: 'right' }}>VAT</th></tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const hidden = hiddenRows.has(i)
              if (hidden && !editMode) return null
              return (
                <tr key={l.id ?? i} className={hidden ? 'doc-section-hidden' : undefined}>
                  <td><EditableText fieldKey={`row:${i}:desc`} value={String(l.description ?? '')} /></td>
                  <td>{l.basis}</td>
                  <R>{fmtNum(l.qty)}</R>
                  <R>{fmtMoney(l.rate)}</R>
                  <R>{fmtMoney(l.amount)}</R>
                  <R>{fmtMoney(l.vat_amount)}</R>
                </tr>
              )
            })}
          </tbody>
        </table>
      </SectionWrap>
      <SectionWrap flag="totals">
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
          <table style={{ width: '42%' }}>
            <tbody>
              <tr><td>Total ({r.currency})</td><R>{fmtMoney(r.subtotal)}</R></tr>
              <tr><td>VAT</td><R>{fmtMoney(r.vat_total)}</R></tr>
              <tr className="total-highlight"><td>Total incl. VAT</td><R>{fmtMoney(r.total)}</R></tr>
            </tbody>
          </table>
        </div>
      </SectionWrap>
      <SectionWrap flag="termsNotes">
        <Box label="Terms & conditions" className="mt-3" fieldKey="quoteTerms" value={String(r.terms ?? '')} />
      </SectionWrap>
      <Sign labels={['For SWK Properties L.L.C.', 'Accepted by customer (name, signature, date)']} />
      <Foot>{`Quotation valid until ${fmtDate(r.valid_until)}. Fees are as stated; government fees and disbursements are shown separately where applicable. ${S().invoice_footer || ''}`.trim()}</Foot>
    </>
  )
}

function VoucherDoc({ r, kind }: { r: any; kind: 'receipt' | 'payment' }) {
  const { customization, editMode } = usePres()
  const L = r._labels
  const isR = kind === 'receipt'
  const hiddenRows = new Set(customization.hiddenRowIndexes)
  return (
    <>
      <Title
        sub={<div style={{ fontSize: 15, fontWeight: 800, color: '#101823' }}><EditableText fieldKey="docNo" value={String(isR ? r.receipt_no : r.payment_no)} /></div>}
        watermark={r.status !== 'Posted' ? r.status.toUpperCase() : undefined}
      >
        {isR ? 'RECEIPT VOUCHER' : 'PAYMENT VOUCHER'}
      </Title>
      <Grid cols={2}>
        <SectionWrap flag="partyBox">
          <Box label={isR ? 'Received from' : 'Paid to'} fieldKey="voucherParty" value={String(isR ? L.party_id : L.vendor_id)} />
        </SectionWrap>
        <SectionWrap flag="metaTable">
          <Kv items={[['Date', fmtDate(isR ? r.receipt_date : r.payment_date)], ['Method', r.method], [isR ? 'Deposited to' : 'Paid from', L.bank_account_id], ['Reference', r.reference], ['Currency', r.currency]]} />
        </SectionWrap>
      </Grid>
      <SectionWrap flag="totals">
        <div className="box" style={{ textAlign: 'center', padding: 16, marginBottom: 10, background: '#f4f7fa', borderColor: '#235576' }}>
          <div className="lbl">Amount</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#101823' }}>
            <EditableText fieldKey="voucherAmount" value={`${r.currency} ${fmtMoney(r.amount)}`} />
          </div>
        </div>
      </SectionWrap>
      {r.children.allocations.length > 0 && (
        <SectionWrap flag="lineItems">
          <table>
            <thead><tr><th>Applied to</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
            <tbody>
              {r.children.allocations.map((a: any, i: number) => {
                const hidden = hiddenRows.has(i)
                if (hidden && !editMode) return null
                return (
                  <tr key={a.id ?? i} className={hidden ? 'doc-section-hidden' : undefined}>
                    <td><EditableText fieldKey={`row:${i}:desc`} value={String(a._labels.invoice_id ?? a._labels.bill_id ?? '')} /></td>
                    <R>{fmtMoney(a.amount)}</R>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </SectionWrap>
      )}
      <SectionWrap flag="termsNotes">
        {r.unallocated > 0 && <p>On account / unallocated: <b>{fmtMoney(r.unallocated)}</b></p>}
        {r.notes && <EditableText fieldKey="voucherNotes" value={String(r.notes)} as="p" />}
      </SectionWrap>
      <Sign labels={[isR ? 'Received by' : 'Prepared by', isR ? 'Customer' : 'Approved by', isR ? '' : 'Received by (vendor)'].filter(Boolean)} />
      <Foot />
    </>
  )
}

function GenericDoc({ r, title, items, lines, cols }: { r: any; title: string; items: [string, ReactNode][]; lines?: any[]; cols?: { h: string; f: (l: any) => ReactNode; right?: boolean }[] }) {
  const { customization, editMode } = usePres()
  const hiddenRows = new Set(customization.hiddenRowIndexes)
  return (
    <>
      <Title sub={<div style={{ fontSize: 15, fontWeight: 800, color: '#101823' }}><EditableText fieldKey="docNo" value={String(r._title ?? '')} /></div>}>{title}</Title>
      <SectionWrap flag="metaTable"><Kv items={items} /></SectionWrap>
      {lines && cols && (
        <SectionWrap flag="lineItems">
          <table style={{ marginTop: 10 }}>
            <thead><tr>{cols.map(c => <th key={c.h} style={{ textAlign: c.right ? 'right' : 'left' }}>{c.h}</th>)}</tr></thead>
            <tbody>
              {lines.map((l, i) => {
                const hidden = hiddenRows.has(i)
                if (hidden && !editMode) return null
                return (
                  <tr key={i} className={hidden ? 'doc-section-hidden' : undefined}>
                    {cols.map(c => c.right ? <R key={c.h}>{c.f(l)}</R> : <td key={c.h}>{c.f(l)}</td>)}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </SectionWrap>
      )}
      <Foot />
    </>
  )
}

function DealDoc({ j }: { j: any }) {
  const { customization, editMode } = usePres()
  const L = j._labels
  const [qr, setQr] = useState('')
  const hiddenRows = new Set(customization.hiddenRowIndexes)
  useEffect(() => { void QRCode.toDataURL(`${location.origin}/e/jobs/${j.id}`, { margin: 0, width: 140 }).then(setQr) }, [j.id])
  return (
    <>
      <Title
        sub={
          <>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#101823' }}><EditableText fieldKey="docNo" value={String(j.job_no ?? '')} /></div>
            <div style={{ color: '#4a5568' }}>{j.job_status} · {fmtDate(j.deal_date)}</div>
          </>
        }
      >
        DEAL FILE REPORT
      </Title>
      <SectionWrap flag="metaTable">
        <Grid cols={3}>
          <Kv items={[['Deal', j.deal_name], ['Type', j.deal_type], ['Client', L.client_id], ['Owner / landlord', L.owner_id], ['Branch', L.branch_id]]} prefix="meta1" />
          <Kv items={[['Property', L.property_id], ['Unit', L.unit_id], ['Listing agent', L.agent_id], ['Buyer agent', L.buyer_agent_id], ['Mandate', L.mandate_id]]} prefix="meta2" />
          <Kv items={[['Status', j.job_status], ['Stage', j.operational_status], ['Deal value', `AED ${fmtMoney(j.deal_value)}`], ['Commission', `${fmtNum(j.commission_pct)}% — AED ${fmtMoney(j.commission_amount)}`], ['Target close', fmtDate(j.target_close)], ['Actual close', fmtDate(j.actual_close)]]} prefix="meta3" />
        </Grid>
      </SectionWrap>
      <SectionWrap flag="lineItems">
        <div className="lbl" style={{ margin: '10px 0 3px' }}>Commission &amp; charges</div>
        <table>
          <thead><tr><th>Type</th><th>Charge</th><th>Party</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Rate</th><th>Cur</th><th style={{ textAlign: 'right' }}>Amount</th><th style={{ textAlign: 'right' }}>AED</th><th>Status</th></tr></thead>
          <tbody>
            {j.children.charges.map((c: any, i: number) => {
              const hidden = hiddenRows.has(i)
              if (hidden && !editMode) return null
              return (
                <tr key={c.id ?? i} className={hidden ? 'doc-section-hidden' : undefined}>
                  <td>{c.kind}</td>
                  <td><EditableText fieldKey={`row:${i}:desc`} value={String(c.description ?? '')} /></td>
                  <td>{c._labels.party_id}</td>
                  <R>{fmtNum(c.qty)}</R>
                  <R>{fmtMoney(c.rate)}</R>
                  <td>{c.currency}</td>
                  <R>{fmtMoney(c.amount)}</R>
                  <R>{fmtMoney(c.base_amount)}</R>
                  <td>{c.status}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </SectionWrap>
      <SectionWrap flag="totals">
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <table style={{ width: '40%' }}>
            <tbody>
              <tr><td>Revenue (AED)</td><R>{fmtMoney(j.total_revenue)}</R></tr>
              <tr><td>Cost (AED)</td><R>{fmtMoney(j.total_cost)}</R></tr>
              <tr className="total-highlight"><td>Agency profit (AED)</td><R>{fmtMoney(j.profit)}</R></tr>
            </tbody>
          </table>
        </div>
      </SectionWrap>
      {j.children.events.length > 0 && (
        <SectionWrap flag="timeline">
          <div className="lbl" style={{ margin: '10px 0 3px' }}>Deal timeline</div>
          <table>
            <tbody>
              {[...j.children.events].sort((a: any, b: any) => String(a.event_date).localeCompare(String(b.event_date))).map((e: any) => (
                <tr key={e.id}><td style={{ width: 120 }}>{fmtDate(e.event_date)}</td><td>{e.event_type}</td><td>{[e._labels.user_id, e.description].filter(Boolean).join(' – ')}</td></tr>
              ))}
            </tbody>
          </table>
        </SectionWrap>
      )}
      {j.notes && (
        <SectionWrap flag="termsNotes">
          <Grid cols={1}><Box label="Internal notes" fieldKey="dealNotes" value={String(j.notes)} /></Grid>
        </SectionWrap>
      )}
      <SectionWrap flag="qrCode">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
          {qr && <img src={qr} alt="" style={{ height: 64 }} />}
          <div style={{ fontSize: 10.5, color: '#4a5568' }}>
            Scan to open the deal file in the system.<br />
            Cancelled deals are void for marketing purposes; values are as per posted accounting entries.
          </div>
        </div>
      </SectionWrap>
      <Foot>{`Internal document — contains cost and commission information. Printed ${fmtDate(todayIso())}.`}</Foot>
    </>
  )
}

function StatementDoc({ partyId }: { partyId: string }) {
  const { customization, editMode } = usePres()
  const [params, setParams] = useSearchParams()
  const from = params.get('from') || todayIso().slice(0, 4) + '-01-01'
  const to = params.get('to') || todayIso()
  const setRange = (key: string, value: string) => setParams(p => { p.set(key, value); return p }, { replace: true })
  const q = useQuery({ queryKey: ['statement', partyId, from, to], queryFn: () => get<any>(`/api/finance/statement/${partyId}`, { from, to }) })
  const s = q.data
  const hiddenRows = new Set(customization.hiddenRowIndexes)
  if (q.error) return <ErrorBox error={q.error} />
  return (
    <>
      <div className="no-print" style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input className="input" type="date" value={from} aria-label="Statement from date" onChange={e => setRange('from', e.target.value)} style={{ width: 160 }} />
        <input className="input" type="date" value={to} aria-label="Statement to date" onChange={e => setRange('to', e.target.value)} style={{ width: 160 }} />
      </div>
      {s && <Recipient record={{ _labels: { party_id: s.party.name } }} />}
      <Title sub={<div>{fmtDate(from)} – {fmtDate(to)}</div>}>STATEMENT OF ACCOUNT</Title>
      {!s ? (
        <DocumentPrinter />
      ) : (
        <>
          <Grid cols={2}>
            <SectionWrap flag="partyBox">
              <Box label="Account" fieldKey="stmtAccount" value={`${s.party.name}\n${s.party.code}`} />
            </SectionWrap>
            <SectionWrap flag="metaTable">
              <Kv items={[['Opening balance (AED)', fmtMoney(s.opening)], ['Closing balance (AED)', fmtMoney(s.closing)]]} />
            </SectionWrap>
          </Grid>
          <SectionWrap flag="lineItems">
            <table>
              <thead><tr><th>Date</th><th>Type</th><th>Document</th><th>Description</th><th style={{ textAlign: 'right' }}>Debit</th><th style={{ textAlign: 'right' }}>Credit</th><th style={{ textAlign: 'right' }}>Balance</th></tr></thead>
              <tbody>
                <tr><td colSpan={6}><i>Opening balance</i></td><R>{fmtMoney(s.opening)}</R></tr>
                {s.rows.map((r: any, i: number) => {
                  const hidden = hiddenRows.has(i)
                  if (hidden && !editMode) return null
                  return (
                    <tr key={i} className={hidden ? 'doc-section-hidden' : undefined}>
                      <td>{fmtDate(r.date)}</td>
                      <td>{r.type}</td>
                      <td>{r.doc_no}</td>
                      <td><EditableText fieldKey={`row:${i}:desc`} value={String(r.description ?? '')} /></td>
                      <R>{r.debit ? fmtMoney(r.debit) : ''}</R>
                      <R>{r.credit ? fmtMoney(r.credit) : ''}</R>
                      <R>{fmtMoney(r.balance)}</R>
                    </tr>
                  )
                })}
                <tr className="total-highlight"><td colSpan={6}>Closing balance (AED) — positive = amount due to SWK Properties LLC</td><R>{fmtMoney(s.closing)}</R></tr>
              </tbody>
            </table>
          </SectionWrap>
          <Foot>{`Please notify us of any discrepancy within 7 days. ${S().invoice_footer || ''}`.trim()}</Foot>
        </>
      )}
    </>
  )
}

function extractMetaAndRows(entity: string, r: any): { metaKeys: string[]; rowLabels: string[] } {
  if (!r) return { metaKeys: [], rowLabels: [] }
  if (entity === 'invoices') {
    const metaKeys = ['Document no.', 'Date', 'Date of supply', 'Due date', 'Currency', 'Our deal ref.', 'Customer ref.', 'Against invoice', 'Reason', 'Exchange rate', 'Supplier TRN']
    const rowLabels = (r.children?.lines ?? []).map((l: any) => String(l.description || 'Line item'))
    return { metaKeys, rowLabels }
  }
  if (entity === 'quotations') {
    return {
      metaKeys: ['Date', 'Valid until', 'Service', 'Prepared by', 'Currency'],
      rowLabels: (r.children?.lines ?? []).map((l: any) => String(l.description || 'Charge')),
    }
  }
  if (entity === 'receipts' || entity === 'payments') {
    return {
      metaKeys: ['Date', 'Method', entity === 'receipts' ? 'Deposited to' : 'Paid from', 'Reference', 'Currency'],
      rowLabels: (r.children?.allocations ?? []).map((a: any) => String(a._labels?.invoice_id ?? a._labels?.bill_id ?? 'Allocation')),
    }
  }
  if (entity === 'jobs') {
    return {
      metaKeys: ['Deal', 'Type', 'Client', 'Owner / landlord', 'Branch', 'Property', 'Unit', 'Listing agent', 'Buyer agent', 'Mandate', 'Status', 'Stage', 'Deal value', 'Commission', 'Target close', 'Actual close'],
      rowLabels: (r.children?.charges ?? []).map((c: any) => String(c.description || c.kind || 'Charge')),
    }
  }
  if (entity === 'purchase_orders') {
    return {
      metaKeys: ['PO no.', 'Supplier', 'Date', 'Expected', 'Total'],
      rowLabels: (r.children?.lines ?? []).map((l: any) => String(l.description || 'Item')),
    }
  }
  return { metaKeys: [], rowLabels: [] }
}

export function PrintPage() {
  const { entity = '', id = '' } = useParams()
  const [sp, setSp] = useSearchParams()
  const nav = useNavigate()
  const toast = useToast()
  const { meta, me } = useMeta()
  const rid = Number(id) || undefined
  const srcType: 'studio' | 'print' = entity === 'studio_documents' ? 'studio' : 'print'
  const isDemoAdmin = Boolean((me as any)?.demo || String(me?.email || '').trim().toLowerCase() === 'demo@swkpropertiesuae.com')
  const directSeal = canUseCompanySealDirectly(me) || isDemoAdmin
  const sealCheckQ = useQuery({
    queryKey: ['seal-approval-check', srcType, rid ?? 'none'],
    enabled: Boolean(me && !me.party_id && !directSeal && canRequestCompanySeal(me)),
    queryFn: () => get<SealApprovalStatus>('/api/seal-approvals/check', { source_type: srcType, ...(rid ? { source_id: rid } : {}) }),
  })
  const canApplySeal = directSeal || Boolean(sealCheckQ.data?.approvedSeal)
  const canApplySig = directSeal || Boolean(sealCheckQ.data?.approvedSignature)
  const rawSeal = useDocumentSeal(sp.get('seal'), !!meta?.settings.document_seal_default)
  const seal = canApplySeal && rawSeal
  const signature = canApplySig && (sp.get('sig') === '1' || sp.get('sig') === 'true')

  // Pre-Send / Pre-Download View / Hide / Edit state (hydrated from Playwright initScript when server renders PDF)
  const [customization, setCustomization] = useState<DocumentCustomization>(() => {
    const injected = typeof window !== 'undefined' ? (window as any).__SWK_DOC_CUSTOMIZATION__ : undefined
    return injected ? mergeDocCustomization(injected) : createDefaultCustomization()
  })
  const [panelOpen, setPanelOpen] = useState(() => sp.get('customize') === '1')
  const [editMode, setEditMode] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [emailOpen, setEmailOpen] = useState(false)

  const sheet = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const fetching = useIsFetching({ predicate: query => /^(print|statement)/.test(String(query.queryKey[0])) })
  const ids = entity === 'jobs' ? id.split(',') : [id]
  const q = useQuery({
    queryKey: ['print-all', entity, id],
    enabled: entity !== 'statement' && entity !== 'parties',
    queryFn: () => Promise.all(ids.map(i => get<any>(`/api/e/${entity}/${i}`))),
  })

  useEffect(() => {
    setReady(false)
    const timer = window.setTimeout(
      () => setReady(!!sheet.current && !sheet.current.querySelector('.document-loading, [role=alert]') && fetching === 0),
      0,
    )
    return () => window.clearTimeout(timer)
  }, [fetching, q.data, q.status, entity, id, sp.toString(), meta, seal, signature, customization])

  const setField = useCallback((key: string, val: string) => {
    setCustomization(prev => ({
      ...prev,
      fields: { ...prev.fields, [key]: val },
    }))
  }, [])

  const firstRec = q.data?.[0]
  const studioSourceHtml = useMemo(() => {
    if (entity !== 'studio_documents' || !firstRec) return undefined
    return customization.customBodyHtml !== undefined ? customization.customBodyHtml : String(firstRec.content ?? '')
  }, [entity, firstRec, customization.customBodyHtml])

  const handleEditBlockHtml = useCallback((blockIndex: number, nextBlockHtml: string) => {
    if (!studioSourceHtml) return
    const blocks = splitHtmlIntoBlocks(studioSourceHtml)
    if (!blocks[blockIndex]) return
    const rebuilt = blocks.map((b, i) => (i === blockIndex ? nextBlockHtml : b.html)).join('\n')
    setCustomization(prev => ({ ...prev, customBodyHtml: rebuilt }))
  }, [studioSourceHtml])

  const downloadCustomPdf = async () => {
    if (!rid) {
      window.print()
      return
    }
    setPdfBusy(true)
    try {
      const apiEntity = entity === 'statement' ? 'parties' : entity
      const res = await fetch(resolveApiUrl(`/api/pdf/${encodeURIComponent(apiEntity)}/${encodeURIComponent(String(rid))}`), {
        method: 'POST',
        credentials: getFetchCredentials(),
        headers: { ...buildClientHeaders(), 'content-type': 'application/json' },
        body: JSON.stringify({
          seal,
          sig: signature,
          download: true,
          from: sp.get('from') || undefined,
          to: sp.get('to') || undefined,
          customization,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        throw new Error(data?.error || res.statusText || 'PDF download failed')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = res.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/)?.[1] ?? `${apiEntity}-${rid}.pdf`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
      toast.ok('Downloaded customized PDF')
    } catch (e: any) {
      toast.error(e?.message || 'PDF download failed')
    } finally {
      setPdfBusy(false)
    }
  }

  if (!meta) return <DocumentPrinter />
  const docTitle = firstRec?.title || firstRec?._title || `${entity} #${id}`
  const { metaKeys, rowLabels } = extractMetaAndRows(entity, firstRec)

  const body = (() => {
    if (entity === 'statement' || entity === 'parties') {
      return (
        <Presentation.Provider value={{ entity, seal, signature, customization, editMode, setField }}>
          <div className="print-document">
            <LetterheadTopBar customization={customization} />
            <LetterheadWatermark customization={customization} />
            <div className="print-doc-inner">
              <Letterhead customization={customization} />
              <StatementDoc partyId={id} />
            </div>
            <LetterheadBottomBar customization={customization} />
          </div>
        </Presentation.Provider>
      )
    }
    if (q.error) return <ErrorBox error={q.error} />
    if (!q.data) return <DocumentPrinter />
    const rs = q.data
    return rs.map((r, i) => {
      const useLetterhead = entity === 'studio_documents' ? !!r.letterhead : true
      return (
        <Presentation.Provider
          key={r.id}
          value={{
            entity,
            record: r,
            seal,
            signature,
            customization,
            editMode,
            setField,
            onUpdateBodyHtml: nextHtml => setCustomization(prev => ({ ...prev, customBodyHtml: nextHtml })),
          }}
        >
          <div className="print-document" style={{ pageBreakAfter: i < rs.length - 1 ? 'always' : 'auto' }}>
            {useLetterhead && <LetterheadTopBar customization={customization} />}
            {useLetterhead && <LetterheadWatermark customization={customization} />}
            <div className="print-doc-inner">
              {entity === 'studio_documents' ? (
                useLetterhead ? <Letterhead customization={customization} /> : null
              ) : (
                <>
                  <Letterhead customization={customization} />
                  <Recipient record={r} />
                </>
              )}
              {(() => {
                switch (entity) {
                  case 'studio_documents':
                    return (
                      <StudioDoc
                        r={r}
                        seal={seal}
                        sealImage={meta.settings.document_seal}
                        signature={signature}
                        signatureImage={meta.settings.document_signature}
                        customization={customization}
                        editMode={editMode}
                        onEditHtml={nextHtml => setCustomization(prev => ({ ...prev, customBodyHtml: nextHtml }))}
                      />
                    )
                  case 'invoices':
                    return <InvoiceDoc r={r} />
                  case 'quotations':
                    return <QuoteDoc r={r} />
                  case 'receipts':
                    return <VoucherDoc r={r} kind="receipt" />
                  case 'payments':
                    return <VoucherDoc r={r} kind="payment" />
                  case 'jobs':
                    return <DealDoc j={r} />
                  case 'payslips':
                    return (
                      <GenericDoc
                        r={r}
                        title="PAYSLIP"
                        items={[
                          ['Employee', r._labels.employee_id],
                          ['Period', r.period],
                          ['Basic', fmtMoney(r.basic)],
                          ['Allowances', fmtMoney(r.allowances)],
                          ['Overtime', fmtMoney(r.overtime)],
                          ['Deductions', fmtMoney(r.deductions)],
                          ['Net pay (AED)', fmtMoney(r.net_pay)],
                          ['Status', r.status],
                        ]}
                      />
                    )
                  case 'purchase_orders':
                    return (
                      <GenericDoc
                        r={r}
                        title="PURCHASE ORDER"
                        items={[
                          ['PO no.', r.po_no],
                          ['Supplier', r._labels.vendor_id],
                          ['Date', fmtDate(r.po_date)],
                          ['Expected', fmtDate(r.expected_date)],
                          ['Total', `${r.currency} ${fmtMoney(r.total)}`],
                        ]}
                        lines={r.children.lines}
                        cols={[
                          { h: 'Description', f: (l: any) => l.description },
                          { h: 'Qty', f: (l: any) => fmtNum(l.qty), right: true },
                          { h: 'Rate', f: (l: any) => fmtMoney(l.rate), right: true },
                          { h: 'Amount', f: (l: any) => fmtMoney(l.amount), right: true },
                          { h: 'VAT', f: (l: any) => fmtMoney(l.vat_amount), right: true },
                        ]}
                      />
                    )
                  default:
                    return (
                      <GenericDoc
                        r={r}
                        title={r._title}
                        items={Object.entries(r)
                          .filter(([k, v]) => !k.startsWith('_') && typeof v !== 'object' && v !== null && !['id', 'version', 'created_by', 'updated_by'].includes(k))
                          .slice(0, 24)
                          .map(([k, v]) => [k.replace(/_/g, ' '), String(v)] as [string, ReactNode])}
                      />
                    )
                }
              })()}
            </div>
            {useLetterhead && <LetterheadBottomBar customization={customization} />}
          </div>
        </Presentation.Provider>
      )
    })
  })()

  return (
    <div>
      <div className="no-print flex gap-2 mb-4 items-center flex-wrap">
        <button className="btn grey" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
        <button
          className={`btn ${panelOpen ? 'bg-[#101823] text-white' : 'outline'}`}
          onClick={() => setPanelOpen(v => !v)}
        >
          <SlidersHorizontal size={15} /> {panelOpen ? 'Hide View / Hide / Edit' : 'View / Hide / Edit'}
        </button>
        <button
          className={`btn ${editMode ? 'bg-[#235576] text-white' : 'outline'}`}
          onClick={() => setEditMode(v => !v)}
        >
          {editMode ? <><Eye size={15} /> Final Preview</> : <><FileEdit size={15} /> Edit on Page</>}
        </button>
        <button className="btn green" disabled={!ready} onClick={() => { setEditMode(false); window.setTimeout(() => window.print(), 40) }}>
          <Printer /> Print / Save as PDF
        </button>
        {rid && (
          <button className="btn outline" disabled={!ready || pdfBusy} onClick={() => void downloadCustomPdf()}>
            <FileDown size={15} /> {pdfBusy ? 'Rendering PDF…' : 'Download PDF'}
          </button>
        )}
        {rid && firstRec && entity !== 'payslips' && !me?.party_id && (
          <button className="btn outline" disabled={!ready} onClick={() => setEmailOpen(true)}>
            <Mail size={15} /> Send to Client
          </button>
        )}
        {directSeal ? (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={seal}
                disabled={!meta.settings.document_seal}
                onChange={e => setSp(p => { p.set('seal', e.target.checked ? '1' : '0'); return p }, { replace: true })}
              />
              Include company seal
            </label>
            {meta.settings.document_signature && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={signature}
                  onChange={e => setSp(p => { p.set('sig', e.target.checked ? '1' : '0'); return p }, { replace: true })}
                />
                Include owner signature
              </label>
            )}
          </>
        ) : (
          <SealApprovalPanel
            compact
            sourceType={srcType}
            sourceId={rid}
            documentTitle={docTitle}
            includeSeal={seal}
            includeSignature={signature}
            onToggleSeal={v => setSp(p => { p.set('seal', v ? '1' : '0'); return p }, { replace: true })}
            onToggleSignature={v => setSp(p => { p.set('sig', v ? '1' : '0'); return p }, { replace: true })}
          />
        )}
        {!meta.settings.document_seal && <span className="text-xs text-muted">Upload the seal in Company settings → Document text.</span>}
      </div>

      <div className={`print-workspace${panelOpen ? ' with-panel' : ''}`}>
        {panelOpen && (
          <DocumentCustomizePanel
            entity={entity}
            customization={customization}
            onChange={setCustomization}
            editMode={editMode}
            onToggleEditMode={setEditMode}
            htmlContent={studioSourceHtml}
            metaKeys={metaKeys}
            rowLabels={rowLabels}
            onEditBlockHtml={entity === 'studio_documents' ? handleEditBlockHtml : undefined}
          />
        )}
        <div className="print-preview">
          <div
            ref={sheet}
            className={`print-sheet${entity === 'studio_documents' && firstRec?.orientation === 'Landscape' ? ' studio-landscape' : ''}${editMode ? ' doc-edit-active' : ' doc-final-preview'}`}
            data-print-ready={ready ? 'true' : 'false'}
          >
            {body}
          </div>
        </div>
      </div>

      {emailOpen && firstRec && (
        <EmailPdfDialog
          entity={entity === 'statement' ? 'parties' : entity}
          rec={firstRec}
          customization={customization}
          initialSeal={seal}
          initialSig={signature}
          onClose={() => setEmailOpen(false)}
        />
      )}
    </div>
  )
}
