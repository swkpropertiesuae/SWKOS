import { CORE_COURSES } from './courses-core'
import { MORE_COURSES } from './courses-more'
import { ACADEMY_ENCYCLOPEDIA } from './encyclopedia'
import type { AcademyCourse, AcademyLesson, AcademyLessonPublic } from './types'

export * from './types'
export { ACADEMY_ENCYCLOPEDIA }

export const ACADEMY_BRAND = {
  name: 'SWK Real Estate Academy',
  short: 'SWK Academy',
  motto: 'Learn it. Live it. Close it.',
  disclaimer:
    'SWK Academy content is internal training by SWK Properties L.L.C. Fees, ratios and rules change: always confirm current figures with DLD, RERA, the Central Bank or the bank before advising a client.',
}

export const ACADEMY_COURSES: AcademyCourse[] = [...CORE_COURSES, ...MORE_COURSES]

export const academyCourse = (id: string) => ACADEMY_COURSES.find(c => c.id === id)

export function academyLesson(id: string): { course: AcademyCourse; lesson: AcademyLesson } | undefined {
  for (const course of ACADEMY_COURSES) {
    const lesson = course.lessons.find(l => l.id === id)
    if (lesson) return { course, lesson }
  }
  return undefined
}

/** Strip quiz answers so they never reach the browser before the learner submits. */
export function publicLesson(l: AcademyLesson): AcademyLessonPublic {
  return { ...l, quiz: l.quiz.map(({ q, options }) => ({ q, options })) }
}

export const academyCourseMinutes = (c: AcademyCourse) => c.lessons.reduce((s, l) => s + l.minutes, 0)

/** Pass mark for a lesson quiz (percent). */
export const ACADEMY_PASS_MARK = 67
