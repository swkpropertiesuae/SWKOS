import { useEffect, useState } from 'react'
import { ExternalLink, Lock, PhoneCall, PhoneIncoming, PhoneOff, PhoneOutgoing, Save, UserRound, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { post } from '../../lib/api'
import { useToast } from '../../lib/toast'
import type { PbxCallRow, PbxLiveEvent } from '../../lib/pbxLive'

function fmtTimer(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function PbxCallPopup({
  activeEvent,
  onDismiss,
  onNotesSaved,
}: {
  activeEvent: PbxLiveEvent | null
  onDismiss: () => void
  onNotesSaved?: () => void
}) {
  const toast = useToast()
  const [elapsed, setElapsed] = useState(0)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const call = activeEvent?.call as PbxCallRow | undefined
  const isRinging = activeEvent?.type === 'call_start' || activeEvent?.type === 'call_ringing' || activeEvent?.type === 'call_out_start'
  const isAnswered = activeEvent?.type === 'call_answered'
  const isEnded = activeEvent?.type === 'call_ended'

  useEffect(() => {
    setNote(call?.notes || '')
  }, [call?.id, call?.notes])

  useEffect(() => {
    if (!call || isEnded) {
      setElapsed(call?.duration_sec || 0)
      return
    }
    const baseMs = call.answered_at ? Date.parse(call.answered_at) : Date.parse(call.started_at || new Date().toISOString())
    const tick = () => {
      const diff = Math.max(0, Math.floor((Date.now() - (Number.isFinite(baseMs) ? baseMs : Date.now())) / 1000))
      setElapsed(diff)
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [call?.id, call?.answered_at, call?.started_at, call?.duration_sec, isEnded])

  if (!activeEvent || !call) return null

  const peerNumber = call.is_vault_masked
    ? '•••••••••• (Vault Masked)'
    : call.direction === 'out'
      ? call.destination
      : call.caller_id
  const displayName = call.contact_name || peerNumber || 'Unknown Caller'

  const saveNote = async () => {
    if (!call.id) return
    setSaving(true)
    try {
      await post(`/api/pbx/calls/${call.id}/notes`, { notes: note })
      toast.ok('Call note saved')
      onNotesSaved?.()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 top-4 z-50 w-[min(390px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#64ABB4]/40 bg-[#113236] text-white shadow-[0_24px_64px_rgba(13,40,44,0.55)]"
    >
      <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
            isEnded
              ? 'bg-slate-600/40 text-slate-200'
              : isAnswered
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-[#64ABB4]/20 text-[#C3E4E9] animate-pulse'
          }`}
        >
          {isEnded ? <PhoneOff size={18} /> : call.direction === 'out' ? <PhoneOutgoing size={18} /> : <PhoneIncoming size={18} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#64ABB4]">
            <span>
              {isRinging ? (call.direction === 'out' ? 'Dialing Outbound' : 'Incoming SWK Call') : isAnswered ? 'Call Connected' : `Call Ended · ${call.disposition || 'done'}`}
            </span>
            {call.internal_ext && <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/90">Ext {call.internal_ext}</span>}
          </div>
          <div className="truncate text-[16px] font-semibold tracking-tight text-white">{displayName}</div>
          <div className="flex items-center gap-2 text-[12px] text-white/70">
            <span className="font-mono">{peerNumber}</span>
            {!call.is_vault_masked && call.called_did && <span>· Line {call.called_did}</span>}
            <span className="ml-auto font-mono text-emerald-300">{fmtTimer(elapsed)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="flex size-7 items-center justify-center rounded-full border-0 bg-white/10 text-white/80 hover:bg-white/20 cursor-pointer"
          aria-label="Close call popup"
        >
          <X size={14} />
        </button>
      </div>

      <div className="space-y-2.5 px-4 py-3 bg-[#132d31]/70">
        {call.is_vault_masked ? (
          <div className="flex items-center gap-2 text-[12px]">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#64ABB4]/20 px-2.5 py-0.5 font-semibold text-[#C3E4E9]">
              <Lock size={11} /> Hardcoded Vault Masking Active · Number Hidden
            </span>
          </div>
        ) : (call.party_id || call.lead_id) && (
          <div className="flex items-center gap-2 text-[12px]">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-emerald-200">
              <UserRound size={12} /> CRM Matched
            </span>
            {call.party_id && (
              <Link to={`/e/parties/${call.party_id}`} target="_blank" className="inline-flex items-center gap-1 text-[#64ABB4] hover:underline no-underline">
                Open Client <ExternalLink size={11} />
              </Link>
            )}
            {call.lead_id && (
              <Link to={`/e/leads/${call.lead_id}`} target="_blank" className="inline-flex items-center gap-1 text-[#64ABB4] hover:underline no-underline">
                Open Lead <ExternalLink size={11} />
              </Link>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Quick call remark or follow-up note…"
            className="h-9 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/10 px-3 text-[13px] text-white placeholder:text-white/45 outline-none focus:border-[#64ABB4]"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveNote()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border-0 bg-[#64ABB4] px-3 text-[12.5px] font-semibold text-[#113236] hover:bg-[#74C0CA] cursor-pointer disabled:opacity-50"
          >
            <Save size={13} /> Save
          </button>
        </div>

        {isRinging && call.direction === 'in' && (
          <div className="flex items-center gap-1.5 text-[11.5px] text-white/65">
            <PhoneCall size={12} className="text-emerald-300" /> Answer on your SWK WebRTC phone widget or desk/mobile extension.
          </div>
        )}
      </div>
    </div>
  )
}
