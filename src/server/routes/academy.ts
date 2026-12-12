/**
 * SWK Real Estate Academy API: courses, lessons (quiz answers stay on the server), progress,
 * the handbook, the encyclopedia, PowerPoint decks per course, and a team progress view for management.
 * Open to every staff member.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { q } from '../db'
import { bad, forbidden, notFound, nowIso } from '../util'
import { buildPptxBuffer, type PptxSlideSpec } from '../domain/pptx-builder'
import { canSuperviseSalesDesk } from '../../shared/swk-staff-access'
import {
  ACADEMY_BRAND,
  ACADEMY_COURSES,
  ACADEMY_ENCYCLOPEDIA,
  ACADEMY_PASS_MARK,
  academyCourse,
  academyCourseMinutes,
  academyLesson,
  publicLesson,
} from '../../shared/academy'

function staff(req: FastifyRequest): number {
  if (!req.user || req.user.party_id) throw forbidden('Company staff only')
  return req.user.id
}

/** Lesson ids in the current course content. Progress on lessons since removed is ignored. */
const LIVE_LESSON_IDS = new Set(ACADEMY_COURSES.flatMap(c => c.lessons.map(l => l.id)))

function progressFor(uid: number) {
  const rows = q.all<{ course_id: string; lesson_id: string; quiz_score: number | null; completed_at: string }>(
    `SELECT course_id, lesson_id, quiz_score, completed_at FROM academy_progress WHERE user_id = ?`,
    uid,
  )
  return new Map(rows.filter(r => LIVE_LESSON_IDS.has(r.lesson_id)).map(r => [r.lesson_id, r]))
}

const courseCard = (c: (typeof ACADEMY_COURSES)[number], done: Map<string, any>) => {
  const completed = c.lessons.filter(l => done.has(l.id)).length
  return {
    id: c.id,
    title: c.title,
    track: c.track,
    level: c.level,
    tagline: c.tagline,
    color: c.color,
    lessons: c.lessons.length,
    minutes: academyCourseMinutes(c),
    completed,
    percent: Math.round((completed / Math.max(1, c.lessons.length)) * 100),
  }
}

function courseSlides(courseId: string): PptxSlideSpec[] {
  const c = academyCourse(courseId)
  if (!c) throw notFound('Course not found')
  const footer = `${ACADEMY_BRAND.name} · SWK Properties L.L.C · Internal training`
  const slides: PptxSlideSpec[] = [
    {
      eyebrow: `${ACADEMY_BRAND.short} · ${c.track} · ${c.level}`,
      title: c.title,
      subtitle: c.tagline,
      metrics: [
        { label: 'Lessons', value: String(c.lessons.length) },
        { label: 'Minutes', value: String(academyCourseMinutes(c)) },
        { label: 'Pass mark', value: `${ACADEMY_PASS_MARK}%` },
      ],
      footer,
      dark: true,
    },
    { eyebrow: 'What you will learn', title: 'Course outline', bullets: c.lessons.map((l, i) => `${i + 1}. ${l.title}`), footer },
  ]
  c.lessons.forEach((l, i) => {
    slides.push({ eyebrow: `Lesson ${i + 1} · ${l.minutes} min`, title: l.title, subtitle: l.summary, footer, dark: true })
    for (const s of l.sections) {
      slides.push({
        eyebrow: l.title,
        title: s.heading,
        bullets: [...s.paragraphs, ...(s.points ?? [])].slice(0, 8),
        footer,
      })
    }
    if (l.practice) slides.push({ eyebrow: 'Practice', title: l.practice.title, bullets: l.practice.lines, footer })
    slides.push({ eyebrow: 'Key takeaways', title: l.title, bullets: l.keyTakeaways, footer })
  })
  slides.push({ eyebrow: ACADEMY_BRAND.motto, title: 'Now take the quiz in SWK OS', subtitle: ACADEMY_BRAND.disclaimer, footer, dark: true })
  return slides
}

