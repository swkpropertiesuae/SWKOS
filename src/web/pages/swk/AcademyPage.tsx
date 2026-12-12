import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Circle, Download, GraduationCap, Printer, Search, Users } from 'lucide-react'
import { downloadAuthFile, get, post } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { Empty, ErrorBox, Kpi, Loading, PageHeader, Tabs } from '../../ui/kit'

interface CourseCard { id: string; title: string; track: string; level: string; tagline: string; color: string; lessons: number; minutes: number; completed: number; percent: number }
interface Overview {
  brand: { name: string; motto?: string }
  courses: CourseCard[]
  tracks: string[]
  me: { lessons_done: number; lessons_total: number; percent: number; average_score: number | null; courses_completed: number }
  encyclopedia_terms: number
  pass_mark: number
}
interface Course extends CourseCard { description: string; lessons_list: { id: string; title: string; minutes: number; summary: string; done: boolean; score: number | null }[] }
interface Section { heading: string; paragraphs: string[]; points?: string[] }
interface LessonResp {
  course: { id: string; title: string; color: string }
  lesson: { id: string; title: string; minutes: number; summary: string; sections: Section[]; keyTakeaways: string[]; practice?: { title: string; lines: string[] }; quiz: { q: string; options: string[] }[] }
  position: number
  of: number
  prev_id: string | null
  next_id: string | null
  done: boolean
  score: number | null
  pass_mark: number
}
interface Term { term: string; area: string; definition: string; arabic?: string }

function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<unknown>(null)
  const reload = useCallback(async () => {
    if (!path) return
    try { setData(await get<T>(path)); setError(null) } catch (e) { setError(e) }
  }, [path])
  useEffect(() => { setData(null); void reload() }, [reload])
  return { data, error, reload }
}

function Sections({ sections }: { sections: Section[] }) {
  return (
    <>
      {sections.map(s => (
        <section key={s.heading} className="mb-8">
          <h2 className="font-display text-xl font-bold mb-3">{s.heading}</h2>
          {s.paragraphs.map((p, i) => <p key={i} className="leading-7 text-[15px] mb-3">{p}</p>)}
          {s.points && <ul className="list-disc pl-6 grid gap-1.5 leading-7 text-[15px]">{s.points.map((p, i) => <li key={i}>{p}</li>)}</ul>}
        </section>
      ))}
    </>
  )
}

