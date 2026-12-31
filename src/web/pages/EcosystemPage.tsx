/**
 * Project Ecosystem Studio — World-class, no-limits production hub for every Off-Plan project, unit, and secondary listing.
 * Includes: Hollywood Cinema Trailer Studio, Unlimited Storyboard & Typography Editor, Photoreal Renders & Architectural Plans,
 * Interactive 3D Architectural Studio (Procedural PBR + Meshy AI + .glb upload), Luxury Editorial PDF Pack with inline preview
 * & revocable client share link, Vault (add/edit anything), AI Provider Settings, and Owner/Admin + Assignee access control.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowDown, ArrowUp, Box, CheckCircle2, Clapperboard, Copy, Download, Eye, FileText, Film, FolderPlus,
  ImageIcon, KeyRound, Layers, Link2, Loader2, Mic, Music, Pencil, Plus, Rocket, RotateCcw, Save, Send,
  Settings2, Share2, ShieldCheck, Sparkles, Trash2, Upload, UserPlus, Users, Wand2, X,
} from 'lucide-react'
import { del, get, patch, post, put, upload } from '../lib/api'
import { useToast } from '../lib/toast'
import { Card, EmptyState, ModuleHeader, Pill } from '../swk/ui'
import { CinemaTrailerStudio, type EcoAsset, type EcoScene, type EcoScript } from '../components/ecosystem/CinemaTrailerStudio'
import { TrendingProjects } from '../components/ecosystem/TrendingProjects'
import { Model3DStudio } from '../components/ecosystem/Model3DStudio'
import { WebsiteDirectPublishButton } from '../components/WebsiteDirectPublishButton'
import { ShareWithClient } from '../components/ShareWithClient'

type Eco = {
  id: number; entity: string; record_id: number; title: string; kind: string; manager: boolean; project_page: string | null
  brief: { notes?: string; style?: string; sceneCount?: number; voice?: string }
  script: EcoScript
  providers: {
    swk_free?: boolean
    pollinations_free?: boolean
    openrouter_free?: boolean
    groq_free?: boolean
    gemini: boolean
    meshy: boolean
    procedural_3d: boolean
    veo_model: string
    models?: { id: string; label: string; cost: string; kind: string }[]
    note: string
  }
  catalog?: { fonts: string[]; voices: { id: string; label: string }[]; styles: string[] }
  readiness: { ready: boolean; checks: { key: string; label: string; ok: boolean; optional?: boolean }[]; photos?: number; hasDoc?: boolean }
  source_media: { id: string; kind: string; title: string; url: string; is_cover: boolean; mime: string | null }[]
  assignees: { id: number; name: string; email: string }[]
  assets: EcoAsset[]
}

const busy = (s: string) => s === 'running' || s === 'queued'
const errText = (e: any) => String(e?.message || e || 'Something went wrong')

/** For everybody on the team: the trending projects, ready to send to a client. */
export function ShareProjects() {
  return (
    <div className="space-y-5">
      <ModuleHeader title="Share projects" icon={<Send size={20} />} subtitle="Pick a project and send it to your client. Your name is on it, with the company number." />
      <TrendingProjects />
    </div>
  )
}