export default async function (app: FastifyInstance) {
  app.get('/api/academy', async (req) => {
    const uid = staff(req)
    const done = progressFor(uid)
    const cards = ACADEMY_COURSES.map(c => courseCard(c, done))
    const totalLessons = ACADEMY_COURSES.reduce((s, c) => s + c.lessons.length, 0)
    const scores = [...done.values()].map(r => r.quiz_score).filter((n): n is number => typeof n === 'number')
    return {
      brand: ACADEMY_BRAND,
      courses: cards,
      tracks: [...new Set(ACADEMY_COURSES.map(c => c.track))],
      me: {
        lessons_done: done.size,
        lessons_total: totalLessons,
        percent: Math.round((done.size / Math.max(1, totalLessons)) * 100),
        average_score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
        courses_completed: cards.filter(c => c.completed === c.lessons).length,
      },
      encyclopedia_terms: ACADEMY_ENCYCLOPEDIA.length,
      pass_mark: ACADEMY_PASS_MARK,
    }
  })

  app.get('/api/academy/courses/:id', async (req) => {
    const uid = staff(req)
    const c = academyCourse(String((req.params as any).id))
    if (!c) throw notFound('Course not found')
    const done = progressFor(uid)
    return {
      ...courseCard(c, done),
      description: c.description,
      lessons_list: c.lessons.map(l => ({
        id: l.id,
        title: l.title,
        minutes: l.minutes,
        summary: l.summary,
        done: done.has(l.id),
        score: done.get(l.id)?.quiz_score ?? null,
      })),
    }
  })

  app.get('/api/academy/lessons/:id', async (req) => {
    const uid = staff(req)
    const found = academyLesson(String((req.params as any).id))
    if (!found) throw notFound('Lesson not found')
    const { course, lesson } = found
    const idx = course.lessons.findIndex(l => l.id === lesson.id)
    const done = progressFor(uid).get(lesson.id)
    return {
      course: { id: course.id, title: course.title, color: course.color },
      lesson: publicLesson(lesson),
      position: idx + 1,
      of: course.lessons.length,
      prev_id: course.lessons[idx - 1]?.id ?? null,
      next_id: course.lessons[idx + 1]?.id ?? null,
      done: Boolean(done),
      score: done?.quiz_score ?? null,
      pass_mark: ACADEMY_PASS_MARK,
    }
  })

  app.post('/api/academy/lessons/:id/submit', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const uid = staff(req)
    const found = academyLesson(String((req.params as any).id))
    if (!found) throw notFound('Lesson not found')
    const { course, lesson } = found
    const { answers } = z.object({ answers: z.array(z.number().int().min(-1).max(20)).max(50) }).parse(req.body ?? {})
    if (answers.length !== lesson.quiz.length) throw bad(`Answer all ${lesson.quiz.length} questions`)
    const results = lesson.quiz.map((qq, i) => ({ correct: answers[i] === qq.answer, answer: qq.answer, why: qq.why }))
    const right = results.filter(r => r.correct).length
    const score = Math.round((right / Math.max(1, lesson.quiz.length)) * 100)
    const passed = score >= ACADEMY_PASS_MARK
    if (passed) {
      const prev = q.get<{ quiz_score: number | null }>(`SELECT quiz_score FROM academy_progress WHERE user_id = ? AND lesson_id = ?`, uid, lesson.id)
      if (!prev) {
        q.run(`INSERT INTO academy_progress (user_id, course_id, lesson_id, quiz_score, completed_at) VALUES (?,?,?,?,?)`, uid, course.id, lesson.id, score, nowIso())
      } else if ((prev.quiz_score ?? 0) < score) {
        q.run(`UPDATE academy_progress SET quiz_score = ?, completed_at = ? WHERE user_id = ? AND lesson_id = ?`, score, nowIso(), uid, lesson.id)
      }
    }
    return { score, passed, right, total: lesson.quiz.length, results, pass_mark: ACADEMY_PASS_MARK }
  })

  app.get('/api/academy/encyclopedia', async (req) => {
    staff(req)
    const term = String((req.query as any)?.q || '').trim().toLowerCase()
    const rows = term
      ? ACADEMY_ENCYCLOPEDIA.filter(t => `${t.term} ${t.area} ${t.definition} ${t.arabic ?? ''}`.toLowerCase().includes(term))
      : ACADEMY_ENCYCLOPEDIA
    return { rows: [...rows].sort((a, b) => a.term.localeCompare(b.term)) }
  })

  /** The SWK Real Estate Handbook: every course as a book chapter (printable in the browser). */
  app.get('/api/academy/handbook', async (req) => {
    staff(req)
    return {
      title: 'The SWK Real Estate Handbook',
      subtitle: `${ACADEMY_BRAND.name} · ${ACADEMY_BRAND.motto}`,
      disclaimer: ACADEMY_BRAND.disclaimer,
      chapters: ACADEMY_COURSES.map(c => ({
        id: c.id,
        title: c.title,
        intro: c.description,
        lessons: c.lessons.map(l => ({ id: l.id, title: l.title, summary: l.summary, sections: l.sections, keyTakeaways: l.keyTakeaways, practice: l.practice ?? null })),
      })),
      glossary: [...ACADEMY_ENCYCLOPEDIA].sort((a, b) => a.term.localeCompare(b.term)),
    }
  })

  app.get('/api/academy/courses/:id/slides.pptx', async (req, reply) => {
    staff(req)
    const id = String((req.params as any).id)
    const buf = buildPptxBuffer(courseSlides(id))
    reply
      .header('content-type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
      .header('content-disposition', `attachment; filename="swk-academy-${id.replace(/[^a-z0-9-]/gi, '')}.pptx"`)
      .header('cache-control', 'no-store')
    return reply.send(buf)
  })

  /** Management: who has completed what. */
  app.get('/api/academy/team', async (req) => {
    staff(req)
    if (!canSuperviseSalesDesk(req.user)) throw forbidden('Team progress is for the Owner, Admin and Operations Manager')
    const total = ACADEMY_COURSES.reduce((s, c) => s + c.lessons.length, 0)
    const people = q.all<{ id: number; name: string }>(
      `SELECT u.id, u.name FROM users u WHERE u.active = 1 AND u.deleted_at IS NULL AND u.party_id IS NULL`,
    )
    const progress = q.all<{ user_id: number; lesson_id: string; quiz_score: number | null; completed_at: string }>(
      `SELECT user_id, lesson_id, quiz_score, completed_at FROM academy_progress`,
    )
    // Count only lessons that still exist, so nobody shows more than 100%.
    const byUser = new Map<number, { done: number; scores: number[]; last: string | null }>()
    for (const p of progress) {
      if (!LIVE_LESSON_IDS.has(p.lesson_id)) continue
      const agg = byUser.get(p.user_id) ?? { done: 0, scores: [], last: null }
      agg.done += 1
      if (typeof p.quiz_score === 'number') agg.scores.push(p.quiz_score)
      if (!agg.last || p.completed_at > agg.last) agg.last = p.completed_at
      byUser.set(p.user_id, agg)
    }
    const rows = people
      .map(u => {
        const a = byUser.get(u.id) ?? { done: 0, scores: [], last: null }
        return {
          user_id: u.id,
          name: u.name,
          lessons_done: a.done,
          percent: Math.round((a.done / Math.max(1, total)) * 100),
          average_score: a.scores.length ? Math.round(a.scores.reduce((x, y) => x + y, 0) / a.scores.length) : null,
          last_activity: a.last,
        }
      })
      .sort((x, y) => y.lessons_done - x.lessons_done || x.name.localeCompare(y.name))
    return { lessons_total: total, rows }
  })
}
