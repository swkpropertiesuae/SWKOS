import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import { fmtIsoStamp } from '../lib/format'

interface Thread { messages: { id: number; mine: boolean; by: string; body: string; at: string }[] }

/** Messages between SWK Properties and a partner or client, on their own portal page. Our answers come from the Enquiries page. */
export function MessageThread({ load, send, id }: { load: () => Promise<Thread>; send: (body: string) => Promise<Thread>; id: string }) {
  const qc = useQueryClient(), key = ['message-thread', id]
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const { data } = useQuery({ queryKey: key, queryFn: load, refetchInterval: 5_000 })
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }) }, [data?.messages.length])
  const submit = async () => {
    if (!text.trim() || busy) return
    setBusy(true); setError('')
    try { qc.setQueryData(key, await send(text.trim())); setText('') } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="grid gap-3">
      <div ref={box} className="grid max-h-[46vh] min-h-32 content-start gap-2 overflow-y-auto rounded-2xl bg-[var(--bw-soft)] p-3" aria-live="polite">
        {!data?.messages.length && <p className="m-0 text-sm text-[var(--bw-muted)]">Write to us here. Our team is told at once and answers on this page.</p>}
        {data?.messages.map(m => (
          <div key={m.id} className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[14px] whitespace-pre-wrap break-words ${m.mine ? 'justify-self-end bg-[var(--bw-primary)] text-white' : 'justify-self-start bg-[var(--bw-card)] text-[var(--bw-ink)]'}`}>
            {m.body}<span className={`mt-1 block text-[11px] ${m.mine ? 'text-white/75' : 'text-[var(--bw-muted)]'}`}>{m.by ? `${m.by} · ` : ''}{fmtIsoStamp(m.at)}</span>
          </div>
        ))}
      </div>
      <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); void submit() }}>
        <textarea aria-label="Your message" className="input min-h-11 flex-1" rows={2} maxLength={2000} placeholder="Write a message" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() } }} />
        <button type="submit" className="btn" disabled={busy || !text.trim()}><Send size={15} /> Send</button>
      </form>
      {error && <p role="alert" className="m-0 text-sm text-red-700">{error}</p>}
    </div>
  )
}
