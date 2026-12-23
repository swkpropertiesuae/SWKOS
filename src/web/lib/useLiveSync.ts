import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { get } from './api'

/** Screens that follow the whole company; they refresh on any change. Lists refresh when their own records change. */
const LIVE = new Set(['daily-work', 'day-plan', 'staff-report', 'staff-report-person', 'my-team', 'my-team-activity', 'my-team-reports', 'enquiries', 'enquiry', 'enquiries-waiting', 'my-calls', 'attendance-sheet', 'social-media-overview', 'dashboard', 'pulse', 'command-center-overview', 'pipeline-12-stage', 'crm-hub-leads', 'owner-home', 'mortgage-desk-overview'])

/** Holds one waiting request to the change feed and refreshes what is on screen when the app or another user saves something. */
export function useLiveSync() {
  const qc = useQueryClient()
  useEffect(() => {
    const ctrl = new AbortController()
    const rest = (ms: number) => new Promise(r => setTimeout(r, ms))
    void (async () => {
      let since: number | '' = ''
      await rest(5000) // the page's own requests go first
      while (!ctrl.signal.aborted) {
        if (document.hidden) { await rest(2000); continue }
        try {
          const r: { seq: number; reset: boolean; events: { entity: string }[] } = await get('/api/sync/changes', { since, wait: 25 }, ctrl.signal)
          const first = since === ''
          since = r.seq
          if (first || (!r.events.length && !r.reset)) { if (first) await rest(300); continue }
          const changed = new Set(r.events.map(e => e.entity))
          void qc.invalidateQueries({ predicate: q => LIVE.has(String(q.queryKey[0])) || (q.queryKey[0] === 'list' && (r.reset || changed.has(String(q.queryKey[1])))) })
          await rest(1500) // a burst of saves becomes one refresh
        } catch { await rest(10_000) }
      }
    })()
    return () => ctrl.abort()
  }, [qc])
}
