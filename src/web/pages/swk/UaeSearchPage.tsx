import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ExternalLink, Loader2, Search } from 'lucide-react'
import { UaeSearchBar } from '../../components/UaeSearchBar'
import { get } from '../../lib/api'
import { ModuleHeader } from '../../swk/ui'

interface GroupResult {
  ok: boolean
  results: { title: string; snippet: string; source: string; url: string }[]
  links: { label: string; url: string }[]
}

const GROUPS = [
  { key: 'swk', title: 'SWK area guide' },
  { key: 'portals', title: 'Property portals' },
  { key: 'projects', title: 'Off-plan projects' },
  { key: 'prices', title: 'Prices and rents' },
  { key: 'mortgage', title: 'Mortgage' },
  { key: 'rules', title: 'Rules and fees' },
  { key: 'news', title: 'News' },
]
const SHOWN = 6

export default function UaeSearchPage() {
  const [sp] = useSearchParams()
  const term = (sp.get('q') ?? '').trim().slice(0, 120)
  return (
    <div className="mx-auto max-w-[1440px] grid gap-4">
      <ModuleHeader title="Search UAE property" subtitle="One search across property portals, projects, prices, mortgage, rules and news." icon={<Search size={24} />} />
      <UaeSearchBar key={term} initial={term} />
      {term.length >= 2 && <Results key={`r-${term}`} term={term} />}
    </div>
  )
}

function Results({ term }: { term: string }) {
  const [groups, setGroups] = useState<Record<string, GroupResult>>({})
  useEffect(() => {
    const ctrl = new AbortController()
    void (async () => {
      // One at a time: the free search services refuse bursts.
      for (const { key } of GROUPS) {
        let res: GroupResult
        try {
          res = await get<GroupResult>('/api/v1/utilities/uae-search', { group: key, q: term }, ctrl.signal)
        } catch {
          res = { ok: false, results: [], links: [] }
        }
        if (ctrl.signal.aborted) return
        setGroups(prev => ({ ...prev, [key]: res }))
      }
    })()
    return () => ctrl.abort()
  }, [term])
  return <>{GROUPS.map(g => <Group key={g.key} title={g.title} data={groups[g.key]} hideEmpty={g.key === 'swk'} />)}</>
}

function Group({ title, data, hideEmpty }: { title: string; data?: GroupResult; hideEmpty: boolean }) {
  const [all, setAll] = useState(false)
  if (hideEmpty && data?.ok && !data.results.length) return null
  return (
    <section className="grid gap-2" aria-busy={!data}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[16px] font-bold text-ink">{title}</h2>
        {(data?.results.length ?? 0) > SHOWN && (
          <button type="button" className="btn outline sm" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${data!.results.length}`}</button>
        )}
      </div>
      {!data && <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={15} className="animate-spin" /> Searching…</div>}
      {data && !data.results.length && (
        <div className="text-sm text-muted">{data.ok ? 'No results.' : 'Could not load these here.'}{data.links.length ? ' Open the search directly:' : ''}</div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {data?.results.slice(0, all ? undefined : SHOWN).map((r, i) => {
          const body = (
            <>
              <span className="flex items-center justify-between gap-2 text-xs text-muted">{r.source}{r.url && <ExternalLink size={12} />}</span>
              <b className="text-[15px] text-ink">{r.title}</b>
              {r.snippet && <span className="text-[12.5px] text-muted line-clamp-3">{r.snippet}</span>}
            </>
          )
          const box = 'min-w-0 rounded-2xl border border-line bg-card p-4 flex flex-col gap-1.5 no-underline'
          return r.url
            ? <a key={i} className={`${box} hover:bg-hover`} href={r.url} target="_blank" rel="noopener noreferrer">{body}</a>
            : <div key={i} className={box}>{body}</div>
        })}
      </div>
      {!!data?.links.length && (
        <div className="flex flex-wrap gap-2">
          {data.links.map(l => <a key={l.label} className="btn outline sm" href={l.url} target="_blank" rel="noopener noreferrer">{l.label} <ExternalLink size={12} /></a>)}
        </div>
      )}
    </section>
  )
}
