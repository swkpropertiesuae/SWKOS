import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'

/** UAE property search box, shown to every staff member on Home and on the search page. */
export function UaeSearchBar({ initial = '' }: { initial?: string }) {
  const nav = useNavigate()
  const [q, setQ] = useState(initial)
  const term = q.trim()
  return (
    <form
      role="search"
      className="no-print mb-4 grid gap-1.5"
      onSubmit={e => { e.preventDefault(); if (term.length >= 2) nav(`/utilities/uae-search?q=${encodeURIComponent(term)}`) }}
    >
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            className="input"
            style={{ paddingLeft: 40, minHeight: 44, fontSize: 16 }}
            value={q}
            maxLength={120}
            onChange={e => setQ(e.target.value)}
            placeholder="Search any UAE area or property"
            aria-label="Search any UAE area or property"
          />
        </div>
        <button type="submit" className="btn green" style={{ minHeight: 44 }} disabled={term.length < 2}>Search</button>
      </div>
      <div className="text-xs text-muted">
        Bayut, Dubizzle, Property Finder, projects, prices, mortgage and news. Uses a public search engine, so leave out client names.
      </div>
    </form>
  )
}