// ───────────────────────── List Page ─────────────────────────
export function EcosystemList() {
  const { data, isLoading } = useQuery({ queryKey: ['eco-list'], queryFn: () => get<any>('/api/ecosystem') })
  const [search, setSearch] = useState('')
  const [kindFilter, setKindFilter] = useState('All')
  const [showProviders, setShowProviders] = useState(false)
  const [params, setParams] = useSearchParams()
  const trending = params.get('tab') === 'trending'
  const qc = useQueryClient()

  const items = useMemo(() => {
    const list: any[] = data?.items || []
    return list.filter(e => {
      if (kindFilter !== 'All' && e.kind !== kindFilter) return false
      if (search && !String(e.title || '').toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
  }, [data, search, kindFilter])

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="Project presentations"
        icon={<Clapperboard size={20} />}
        subtitle="Posters, floor plans, 3D, video and a PDF pack for every project."
        actions={data?.manager ? (
          <button onClick={() => setShowProviders(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#2f5f8f] px-3.5 py-2 text-sm font-medium text-[#e7f5fe] hover:bg-[#35658f]">
            <Settings2 size={15} /> AI Providers &amp; Free Models
          </button>
        ) : undefined}
      />

      <nav aria-label="Presentations" className="flex flex-wrap gap-2">
        {([['All presentations', false], ['Trending off-plan', true]] as const).map(([name, on]) => (
          <button key={name} aria-current={trending === on ? 'page' : undefined} onClick={() => setParams(on ? { tab: 'trending' } : {}, { replace: true })}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${trending === on ? 'bg-[#2f5f8f] text-white' : 'border border-black/15 hover:bg-black/5'}`}>
            {name}
          </button>
        ))}
      </nav>

      {trending ? <TrendingProjects /> : <>
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#108cce]/30 bg-[#2f5f8f] px-4 py-3 text-sm text-[#e9f6fe]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={16} className="shrink-0 text-emerald-400" />
            <span>
              <b className="text-white">Creative studio ready:</b> posters, renders, storyboards and 3D models are included.
            </span>
          </div>
          {data.manager && (
            <button onClick={() => setShowProviders(true)} className="rounded-lg bg-[#3f70a0] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#149de6]">
              {data.providers.gemini ? 'Manage Models' : 'Optional API Keys'}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search projects, units, secondary listings…"
          className="w-full max-w-sm rounded-lg border border-black/15 px-3 py-2 text-sm"
        />
        {['All', 'Off-Plan', 'Secondary', 'Unit', 'Leasing'].map(k => (
          <button
            key={k}
            onClick={() => setKindFilter(k)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${kindFilter === k ? 'bg-[#2f5f8f] text-amber-200' : 'border border-black/15 hover:bg-black/5'}`}
          >
            {k}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="py-12 text-center"><Loader2 className="mx-auto animate-spin" /></div>
      ) : !items.length ? (
        <EmptyState title="No project ecosystems yet" hint="Upload or save any Off-Plan project, unit, or secondary listing and its complete ecosystem appears here automatically." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((e: any) => (
            <Link key={e.id} to={`/ecosystem/${e.id}`} className="group block overflow-hidden rounded-2xl border border-black/10 bg-[#2f5f8f] text-white shadow-lg transition hover:-translate-y-0.5 hover:ring-2 hover:ring-amber-400/60">
              <div className="relative h-40 w-full overflow-hidden bg-gradient-to-br from-[#35658f] to-[#2f5f8f]">
                {e.cover && <img src={e.cover} alt={e.title} className="size-full object-cover opacity-80 transition duration-500 group-hover:scale-105" />}
                <div className="absolute inset-0 bg-gradient-to-t from-[#2f5f8f] via-transparent to-transparent" />
                <div className="absolute right-3 top-3"><Pill tone={e.kind === 'Off-Plan' ? 'sky' : 'champ'}>{e.kind}</Pill></div>
                <div className="absolute bottom-3 left-4 right-4">
                  <div className="truncate text-lg font-semibold tracking-wide text-[#f7e7c2]">{e.title}</div>
                  {e.logline && <div className="truncate text-xs text-slate-300">{e.logline}</div>}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <span className={e.has_script ? 'text-amber-300' : 'opacity-40'}>✦ Story</span>
                  <span className={e.has_trailer ? 'text-emerald-300' : 'opacity-40'}>🎬 Trailer</span>
                  <span className={e.has_3d ? 'text-sky-300' : 'opacity-40'}>🧊 3D</span>
                  <span className={e.has_pdf ? 'text-amber-200' : 'opacity-40'}>📄 PDF</span>
                </div>
                <span className="opacity-70">{e.ready_assets}/{e.assets} ready</span>
              </div>
            </Link>
          ))}
        </div>
      )}
      </>}

      {showProviders && data && (
        <ProvidersModal
          providers={data.providers}
          onClose={() => setShowProviders(false)}
          onSaved={() => { setShowProviders(false); void qc.invalidateQueries({ queryKey: ['eco-list'] }) }}
        />
      )}
    </div>
  )
}

/** /ecosystem/for/:entity/:id → resolves (creating if allowed) and redirects. */
export function EcosystemOpen() {
  const { entity, id } = useParams()
  const nav = useNavigate(); const toast = useToast()
  useEffect(() => {
    get<{ id: number }>(`/api/ecosystem/for/${entity}/${id}`)
      .then(r => nav(`/ecosystem/${r.id}`, { replace: true }))
      .catch(e => { toast.error(errText(e)); nav('/ecosystem', { replace: true }) })
  }, [entity, id])
  return <div className="py-12 text-center"><Loader2 className="mx-auto animate-spin" /></div>
}

// ───────────────────────── Detail Studio Page ─────────────────────────
type TabKey = 'cinema' | 'renders' | 'model3d' | 'pdf' | 'vault' | 'access'

export function EcosystemDetail() {
  const { id } = useParams()
  const qc = useQueryClient(); const toast = useToast()
  const key = ['eco', id]
  const { data: eco, isLoading, error } = useQuery({
    queryKey: key,
    queryFn: () => get<Eco>(`/api/ecosystem/${id}`),
    refetchInterval: q => ((q.state.data as Eco | undefined)?.assets.some(a => busy(a.status)) ? 4500 : false),
  })

  const [tab, setTab] = useState<TabKey>('cinema')
  const [sharing, setSharing] = useState(false)
  const [work, setWork] = useState<string | null>(null)
  const [script, setScript] = useState<EcoScript | null>(null)
  const [notes, setNotes] = useState('')
  const [instr, setInstr] = useState('')
  const [style, setStyle] = useState('Hollywood Blockbuster')
  const [sceneCount, setSceneCount] = useState(6)
  const [voice, setVoice] = useState('Charon')
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1' | '4:5'>('16:9')
  const [aiModel, setAiModel] = useState<string>('auto')
  const [posterAspect, setPosterAspect] = useState<'1:1' | '4:5' | '9:16' | '16:9'>('4:5')
  const [posterTagline, setPosterTagline] = useState('')
  const [customPrompt, setCustomPrompt] = useState('')
  const [customTitle, setCustomTitle] = useState('')
  const [showProviders, setShowProviders] = useState(false)
  const [previewPdf, setPreviewPdf] = useState<EcoAsset | null>(null)
  const [previewImg, setPreviewImg] = useState<{ url: string; title: string } | null>(null)

  useEffect(() => {
    if (!eco) return
    setScript(s => s ?? eco.script)
    setNotes(n => n || eco.brief.notes || '')
    if (eco.brief.style) setStyle(eco.brief.style)
    if (eco.brief.sceneCount) setSceneCount(eco.brief.sceneCount)
    if (eco.brief.voice) setVoice(eco.brief.voice)
  }, [eco])

  useEffect(() => {
    if (eco?.script?.scenes?.length && !script?.scenes?.length) setScript(eco.script)
  }, [eco?.script])

  const refresh = () => qc.invalidateQueries({ queryKey: key })
  const run = async (label: string, fn: () => Promise<unknown>, okMsg?: string) => {
    setWork(label)
    try { await fn(); okMsg && toast.ok(okMsg); await refresh() } catch (e) { toast.error(errText(e)) } finally { setWork(null) }
  }
  const gen = (what: string, extra: object = {}, msg = 'Production started.') =>
    run(what, () => post(`/api/ecosystem/${id}/generate`, { what, aspectRatio, voice, model: aiModel, ...extra }), msg)

  const clips = useMemo(() => (eco?.assets ?? []).filter(a => a.kind === 'trailer_clip' && a.status === 'ready').sort((a, b) => (a.scene_no ?? 0) - (b.scene_no ?? 0)), [eco])
  const narration = eco?.assets.find(a => a.kind === 'narration' && a.status === 'ready')
  const soundtrack = eco?.assets.find(a => a.kind === 'soundtrack' && a.status === 'ready')

  const fallbackImages = useMemo(() => {
    if (!eco) return []
    const renders = eco.assets.filter(a => (a.kind === 'render' || a.kind === 'corporate_poster' || a.kind === 'upload') && a.status === 'ready' && a.url && String(a.mime || '').startsWith('image/')).map(a => a.url!)
    const sourcePhotos = eco.source_media.filter(m => m.kind === 'photo').map(m => m.url)
    return [...renders, ...sourcePhotos]
  }, [eco])

  if (isLoading || !eco) return error ? <EmptyState title="Ecosystem not available" hint={errText(error)} /> : <div className="py-12 text-center"><Loader2 className="mx-auto animate-spin" /></div>

  const by = (k: string) => eco.assets.filter(a => a.kind === k)
  const models = by('model_3d').filter(a => a.status === 'ready' && a.url)
  const pdfs = by('pdf_pack')
  const scenes: EcoScene[] = script?.scenes || []
  const hasScript = scenes.length > 0

  const updateScenes = (next: EcoScene[]) => {
    const renumbered = next.map((s, i) => ({ ...s, n: i + 1 }))
    setScript({ ...(script || {}), scenes: renumbered })
  }

  const Btn = ({ children, onClick, tone = 'ghost', disabled }: { children: ReactNode; onClick: () => void; tone?: 'ghost' | 'solid' | 'gold'; disabled?: boolean }) => (
    <button
      disabled={disabled || !!work}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:opacity-45 ${
        tone === 'gold'
          ? 'bg-[#3f70a0] text-white hover:bg-[#149de6]'
          : tone === 'solid'
            ? 'bg-[#2f5f8f] text-white hover:bg-[#35658f]'
            : 'border border-black/15 hover:bg-black/5'
      }`}
    >
      {children}
    </button>
  )

  const TABS: { key: TabKey; label: string; icon: ReactNode; badge?: number }[] = [
    { key: 'cinema', label: 'Cinema & Storyboard', icon: <Film size={15} />, badge: clips.length || scenes.length },
    { key: 'renders', label: 'Posters, Renders & Plans', icon: <ImageIcon size={15} />, badge: by('corporate_poster').length + by('render').length + by('floor_plan').length },
    { key: 'model3d', label: '3D Studio', icon: <Box size={15} />, badge: models.length },
    { key: 'pdf', label: 'PDF & Share', icon: <FileText size={15} />, badge: pdfs.length },
    { key: 'vault', label: 'Vault (Add Anything)', icon: <FolderPlus size={15} />, badge: by('note').length + by('upload').length + by('soundtrack').length },
    { key: 'access', label: 'Access & Team', icon: <Users size={15} />, badge: eco.assignees.length },
  ]

  return (
    <div className="space-y-5">
      {/* Luxury Obsidian Hero Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#2f5f8f] via-[#2f5f8f] to-[#35658f] p-5 text-white shadow-xl ring-1 ring-[#35aded]/30">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs tracking-[0.22em] text-[#e7f5fe] uppercase">
              <Clapperboard size={14} /> {eco.kind} Ecosystem · SWK Corporate Studio
              {eco.readiness.hasDoc && <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] tracking-normal text-emerald-300">Brochure Indexed</span>}
            </div>
            <h1 className="text-2xl font-bold tracking-wide text-white sm:text-3xl">{eco.title}</h1>
            <p className="max-w-2xl text-sm text-[#e7f5fe]">
              {eco.script.logline || 'Complete corporate production suite: SWK branded posters, free AI renders, floor plans, 3D PBR showcase, storyboard & PDF investor dossier.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Btn tone="gold" onClick={() => gen('full_suite', {}, 'Full Ecosystem production launched (posters, 3D and PDF)!')}>
              {work === 'full_suite' ? <Loader2 size={14} className="animate-spin" /> : <Rocket size={14} />}
              Generate Full Ecosystem
            </Btn>
            <WebsiteDirectPublishButton entity={eco.entity} recordId={eco.record_id} variant="dark" />
            {eco.project_page && (
              <button onClick={() => setSharing(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#b2ddfa]/35 bg-white/10 px-3 py-1.5 text-sm text-white hover:bg-white/20">
                <Share2 size={14} /> Share with client
              </button>
            )}
            {sharing && <ShareWithClient entity={eco.entity} ids={[eco.record_id]} label={eco.title} onClose={() => setSharing(false)} />}
            {eco.manager && (
              <button onClick={() => setShowProviders(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#b2ddfa]/35 bg-white/10 px-3 py-1.5 text-sm text-white hover:bg-white/20">
                <Settings2 size={14} /> AI Providers
              </button>
            )}
            <Link to={`/e/${eco.entity}/${eco.record_id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/10">
              Open Record
            </Link>
          </div>
        </div>

        {/* Readiness checklist strip */}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-white/15 pt-3 text-xs text-[#e7f5fe]">
          {eco.readiness.checks.map(c => (
            <span key={c.key} className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={13} className={c.ok ? 'text-emerald-400' : c.optional ? 'text-slate-400' : 'text-amber-300'} />
              {c.label}
            </span>
          ))}
        </div>
      </div>

      {/* AI engine selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#108cce]/25 bg-[#eef3f7] px-4 py-2.5 text-sm text-[#122535] dark:border-slate-700 dark:bg-[#1c2b38] dark:text-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/15 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <ShieldCheck size={13} /> Studio active
          </span>
          <span className="text-xs opacity-80">Choose AI engine for storyboards, corporate posters &amp; renders:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Ecosystem AI Model"
            value={aiModel}
            onChange={e => setAiModel(e.target.value)}
            className="rounded-lg border border-[#35658f]/25 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#122535] dark:border-slate-600 dark:bg-slate-900 dark:text-white"
          >
            {(eco.providers.models || [{ id: 'auto', label: 'Best available', cost: 'Included' }]).map(m => (
              <option key={m.id} value={m.id}>{m.label} ({m.cost})</option>
            ))}
          </select>
          {eco.manager && (
            <button onClick={() => setShowProviders(true)} className="rounded-lg bg-[#2f5f8f] px-3 py-1.5 text-xs font-semibold text-[#e7f5fe] hover:bg-[#35658f]">
              Providers
            </button>
          )}
        </div>
      </div>

      {/* Studio Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-black/10 pb-2">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              tab === t.key ? 'bg-[#2f5f8f] text-amber-200 shadow' : 'text-slate-700 hover:bg-black/5'
            }`}
          >
            {t.icon} {t.label}
            {t.badge ? <span className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] ${tab === t.key ? 'bg-amber-400/20 text-amber-200' : 'bg-black/10'}`}>{t.badge}</span> : null}
          </button>
        ))}
      </div>

      {/* ═══════════════ TAB 1: CINEMA & STORYBOARD ═══════════════ */}
      {tab === 'cinema' && (
        <div className="space-y-5">
          <Card
            title="Hollywood Cinema Trailer Studio"
            subtitle={`Live-action clips, narration, luxury typography, instant preview and video export`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <select value={voice} onChange={e => setVoice(e.target.value)} className="rounded-lg border border-black/15 px-2.5 py-1.5 text-xs">
                  {(eco.catalog?.voices || [{ id: 'Charon', label: 'Charon — Deep Baritone' }]).map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
                <select value={aspectRatio} onChange={e => setAspectRatio(e.target.value as any)} className="rounded-lg border border-black/15 px-2 py-1.5 text-xs">
                  <option value="16:9">16:9 Cinema</option>
                  <option value="9:16">9:16 Reels</option>
                </select>
                <Btn disabled={!hasScript && !script?.narration} onClick={() => gen('narration', { voice, prompt: script?.narration }, 'Generating cinematic narration…')}>
                  <Mic size={14} /> Generate Narration
                </Btn>
                <Btn tone="solid" disabled={!hasScript} onClick={() => gen('trailer', { aspectRatio }, 'Veo trailer clips queued!')}>
                  <Film size={14} /> Generate All Veo Clips
                </Btn>
              </div>
            }
          >
            <CinemaTrailerStudio
              title={eco.title}
              kind={eco.kind}
              script={script || eco.script}
              clips={clips}
              narration={narration}
              soundtrack={soundtrack}
              fallbackImages={fallbackImages}
              onFontChange={(headline_font, animation) => {
                setScript(s => ({ ...(s || {}), typography: { ...(s?.typography || {}), headline_font, animation } }))
              }}
            />
            <AssetGrid
              assets={[...by('trailer_clip'), ...by('narration'), ...by('soundtrack')]}
              onChange={refresh}
              run={run}
              onPreviewPdf={setPreviewPdf}
              onPreviewImg={setPreviewImg}
            />
          </Card>

          <Card
            title="Director's Storyboard & Unlimited Scene Editor"
            subtitle="Reads your uploaded images + PDF brochures. Edit any line, add unlimited scenes, reorder beats, or redraft with your own direction."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <select value={style} onChange={e => setStyle(e.target.value)} className="rounded-lg border border-black/15 px-2.5 py-1.5 text-xs">
                  {(eco.catalog?.styles || ['Hollywood Blockbuster']).map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={sceneCount} onChange={e => setSceneCount(Number(e.target.value))} className="rounded-lg border border-black/15 px-2 py-1.5 text-xs">
                  {[3, 4, 5, 6, 8, 10, 12].map(n => <option key={n} value={n}>{n} Scenes</option>)}
                </select>
                <Btn tone="solid" onClick={() => run('script', async () => {
                  const r: any = await post(`/api/ecosystem/${id}/script`, { instructions: instr || undefined, style, sceneCount, voice, model: aiModel })
                  setScript(r.script)
                }, 'Storyboard drafted!')}>
                  {work === 'script' ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />}
                  {hasScript ? 'Redraft with AI' : 'Draft Storyboard'}
                </Btn>
              </div>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium opacity-70">AI Director Instructions (optional)</label>
                <textarea value={instr} onChange={e => setInstr(e.target.value)} placeholder="e.g. Open at twilight over Palm Jumeirah, dramatic orchestral swell, emphasize private sky-pool and 60/40 payment plan…" className="mt-1 w-full rounded-lg border border-black/15 p-2.5 text-sm" rows={2} />
              </div>
              <div>
                <label className="text-xs font-medium opacity-70">Owner / Creative Notes (saved in PDF & brief)</label>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Private brief, target buyer profile, key selling angles…" className="mt-1 w-full rounded-lg border border-black/15 p-2.5 text-sm" rows={2} />
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-xs font-medium opacity-70">Hollywood Logline</label>
                  <input value={script?.logline || ''} onChange={e => setScript({ ...(script || {}), logline: e.target.value })} placeholder="One unforgettable tagline…" className="mt-1 w-full rounded-lg border border-black/15 p-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-medium opacity-70">Cinematic Tone</label>
                  <input value={script?.tone || ''} onChange={e => setScript({ ...(script || {}), tone: e.target.value })} placeholder="e.g. Architectural Noir, Reverent & Grand" className="mt-1 w-full rounded-lg border border-black/15 p-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-medium opacity-70">Music & Score Direction</label>
                  <input value={script?.music_direction || ''} onChange={e => setScript({ ...(script || {}), music_direction: e.target.value })} placeholder="e.g. Deep cello ostinato rising to brass drop" className="mt-1 w-full rounded-lg border border-black/15 p-2 text-sm" />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium opacity-70">Full Trailer Voice-Over Script</label>
                <textarea value={script?.narration || ''} onChange={e => setScript({ ...(script || {}), narration: e.target.value })} placeholder="Draft with AI or write your own Hollywood narration script…" className="mt-1 w-full rounded-lg border border-black/15 p-2.5 text-sm leading-relaxed" rows={4} />
              </div>

              {/* Scenes list */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <b className="text-sm">Scenes ({scenes.length})</b>
                  <Btn onClick={() => updateScenes([...scenes, { n: scenes.length + 1, title: `Scene ${scenes.length + 1}`, caption: '', voiceover: '', seconds: 8, visual_prompt: '' }])}>
                    <Plus size={14} /> Add Scene
                  </Btn>
                </div>
                {scenes.map((s, i) => (
                  <div key={`${s.n}-${i}`} className="rounded-xl border border-black/12 bg-black/[0.015] p-3 text-sm">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="grid size-6 place-items-center rounded-full bg-[#2f5f8f] text-xs font-bold text-amber-200">{s.n}</span>
                      <input
                        value={s.title}
                        onChange={e => updateScenes(scenes.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                        className="min-w-[160px] flex-1 rounded border border-black/10 bg-white px-2 py-1 font-medium"
                        placeholder="Scene title"
                      />
                      <input
                        value={s.caption}
                        onChange={e => updateScenes(scenes.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)))}
                        className="w-56 rounded border border-black/10 bg-white px-2 py-1 text-xs uppercase tracking-wider"
                        placeholder="On-screen cinema caption"
                      />
                      <div className="flex items-center gap-1">
                        <button disabled={i === 0} onClick={() => { const a = [...scenes]; [a[i - 1], a[i]] = [a[i]!, a[i - 1]!]; updateScenes(a) }} className="rounded border border-black/10 p-1 disabled:opacity-30" title="Move up"><ArrowUp size={13} /></button>
                        <button disabled={i === scenes.length - 1} onClick={() => { const a = [...scenes]; [a[i + 1], a[i]] = [a[i]!, a[i + 1]!]; updateScenes(a) }} className="rounded border border-black/10 p-1 disabled:opacity-30" title="Move down"><ArrowDown size={13} /></button>
                        <button onClick={() => gen('trailer', { scene: s.n, prompt: s.visual_prompt, aspectRatio }, `Scene ${s.n} Veo clip queued!`)} className="rounded border border-amber-500/40 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100">
                          <Film size={12} className="mr-1 inline" />Shoot Clip
                        </button>
                        <button onClick={() => updateScenes(scenes.filter((_, j) => j !== i))} className="rounded border border-black/10 p-1 text-[#9f1239]" title="Remove scene"><Trash2 size={13} /></button>
                      </div>
                    </div>
                    <textarea
                      value={s.visual_prompt}
                      onChange={e => updateScenes(scenes.map((x, j) => (j === i ? { ...x, visual_prompt: e.target.value } : x)))}
                      className="w-full rounded border border-black/10 bg-white p-2 text-xs"
                      rows={2}
                      placeholder="Camera lens, movement, lighting, architectural subject…"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Btn tone="solid" onClick={() => run('save', () => patch(`/api/ecosystem/${id}`, { script: script ?? undefined, brief: { ...eco.brief, notes, style, sceneCount, voice } }), 'Storyboard & brief saved')}>
                <Save size={14} /> Save All Edits
              </Btn>
            </div>
          </Card>
        </div>
      )}

      {/* ═══════════════ TAB 2: CORPORATE POSTERS, RENDERS & FLOOR PLANS ═══════════════ */}
      {tab === 'renders' && (
        <div className="space-y-5">
          {/* Corporate SWK Poster Studio — 100% Free, Boardroom Grade, Perfect Logo Lockup */}
          <Card
            title="SWK Corporate Poster Studio (100% Free · Pixel-Perfect Logo Lockup)"
            subtitle="Generates executive Midnight Navy & Glacial Chrome marketing posters with official SWK Properties LLC crest, RERA ORN 51517, DET #1511391, pricing/payment pills & Al Saqr HQ footer."
            actions={
              <div className="flex flex-wrap gap-2">
                {(['4:5', '1:1', '9:16', '16:9'] as const).map(ar => (
                  <Btn
                    key={ar}
                    tone={ar === '4:5' ? 'solid' : 'ghost'}
                    onClick={() => gen('corporate_poster', { aspectRatio: ar, prompt: posterTagline || undefined, title: `${eco.title} — Poster (${ar})` }, `Corporate SWK Poster (${ar}) generated!`)}
                  >
                    <Sparkles size={13} /> {ar} Poster
                  </Btn>
                ))}
              </div>
            }
          >
            <div className="grid gap-2.5 sm:grid-cols-4">
              <input
                value={posterTagline}
                onChange={e => setPosterTagline(e.target.value)}
                placeholder="Optional campaign headline or offer tagline (e.g. 60/40 Plan · Handover Q4 2027)…"
                className="sm:col-span-2 rounded-lg border border-black/15 bg-white px-3 py-2 text-sm"
              />
              <select value={posterAspect} onChange={e => setPosterAspect(e.target.value as any)} className="rounded-lg border border-black/15 bg-white px-2.5 py-2 text-sm">
                <option value="4:5">4:5 Luxury Portrait (Instagram / WhatsApp)</option>
                <option value="1:1">1:1 Square Feed (LinkedIn / Instagram)</option>
                <option value="9:16">9:16 Story / Reel / Standee</option>
                <option value="16:9">16:9 Boardroom / Website Hero</option>
              </select>
              <Btn
                tone="gold"
                onClick={() => gen('corporate_poster', { aspectRatio: posterAspect, prompt: posterTagline || undefined }, `SWK Corporate Poster (${posterAspect}) generated!`)}
              >
                <Sparkles size={14} /> Generate Branded Poster
              </Btn>
            </div>
            {by('corporate_poster').length > 0 && (
              <div className="mt-4">
                <AssetGrid assets={by('corporate_poster')} onChange={refresh} run={run} onPreviewPdf={setPreviewPdf} onPreviewImg={setPreviewImg} />
              </div>
            )}
          </Card>

          <Card
            title="Photoreal Architectural Renders & Floor Plans"
            subtitle="Generate unlimited SWK-framed architectural visualizations and orthographic floor plans in the SWK style."
            actions={
              <div className="flex flex-wrap gap-2">
                <Btn tone="solid" onClick={() => gen('render', {}, 'Generating corporate-framed render suite…')}><ImageIcon size={14} /> Auto-Generate Render Suite</Btn>
                <Btn onClick={() => gen('floor_plan', {}, 'Generating architectural floor plan…')}><Layers size={14} /> Generate Floor Plan</Btn>
              </div>
            }
          >
            {/* Custom prompt studio (no limits!) */}
            <div className="rounded-xl border border-black/12 bg-black/[0.02] p-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider opacity-70">Custom Render / Plan Prompt </div>
              <div className="grid gap-2 sm:grid-cols-4">
                <input value={customTitle} onChange={e => setCustomTitle(e.target.value)} placeholder="Title (e.g. Rooftop Infinity Pool Dusk)" className="rounded-lg border border-black/15 bg-white px-2.5 py-2 text-sm" />
                <input value={customPrompt} onChange={e => setCustomPrompt(e.target.value)} placeholder="Describe camera angle, time of day, room or floor plan layout…" className="sm:col-span-2 rounded-lg border border-black/15 bg-white px-2.5 py-2 text-sm" />
                <select value={aspectRatio} onChange={e => setAspectRatio(e.target.value as any)} className="rounded-lg border border-black/15 bg-white px-2.5 py-2 text-sm">
                  <option value="16:9">16:9 Widescreen</option>
                  <option value="4:5">4:5 Portrait</option>
                  <option value="9:16">9:16 Vertical</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Btn tone="solid" disabled={!customPrompt.trim()} onClick={() => { void gen('render', { prompt: customPrompt, title: customTitle || undefined, aspectRatio }, 'Custom render queued!'); setCustomPrompt(''); setCustomTitle('') }}>
                  <Sparkles size={14} /> Generate Custom Render
                </Btn>
                <Btn disabled={!customPrompt.trim()} onClick={() => { void gen('floor_plan', { prompt: customPrompt, title: customTitle || undefined, aspectRatio }, 'Custom floor plan queued!'); setCustomPrompt(''); setCustomTitle('') }}>
                  <Layers size={14} /> Generate Custom Floor Plan
                </Btn>
              </div>
            </div>

            <AssetGrid assets={[...by('render'), ...by('floor_plan')]} onChange={refresh} run={run} onPreviewPdf={setPreviewPdf} onPreviewImg={setPreviewImg} />
          </Card>

          {eco.source_media.length > 0 && (
            <Card title="Source Record Images & Brochures" subtitle="Automatically pulled from the project/unit record and fed into the AI Director">
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {eco.source_media.map(m => (
                  <div key={m.id} className="overflow-hidden rounded-xl border border-black/10 text-xs">
                    {m.kind === 'photo' || m.kind === 'floorplan' ? (
                      <button onClick={() => setPreviewImg({ url: m.url, title: m.title })} className="block w-full">
                        <img src={m.url} alt={m.title} className="h-28 w-full object-cover transition hover:scale-105" />
                      </button>
                    ) : (
                      <a href={m.url} target="_blank" rel="noreferrer" className="grid h-28 place-items-center bg-slate-100 text-slate-600 underline">
                        <FileText size={24} />
                      </a>
                    )}
                    <div className="truncate px-2 py-1.5 font-medium">{m.title}</div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ═══════════════ TAB 3: 3D ARCHITECTURAL STUDIO ═══════════════ */}
      {tab === 'model3d' && (
        <Card
          title="3D Architectural Studio"
          subtitle="Interactive PBR 3D inspection with Dubai lighting presets, AR mode, and snapshots. Generate instant architectural 3D, run AI photoreal 3D (Meshy), or upload any .glb / .gltf / .usdz."
          actions={
            <div className="flex flex-wrap gap-2">
              <Btn tone="solid" onClick={() => gen('model_3d_procedural', {}, 'Architectural PBR 3D model built!')}>
                <Box size={14} /> Instant Architectural 3D (.glb)
              </Btn>
              <Btn tone="gold" disabled={!eco.providers.meshy} onClick={() => gen('model_3d', {}, 'AI Photoreal 3D model job started!')}>
                <Sparkles size={14} /> AI Photoreal 3D (Meshy)
              </Btn>
            </div>
          }
        >
          {models.length > 0 ? (
            <Model3DStudio models={models} title={eco.title} />
          ) : (
            <EmptyState
              title="No 3D model yet"
              hint="Click Instant Architectural 3D (.glb) for an immediate interactive PBR model, run AI Photoreal 3D (Meshy), or upload a .glb file in the Vault."
            />
          )}
          <AssetGrid assets={by('model_3d')} onChange={refresh} run={run} onPreviewPdf={setPreviewPdf} onPreviewImg={setPreviewImg} />
        </Card>
      )}

      {/* ═══════════════ TAB 4: PDF PACK & SHARE SUITE ═══════════════ */}
      {tab === 'pdf' && (
        <Card
          title="Luxury Editorial PDF Brochure & Share Suite"
          subtitle="Compiles verified facts, executive dossier, cinema narration, brochure highlights, photoreal renders, floor plans, and SWK Dubai advisory page into a shareable landscape PDF."
          actions={
            <Btn tone="solid" onClick={() => gen('pdf_pack', {}, 'Luxury PDF dossier built!')}>
              <FileText size={14} /> Build Luxury PDF Pack
            </Btn>
          }
        >
          {!pdfs.length ? (
            <EmptyState title="No PDF pack built yet" hint="Click Build Luxury PDF Pack to generate a presentation-ready investor dossier with inline preview and revocable share link." />
          ) : (
            <AssetGrid assets={pdfs} onChange={refresh} run={run} onPreviewPdf={setPreviewPdf} onPreviewImg={setPreviewImg} onShare={eco.project_page ? () => setSharing(true) : undefined} />
          )}
        </Card>
      )}

      {/* ═══════════════ TAB 5: VAULT (ADD ANYTHING) ═══════════════ */}
      {tab === 'vault' && (
        <Card title="Project Vault — Add & Edit Anything" subtitle="Attach custom brochures, floor plans, soundtracks (.mp3/.wav), video clips, 3D models (.glb/.usdz), presentations, notes, or external links.">
          <AddAsset id={id!} onDone={refresh} />
          <AssetGrid assets={[...by('note'), ...by('upload'), ...by('soundtrack')]} onChange={refresh} run={run} onPreviewPdf={setPreviewPdf} onPreviewImg={setPreviewImg} />
        </Card>
      )}

      {/* ═══════════════ TAB 6: ACCESS & TEAM ═══════════════ */}
      {tab === 'access' && (
        <Card title="Ecosystem Access Control" subtitle="Shabib (Owner) and Admin always have full access. Assign any team member to collaborate on this specific project ecosystem.">
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-950">
            <ShieldCheck size={16} className="shrink-0 text-emerald-700" />
            <span><b>Permanent Access:</b> Owner (Shabib) & Admin accounts automatically have full access to every Project Ecosystem.</span>
          </div>
          <Assignees eco={eco} onChange={refresh} />
        </Card>
      )}

      {/* Inline PDF Preview Modal */}
      {previewPdf?.url && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/80 p-4 backdrop-blur-sm" onClick={() => setPreviewPdf(null)}>
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-2xl bg-[#2f5f8f] text-white shadow-2xl ring-1 ring-amber-300/30" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="font-semibold text-amber-200">{previewPdf.title}</div>
              <div className="flex items-center gap-2">
                <a href={`${previewPdf.url}?download=1`} className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black">
                  <Download size={13} /> Download PDF
                </a>
                <button onClick={() => setPreviewPdf(null)} className="rounded-lg p-1.5 hover:bg-white/10"><X size={18} /></button>
              </div>
            </div>
            <iframe src={previewPdf.url} title={previewPdf.title} className="flex-1 bg-white" />
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      {previewImg && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4 backdrop-blur-sm" onClick={() => setPreviewImg(null)}>
          <div className="relative max-h-[90vh] max-w-5xl" onClick={e => e.stopPropagation()}>
            <button onClick={() => setPreviewImg(null)} className="absolute -top-10 right-0 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"><X size={18} /></button>
            <img src={previewImg.url} alt={previewImg.title} className="max-h-[84vh] rounded-xl shadow-2xl" />
            <div className="mt-2 text-center text-sm text-amber-200">{previewImg.title}</div>
          </div>
        </div>
      )}

      {/* AI Providers Config Modal */}
      {showProviders && (
        <ProvidersModal
          providers={eco.providers}
          onClose={() => setShowProviders(false)}
          onSaved={() => { setShowProviders(false); void refresh() }}
        />
      )}
    </div>
  )
}

// ───────────────────────── Asset Grid ─────────────────────────
function AssetGrid({
  assets,
  onChange,
  run,
  onPreviewPdf,
  onPreviewImg,
  onShare,
}: {
  assets: EcoAsset[]
  onChange: () => void
  run: (l: string, f: () => Promise<unknown>, m?: string) => Promise<void>
  onPreviewPdf: (a: EcoAsset) => void
  onPreviewImg: (p: { url: string; title: string }) => void
  /** off-plan projects: opens the message with the page on projects.swk.properties instead of a link to the PDF */
  onShare?: () => void
}) {
  const toast = useToast()
  const [edit, setEdit] = useState<EcoAsset | null>(null)
  const [prompt, setPrompt] = useState('')
  const [title, setTitle] = useState('')
  const [extUrl, setExtUrl] = useState('')
  if (!assets.length) return null

  return (
    <>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {assets.map(a => (
          <div key={a.id} className="flex flex-col justify-between rounded-xl border border-black/12 bg-white p-3 text-sm shadow-sm">
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <b className="truncate">{a.title}</b>
                <Pill tone={a.status === 'ready' ? 'oasis' : a.status === 'failed' ? 'dune' : 'champ'}>
                  {busy(a.status) ? `${a.status}${a.progress != null ? ` ${a.progress}%` : ''}` : a.status}
                </Pill>
              </div>
              {a.status === 'ready' && a.url && (
                a.mime?.startsWith('image/') ? (
                  <button onClick={() => onPreviewImg({ url: a.url!, title: a.title })} className="block w-full overflow-hidden rounded-lg">
                    <img src={a.url} alt={a.title} className="h-44 w-full object-cover transition hover:scale-105" />
                  </button>
                ) : a.mime?.startsWith('video/') ? (
                  <video src={a.url} controls className="h-44 w-full rounded-lg bg-black object-cover" />
                ) : a.mime?.startsWith('audio/') ? (
                  <div className="rounded-lg bg-slate-900 p-3">
                    <div className="mb-1.5 flex items-center gap-1.5 text-xs text-amber-200"><Music size={12} /> {a.provider || 'Audio'}</div>
                    <audio src={a.url} controls className="w-full" />
                  </div>
                ) : a.mime === 'application/pdf' ? (
                  <div className="flex items-center justify-between rounded-lg bg-[#2f5f8f] px-3 py-4 text-amber-100">
                    <div className="flex items-center gap-2 text-xs"><FileText size={18} className="text-amber-300" /> Luxury PDF Dossier</div>
                    <button onClick={() => onPreviewPdf(a)} className="inline-flex items-center gap-1 rounded bg-amber-400 px-2.5 py-1 text-xs font-semibold text-black">
                      <Eye size={12} /> Preview
                    </button>
                  </div>
                ) : (
                  <a href={`${a.url}?download=1`} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium underline">
                    <Download size={13} /> Download {a.provider || 'file'}
                  </a>
                )
              )}
              {busy(a.status) && <div className="flex items-center gap-2 py-8 text-xs opacity-70"><Loader2 size={14} className="animate-spin" /> Generating…</div>}
              {a.error && <p className="mt-1 text-xs text-[#9f1239]">{a.error}</p>}
              {a.kind === 'note' && (
                <p className="whitespace-pre-wrap text-xs text-slate-700">
                  {a.prompt}
                  {a.external_url && <>{' '}<a href={a.external_url} target="_blank" rel="noreferrer" className="text-blue-700 underline">{a.external_url}</a></>}
                </p>
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-1 border-t border-black/5 pt-2">
              <button className="rounded border border-black/15 px-2 py-1 text-xs hover:bg-black/5" onClick={() => { setEdit(a); setPrompt(a.prompt); setTitle(a.title); setExtUrl(a.external_url || '') }}>
                <Pencil size={11} className="mr-1 inline" />Edit
              </button>
              {a.status === 'ready' && a.url && (
                <a href={`${a.url}?download=1`} className="rounded border border-black/15 px-2 py-1 text-xs hover:bg-black/5">
                  <Download size={11} className="mr-1 inline" />Save
                </a>
              )}
              {['trailer_clip', 'narration', 'render', 'floor_plan', 'model_3d', 'pdf_pack'].includes(a.kind) && !busy(a.status) && (
                <button className="rounded border border-black/15 px-2 py-1 text-xs hover:bg-black/5" onClick={() => run('regen', () => post(`/api/ecosystem/assets/${a.id}/regenerate`), 'Regenerating…')}>
                  <RotateCcw size={11} className="mr-1 inline" />Regenerate
                </button>
              )}
              {a.kind === 'pdf_pack' && a.status === 'ready' && onShare && (
                <button className="rounded border border-emerald-600/40 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-900" onClick={onShare}>
                  <Share2 size={11} className="mr-1 inline" />Share with client
                </button>
              )}
              {a.kind === 'pdf_pack' && a.status === 'ready' && (a.shared || !onShare) && (
                a.shared ? (
                  <>
                    {!onShare && <button
                      className="rounded border border-emerald-600/40 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-900"
                      onClick={() => { void navigator.clipboard.writeText(`${location.origin}/api/public/ecosystem/${a.share_token}`); toast.ok('Client PDF link copied!') }}
                    >
                      <Copy size={11} className="mr-1 inline" />Copy Share Link
                    </button>}
                    <button className="rounded border border-black/15 px-2 py-1 text-xs hover:bg-black/5" onClick={() => run('unshare', () => del(`/api/ecosystem/assets/${a.id}/share`), 'Share link revoked')}>
                      Revoke
                    </button>
                  </>
                ) : (
                  <button className="rounded border border-amber-500/40 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-950" onClick={() => run('share', () => post(`/api/ecosystem/assets/${a.id}/share`), 'Public PDF share link created!')}>
                    <Share2 size={11} className="mr-1 inline" />Share PDF
                  </button>
                )
              )}
              <button className="ml-auto rounded border border-black/15 px-2 py-1 text-xs text-[#9f1239] hover:bg-rose-50" onClick={() => { if (confirm('Delete this item?')) void run('del', () => del(`/api/ecosystem/assets/${a.id}`)) }}>
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {edit && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setEdit(null)}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between"><b className="text-base">Edit Item</b><button onClick={() => setEdit(null)}><X size={16} /></button></div>
            <label className="text-xs font-medium opacity-70">Title</label>
            <input value={title} onChange={e => setTitle(e.target.value)} className="mb-3 mt-1 w-full rounded-lg border border-black/15 p-2 text-sm" />
            {edit.kind === 'note' && (
              <>
                <label className="text-xs font-medium opacity-70">External Link (optional)</label>
                <input value={extUrl} onChange={e => setExtUrl(e.target.value)} placeholder="https://…" className="mb-3 mt-1 w-full rounded-lg border border-black/15 p-2 text-sm" />
              </>
            )}
            <label className="text-xs font-medium opacity-70">Prompt / Script / Notes</label>
            <textarea value={prompt} onChange={e => setPrompt(e.target.value)} rows={6} className="mt-1 w-full rounded-lg border border-black/15 p-2 text-sm" />
            <p className="mt-1 text-xs opacity-65">For AI items, this prompt/script is used when you click Regenerate.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button className="rounded-lg border border-black/15 px-3 py-1.5 text-sm" onClick={() => setEdit(null)}>Cancel</button>
              <button className="rounded-lg bg-[#2f5f8f] px-4 py-1.5 text-sm font-medium text-white" onClick={() => run('edit', () => patch(`/api/ecosystem/assets/${edit.id}`, { title, prompt, external_url: extUrl || undefined }), 'Saved').then(() => { setEdit(null); onChange() })}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// ───────────────────────── Add Anything (Vault) ─────────────────────────
function AddAsset({ id, onDone }: { id: string; onDone: () => void }) {
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [url, setUrl] = useState('')
  const [uploadKind, setUploadKind] = useState('')
  const file = useRef<HTMLInputElement>(null)

  return (
    <div className="rounded-xl border border-dashed border-black/25 bg-black/[0.015] p-4 text-sm">
      <b className="flex items-center gap-1.5"><Plus size={15} /> Add Anything to This Ecosystem</b>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <input placeholder="Title" value={title} onChange={e => setTitle(e.target.value)} className="rounded-lg border border-black/15 bg-white p-2" />
        <input placeholder="Link (https://…)" value={url} onChange={e => setUrl(e.target.value)} className="rounded-lg border border-black/15 bg-white p-2" />
        <input placeholder="Note / caption / instructions" value={note} onChange={e => setNote(e.target.value)} className="rounded-lg border border-black/15 bg-white p-2" />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          className="rounded-lg bg-[#2f5f8f] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-40"
          disabled={!title.trim()}
          onClick={async () => {
            try {
              await post(`/api/ecosystem/${id}/assets`, { title, note: note || undefined, url: url || undefined })
              setTitle(''); setNote(''); setUrl(''); toast.ok('Added to vault'); onDone()
            } catch (e) { toast.error(errText(e)) }
          }}
        >
          <Link2 size={13} className="mr-1 inline" />Add Note / Link
        </button>
        <select value={uploadKind} onChange={e => setUploadKind(e.target.value)} className="rounded-lg border border-black/15 bg-white px-2.5 py-2 text-xs">
          <option value="">Auto-detect file type</option>
          <option value="render">Photoreal Render</option>
          <option value="floor_plan">Floor Plan</option>
          <option value="model_3d">3D Model (.glb/.gltf/.usdz)</option>
          <option value="soundtrack">Trailer Soundtrack (.mp3/.wav)</option>
          <option value="trailer_clip">Trailer Clip (.mp4/.webm)</option>
          <option value="upload">Brochure / Document / Other</option>
        </select>
        <input
          ref={file}
          type="file"
          hidden
          accept=".jpg,.jpeg,.png,.webp,.gif,.avif,.mp4,.webm,.mov,.m4v,.wav,.mp3,.m4a,.ogg,.aac,.glb,.gltf,.usdz,.pdf,.ppt,.pptx,.docx,.txt,.csv"
          multiple
          onChange={async e => {
            const f = Array.from(e.target.files ?? [])
            if (!f.length) return
            try {
              await upload(f, uploadKind ? { kind: uploadKind } : {}, `/api/ecosystem/${id}/assets`)
              toast.ok(`Uploaded ${f.length} file${f.length > 1 ? 's' : ''}`)
              onDone()
            } catch (er) { toast.error(errText(er)) }
            e.target.value = ''
          }}
        />
        <button className="rounded-lg border border-black/20 bg-white px-3.5 py-2 text-xs font-medium hover:bg-black/5" onClick={() => file.current?.click()}>
          <Upload size={13} className="mr-1 inline" />Upload Files (Images, Video, Audio, 3D, PDF, PPTX, DOCX)
        </button>
      </div>
    </div>
  )
}

// ───────────────────────── Assignees ─────────────────────────
function Assignees({ eco, onChange }: { eco: Eco; onChange: () => void }) {
  const toast = useToast()
  const { data: staff } = useQuery({ queryKey: ['eco-staff'], queryFn: () => get<{ id: number; name: string; email: string }[]>('/api/ecosystem/staff'), enabled: eco.manager })
  const [pick, setPick] = useState('')
  const ids = eco.assignees.map(a => a.id)
  const save = async (next: number[]) => {
    try { await put(`/api/ecosystem/${eco.id}/assignees`, { user_ids: next }); toast.ok('Access updated'); onChange() } catch (e) { toast.error(errText(e)) }
  }
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {eco.assignees.length ? eco.assignees.map(a => (
          <Pill key={a.id} tone="sky">
            {a.name} ({a.email})
            {eco.manager && <button className="ml-1.5 font-bold" onClick={() => void save(ids.filter(i => i !== a.id))}>×</button>}
          </Pill>
        )) : <span className="opacity-70">No extra staff assigned yet. Only Owner (Shabib) & Admin have access.</span>}
      </div>
      {eco.manager && (
        <div className="flex flex-wrap gap-2">
          <select value={pick} onChange={e => setPick(e.target.value)} className="rounded-lg border border-black/15 p-2 text-sm">
            <option value="">Select staff member to assign…</option>
            {staff?.filter(s => !ids.includes(s.id)).map(s => <option key={s.id} value={s.id}>{s.name} — {s.email}</option>)}
          </select>
          <button disabled={!pick} className="rounded-lg bg-[#2f5f8f] px-3.5 py-2 text-sm font-medium text-white disabled:opacity-40" onClick={() => { void save([...ids, Number(pick)]); setPick('') }}>
            <UserPlus size={14} className="mr-1 inline" />Assign Access
          </button>
        </div>
      )}
    </div>
  )
}

// ───────────────────────── AI Providers Modal (Owner/Admin) ─────────────────────────
function ProvidersModal({ providers, onClose, onSaved }: { providers: Eco['providers']; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [geminiKey, setGeminiKey] = useState(providers.gemini ? '********' : '')
  const [openrouterKey, setOpenrouterKey] = useState(providers.openrouter_free ? '********' : '')
  const [groqKey, setGroqKey] = useState(providers.groq_free ? '********' : '')
  const [veoModel, setVeoModel] = useState(providers.veo_model || 'veo-3.0-fast-generate-001')
  const [meshyKey, setMeshyKey] = useState(providers.meshy ? '********' : '')
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      await put('/api/ecosystem/providers', {
        gemini_api_key: geminiKey,
        openrouter_api_key: openrouterKey,
        groq_api_key: groqKey,
        veo_model: veoModel,
        meshy_api_key: meshyKey,
      })
      toast.ok('AI Studio providers saved securely')
      onSaved()
    } catch (e) { toast.error(errText(e)) } finally { setSaving(false) }
  }

  const test = async () => {
    setTesting(true)
    try {
      const r = await post<{ ok: boolean; model?: string; error?: string }>('/api/ecosystem/providers/test', { gemini_api_key: geminiKey })
      if (r.ok) toast.ok(`Connected: ${r.model}`)
      else toast.error(r.error || 'Connection failed')
    } catch (e) { toast.error(errText(e)) } finally { setTesting(false) }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/65 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl bg-[#2f5f8f] p-5 text-white shadow-2xl ring-1 ring-[#35aded]/40" onClick={e => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-[#e7f5fe]"><KeyRound size={16} /> AI Studio Providers &amp; Free Models</div>
          <button onClick={onClose} className="rounded p-1 hover:bg-white/10"><X size={16} /></button>
        </div>
        <div className="mb-3 rounded-xl border border-emerald-400/30 bg-emerald-950/40 p-2.5 text-xs text-emerald-200">
          <b>Built-in Free Models Always Active (AED 0):</b> SWK Corporate Poster Studio, Pollinations Flux Image AI, Free Luxury Storyboard Director &amp; 3D PBR Massing need zero API keys.
        </div>
        <div className="space-y-3 text-sm">
          <div>
            <label className="text-xs text-slate-300">OpenRouter Free Tier Key (Optional — Gemini Flash Free / Llama 3.3 Free)</label>
            <input type="password" value={openrouterKey} onChange={e => setOpenrouterKey(e.target.value)} placeholder="sk-or-v1-…" className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 p-2 text-white" />
          </div>
          <div>
            <label className="text-xs text-slate-300">Groq Free Tier Key (Optional — Ultra-Fast Llama 3.3 70B)</label>
            <input type="password" value={groqKey} onChange={e => setGroqKey(e.target.value)} placeholder="gsk_…" className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 p-2 text-white" />
          </div>
          <div>
            <label className="text-xs text-slate-300">Google Gemini API Key (Optional — Veo Video, Gemini TTS Narration &amp; Imagen)</label>
            <input type="password" value={geminiKey} onChange={e => setGeminiKey(e.target.value)} placeholder="AIza… or AQ.…" className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 p-2 text-white" />
          </div>
          <div>
            <label className="text-xs text-slate-300">Veo Video Model</label>
            <select value={veoModel} onChange={e => setVeoModel(e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 p-2 text-white">
              <option value="veo-3.0-fast-generate-001">veo-3.0-fast-generate-001 (Fast Cinema)</option>
              <option value="veo-3.0-generate-001">veo-3.0-generate-001 (Flagship Cinema)</option>
              <option value="veo-2.0-generate-001">veo-2.0-generate-001 (Veo 2)</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-300">Meshy AI API Key (Optional — AI Photoreal Image-to-3D GLB)</label>
            <input type="password" value={meshyKey} onChange={e => setMeshyKey(e.target.value)} placeholder="msy_…" className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 p-2 text-white" />
            <p className="mt-1 text-[11px] text-slate-400">Instant SWK Architectural PBR 3D (.glb) works built-in with zero key.</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-between gap-2">
          <button disabled={testing} onClick={() => void test()} className="rounded-lg border border-white/20 px-3 py-1.5 text-xs hover:bg-white/10">
            {testing ? 'Testing…' : 'Test Gemini Connection'}
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg border border-white/20 px-3 py-1.5 text-xs hover:bg-white/10">Cancel</button>
            <button disabled={saving} onClick={() => void save()} className="rounded-lg bg-[#3f70a0] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#149de6]">
              {saving ? 'Saving…' : 'Save Encrypted Keys'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export const EcosystemRedirect = () => <Navigate to="/ecosystem" replace />
