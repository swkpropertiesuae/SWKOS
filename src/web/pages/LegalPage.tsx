import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { ErrorBox, PageHeader, Spinner } from '../ui/kit'

const DOCS = [['licence', 'Software licence'], ['notices', 'Open-source notices']] as const

/** The licence everyone accepts by signing in, and the notices the open-source licences require. */
export function LegalPage() {
  const [params, setParams] = useSearchParams()
  const doc = params.get('doc') === 'notices' ? 'notices' : 'licence'
  const { data, error, isLoading } = useQuery({
    queryKey: ['legal', doc],
    queryFn: async () => {
      const r = await fetch(`/api/legal/${doc}`, { credentials: 'same-origin' })
      if (!r.ok) throw new Error('This document could not be opened. Try again.')
      return (await r.text()).replace(/^#+ /gm, '').replace(/^- /gm, '•  ')
    },
  })
  return (
    <div className="grid gap-4">
      <PageHeader title="Legal" subtitle="SWK Properties LLC" />
      <div className="flex flex-wrap gap-2">
        {DOCS.map(([key, label]) => (
          <button key={key} type="button" className={`btn ${doc === key ? 'green' : 'outline'}`} aria-pressed={doc === key} onClick={() => setParams({ doc: key }, { replace: true })}>{label}</button>
        ))}
        <a className="btn outline" href="/privacy" target="_blank" rel="noreferrer">Privacy policy</a>
      </div>
      {error ? <ErrorBox error={error} /> : isLoading ? <Spinner /> : (
        <article className="card p-5 whitespace-pre-wrap break-words text-[13px] leading-6 text-ink max-w-3xl">{data}</article>
      )}
    </div>
  )
}
