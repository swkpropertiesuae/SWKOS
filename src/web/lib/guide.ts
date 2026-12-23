/** The Guide switch (remembered on this device) and the page the user is on, for the button guide in src/shared/button-guide.ts. */
import { useSyncExternalStore } from 'react'
import type { GuidePage } from '@shared/button-guide'
import { findNav } from '../swk/nav'

const KEY = 'swk.guide'
const subs = new Set<() => void>()
let guideOn = (() => { try { return localStorage.getItem(KEY) === '1' } catch { return false } })()

export function setGuideMode(on: boolean) {
  guideOn = on
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* private mode */ }
  subs.forEach(f => f())
}
export const toggleGuideMode = () => setGuideMode(!guideOn)
export function useGuideMode(): boolean {
  return useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb) } }, () => guideOn, () => false)
}

/** The menu page behind an address, or null. */
export function guidePage(pathname: string, search = ''): GuidePage | null {
  const here = findNav(pathname, search)
  return here ? { label: here.item.label, desc: here.item.desc, section: here.section.key, to: here.item.to } : null
}
