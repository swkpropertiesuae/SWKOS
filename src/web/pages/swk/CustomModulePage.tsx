import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Edit3, Layers } from 'lucide-react'
import { get } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { TOGGLE_SWK_PAGE_EDIT } from '../../components/PageSectionEditor'

interface CustomModuleRecord {
  key: string
  slug: string
  label: string
  blurb: string
  tone: string
  iconName: string
  ownerOnly: boolean
}

export default function CustomModulePage() {
  const { slug = '' } = useParams()
  const { meta } = useMeta()
  const canCustomise = Boolean(meta?.canCustomise)

  const q = useQuery({
    queryKey: ['custom-modules'],
    queryFn: () => get<{ store: { modules: CustomModuleRecord[] } }>('/api/owner/custom-modules'),
  })

  const mod = q.data?.store?.modules.find(m => m.slug === slug)

  return (
    <div className="mx-auto max-w-[1360px] space-y-5 pb-10">
      <div className="swk-gloss-black p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#b9e2f8]">
            <Layers size={12} /> Custom SWK Workspace Module
          </div>
          <h1 className="m-0 font-display text-[26px] sm:text-[32px] font-semibold tracking-[-0.03em] text-white">
            {mod?.label ?? slug.replace(/-/g, ' ')}
          </h1>
          <p className="m-0 text-[13.5px] text-white/75 max-w-2xl">
            {mod?.blurb || 'Persistent custom workspace — add nested sub-pages, Excel sheets, tables, KPI dashboards, checklists, and draggable sticky notes.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/home" className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/12 px-4 py-2 text-xs font-bold text-white no-underline hover:bg-white/20">
            <ArrowLeft size={14} /> All Sections
          </Link>
          {canCustomise && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(TOGGLE_SWK_PAGE_EDIT))}
              className="inline-flex items-center gap-1.5 rounded-full border-0 bg-[#72bfe8] px-4 py-2 text-xs font-bold text-[#0A192F] cursor-pointer hover:brightness-105"
            >
              <Edit3 size={14} /> Edit Page &amp; Add Blocks
            </button>
          )}
        </div>
      </div>

      {!q.isLoading && !mod && (
        <div className="swk-tint-panel p-8 text-center space-y-2">
          <p className="m-0 text-sm text-muted">This custom module was not found or may have been removed.</p>
          <Link to="/home" className="btn inline-flex no-underline">Return Home</Link>
        </div>
      )}

      {mod && (
        <div className="swk-tint-panel p-6 text-sm text-muted">
          Use <strong className="text-ink">Edit Page &amp; Add Blocks</strong> above (or in the top bar) to add custom sections, nested sub-pages, Excel sheets, structured tables, KPI dashboards, checklists, or draggable sticky notes to <strong className="text-ink">{mod.label}</strong>.
        </div>
      )}
    </div>
  )
}
