import { showDates } from '@shared/dates'

const RAW = new Set(['style', 'script', 'code', 'pre', 'textarea'])
const HINTS = ['title', 'placeholder', 'aria-label'] as const
const text = (c: unknown) => (typeof c === 'string' ? showDates(c) : c)

export function withDates(type: unknown, props: any) {
  if (typeof type !== 'string' || RAW.has(type) || !props) return props
  let out = props
  const set = (k: string, v: unknown) => { if (out === props) out = { ...props }; out[k] = v }
  if (type === 'input') {
    // The browser would show its own order (often month first); index.css prints data-date over it.
    if (props.type === 'date' || props.type === 'datetime-local') set('data-date', props.value ? showDates(String(props.value)) : props.type === 'date' ? 'DD/MM/YYYY' : 'DD/MM/YYYY HH:MM')
  } else if (type === 'option' && props.value === undefined) return props // its text is also its value
  const c = props.children
  if (typeof c === 'string') { const s = showDates(c); if (s !== c) set('children', s) }
  else if (Array.isArray(c) && c.some(x => typeof x === 'string' && showDates(x) !== x)) set('children', c.map(text))
  for (const k of HINTS) if (typeof props[k] === 'string') { const s = showDates(props[k]); if (s !== props[k]) set(k, s) }
  return out
}
