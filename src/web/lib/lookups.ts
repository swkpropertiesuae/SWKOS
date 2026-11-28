import { useEffect,useState } from 'react'
import { get } from './api'

let vat: Record<number, number> | null = null
let pending: Promise<void> | null = null

export function clearLookupsCache() {
  vat = null
  pending = null
}

export function useVatRates() {
  const [rates, setRates] = useState<Record<number, number>>(vat ?? {})
  useEffect(() => {
    if (vat) { setRates(vat); return }
    let cancelled = false
    pending ??= get<{ rows: any[] }>('/api/e/vat_codes', { pageSize: 100 })
      .then(r => { vat = Object.fromEntries(r.rows.map(x => [x.id, x.rate])) })
      .catch(() => { pending = null })
    void pending.then(() => { if (!cancelled && vat) setRates(vat) })
    return () => { cancelled = true }
  }, [])
  return rates
}
