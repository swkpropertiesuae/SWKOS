import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Loader2,
  Plus,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from 'lucide-react'
import { downloadAuthFile, get, patch, post, upload } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { AuthImg, AuthVideo } from '../../components/AuthMedia'

type PlatformKey = 'facebook' | 'instagram' | 'x' | 'reddit' | 'youtube' | 'whatsapp' | 'linkedin' | 'tiktok'

interface PlatformMeta {
  key: PlatformKey
  label: string
  shortLabel: string
  color: string
}

interface MediaFile {
  id: string
  name: string
  mime: string
  size: number
  url: string
}

interface PlatformStatusEntry {
  status: 'pending' | 'scheduled' | 'posted'
  postUrl: string
  updatedBy: string
  updatedAt: string
}

interface SocialSubmission {
  id: number
  refNo: string
  userId: number
  authorName: string
  title: string
  contentType: string
  caption: string
  briefNotes: string
  targetPlatforms: PlatformKey[]
  rawFiles: MediaFile[]
  status: string
  editorUserId: number | null
  editorName: string
  editedFiles: MediaFile[]
  editedCaption: string
  editedHashtags: string
  editorNotes: string
  seoTitle: string
  seoDescription: string
  editedAt: string | null
  createdAt: string
  updatedAt: string
}

interface PostTarget { userId: number; name: string; posted: Partial<Record<PlatformKey, { url: string; at: string }>>; postedAt: string | null }

interface SocialDailyUpdate {
  id: number
  updateDate: string
  submissionId: number | null
  createdBy: number
  authorName: string
  title: string
  caption: string
  hashtags: string
  shareLink: string
  seoTitle: string
  seoDescription: string
  sentTo: number
  mine: PostTarget | null
  targets: PostTarget[]
  files: MediaFile[]
  platforms: Record<PlatformKey, PlatformStatusEntry>
  postedCount: number
  totalPlatforms: number
  createdAt: string
  updatedAt: string
}

interface PlatformDailySummary {
  platform: PlatformKey
  label: string
  shortLabel: string
  color: string
  postedToday: number
  scheduledToday: number
  totalToday: number
  lastUpdatedAt: string | null
  lastUpdatedBy: string | null
  postUrl: string | null
}

interface SocialOverview {
  todayDubai: string
  date: string
  isEditor: boolean
  staff: { id: number; name: string }[]
  platforms: PlatformMeta[]
  contentTypes: string[]
  dailyPlatformSummary: PlatformDailySummary[]
  submissions: SocialSubmission[]
  dailyUpdates: SocialDailyUpdate[]
  counts: {
    pendingEdit: number
    inEditing: number
    editedReturned: number
    todayUpdatesCount: number
    platformsPostedToday: number
    toPost: number
    totalPlatforms: number
  }
}

