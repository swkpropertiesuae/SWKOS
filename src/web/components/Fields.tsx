import type { FieldDef } from '@shared/types'
import { optLabel,optValue } from '@shared/types'
import { RefSelect } from './RefSelect'
import { CustomSelect } from './CustomSelect'
import { cls,fmtDate,fmtDateTime,fmtMoney,fmtNum,safeExternalUrl } from '../lib/format'
import { Badge } from '../ui/kit'
import { AIWriting } from './AIWriting'
import { Check } from 'lucide-react'
import { openAuthFile } from '../lib/api'

export function FieldInput({ f, value, label, onChange, disabled, invalid, compact, onRef, writingModule }: { f: FieldDef; value: any; label?: string; onChange: (v: any, label?: string) => void; disabled?: boolean; invalid?: boolean; compact?: boolean; onRef?: (id: number | null) => void; writingModule?: string }) {
  const common = { disabled, 'aria-invalid': invalid || undefined, id: `f-${f.name}` } as const
  switch (f.type) {
    case 'textarea': return <><textarea className={cls('textarea', invalid && 'invalid')} {...common} value={value ?? ''} onChange={e => onChange(e.target.value)} rows={compact ? 1 : 3} />{!compact && !disabled && !f.secret && <AIWriting module={writingModule} maxLength={f.max} label={f.label} value={String(value ?? "")} onChange={onChange} />}</>
    case 'int': case 'number': case 'percent': case 'money':
      return <input className={cls('input', invalid && 'invalid', compact && 'text-right')} {...common} type="number" inputMode="decimal" step={f.type === 'int' ? 1 : f.type === 'money' ? 0.01 : 'any'} min={f.min} max={f.max} value={value ?? ''} placeholder={f.placeholder} onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))} />
    case 'date': return <input className={cls('input', invalid && 'invalid')} {...common} type="date" value={value ?? ''} onChange={e => onChange(e.target.value || null)} />
    case 'datetime': return <input className={cls('input', invalid && 'invalid')} {...common} type="datetime-local" value={value ?? ''} onChange={e => onChange(e.target.value || null)} />
    case 'select': return (
      <CustomSelect
        compact={compact}
        className={cls('select', invalid && 'invalid')}
        {...common}
        value={value ?? ''}
        emptyLabel={f.required ? 'Select or type custom…' : '— Empty —'}
        customPlaceholder={`Type custom ${f.label.toLowerCase()}…`}
        onChange={e => onChange(e.target.value || null)}
        options={(f.options ?? []).map(o => ({ value: optValue(o), label: optLabel(o) }))}
      />)
    case 'bool': return (
      <label className={cls('swk-bool-box justify-between', compact && 'compact', disabled && 'opacity-60 cursor-not-allowed')}>
        <span className="text-[13.5px] font-medium text-ink">{value ? 'Enabled · Yes' : 'Disabled · No'}</span>
        <span className="swk-toggle">
          <input type="checkbox" {...common} checked={!!value} onChange={e => onChange(e.target.checked)} />
        </span>
      </label>)
    case 'ref': return <RefSelect entity={f.ref!} value={value} label={label} filter={f.refFilter as any} disabled={disabled} invalid={invalid} onChange={(id, l) => { onChange(id, l); onRef?.(id) }} />
    case 'email': return <input className={cls('input', invalid && 'invalid')} {...common} type="email" value={value ?? ''} onChange={e => onChange(e.target.value)} />
    case 'url': return <input className={cls('input', invalid && 'invalid')} {...common} type="url" placeholder="https://" value={value ?? ''} onChange={e => onChange(e.target.value)} />
    case 'phone': return <input className={cls('input', invalid && 'invalid')} {...common} type="tel" value={value ?? ''} onChange={e => onChange(e.target.value)} />
    default: return <input className={cls('input', invalid && 'invalid')} {...common} type="text" value={value ?? ''} placeholder={f.placeholder} onChange={e => onChange(e.target.value)} />
  }
}

/** Read-only rendering of a value by field type. */
export function CellValue({ f, rec, statusField }: { f: FieldDef; rec: Record<string, any>; statusField?: string }) {
  const v = rec[f.name]
  if (v === null || v === undefined || v === '') return <span className="text-muted">—</span>
  switch (f.type) {
    case 'ref': return <span>{rec._labels?.[f.name] ?? `#${v}`}</span>
    case 'money': return <span className="num">{fmtMoney(v)}</span>
    case 'number': return <span className="num">{fmtNum(v)}</span>
    case 'int': return <span className="num">{v}</span>
    case 'percent': return <span className="num">{fmtNum(v)}%</span>
    case 'date': return <span>{fmtDate(v)}</span>
    case 'datetime': return <span>{fmtDateTime(v)}</span>
    case 'bool': return v ? <Check size={16} className="text-emerald" aria-label="Yes" /> : <span className="text-muted">No</span>
    case 'select': { const o = (f.options ?? []).find(x => optValue(x) === String(v)); const shown = o ? optLabel(o) : String(v); return (f.name === statusField || /status|stage|priority|condition|kind/i.test(f.name)) ? <Badge value={shown} /> : <span>{shown}</span> }
    case 'email': {
      const href = safeExternalUrl(`mailto:${String(v).trim()}`)
      return href ? <a className="link" href={href} onClick={e => e.stopPropagation()}>{v}</a> : <span>{String(v)}</span>
    }
    case 'url': {
      const s = String(v).trim()
      if (s.startsWith('/api/files/')) {
        return <button type="button" className="link bg-transparent border-0 p-0 cursor-pointer" onClick={e => { e.stopPropagation(); void openAuthFile(s) }}>Open uploaded file</button>
      }
      const href = safeExternalUrl(s)
      if (!href) return <span>{s}</span>
      return <a className="link" href={href} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>{s.replace(/^https?:\/\//, '')}</a>
    }
    case 'phone': {
      const href = safeExternalUrl(`tel:${String(v).replace(/\s+/g, '')}`)
      return href ? <a className="link" href={href} onClick={e => e.stopPropagation()}>{v}</a> : <span>{String(v)}</span>
    }
    case 'textarea': return <span className="whitespace-pre-wrap">{String(v)}</span>
    default: return <span>{String(v)}</span>
  }
}
