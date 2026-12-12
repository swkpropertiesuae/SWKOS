/** SWK Real Estate Academy — content model shared by the server, SWK OS web and the mobile apps. */

export interface AcademyQuizQuestion {
  q: string
  options: string[]
  /** Index into options. Graded on the server only. */
  answer: number
  why: string
}

export interface AcademySection {
  heading: string
  paragraphs: string[]
  /** Optional bullet list under the paragraphs. */
  points?: string[]
}

export interface AcademyLesson {
  id: string
  title: string
  minutes: number
  summary: string
  sections: AcademySection[]
  keyTakeaways: string[]
  /** A word-for-word script or worked example the agent can use today. */
  practice?: { title: string; lines: string[] }
  quiz: AcademyQuizQuestion[]
}

export type AcademyTrack = 'Foundations' | 'Sales' | 'Compliance' | 'Language' | 'Finance' | 'Market' | 'Leasing' | 'Marketing' | 'Client care'

export interface AcademyCourse {
  id: string
  title: string
  track: AcademyTrack
  level: 'Beginner' | 'Intermediate' | 'Advanced'
  tagline: string
  description: string
  /** Accent colour for the course card (brand palette). */
  color: string
  lessons: AcademyLesson[]
}

export interface AcademyTerm {
  term: string
  /** Short category, e.g. "DLD", "Finance", "Leasing". */
  area: string
  definition: string
  arabic?: string
}

/** Public lesson shape: quiz answers removed. */
export type AcademyLessonPublic = Omit<AcademyLesson, 'quiz'> & { quiz: Omit<AcademyQuizQuestion, 'answer' | 'why'>[] }
