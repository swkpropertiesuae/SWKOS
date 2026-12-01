import { useMemo, useState } from 'react'
import { Eye, EyeOff, FileEdit, Layers, RotateCcw, SlidersHorizontal, Type } from 'lucide-react'
import { corporateFooterDetails } from '@shared/corporate-footer'
import {
  createDefaultCustomization,
  splitHtmlIntoBlocks,
  type DocumentCustomization,
  type DocumentLetterheadOverrides,
  type DocumentShowFlags,
} from '@shared/document-customization'
import { useMeta } from '../lib/meta'

export interface SectionToggleItem {
  key: keyof DocumentShowFlags
  label: string
}

const CHROME_TOGGLES: SectionToggleItem[] = [
  { key: 'topBar', label: 'Top architectural bar' },
  { key: 'logo', label: 'SWK horizontal logo' },
  { key: 'headerDetails', label: 'Header address & website' },
  { key: 'headerDivider', label: 'Header accent divider' },
  { key: 'watermark', label: 'Centered brand watermark' },
  { key: 'footerDivider', label: 'Footer diamond divider' },
  { key: 'footer', label: '3-column corporate footer' },
  { key: 'footerHq', label: 'Footer · Headquarters' },
  { key: 'footerContact', label: 'Footer · Direct contact' },
  { key: 'footerRegulatory', label: 'Footer · Regulatory (DED / ORN)' },
  { key: 'bottomBar', label: 'Bottom architectural bar' },
  { key: 'footerNote', label: 'Footer note' },
  { key: 'pageNumbers', label: 'PDF page numbers' },
]

export function sectionsForEntity(entity: string): SectionToggleItem[] {
  switch (entity) {
    case 'invoices':
      return [
        { key: 'recipient', label: 'Recipient bar' },
        { key: 'titleBlock', label: 'Document title & number' },
        { key: 'statusWatermark', label: 'Draft / Void stamp' },
        { key: 'partyBox', label: 'Bill-to address box' },
        { key: 'metaTable', label: 'Invoice details & dates' },
        { key: 'lineItems', label: 'Charge line items table' },
        { key: 'amountInWords', label: 'Amount in words' },
        { key: 'totals', label: 'Subtotal, VAT & Total due' },
        { key: 'paymentDetails', label: 'Bank / payment details' },
        { key: 'termsNotes', label: 'Terms & notes' },
        { key: 'issuanceNotice', label: 'Issuance notice & stamps' },
      ]
    case 'quotations':
      return [
        { key: 'recipient', label: 'Recipient bar' },
        { key: 'titleBlock', label: 'Quotation title & rev.' },
        { key: 'statusWatermark', label: 'Draft stamp' },
        { key: 'partyBox', label: 'Prepared-for client box' },
        { key: 'metaTable', label: 'Quotation metadata' },
        { key: 'lineItems', label: 'Charges table' },
        { key: 'totals', label: 'Totals incl. VAT' },
        { key: 'termsNotes', label: 'Scope & terms' },
        { key: 'signatures', label: 'Customer acceptance signature' },
        { key: 'issuanceNotice', label: 'Issuance notice & stamps' },
      ]
    case 'receipts':
    case 'payments':
      return [
        { key: 'recipient', label: 'Recipient bar' },
        { key: 'titleBlock', label: 'Voucher title & number' },
        { key: 'statusWatermark', label: 'Status stamp' },
        { key: 'partyBox', label: 'Received from / Paid to' },
        { key: 'metaTable', label: 'Payment method & ref.' },
        { key: 'totals', label: 'Highlighted amount box' },
        { key: 'lineItems', label: 'Invoice allocations table' },
        { key: 'termsNotes', label: 'Notes & unallocated amount' },
        { key: 'signatures', label: 'Signature lines' },
        { key: 'issuanceNotice', label: 'Issuance notice & stamps' },
      ]
    case 'jobs':
      return [
        { key: 'recipient', label: 'Recipient bar' },
        { key: 'titleBlock', label: 'Deal report title & ref.' },
        { key: 'metaTable', label: 'Deal, property & stage grid' },
        { key: 'lineItems', label: 'Commission & charges table' },
        { key: 'totals', label: 'Revenue, cost & profit summary' },
        { key: 'timeline', label: 'Deal timeline events' },
        { key: 'termsNotes', label: 'Internal notes' },
        { key: 'qrCode', label: 'Verification QR code' },
        { key: 'issuanceNotice', label: 'Issuance notice & stamps' },
      ]
    case 'statement':
    case 'parties':
      return [
        { key: 'recipient', label: 'Recipient bar' },
        { key: 'titleBlock', label: 'Statement title & period' },
        { key: 'partyBox', label: 'Account box' },
        { key: 'metaTable', label: 'Opening & closing balances' },
        { key: 'lineItems', label: 'Ledger transactions table' },
        { key: 'issuanceNotice', label: 'Issuance notice & stamps' },
      ]
    case 'studio_documents':
    case 'word_documents':
      return [
        { key: 'guidanceNotes', label: 'Author guidance notes' },
        { key: 'issuanceNotice', label: 'Seal & signature block' },
      ]
    default:
      return [
        { key: 'recipient', label: 'Recipient bar' },
        { key: 'titleBlock', label: 'Document title' },
        { key: 'metaTable', label: 'Record fields table' },
        { key: 'lineItems', label: 'Line items table' },
        { key: 'issuanceNotice', label: 'Issuance notice & stamps' },
      ]
  }
}