function Overview() {
  const nav = useNavigate()
  const toast = useToast()
  const [tab, setTab] = useState('courses')
  const [track, setTrack] = useState('')
  const [q, setQ] = useState('')
  const ov = useLoad<Overview>('/api/academy')
  const terms = useLoad<{ rows: Term[] }>(tab === 'encyclopedia' ? '/api/academy/encyclopedia' : null)
  const team = useLoad<{ lessons_total: number; rows: { user_id: number; name: string; lessons_done: number; percent: number; average_score: number | null; last_activity: string | null }[] }>(tab === 'team' ? '/api/academy/team' : null)
  const [canTeam, setCanTeam] = useState(false)
  useEffect(() => { get('/api/academy/team').then(() => setCanTeam(true)).catch(() => setCanTeam(false)) }, [])

  if (ov.error) return <ErrorBox error={ov.error} onRetry={() => void ov.reload()} />
  if (!ov.data) return <Loading />
  const d = ov.data
  const s = q.trim().toLowerCase()

  return (
    <div className="max-w-[1100px] mx-auto px-1 sm:px-2 pb-16">
      <PageHeader
        icon={<GraduationCap size={20} />}
        title={d.brand.name}
        subtitle={d.brand.motto ?? 'Sales, language, compliance, finance and the Dubai market, taught the SWK way.'}
        actions={<Link to="/academy/handbook" className="btn outline no-underline"><BookOpen size={15} /> Handbook</Link>}
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <Kpi label="Your progress" value={`${d.me.percent}%`} tone="green" />
        <Kpi label="Lessons done" value={`${d.me.lessons_done} / ${d.me.lessons_total}`} />
        <Kpi label="Average quiz score" value={d.me.average_score == null ? '—' : `${d.me.average_score}%`} />
        <Kpi label="Courses completed" value={d.me.courses_completed} />
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'courses', label: 'Courses', count: d.courses.length },
          { key: 'encyclopedia', label: 'Encyclopedia', count: d.encyclopedia_terms },
          ...(canTeam ? [{ key: 'team', label: 'Team progress' }] : []),
        ]}
      />
      <div className="mt-6">
        {tab === 'courses' && (
          <>
            <div className="flex flex-wrap gap-2 mb-5">
              {['', ...d.tracks].map(t => (
                <button key={t || 'all'} className={`btn sm ${track === t ? '' : 'outline'}`} onClick={() => setTrack(t)}>{t || 'All tracks'}</button>
              ))}
            </div>
            <div className="grid md:grid-cols-2 gap-5">
              {d.courses.filter(c => !track || c.track === track).map(c => (
                <div key={c.id} className="card p-5 flex flex-col gap-3" style={{ borderTop: `4px solid ${c.color}` }}>
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted">{c.track} · {c.level}</div>
                  <Link to={`/academy/course/${c.id}`} className="font-display text-lg font-bold text-ink no-underline hover:underline">{c.title}</Link>
                  <p className="text-sm text-muted m-0 leading-6 flex-1">{c.tagline}</p>
                  <div className="h-1.5 rounded-full bg-[#eef3f9] overflow-hidden"><div className="h-full" style={{ width: `${c.percent}%`, background: c.color }} /></div>
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <span className="flex-1">{c.completed}/{c.lessons} lessons · {c.minutes} min</span>
                    <button className="btn sm outline" title="Download slides" onClick={() => downloadAuthFile(`/api/academy/courses/${c.id}/slides.pptx`, `swk-academy-${c.id}.pptx`).catch(e => toast.error(e.message))}><Download size={13} /> PPT</button>
                    <button className="btn sm" onClick={() => nav(`/academy/course/${c.id}`)}>{c.percent ? 'Continue' : 'Start'}</button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        {tab === 'encyclopedia' && (
          <div className="grid gap-4">
            <div className="relative max-w-md">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input pl-9" placeholder="Search: Ejari, Oqood, Form F, escrow…" value={q} onChange={e => setQ(e.target.value)} />
            </div>
            {!terms.data ? <Loading /> : (
              <div className="grid md:grid-cols-2 gap-4">
                {terms.data.rows.filter(r => !s || `${r.term} ${r.area} ${r.definition} ${r.arabic ?? ''}`.toLowerCase().includes(s)).map(r => (
                  <div key={r.term} className="card p-5">
                    <div className="flex items-baseline gap-3"><span className="font-bold flex-1">{r.term}</span><span className="text-xs text-muted">{r.area}</span></div>
                    {r.arabic && <div className="text-sm text-muted mt-1" dir="rtl">{r.arabic}</div>}
                    <p className="text-sm leading-6 mt-2 mb-0">{r.definition}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {tab === 'team' && (
          !team.data ? <Loading /> : (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-muted"><th className="p-3"><Users size={14} className="inline mr-1" />Person</th><th className="p-3">Lessons</th><th className="p-3">Progress</th><th className="p-3">Avg score</th><th className="p-3">Last activity</th></tr></thead>
                <tbody>
                  {team.data.rows.map(r => (
                    <tr key={r.user_id} className="border-t border-[var(--bw-line,#dbe4ef)]">
                      <td className="p-3 font-semibold">{r.name}</td><td className="p-3">{r.lessons_done}/{team.data!.lessons_total}</td><td className="p-3">{r.percent}%</td><td className="p-3">{r.average_score ?? '—'}</td><td className="p-3">{r.last_activity ? new Date(r.last_activity).toLocaleDateString('en-GB') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </div>
  )
}

function CourseView({ id }: { id: string }) {
  const toast = useToast()
  const c = useLoad<Course>(`/api/academy/courses/${id}`)
  if (c.error) return <ErrorBox error={c.error} />
  if (!c.data) return <Loading />
  const d = c.data
  const next = d.lessons_list.find(l => !l.done) ?? d.lessons_list[0]
  return (
    <div className="max-w-[860px] mx-auto px-1 sm:px-2 pb-16">
      <PageHeader
        back={<Link to="/academy" className="btn outline sm no-underline" aria-label="Back"><ArrowLeft size={15} /></Link>}
        title={d.title}
        subtitle={`${d.track} · ${d.level} · ${d.lessons} lessons · ${d.minutes} min · ${d.percent}% done`}
        actions={
          <>
            <button className="btn outline" onClick={() => downloadAuthFile(`/api/academy/courses/${d.id}/slides.pptx`, `swk-academy-${d.id}.pptx`).catch(e => toast.error(e.message))}><Download size={15} /> Slides</button>
            {next && <Link to={`/academy/lesson/${next.id}`} className="btn no-underline">{d.percent ? 'Continue' : 'Start course'}</Link>}
          </>
        }
      />
      <p className="leading-7 text-[15px] mb-8">{d.description}</p>
      <ol className="grid gap-3 list-none p-0 m-0">
        {d.lessons_list.map((l, i) => (
          <li key={l.id}>
            <Link to={`/academy/lesson/${l.id}`} className="card p-4 flex items-center gap-4 no-underline text-ink hover:shadow-md transition-shadow">
              {l.done ? <CheckCircle2 size={22} className="text-emerald-600 shrink-0" /> : <Circle size={22} className="text-muted shrink-0" />}
              <span className="flex-1 min-w-0">
                <span className="block font-semibold">{i + 1}. {l.title}</span>
                <span className="block text-sm text-muted mt-0.5 truncate">{l.summary}</span>
              </span>
              <span className="text-xs text-muted shrink-0">{l.minutes} min{l.score != null ? ` · ${l.score}%` : ''}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}

function LessonView({ id }: { id: string }) {
  const toast = useToast()
  const r = useLoad<LessonResp>(`/api/academy/lessons/${id}`)
  const [answers, setAnswers] = useState<number[]>([])
  const [result, setResult] = useState<{ score: number; passed: boolean; right: number; total: number; results: { correct: boolean; answer: number; why: string }[] } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setAnswers([]); setResult(null); window.scrollTo?.(0, 0) }, [id])
  if (r.error) return <ErrorBox error={r.error} />
  if (!r.data) return <Loading />
  const { lesson, course } = r.data

  const submit = async () => {
    if (lesson.quiz.some((_, i) => answers[i] === undefined)) return toast.error('Answer every question first')
    setBusy(true)
    try { setResult(await post(`/api/academy/lessons/${lesson.id}/submit`, { answers })); void r.reload() } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="max-w-[760px] mx-auto px-1 sm:px-2 pb-16">
      <PageHeader
        back={<Link to={`/academy/course/${course.id}`} className="btn outline sm no-underline" aria-label="Back to course"><ArrowLeft size={15} /></Link>}
        title={lesson.title}
        subtitle={`${course.title} · lesson ${r.data.position} of ${r.data.of} · ${lesson.minutes} min${r.data.done ? ' · completed' : ''}`}
      />
      <p className="text-[17px] leading-8 text-muted mb-8">{lesson.summary}</p>
      <Sections sections={lesson.sections} />
      {lesson.practice && (
        <div className="card p-5 mb-8" style={{ borderLeft: `4px solid ${course.color}` }}>
          <div className="font-bold mb-2">{lesson.practice.title}</div>
          {lesson.practice.lines.map((l, i) => <p key={i} className="leading-7 m-0 mb-1.5">{l}</p>)}
        </div>
      )}
      <div className="card p-5 mb-10">
        <div className="font-bold mb-2">Key takeaways</div>
        <ul className="grid gap-1.5 pl-5 m-0 leading-7">{lesson.keyTakeaways.map((k, i) => <li key={i}>{k}</li>)}</ul>
      </div>

      <h2 className="font-display text-xl font-bold mb-1">Check your understanding</h2>
      <p className="text-sm text-muted mb-5">Pass mark {r.data.pass_mark}%. Passing marks the lesson complete.</p>
      <div className="grid gap-5">
        {lesson.quiz.map((qq, qi) => (
          <fieldset key={qi} className="card p-5 border-0">
            <legend className="font-semibold mb-3 float-left w-full">{qi + 1}. {qq.q}</legend>
            <div className="grid gap-2 clear-both">
              {qq.options.map((o, oi) => {
                const res = result?.results[qi]
                const picked = answers[qi] === oi
                const ring = res ? (res.answer === oi ? 'border-emerald-500 bg-emerald-50' : picked ? 'border-red-400 bg-red-50' : 'border-[var(--bw-line,#dbe4ef)]') : picked ? 'border-[#144272] bg-[#e3edf8]' : 'border-[var(--bw-line,#dbe4ef)]'
                return (
                  <label key={oi} className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer ${ring}`}>
                    <input type="radio" name={`q${qi}`} disabled={Boolean(result)} checked={picked} onChange={() => setAnswers(a => Object.assign([...a], { [qi]: oi }))} />
                    <span>{o}</span>
                  </label>
                )
              })}
            </div>
            {result && <p className="text-sm text-muted mt-3 mb-0">{result.results[qi]?.why}</p>}
          </fieldset>
        ))}
      </div>
      <div className="mt-6 flex items-center gap-3 flex-wrap">
        {result ? (
          <>
            <div className={`font-bold text-lg ${result.passed ? 'text-emerald-700' : 'text-amber-700'}`}>{result.passed ? 'Passed' : 'Not yet'} · {result.score}% ({result.right}/{result.total})</div>
            <span className="flex-1" />
            {!result.passed && <button className="btn outline" onClick={() => { setResult(null); setAnswers([]) }}>Retake</button>}
          </>
        ) : (
          <button className="btn" disabled={busy} onClick={() => void submit()}>{busy ? 'Checking…' : 'Submit answers'}</button>
        )}
        {r.data.next_id && <Link to={`/academy/lesson/${r.data.next_id}`} className="btn outline no-underline ml-auto">Next lesson <ArrowRight size={15} /></Link>}
      </div>
    </div>
  )
}

function Handbook() {
  const h = useLoad<{ title: string; subtitle: string; disclaimer: string; chapters: { id: string; title: string; intro: string; lessons: { id: string; title: string; summary: string; sections: Section[]; keyTakeaways: string[] }[] }[]; glossary: Term[] }>('/api/academy/handbook')
  if (h.error) return <ErrorBox error={h.error} />
  if (!h.data) return <Loading />
  const d = h.data
  return (
    <div className="max-w-[820px] mx-auto px-1 sm:px-2 pb-16 academy-handbook">
      <div className="flex gap-2 mb-6 no-print">
        <Link to="/academy" className="btn outline sm no-underline"><ArrowLeft size={15} /> Academy</Link>
        <span className="flex-1" />
        <button className="btn sm" onClick={() => window.print()}><Printer size={14} /> Print or save as PDF</button>
      </div>
      <header className="text-center py-10">
        <GraduationCap size={40} className="mx-auto text-[#144272]" />
        <h1 className="font-display text-3xl font-bold mt-4 mb-2">{d.title}</h1>
        <p className="text-muted">{d.subtitle}</p>
      </header>
      <nav className="card p-5 mb-10">
        <div className="font-bold mb-2">Contents</div>
        <ol className="pl-5 m-0 grid gap-1">{d.chapters.map(c => <li key={c.id}><a href={`#ch-${c.id}`}>{c.title}</a></li>)}<li><a href="#glossary">Encyclopedia of terms</a></li></ol>
      </nav>
      {d.chapters.map((c, ci) => (
        <article key={c.id} id={`ch-${c.id}`} className="mb-12" style={{ breakBefore: ci ? 'page' : undefined }}>
          <h1 className="font-display text-2xl font-bold mb-2">Chapter {ci + 1}. {c.title}</h1>
          <p className="leading-7 text-muted mb-6">{c.intro}</p>
          {c.lessons.map(l => (
            <div key={l.id} className="mb-8">
              <h2 className="font-display text-xl font-bold mb-2">{l.title}</h2>
              <p className="leading-7 italic mb-4">{l.summary}</p>
              <Sections sections={l.sections} />
              <ul className="pl-5 leading-7">{l.keyTakeaways.map((k, i) => <li key={i}>{k}</li>)}</ul>
            </div>
          ))}
        </article>
      ))}
      <section id="glossary" style={{ breakBefore: 'page' }}>
        <h1 className="font-display text-2xl font-bold mb-4">Encyclopedia of terms</h1>
        <dl className="grid gap-3">{d.glossary.map(t => <div key={t.term}><dt className="font-bold">{t.term} <span className="text-xs text-muted font-normal">· {t.area}</span></dt><dd className="m-0 leading-6">{t.definition}</dd></div>)}</dl>
      </section>
      <p className="text-xs text-muted mt-10">{d.disclaimer}</p>
    </div>
  )
}

export default function AcademyPage() {
  const params = useParams()
  const rest = params['*'] ?? ''
  const [kind, id] = rest.split('/')
  if (kind === 'course' && id) return <CourseView id={id} />
  if (kind === 'lesson' && id) return <LessonView id={id} />
  if (kind === 'handbook') return <Handbook />
  if (kind) return <Empty title="Page not found" action={<Link to="/academy" className="btn no-underline">Back to the Academy</Link>} />
  return <Overview />
}
