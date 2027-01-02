/**
 * Every off-plan project has a page for clients on projects.swk.properties. This file knows the address, the pictures
 * and the papers of each page. tools/launch-pages/site/os.py writes the list.
 */
import data from './launch-pages.json'
import type { OffPlanFacts } from '../offplan-message'

export interface LaunchPage {
  slug: string; title: string; pics: number; note: string
  /** one floor plan sheet for each kind of home: [file, name] */
  homes: [string, string][]
  /** the advertised payment plan: [percent, words, book | mid | hand | after] */
  plan: [number, string, string][]
  built: number | null; handover?: string; advertised?: boolean
  /** advertised for a quarter that is ending, always a Q4; the page names it but does not count on it */
  due?: string
  /** the day the plan was checked, when it is not LAUNCH_CHECKED */
  checked?: string
  /** the developer's advertised starting price, checked on LAUNCH_CHECKED */
  start?: number
  geo?: [number, number]; reel?: boolean; amenities?: string[]
  /** what the message with the link says */
  facts: OffPlanFacts
}
export const LAUNCH_SITE = 'https://projects.swk.properties'
export const LAUNCH_CHECKED = '30/12/2026'
export const LAUNCH_PAGES = data as unknown as LaunchPage[]
export const launchUrl = (slug: string, file = '') => `${LAUNCH_SITE}/${slug}/${file}`
export const LAUNCH_BY_URL = new Map(LAUNCH_PAGES.map(p => [launchUrl(p.slug), p]))
/** The page of a secondary home. */
export const secondaryPageUrl = (id: number | string, staffName?: string | null) => `${LAUNCH_SITE}/secondary/?p=sec-${id}${staffName ? `&by=${encodeURIComponent(staffName)}` : ''}`
/** The page of any off-plan project: its own, or the general one that reads SWK OS. */
export const projectPageUrl = (r: { id: number | string; project_page_url?: unknown }, staffName?: string | null) => {
  const url = String(r.project_page_url || '') || `${LAUNCH_SITE}/new/?p=os-${r.id}`
  return staffName ? `${url}${url.includes('?') ? '&' : '?'}by=${encodeURIComponent(staffName)}` : url
}