export function DocumentCustomizePanel({
  entity,
  customization,
  onChange,
  editMode,
  onToggleEditMode,
  htmlContent,
  metaKeys = [],
  rowLabels = [],
  onEditBlockHtml,
  compact = false,
}: {
  entity: string
  customization: DocumentCustomization
  onChange: (next: DocumentCustomization) => void
  editMode: boolean
  onToggleEditMode: (next: boolean) => void
  htmlContent?: string
  metaKeys?: string[]
  rowLabels?: string[]
  onEditBlockHtml?: (blockIndex: number, nextHtml: string) => void
  compact?: boolean
}) {
  const { meta } = useMeta()
  const base = corporateFooterDetails(meta?.settings ?? {})
  const [tab, setTab] = useState<'sections' | 'letterhead' | 'blocks'>('sections')
  const [editingBlockIdx, setEditingBlockIdx] = useState<number | null>(null)
  const [blockDraft, setBlockDraft] = useState('')

  const entitySections = useMemo(() => sectionsForEntity(entity), [entity])
  const htmlBlocks = useMemo(
    () => (htmlContent ? splitHtmlIntoBlocks(htmlContent) : []),
    [htmlContent],
  )
  const hasBlocks = htmlBlocks.length > 0

  const toggleShow = (key: keyof DocumentShowFlags) => {
    onChange({
      ...customization,
      show: { ...customization.show, [key]: !customization.show[key] },
    })
  }

  const setShowMany = (keys: Array<keyof DocumentShowFlags>, val: boolean) => {
    const next = { ...customization.show }
    for (const k of keys) next[k] = val
    onChange({ ...customization, show: next })
  }

  const toggleMetaKey = (key: string) => {
    const set = new Set(customization.hiddenMetaKeys)
    if (set.has(key)) set.delete(key)
    else set.add(key)
    onChange({ ...customization, hiddenMetaKeys: [...set] })
  }

  const toggleRow = (idx: number) => {
    const set = new Set(customization.hiddenRowIndexes)
    if (set.has(idx)) set.delete(idx)
    else set.add(idx)
    onChange({ ...customization, hiddenRowIndexes: [...set] })
  }

  const toggleBlock = (id: string) => {
    const set = new Set(customization.hiddenBlockIds)
    if (set.has(id)) set.delete(id)
    else set.add(id)
    onChange({ ...customization, hiddenBlockIds: [...set] })
  }

  const setLh = (key: keyof DocumentLetterheadOverrides, value: string) => {
    onChange({
      ...customization,
      letterhead: { ...customization.letterhead, [key]: value },
    })
  }

  const resetAll = () => {
    onChange(createDefaultCustomization())
  }

  const hiddenCount =
    Object.entries(customization.show).filter(([k, v]) => k !== 'guidanceNotes' && !v).length +
    customization.hiddenMetaKeys.length +
    customization.hiddenRowIndexes.length +
    customization.hiddenBlockIds.length

  const editedCount =
    Object.values(customization.letterhead).filter(v => v !== undefined && v !== '').length +
    Object.keys(customization.fields).length +
    (customization.customBodyHtml ? 1 : 0)

  return (
    <aside className="no-print rounded-2xl border border-line bg-card p-3.5 grid gap-3" aria-label="View, Hide and Edit Document Controls">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal size={16} className="text-[#235576] shrink-0" />
          <div className="min-w-0">
            <div className="text-[13.5px] font-bold text-ink truncate">View · Hide · Edit</div>
            <div className="text-[11px] text-muted">
              {hiddenCount ? `${hiddenCount} hidden` : 'All visible'}
              {editedCount ? ` · ${editedCount} edited` : ''}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn ghost sm"
          title="Reset all visibility and text edits to default"
          onClick={resetAll}
        >
          <RotateCcw size={13} /> Reset
        </button>
      </div>

      {/* Mode toggle: Edit directly on page vs Clean Final Preview */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-soft p-1 border border-line">
        <button
          type="button"
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold border-0 cursor-pointer transition-colors ${
            editMode ? 'bg-[#101823] text-white shadow-xs' : 'bg-transparent text-muted hover:text-ink'
          }`}
          onClick={() => onToggleEditMode(true)}
        >
          <FileEdit size={13} /> Edit on Page
        </button>
        <button
          type="button"
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold border-0 cursor-pointer transition-colors ${
            !editMode ? 'bg-[#235576] text-white shadow-xs' : 'bg-transparent text-muted hover:text-ink'
          }`}
          onClick={() => onToggleEditMode(false)}
        >
          <Eye size={13} /> Final Preview
        </button>
      </div>

      {editMode && (
        <div className="rounded-xl border border-[#235576]/30 bg-[#f4f7fa] px-3 py-2 text-[11.5px] text-[#101823]">
          Click any dashed field on the document to edit its text directly. Switch to <b>Final Preview</b> to inspect the exact client copy before downloading or sending.
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex gap-1 border-b border-line pb-2">
        <button
          type="button"
          className={`flex-1 flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-semibold border cursor-pointer ${
            tab === 'sections' ? 'bg-[#101823] text-white border-[#101823]' : 'bg-card text-muted border-line hover:text-ink'
          }`}
          onClick={() => setTab('sections')}
        >
          <Layers size={12} /> Elements
        </button>
        {hasBlocks && (
          <button
            type="button"
            className={`flex-1 flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-semibold border cursor-pointer ${
              tab === 'blocks' ? 'bg-[#101823] text-white border-[#101823]' : 'bg-card text-muted border-line hover:text-ink'
            }`}
            onClick={() => setTab('blocks')}
          >
            <Eye size={12} /> Sections ({htmlBlocks.length})
          </button>
        )}
        <button
          type="button"
          className={`flex-1 flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-semibold border cursor-pointer ${
            tab === 'letterhead' ? 'bg-[#101823] text-white border-[#101823]' : 'bg-card text-muted border-line hover:text-ink'
          }`}
          onClick={() => setTab('letterhead')}
        >
          <Type size={12} /> Header/Footer
        </button>
      </div>

      {/* Tab 1: Elements & Sections View/Hide */}
      {tab === 'sections' && (
        <div className={`grid gap-3 overflow-auto pr-0.5 ${compact ? 'max-h-[340px]' : 'max-h-[64vh]'}`}>
          {/* Document Sections */}
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#235576]">Document sections</span>
              <div className="flex gap-1.5 text-[10.5px]">
                <button type="button" className="text-[#235576] hover:underline bg-transparent border-0 p-0 cursor-pointer" onClick={() => setShowMany(entitySections.map(s => s.key), true)}>Show all</button>
                <span className="text-muted">·</span>
                <button type="button" className="text-muted hover:underline bg-transparent border-0 p-0 cursor-pointer" onClick={() => setShowMany(entitySections.map(s => s.key), false)}>Hide all</button>
              </div>
            </div>
            {entitySections.map(s => {
              const on = customization.show[s.key]
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => toggleShow(s.key)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs cursor-pointer transition-colors ${
                    on ? 'border-line bg-card text-ink' : 'border-dashed border-line bg-soft text-muted line-through'
                  }`}
                >
                  <span className="truncate">{s.label}</span>
                  {on ? <Eye size={13} className="text-[#235576] shrink-0" /> : <EyeOff size={13} className="text-muted shrink-0" />}
                </button>
              )
            })}
          </div>

          {/* Individual Metadata Rows */}
          {metaKeys.length > 0 && (
            <div className="grid gap-1.5 border-t border-line pt-2.5">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#235576]">Metadata fields</span>
              {metaKeys.map(k => {
                const hidden = customization.hiddenMetaKeys.includes(k)
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => toggleMetaKey(k)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1 text-left text-[11.5px] cursor-pointer ${
                      !hidden ? 'border-line bg-card text-ink' : 'border-dashed border-line bg-soft text-muted line-through'
                    }`}
                  >
                    <span className="truncate">{k}</span>
                    {!hidden ? <Eye size={12} className="text-[#235576] shrink-0" /> : <EyeOff size={12} className="text-muted shrink-0" />}
                  </button>
                )
              })}
            </div>
          )}

          {/* Individual Line-Item Rows */}
          {rowLabels.length > 0 && (
            <div className="grid gap-1.5 border-t border-line pt-2.5">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#235576]">Line items ({rowLabels.length})</span>
              {rowLabels.map((lbl, idx) => {
                const hidden = customization.hiddenRowIndexes.includes(idx)
                return (
                  <button
                    key={`${idx}-${lbl}`}
                    type="button"
                    onClick={() => toggleRow(idx)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1 text-left text-[11.5px] cursor-pointer ${
                      !hidden ? 'border-line bg-card text-ink' : 'border-dashed border-line bg-soft text-muted line-through'
                    }`}
                  >
                    <span className="truncate">{idx + 1}. {lbl}</span>
                    {!hidden ? <Eye size={12} className="text-[#235576] shrink-0" /> : <EyeOff size={12} className="text-muted shrink-0" />}
                  </button>
                )
              })}
            </div>
          )}

          {/* Letterhead & Footer Chrome Toggles */}
          <div className="grid gap-1.5 border-t border-line pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#235576]">Letterhead &amp; footer</span>
              <div className="flex gap-1.5 text-[10.5px]">
                <button type="button" className="text-[#235576] hover:underline bg-transparent border-0 p-0 cursor-pointer" onClick={() => setShowMany(CHROME_TOGGLES.map(c => c.key), true)}>All</button>
                <span className="text-muted">·</span>
                <button type="button" className="text-muted hover:underline bg-transparent border-0 p-0 cursor-pointer" onClick={() => setShowMany(CHROME_TOGGLES.map(c => c.key), false)}>None</button>
              </div>
            </div>
            {CHROME_TOGGLES.map(c => {
              const on = customization.show[c.key]
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => toggleShow(c.key)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs cursor-pointer transition-colors ${
                    on ? 'border-line bg-card text-ink' : 'border-dashed border-line bg-soft text-muted line-through'
                  }`}
                >
                  <span className="truncate">{c.label}</span>
                  {on ? <Eye size={13} className="text-[#235576] shrink-0" /> : <EyeOff size={13} className="text-muted shrink-0" />}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Tab 2: HTML Blocks Inspector (for Studio / Word docs — View / Hide / Edit every block) */}
      {tab === 'blocks' && hasBlocks && (
        <div className={`grid gap-1.5 overflow-auto pr-0.5 ${compact ? 'max-h-[340px]' : 'max-h-[64vh]'}`}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#235576]">
              Document blocks ({htmlBlocks.length})
            </span>
            <div className="flex gap-1.5 text-[10.5px]">
              <button
                type="button"
                className="text-[#235576] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                onClick={() => onChange({ ...customization, hiddenBlockIds: [] })}
              >
                Show all
              </button>
              <span className="text-muted">·</span>
              <button
                type="button"
                className="text-muted hover:underline bg-transparent border-0 p-0 cursor-pointer"
                onClick={() => onChange({ ...customization, hiddenBlockIds: htmlBlocks.map(b => b.id) })}
              >
                Hide all
              </button>
            </div>
          </div>
          {htmlBlocks.map(blk => {
            const hidden = customization.hiddenBlockIds.includes(blk.id)
            const isEditing = editingBlockIdx === blk.index
            return (
              <div
                key={blk.id}
                className={`rounded-lg border p-2 text-xs grid gap-1.5 ${
                  hidden ? 'border-dashed border-line bg-soft opacity-70' : 'border-line bg-card'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className={`font-semibold text-[11.5px] truncate ${hidden ? 'line-through text-muted' : 'text-ink'}`}>
                      {blk.label}
                    </div>
                    <div className="text-[10.5px] text-muted truncate">{blk.preview}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onEditBlockHtml && (
                      <button
                        type="button"
                        title="Edit block HTML/text"
                        className="rounded p-1 bg-transparent border border-line text-muted hover:text-[#235576] cursor-pointer"
                        onClick={() => {
                          if (isEditing) {
                            setEditingBlockIdx(null)
                          } else {
                            setEditingBlockIdx(blk.index)
                            setBlockDraft(blk.html)
                          }
                        }}
                      >
                        <FileEdit size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      title={hidden ? 'Show block' : 'Hide block'}
                      className="rounded p-1 bg-transparent border border-line cursor-pointer"
                      onClick={() => toggleBlock(blk.id)}
                    >
                      {hidden ? <EyeOff size={12} className="text-muted" /> : <Eye size={12} className="text-[#235576]" />}
                    </button>
                  </div>
                </div>
                {isEditing && onEditBlockHtml && (
                  <div className="grid gap-1.5 pt-1 border-t border-line">
                    <textarea
                      className="textarea text-[11px] font-mono"
                      rows={4}
                      value={blockDraft}
                      onChange={e => setBlockDraft(e.target.value)}
                    />
                    <div className="flex justify-end gap-1.5">
                      <button type="button" className="btn ghost sm" onClick={() => setEditingBlockIdx(null)}>Cancel</button>
                      <button
                        type="button"
                        className="btn green sm"
                        onClick={() => {
                          onEditBlockHtml(blk.index, blockDraft)
                          setEditingBlockIdx(null)
                        }}
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Tab 3: Edit Letterhead & Footer Text */}
      {tab === 'letterhead' && (
        <div className={`grid gap-2 overflow-auto pr-0.5 ${compact ? 'max-h-[340px]' : 'max-h-[64vh]'}`}>
          <div className="text-[11px] text-muted">
            Override any corporate letterhead or footer detail for this document only (leaves global settings untouched).
          </div>
          {[
            { key: 'companyName' as const, label: 'Company name', placeholder: base.name },
            { key: 'addressLine1' as const, label: 'Address line 1', placeholder: base.addressLine1 },
            { key: 'addressLine2' as const, label: 'Address line 2', placeholder: base.addressLine2 },
            { key: 'website' as const, label: 'Website', placeholder: base.primaryWebsite },
            { key: 'phone' as const, label: 'Direct phone', placeholder: base.phone },
            { key: 'email' as const, label: 'Direct email', placeholder: base.email },
            { key: 'tradeLicense' as const, label: 'DED License No.', placeholder: base.tradeLicense },
            { key: 'orn' as const, label: 'RERA ORN', placeholder: base.orn },
            { key: 'footerNote' as const, label: 'Custom footer note', placeholder: 'e.g. Private & Confidential' },
          ].map(f => (
            <label key={f.key} className="block">
              <span className="block text-[10.5px] font-bold text-muted mb-0.5">{f.label}</span>
              <input
                className="input !h-8 text-xs"
                value={customization.letterhead[f.key] ?? ''}
                placeholder={f.placeholder}
                onChange={e => setLh(f.key, e.target.value)}
              />
            </label>
          ))}
        </div>
      )}
    </aside>
  )
}