function fmtSize(bytes: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function isImage(f: MediaFile) {
  return (f.mime || '').startsWith('image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(f.name)
}

function isVideo(f: MediaFile) {
  return (f.mime || '').startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(f.name)
}

function shareHref(platform: PlatformKey, title: string, caption: string, hashtags: string, shareLink: string): string | null {
  const fullText = [title, caption, hashtags, shareLink].map(s => s.trim()).filter(Boolean).join('\n\n')
  const targetUrl = shareLink.trim() || 'https://www.swkpropertiesuae.com'
  switch (platform) {
    case 'whatsapp':
      return `https://wa.me/?text=${encodeURIComponent(fullText)}`
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(targetUrl)}&quote=${encodeURIComponent(fullText)}`
    case 'x':
      return `https://twitter.com/intent/tweet?text=${encodeURIComponent(fullText.slice(0, 270))}`
    case 'reddit':
      return `https://www.reddit.com/submit?url=${encodeURIComponent(targetUrl)}&title=${encodeURIComponent(title)}`
    case 'linkedin':
      return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(targetUrl)}`
    case 'youtube':
      return 'https://studio.youtube.com/'
    default:
      return null
  }
}

function MediaGallery({ files }: { files: MediaFile[] }) {
  const toast = useToast()
  if (!files.length) return null
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      {files.map(f => (
        <div key={f.id} className="overflow-hidden rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]">
          {isImage(f) ? (
            <AuthImg src={f.url} alt={f.name} className="max-h-64 w-full object-cover" />
          ) : isVideo(f) ? (
            <AuthVideo src={f.url} controls playsInline className="max-h-64 w-full bg-black object-contain" />
          ) : (
            <div className="flex items-center gap-3 p-3.5">
              <FileText size={22} className="text-[#096ca3] shrink-0" />
              <span className="truncate text-sm font-medium">{f.name}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-2 text-xs">
            <span className="truncate font-medium text-[var(--bw-ink)]" title={f.name}>
              {f.name} {f.size ? `· ${fmtSize(f.size)}` : ''}
            </span>
            <button
              type="button"
              onClick={() => void downloadAuthFile(`${f.url}?download=1`, f.name).catch(e => toast.error(e.message))}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-1 font-semibold text-[var(--bw-ink)] hover:opacity-80 cursor-pointer shrink-0"
            >
              <Download size={12} /> Original
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

function SeoText({ title, description }: { title: string; description: string }) {
  if (!title && !description) return null
  return (
    <div className="rounded-xl bg-[var(--bw-soft)] px-3.5 py-2.5 text-sm">
      <div className="text-xs font-semibold text-[var(--bw-muted)]">SEO text</div>
      {title && <b className="block">{title}</b>}
      {description && <span>{description}</span>}
    </div>
  )
}

/** The title typed, else the first line of the text, else the file name: a post is never refused for a missing title. */
function postTitle(title: string, files: MediaFile[], text: string): string {
  const own = title.trim()
  if (own.length > 1) return own
  const line = text.trim().split('\n')[0]!.slice(0, 80)
  return line.length > 1 ? line : (files[0]?.name.replace(/\.\w+$/, '') ?? '').padEnd(2, '.') || 'New post'
}

export default function SocialMediaPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['social-media-overview'],
    queryFn: () => get<SocialOverview>('/api/social-media/overview'),
    refetchInterval: 20_000,
  })

  const [tab, setTab] = useState<'daily' | 'studio'>('daily')
  const [showNewUpd, setShowNewUpd] = useState(false)
  const [showNewSub, setShowNewSub] = useState(false)

  // Daily update form
  const [updTitle, setUpdTitle] = useState('')
  const [updCaption, setUpdCaption] = useState('')
  const [updHashtags, setUpdHashtags] = useState('#SWKProperties #DubaiRealEstate #UAEProperties')
  const [updLink, setUpdLink] = useState('https://www.swkpropertiesuae.com')
  const [updFiles, setUpdFiles] = useState<MediaFile[]>([])
  const [updPosted, setUpdPosted] = useState<PlatformKey[]>([])
  const [updSeoTitle, setUpdSeoTitle] = useState('')
  const [updSeoDesc, setUpdSeoDesc] = useState('')
  const [updStaff, setUpdStaff] = useState<number[]>([])
  const [updUploading, setUpdUploading] = useState(false)
  const updFileRef = useRef<HTMLInputElement>(null)

  // Raw submission form
  const [subTitle, setSubTitle] = useState('')
  const [subType, setSubType] = useState('Video / Reel')
  const [subCaption, setSubCaption] = useState('')
  const [subBrief, setSubBrief] = useState('')
  const [subPlatforms, setSubPlatforms] = useState<PlatformKey[]>(['facebook', 'instagram', 'x', 'reddit', 'youtube', 'whatsapp'])
  const [subFiles, setSubFiles] = useState<MediaFile[]>([])
  const [subUploading, setSubUploading] = useState(false)
  const subFileRef = useRef<HTMLInputElement>(null)

  // Admin / IT editor panel
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editStatus, setEditStatus] = useState<'In Editing' | 'Edited & Returned' | 'Revision Requested'>('Edited & Returned')
  const [editCaption, setEditCaption] = useState('')
  const [editHashtags, setEditHashtags] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [editSeoTitle, setEditSeoTitle] = useState('')
  const [editSeoDesc, setEditSeoDesc] = useState('')
  const [editFiles, setEditFiles] = useState<MediaFile[]>([])
  const [editPublish, setEditPublish] = useState(false)
  const [editUploading, setEditUploading] = useState(false)
  const editFileRef = useRef<HTMLInputElement>(null)

  const refresh = () => void qc.invalidateQueries({ queryKey: ['social-media-overview'] })

  const handleUpload = async (
    fileList: FileList | null,
    setUploading: (b: boolean) => void,
    append: (files: MediaFile[]) => void,
  ) => {
    if (!fileList?.length) return
    setUploading(true)
    try {
      // One at a time, so the files that arrived stay in the form when a later one fails.
      const picked = Array.from(fileList)
      for (const f of picked) append(((await upload([f], {}, '/api/social-media/upload')) as { files?: MediaFile[] }).files ?? [])
      toast.ok(`Uploaded ${picked.length} file(s)`)
    } catch (e: any) {
      toast.error(e.message || 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  const submitRaw = async () => {
    if (!subFiles.length && !subCaption.trim() && !subBrief.trim()) return toast.error('Add a video, a photo or your text')
    try {
      await post('/api/social-media/submissions', {
        title: postTitle(subTitle, subFiles, subCaption || subBrief),
        contentType: subType,
        caption: subCaption.trim(),
        briefNotes: subBrief.trim(),
        targetPlatforms: subPlatforms,
        rawFiles: subFiles,
      })
      toast.ok('Sent to Admin / IT for editing')
      setSubTitle('')
      setSubCaption('')
      setSubBrief('')
      setSubFiles([])
      setShowNewSub(false)
      refresh()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const openEditor = (s: SocialSubmission) => {
    if (editingId === s.id) {
      setEditingId(null)
      return
    }
    setEditingId(s.id)
    setEditStatus('Edited & Returned')
    setEditCaption(s.editedCaption || s.caption)
    setEditHashtags(s.editedHashtags || '#SWKProperties #DubaiRealEstate')
    setEditNotes(s.editorNotes)
    setEditFiles(s.editedFiles)
    setEditSeoTitle(s.seoTitle)
    setEditSeoDesc(s.seoDescription)
    setEditPublish(false)
  }

  const submitEdit = async (id: number) => {
    try {
      await patch(`/api/social-media/submissions/${id}/edit`, {
        status: editStatus,
        editedFiles: editFiles,
        editedCaption: editCaption.trim(),
        editedHashtags: editHashtags.trim(),
        editorNotes: editNotes.trim(),
        seoTitle: editSeoTitle.trim(),
        seoDescription: editSeoDesc.trim(),
        publishToDailyFeed: editPublish && editStatus === 'Edited & Returned',
      })
      toast.ok('Edited content returned to staff')
      setEditingId(null)
      refresh()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const createUpdate = async () => {
    if (updTitle.trim().length < 2 && !updFiles.length && !updCaption.trim()) return toast.error('Add a photo or video, a caption or a headline')
    try {
      await post('/api/social-media/daily-updates', {
        title: postTitle(updTitle, updFiles, updCaption),
        caption: updCaption.trim(),
        hashtags: updHashtags.trim(),
        shareLink: updLink.trim(),
        files: updFiles,
        postedPlatforms: updPosted,
        seoTitle: updSeoTitle.trim(),
        seoDescription: updSeoDesc.trim(),
        assignTo: updStaff,
      })
      toast.ok(updStaff.length ? `Sent to ${updStaff.length} staff` : 'Sent to all staff')
      setUpdTitle('')
      setUpdCaption('')
      setUpdFiles([])
      setUpdPosted([])
      setUpdSeoTitle('')
      setUpdSeoDesc('')
      setUpdStaff([])
      setShowNewUpd(false)
      refresh()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const cyclePlatform = async (upd: SocialDailyUpdate, p: PlatformKey) => {
    const cur = upd.platforms[p]?.status ?? 'pending'
    const next = cur === 'pending' ? 'posted' : cur === 'posted' ? 'scheduled' : 'pending'
    try {
      await patch(`/api/social-media/daily-updates/${upd.id}/platform`, { platform: p, status: next })
      refresh()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const tickMine = async (upd: SocialDailyUpdate, p: PlatformKey) => {
    const done = Boolean(upd.mine?.posted[p])
    const postUrl = done ? '' : window.prompt('Link to your post (you can leave this empty)', '')
    if (postUrl === null) return
    try {
      await patch(`/api/social-media/daily-updates/${upd.id}/my-post`, { platform: p, posted: !done, postUrl: postUrl.trim() })
      refresh()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const platforms = data?.platforms ?? []

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 pb-10">
      {/* HERO HEADER & LIVE DAILY PLATFORM STATUS */}
      <section className="rounded-2xl bg-[#2f5f8f] p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#c9e9fb]">
              SWK Social Media Studio · {data?.todayDubai || ''}
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              {data ? `${data.counts.platformsPostedToday}/${data.counts.totalPlatforms} Social Platforms Updated Today` : 'Social Media Studio'}
            </h1>
            <p className="mt-1 text-sm text-white/75">
              {data?.isEditor ? 'Send finished posts for staff to share on their own accounts, and return their raw videos edited with SEO text and captions.' : 'Share the posts sent to you on your own accounts, or send your raw videos and photos to be edited.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {data?.isEditor && <button
              type="button"
              onClick={() => { setTab('daily'); setShowNewUpd(v => !v) }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#35aded] px-4 py-2.5 text-sm font-bold text-[#122534] hover:opacity-90 cursor-pointer border-0"
            >
              <Plus size={16} /> Send a post to staff
            </button>}
            <button
              type="button"
              onClick={() => { setTab('studio'); setShowNewSub(v => !v) }}
              className="inline-flex items-center gap-2 rounded-xl bg-white/12 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20 cursor-pointer border border-white/15"
            >
              <Video size={16} /> Send raw video or photos
            </button>
          </div>
        </div>

        {data?.dailyPlatformSummary ? (
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {data.dailyPlatformSummary.map(ps => {
              const done = ps.postedToday > 0
              const sched = !done && ps.scheduledToday > 0
              return (
                <div
                  key={ps.platform}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    done ? 'border-emerald-400/60 bg-emerald-500/15' : sched ? 'border-amber-400/50 bg-amber-500/10' : 'border-white/12 bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-2 font-semibold truncate">
                    <span className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: ps.color }} />
                    {ps.label}
                  </span>
                  {done ? <CheckCircle2 size={15} className="text-emerald-400 shrink-0" /> : sched ? <Clock size={14} className="text-amber-300 shrink-0" /> : <span className="text-[10px] text-white/50">Pending</span>}
                </div>
              )
            })}
          </div>
        ) : null}
      </section>

      {/* TABS */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('daily')}
          className={`rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer border ${
            tab === 'daily' ? 'bg-[#2f5f8f] text-white border-[#2f5f8f]' : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)]'
          }`}
        >
          <Share2 size={14} className="inline mr-1.5 -mt-0.5" /> {data?.isEditor ? 'Posts to staff' : 'Posts for me'} ({data?.isEditor ? data.dailyUpdates.length : data?.counts.toPost ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('studio')}
          className={`rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer border ${
            tab === 'studio' ? 'bg-[#2f5f8f] text-white border-[#2f5f8f]' : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)]'
          }`}
        >
          <Film size={14} className="inline mr-1.5 -mt-0.5" /> {data?.isEditor ? 'Content to edit' : 'My content'} ({data?.submissions.length ?? 0})
        </button>
        {data?.isEditor ? (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
            <Sparkles size={13} /> Admin / IT Editor Access Enabled
          </span>
        ) : null}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="animate-spin text-[#096ca3]" />
        </div>
      ) : tab === 'daily' ? (
        <div className="space-y-4">
          {showNewUpd && (
            <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-5 space-y-4">
              <h2 className="text-lg font-bold">Send a post to staff</h2>
              <div className="grid gap-3 md:grid-cols-2">
                <input value={updTitle} onChange={e => setUpdTitle(e.target.value)} placeholder="Headline / Topic" className="input" />
                <input value={updLink} onChange={e => setUpdLink(e.target.value)} placeholder="Share URL (optional)" className="input" />
              </div>
              <textarea value={updCaption} onChange={e => setUpdCaption(e.target.value)} rows={3} placeholder="Daily update caption…" className="input w-full" />
              <input value={updHashtags} onChange={e => setUpdHashtags(e.target.value)} placeholder="Hashtags" className="input w-full" />
              <div className="grid gap-3 md:grid-cols-2">
                <input value={updSeoTitle} onChange={e => setUpdSeoTitle(e.target.value)} placeholder="SEO title (for YouTube and search)" className="input" />
                <input value={updSeoDesc} onChange={e => setUpdSeoDesc(e.target.value)} placeholder="SEO description" className="input" />
              </div>
              <div>
                <div className="mb-1.5 text-xs font-semibold text-[var(--bw-muted)]">Who should post it:</div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" aria-pressed={!updStaff.length} className={`btn sm ${updStaff.length ? 'outline' : 'primary'}`} onClick={() => setUpdStaff([])}>All staff</button>
                  {data?.staff.map(p => (
                    <button key={p.id} type="button" aria-pressed={updStaff.includes(p.id)} className={`btn sm ${updStaff.includes(p.id) ? 'primary' : 'outline'}`} onClick={() => setUpdStaff(l => (l.includes(p.id) ? l.filter(x => x !== p.id) : [...l, p.id]))}>{p.name}</button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input ref={updFileRef} type="file" multiple className="hidden" onChange={e => void handleUpload(e.target.files, setUpdUploading, f => setUpdFiles(p => [...p, ...f]))} />
                <button type="button" onClick={() => updFileRef.current?.click()} className="btn outline text-xs">
                  <Upload size={14} /> {updUploading ? 'Uploading…' : 'Upload Video / Photo / Creative'}
                </button>
                {updFiles.map(f => (
                  <span key={f.id} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bw-soft)] px-3 py-1 text-xs font-medium">
                    {f.name}
                    <button type="button" onClick={() => setUpdFiles(p => p.filter(x => x.id !== f.id))} className="border-0 bg-transparent text-red-600 cursor-pointer">
                      <Trash2 size={12} />
                    </button>
                  </span>
                ))}
              </div>
              <div>
                <div className="mb-1.5 text-xs font-semibold text-[var(--bw-muted)]">Already on the company accounts:</div>
                <div className="flex flex-wrap gap-1.5">
                  {platforms.map(pm => {
                    const sel = updPosted.includes(pm.key)
                    return (
                      <button
                        key={pm.key}
                        type="button"
                        onClick={() => setUpdPosted(p => (sel ? p.filter(x => x !== pm.key) : [...p, pm.key]))}
                        className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer border ${sel ? 'text-white border-transparent' : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line)]'}`}
                        style={sel ? { backgroundColor: pm.color } : undefined}
                      >
                        {pm.label}
                      </button>
                    )
                  })}
                </div>
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={updUploading} onClick={() => void createUpdate()} className="btn primary">
                  <Send size={14} /> Send to {updStaff.length ? `${updStaff.length} staff` : 'all staff'}
                </button>
                <button type="button" onClick={() => setShowNewUpd(false)} className="btn outline">Cancel</button>
              </div>
            </div>
          )}

          {(data?.dailyUpdates ?? []).map(upd => (
            <article key={upd.id} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#096ca3]">{upd.updateDate} · {upd.authorName}</div>
                  <h3 className="text-lg font-bold">{upd.title}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                    {data?.isEditor && upd.sentTo ? `${upd.targets.filter(t => t.postedAt).length} of ${upd.sentTo} staff posted` : upd.mine?.postedAt ? 'You posted this' : 'To post'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText([upd.seoTitle || upd.title, upd.caption, upd.hashtags, upd.shareLink].filter(Boolean).join('\n\n'))
                      toast.ok('Caption & hashtags copied')
                    }}
                    className="btn outline text-xs"
                  >
                    <Copy size={13} /> Copy
                  </button>
                </div>
              </div>

              <MediaGallery files={upd.files} />

              {upd.caption && <p className="whitespace-pre-wrap text-sm">{upd.caption}</p>}
              {upd.hashtags && <div className="text-xs font-semibold text-[#096ca3]">{upd.hashtags}</div>}
              <SeoText title={upd.seoTitle} description={upd.seoDescription} />
              {data?.isEditor && upd.targets.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {upd.targets.map(t => (
                    <span key={t.userId} className={`inline-flex flex-wrap items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${t.postedAt ? 'bg-emerald-100 text-emerald-900' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'}`}>
                      {t.name}: {t.postedAt ? platforms.filter(p => t.posted[p.key]).map(p => { const url = t.posted[p.key]!.url; return url ? <a key={p.key} href={url} target="_blank" rel="noopener noreferrer" className="underline">{p.label}</a> : <span key={p.key}>{p.label}</span> }) : 'not yet'}
                    </span>
                  ))}
                </div>
              )}
              <div className="text-xs font-semibold text-[var(--bw-muted)]">{upd.mine ? 'My accounts: share, then tick' : 'Company accounts'}</div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {platforms.map(pm => {
                  const st = upd.mine ? (upd.mine.posted[pm.key] ? 'posted' : 'pending') : upd.platforms[pm.key]?.status ?? 'pending'
                  const href = shareHref(pm.key, upd.title, upd.caption, upd.hashtags, upd.shareLink)
                  return (
                    <div key={pm.key} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-2">
                      <a
                        href={href || '#'}
                        target={href ? '_blank' : undefined}
                        rel="noopener noreferrer"
                        onClick={e => {
                          void navigator.clipboard?.writeText([upd.seoTitle || upd.title, upd.caption, upd.hashtags, upd.shareLink].filter(Boolean).join('\n\n'))
                          if (!href) {
                            e.preventDefault()
                            toast.ok(`Caption copied for ${pm.label} — download the original file above to post`)
                          }
                        }}
                        className="flex items-center gap-2 text-xs font-bold text-[var(--bw-ink)] no-underline hover:underline truncate"
                      >
                        <span className="inline-flex h-6 min-w-7 items-center justify-center rounded-md px-1.5 text-[10px] font-extrabold text-white" style={{ backgroundColor: pm.color }}>
                          {pm.shortLabel}
                        </span>
                        <span className="truncate">{pm.label}</span>
                        {href && <ExternalLink size={11} className="opacity-50 shrink-0" />}
                      </a>
                      <button
                        type="button"
                        disabled={!upd.mine && !data?.isEditor}
                        onClick={() => void (upd.mine ? tickMine(upd, pm.key) : cyclePlatform(upd, pm.key))}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold cursor-pointer border ${
                          st === 'posted'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : st === 'scheduled'
                              ? 'bg-amber-100 text-amber-800 border-amber-300'
                              : 'bg-[var(--bw-card)] text-[var(--bw-muted)] border-[var(--bw-line)]'
                        }`}
                      >
                        {st === 'posted' ? 'Posted ✓' : st === 'scheduled' ? 'Scheduled' : 'Pending'}
                      </button>
                    </div>
                  )
                })}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {showNewSub && (
            <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-5 space-y-4">
              <h2 className="text-lg font-bold">Upload Raw Video / Content for Admin &amp; IT Editing</h2>
              <div className="grid gap-3 md:grid-cols-2">
                <input value={subTitle} onChange={e => setSubTitle(e.target.value)} placeholder="Content title" className="input" />
                <select value={subType} onChange={e => setSubType(e.target.value)} className="input">
                  {(data?.contentTypes ?? []).map(ct => <option key={ct} value={ct}>{ct}</option>)}
                </select>
              </div>
              <textarea value={subCaption} onChange={e => setSubCaption(e.target.value)} rows={2} placeholder="Draft caption / key points" className="input w-full" />
              <textarea value={subBrief} onChange={e => setSubBrief(e.target.value)} rows={2} placeholder="Editing instructions for Admin / IT (subtitles, logo, music, cuts…)" className="input w-full" />
              <div className="flex flex-wrap gap-1.5">
                {platforms.map(pm => {
                  const sel = subPlatforms.includes(pm.key)
                  return (
                    <button
                      key={pm.key}
                      type="button"
                      onClick={() => setSubPlatforms(p => (sel ? p.filter(x => x !== pm.key) : [...p, pm.key]))}
                      className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer border ${sel ? 'text-white border-transparent' : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line)]'}`}
                      style={sel ? { backgroundColor: pm.color } : undefined}
                    >
                      {pm.label}
                    </button>
                  )
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input ref={subFileRef} type="file" multiple className="hidden" onChange={e => void handleUpload(e.target.files, setSubUploading, f => setSubFiles(p => [...p, ...f]))} />
                <button type="button" onClick={() => subFileRef.current?.click()} className="btn outline text-xs">
                  <Upload size={14} /> {subUploading ? 'Uploading…' : 'Upload Raw Videos / Photos / Files'}
                </button>
                {subFiles.map(f => (
                  <span key={f.id} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bw-soft)] px-3 py-1 text-xs font-medium">
                    {f.name}
                    <button type="button" onClick={() => setSubFiles(p => p.filter(x => x.id !== f.id))} className="border-0 bg-transparent text-red-600 cursor-pointer">
                      <Trash2 size={12} />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={subUploading} onClick={() => void submitRaw()} className="btn primary">
                  <Send size={14} /> Send for Editing
                </button>
                <button type="button" onClick={() => setShowNewSub(false)} className="btn outline">Cancel</button>
              </div>
            </div>
          )}

          {(data?.submissions ?? []).map(s => (
            <article key={s.id} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[var(--bw-muted)]">{s.refNo} · {s.contentType} · Uploaded by {s.authorName}</div>
                  <h3 className="text-lg font-bold">{s.title}</h3>
                </div>
                <span className="rounded-full bg-[#ecf6fc] px-3 py-1 text-xs font-bold text-[#096ca3]">{s.status}</span>
              </div>

              <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--bw-muted)]">Raw Content Uploaded by Staff</div>
                <MediaGallery files={s.rawFiles} />
                {s.caption && <p className="text-sm"><b>Caption:</b> {s.caption}</p>}
                {s.briefNotes && <p className="text-xs text-[var(--bw-muted)]"><b>Edit brief:</b> {s.briefNotes}</p>}
              </div>

              {(s.editedFiles.length > 0 || s.editedCaption || s.editorNotes) && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/20 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                    Edited Content Returned by {s.editorName || 'Admin / IT'}
                  </div>
                  <MediaGallery files={s.editedFiles} />
                  {s.editedCaption && <p className="whitespace-pre-wrap text-sm">{s.editedCaption}</p>}
                  {s.editedHashtags && <div className="text-xs font-semibold text-[#096ca3]">{s.editedHashtags}</div>}
                  {s.editorNotes && <p className="text-xs text-[var(--bw-muted)]"><b>Editor note:</b> {s.editorNotes}</p>}
                </div>
              )}

              {data?.isEditor && (
                <div className="space-y-3">
                  <button type="button" onClick={() => openEditor(s)} className="btn primary text-xs">
                    <Sparkles size={14} /> {editingId === s.id ? 'Close Editor Panel' : 'Admin / IT: Upload & Send Back Edited Content'}
                  </button>

                  {editingId === s.id && (
                    <div className="rounded-xl border border-[#35658f] bg-[var(--bw-soft)] p-4 space-y-3">
                      <div className="grid gap-3 md:grid-cols-2">
                        <select value={editStatus} onChange={e => setEditStatus(e.target.value as any)} className="input">
                          <option value="In Editing">In Editing</option>
                          <option value="Edited & Returned">Edited &amp; Returned</option>
                          <option value="Revision Requested">Revision Requested</option>
                        </select>
                        <input value={editHashtags} onChange={e => setEditHashtags(e.target.value)} placeholder="Final hashtags" className="input" />
                      </div>
                      <textarea value={editCaption} onChange={e => setEditCaption(e.target.value)} rows={3} placeholder="Final polished caption" className="input w-full" />
                      <textarea value={editNotes} onChange={e => setEditNotes(e.target.value)} rows={2} placeholder="Editor notes for staff" className="input w-full" />
                      <div className="flex flex-wrap items-center gap-2">
                        <input ref={editFileRef} type="file" multiple className="hidden" onChange={e => void handleUpload(e.target.files, setEditUploading, f => setEditFiles(p => [...p, ...f]))} />
                        <button type="button" onClick={() => editFileRef.current?.click()} className="btn outline text-xs">
                          <Upload size={14} /> {editUploading ? 'Uploading edited files…' : 'Upload Edited Video / Graphics'}
                        </button>
                        {editFiles.map(f => (
                          <span key={f.id} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-medium">
                            {f.name}
                            <button type="button" onClick={() => setEditFiles(p => p.filter(x => x.id !== f.id))} className="border-0 bg-transparent text-red-600 cursor-pointer">
                              <Trash2 size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                      {editStatus === 'Edited & Returned' && (
                        <label className="flex items-center gap-2 text-xs font-semibold">
                          <input type="checkbox" checked={editPublish} onChange={e => setEditPublish(e.target.checked)} />
                          Also send this post to all other staff
                        </label>
                      )}
                      <button type="button" disabled={editUploading} onClick={() => void submitEdit(s.id)} className="btn primary">
                        <Send size={14} /> Send Edited Content Back
                      </button>
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
