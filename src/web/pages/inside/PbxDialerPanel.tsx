import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Delete,
  Disc,
  ExternalLink,
  History,
  Loader2,
  Lock,
  MessageSquare,
  Phone,
  PhoneCall,
  PhoneForwarded,
  PhoneMissed,
  Play,
  RefreshCw,
  Save,
  Search,
  Settings2,
  StickyNote,
  Users,
  Volume2,
  Wifi,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { get, post } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { StaffPhoto } from '../../components/ui/staff-photo'
import type {
  PbxCallRow,
  PbxDirectoryEntry,
  PbxExtensionInfo,
} from '../../lib/pbxLive'
import type { PbxWebRtcStatus } from './PbxWebRtcBridge'

const KEYPAD = [
  { d: '1', sub: '' },
  { d: '2', sub: 'ABC' },
  { d: '3', sub: 'DEF' },
  { d: '4', sub: 'GHI' },
  { d: '5', sub: 'JKL' },
  { d: '6', sub: 'MNO' },
  { d: '7', sub: 'PQRS' },
  { d: '8', sub: 'TUV' },
  { d: '9', sub: 'WXYZ' },
  { d: '*', sub: '' },
  { d: '0', sub: '+' },
  { d: '#', sub: '' },
]

function fmtDur(sec: number): string {
  if (!sec || sec <= 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function fmtWhen(raw: string): string {
  if (!raw) return ''
  try {
    const iso = raw.includes('T') ? raw : raw.replace(' ', 'T') + (raw.endsWith('Z') ? '' : 'Z')
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return raw.slice(0, 16)
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      day: '2-digit',
      month: '2-digit', year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d)
  } catch {
    return raw.slice(0, 16)
  }
}

export function PbxDialerPanel({
  meInfo,
  webrtc,
  initialDialNumber,
  onClearInitialDial,
  onOpenChatWithUser,
  onOpenSmsWithNumber,
  onOpenAdmin,
}: {
  meInfo: {
    configured: boolean
    enabled: boolean
    webrtc_enabled: boolean
    pbx_id: string
    default_did: string
    direct_numbers: { number: string; description?: string; status?: string }[]
    extension: PbxExtensionInfo | null
    is_admin: boolean
    can_view_all_calls: boolean
  } | undefined
  webrtc: PbxWebRtcStatus
  initialDialNumber?: string
  onClearInitialDial?: () => void
  onOpenChatWithUser: (userId: number) => void
  onOpenSmsWithNumber: (phone: string) => void
  onOpenAdmin: () => void
}) {
  const toast = useToast()
  const qc = useQueryClient()
  const [dial, setDial] = useState(initialDialNumber && !initialDialNumber.startsWith('vault:') ? initialDialNumber : '')
  const [calling, setCalling] = useState(false)
  const [rightTab, setRightTab] = useState<'history' | 'directory'>('history')
  const [dirFilter, setDirFilter] = useState<'all' | 'in' | 'out' | 'missed'>('all')
  const [search, setSearch] = useState('')
  const [playingCallId, setPlayingCallId] = useState<number | null>(null)
  const [recordingUrls, setRecordingUrls] = useState<Record<number, string>>({})
  const [loadingRecId, setLoadingRecId] = useState<number | null>(null)
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [savingNote, setSavingNote] = useState(false)

  useEffect(() => {
    if (initialDialNumber) {
      if (initialDialNumber.startsWith('vault:')) {
        void triggerCallback(initialDialNumber)
      } else {
        setDial(initialDialNumber)
      }
      onClearInitialDial?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDialNumber, onClearInitialDial])

  const callsQ = useQuery({
    queryKey: ['pbx-calls', search],
    queryFn: () => get<{ rows: PbxCallRow[] }>('/api/pbx/calls', search.trim() ? { q: search.trim(), limit: 80 } : { limit: 80 }),
    refetchInterval: 20_000,
  })
  const dirQ = useQuery({
    queryKey: ['pbx-directory'],
    queryFn: () => get<{ entries: PbxDirectoryEntry[] }>('/api/pbx/directory'),
    refetchInterval: 30_000,
  })

  const filteredCalls = useMemo(() => {
    const rows = callsQ.data?.rows ?? []
    if (dirFilter === 'in') return rows.filter(r => r.direction === 'in')
    if (dirFilter === 'out') return rows.filter(r => r.direction === 'out' || r.direction === 'internal')
    if (dirFilter === 'missed') {
      return rows.filter(r => r.direction === 'in' && ['cancel', 'no answer', 'busy', 'failed'].includes(r.disposition.toLowerCase()))
    }
    return rows
  }, [callsQ.data, dirFilter])

  const filteredDirectory = useMemo(() => {
    const list = dirQ.data?.entries ?? []
    const qStr = search.trim().toLowerCase()
    if (!qStr) return list
    return list.filter(
      e =>
        e.name.toLowerCase().includes(qStr) ||
        (e.extension_no || '').toLowerCase().includes(qStr) ||
        e.designation.toLowerCase().includes(qStr),
    )
  }, [dirQ.data, search])

  const triggerCallback = async (target?: string) => {
    const num = (target ?? dial).trim()
    if (!num) {
      toast.error('Enter a phone number or colleague extension')
      return
    }
    setCalling(true)
    try {
      const r = await post<{ ok: boolean; from: string; to: string; is_vault_masked?: boolean; vault_ref?: string }>('/api/pbx/callback', { to: num })
      if (r.is_vault_masked) {
        toast.ok(`SWK Phone connecting Ext ${r.from} → Vault Lead ${r.vault_ref || ''} (Masked). Answer your extension.`)
      } else {
        toast.ok(`SWK Phone connecting Ext ${r.from} → ${r.to}. Answer your WebRTC phone or extension.`)
      }
      void qc.invalidateQueries({ queryKey: ['pbx-calls'] })
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setCalling(false)
    }
  }

  const loadRecording = async (callId: number) => {
    if (recordingUrls[callId]) {
      setPlayingCallId(playingCallId === callId ? null : callId)
      return
    }
    setLoadingRecId(callId)
    try {
      const r = await get<{ ok: boolean; url: string }>(`/api/pbx/calls/${callId}/recording`)
      setRecordingUrls(prev => ({ ...prev, [callId]: r.url }))
      setPlayingCallId(callId)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setLoadingRecId(null)
    }
  }

  const saveCallNote = async (callId: number) => {
    setSavingNote(true)
    try {
      await post(`/api/pbx/calls/${callId}/notes`, { notes: noteDraft })
      toast.ok('Call note saved')
      setEditingNoteId(null)
      void qc.invalidateQueries({ queryKey: ['pbx-calls'] })
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSavingNote(false)
    }
  }

  const ext = meInfo?.extension ?? null

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] bg-[#F0F5F5] dark:bg-[#0c2528]">
      {/* ================================================= LEFT: SWK CLOUD PBX EXTENSION & DIALPAD */}
      <aside className="flex min-h-0 flex-col overflow-y-auto border-b lg:border-b-0 lg:border-r border-[#E3E6E7] dark:border-[#212C2E] bg-white dark:bg-[#193b3f] p-4 sm:p-5 gap-4">
        <div className="rounded-2xl bg-gradient-to-br from-[#16393D] via-[#153034] to-[#22454A] p-4 text-white shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#64ABB4]">SWK Cloud PBX</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-[24px] font-semibold tracking-tight">
                  {ext ? `Ext ${ext.extension_no}` : 'Unassigned'}
                </span>
                {ext && (
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${ext.is_online || webrtc.mounted ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/10 text-white/75'}`}>
                    <span className={`size-1.5 rounded-full ${ext.is_online || webrtc.mounted ? 'bg-emerald-400' : 'bg-slate-400'}`} />
                    {webrtc.mounted ? 'WebRTC Active' : ext.is_online ? 'Online' : 'Standby'}
                  </span>
                )}
              </div>
              {ext ? (
                <div className="mt-1 text-[12px] text-white/70 font-mono">
                  SIP: {ext.sip_login} {ext.caller_id ? `· DID ${ext.caller_id}` : meInfo?.default_did ? `· DID ${meInfo.default_did}` : ''}
                </div>
              ) : (
                <div className="mt-1 text-[12px] text-white/70">
                  {meInfo?.configured
                    ? 'Ask Owner/Admin to assign your SWK Cloud PBX extension.'
                    : 'Connect SWK Cloud PBX API credentials to activate staff extensions.'}
                </div>
              )}
            </div>
            {meInfo?.is_admin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="flex size-8 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                title="SWK Cloud PBX Administration"
                aria-label="SWK Cloud PBX Administration"
              >
                <Settings2 size={15} />
              </button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {ext && meInfo?.configured && meInfo?.webrtc_enabled && (
              <button
                type="button"
                disabled={webrtc.state === 'loading'}
                onClick={() => void webrtc.launch(webrtc.mounted)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border-0 bg-[#64ABB4] px-3 py-2 text-[12.5px] font-semibold text-[#113236] hover:bg-[#74C0CA] cursor-pointer disabled:opacity-60"
              >
                {webrtc.state === 'loading' ? <Loader2 size={14} className="animate-spin" /> : <Wifi size={14} />}
                {webrtc.mounted ? 'Refresh WebRTC Phone' : 'Open In-Browser WebRTC Phone'}
              </button>
            )}
            {!meInfo?.configured && meInfo?.is_admin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border-0 bg-[#64ABB4] px-3 py-2 text-[12.5px] font-semibold text-[#113236] hover:bg-[#74C0CA] cursor-pointer"
              >
                <Settings2 size={14} /> Connect Cloud PBX
              </button>
            )}
          </div>
          {ext && (
            <div className="mt-2 flex items-center justify-between text-[11px] text-white/60">
              <span className="inline-flex items-center gap-1">
                <Disc size={11} className={ext.recording_enabled ? 'text-emerald-300' : 'text-white/40'} />
                Cloud Recording {ext.recording_enabled ? 'ON' : 'OFF'}
              </span>
              {ext.sip_login && (
                <button
                  type="button"
                  onClick={() => { void navigator.clipboard?.writeText(ext.sip_login); toast.ok('SIP login copied') }}
                  className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[11px] text-white/75 hover:text-white cursor-pointer"
                >
                  <Copy size={11} /> Copy SIP ID
                </button>
              )}
            </div>
          )}
        </div>

        {/* Dialpad input */}
        <div className="rounded-2xl border border-[#E3E6E7] dark:border-[#212C2E] bg-[#FAFAF8] dark:bg-[#163134] p-3">
          <div className="flex items-center gap-2">
            <input
              value={dial}
              onChange={e => setDial(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && dial.trim()) {
                  e.preventDefault()
                  void triggerCallback()
                }
              }}
              placeholder="+971 50 000 0000 or Ext 101"
              aria-label="Phone number or staff extension"
              className="h-11 min-w-0 flex-1 border-0 bg-transparent text-center font-mono text-[20px] font-semibold tracking-wide text-[#1d2f32] dark:text-[#F2F4F4] placeholder:text-[13.5px] placeholder:font-sans placeholder:font-normal placeholder:text-[#6B7280] outline-none"
            />
            {dial && (
              <button
                type="button"
                onClick={() => setDial(d => d.slice(0, -1))}
                aria-label="Backspace"
                className="flex size-9 items-center justify-center rounded-xl border-0 bg-black/5 dark:bg-white/10 text-[#3F4B4D] dark:text-slate-200 hover:bg-black/10 cursor-pointer"
              >
                <Delete size={16} />
              </button>
            )}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {KEYPAD.map(k => (
              <button
                key={k.d}
                type="button"
                onClick={() => setDial(prev => prev + k.d)}
                onContextMenu={e => {
                  if (k.d === '0') {
                    e.preventDefault()
                    setDial(prev => prev + '+')
                  }
                }}
                className="flex h-12 flex-col items-center justify-center rounded-xl border border-[#E3E6E7] dark:border-[#283436] bg-white dark:bg-[#193b3f] text-[#1d2f32] dark:text-[#F2F4F4] hover:bg-[#F0F5F5] dark:hover:bg-[#212C2E] active:scale-[0.98] transition cursor-pointer"
              >
                <span className="text-[17px] font-semibold leading-none">{k.d}</span>
                {k.sub && <span className="mt-0.5 text-[9px] font-medium tracking-[0.14em] text-[#6B7280]">{k.sub}</span>}
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
            <button
              type="button"
              disabled={calling || !dial.trim() || !meInfo?.configured || !ext}
              onClick={() => void triggerCallback()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border-0 bg-[#166534] px-4 text-[13.5px] font-semibold text-white hover:bg-[#14532d] transition cursor-pointer disabled:opacity-45"
            >
              {calling ? <Loader2 size={16} className="animate-spin" /> : <PhoneCall size={16} />}
              Call via SWK Line
            </button>
            <button
              type="button"
              disabled={!dial.trim()}
              onClick={() => onOpenSmsWithNumber(dial.trim())}
              title="Send SWK Business SMS to this number"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#E3E6E7] dark:border-[#283436] bg-white dark:bg-[#193b3f] px-3 text-[13px] font-medium text-[#1d5057] dark:text-[#64ABB4] hover:bg-[#F0F5F5] cursor-pointer disabled:opacity-45"
            >
              <MessageSquare size={15} /> SMS
            </button>
          </div>
          <p className="mt-2 mb-0 text-[11px] leading-relaxed text-[#6B7280] dark:text-[#919D9F]">
            Click-to-Call bridges your extension (<b className="font-mono">{ext?.extension_no || '—'}</b>) to the destination with company CallerID &amp; cloud recording. Vault Lead calls are automatically masked end-to-end.
          </p>
        </div>

        {/* Connected DID lines */}
        {(meInfo?.direct_numbers?.length ?? 0) > 0 && (
          <div className="rounded-xl border border-[#E3E6E7] dark:border-[#212C2E] p-3">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">Company Direct Lines (DID)</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {meInfo!.direct_numbers.map((d) => (
                <span key={d.number} className="inline-flex items-center gap-1 rounded-lg bg-[#F0F5F5] dark:bg-[#163134] px-2 py-1 font-mono text-[11.5px] text-[#1d2f32] dark:text-[#F2F4F4]">
                  <Phone size={11} className="text-[#166534]" /> +{d.number.replace(/^\+/, '')}
                </span>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* ================================================= RIGHT: CALL HISTORY & TEAM EXTENSIONS */}
      <section className="flex min-h-0 flex-col overflow-hidden">
        <header className="flex flex-wrap items-center gap-2 border-b border-[#E3E6E7] dark:border-[#212C2E] bg-white dark:bg-[#193b3f] px-4 py-3">
          <div className="inline-flex rounded-xl bg-[#F0F5F5] dark:bg-[#163134] p-1">
            <button
              type="button"
              onClick={() => setRightTab('history')}
              className={`inline-flex items-center gap-1.5 rounded-lg border-0 px-3 py-1.5 text-[12.5px] font-semibold transition cursor-pointer ${
                rightTab === 'history'
                  ? 'bg-[#113236] text-white shadow-sm'
                  : 'bg-transparent text-[#3F4B4D] dark:text-slate-300'
              }`}
            >
              <History size={14} /> Call Log &amp; Recordings
            </button>
            <button
              type="button"
              onClick={() => setRightTab('directory')}
              className={`inline-flex items-center gap-1.5 rounded-lg border-0 px-3 py-1.5 text-[12.5px] font-semibold transition cursor-pointer ${
                rightTab === 'directory'
                  ? 'bg-[#113236] text-white shadow-sm'
                  : 'bg-transparent text-[#3F4B4D] dark:text-slate-300'
              }`}
            >
              <Users size={14} /> Staff Extensions ({(dirQ.data?.entries ?? []).filter(e => e.has_extension).length})
            </button>
          </div>

          <div className="relative ml-auto min-w-[200px] flex-1 sm:max-w-[280px]">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={rightTab === 'history' ? 'Search caller, ext, ref, notes…' : 'Search staff or extension…'}
              className="h-9 w-full rounded-xl border border-[#E3E6E7] dark:border-[#283436] bg-[#FAFAF8] dark:bg-[#163134] pl-9 pr-3 text-[13px] text-[#1d2f32] dark:text-[#F2F4F4] outline-none focus:border-[#22454A]"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              void callsQ.refetch()
              void dirQ.refetch()
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3E6E7] dark:border-[#283436] bg-white dark:bg-[#163134] px-3 text-[12.5px] font-medium text-[#1d2f32] dark:text-[#F2F4F4] hover:bg-[#F0F5F5] cursor-pointer"
          >
            <RefreshCw size={13} className={callsQ.isFetching || dirQ.isFetching ? 'animate-spin' : ''} /> Refresh
          </button>
        </header>

        {rightTab === 'history' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex items-center gap-1.5 border-b border-[#E3E6E7] dark:border-[#212C2E] bg-[#FAFAF8] dark:bg-[#1E2A2B] px-4 py-2 overflow-x-auto">
              {([
                ['all', 'All Calls'],
                ['in', 'Inbound'],
                ['out', 'Outbound'],
                ['missed', 'Missed'],
              ] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDirFilter(k)}
                  className={`rounded-full border px-3 py-1 text-[12px] font-medium transition cursor-pointer ${
                    dirFilter === k
                      ? 'border-[#22454A] bg-[#1d5057] text-white'
                      : 'border-[#E3E6E7] dark:border-[#283436] bg-white dark:bg-[#163134] text-[#3F4B4D] dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
              <span className="ml-auto text-[11.5px] text-[#6B7280]">
                {meInfo?.can_view_all_calls ? 'Company-wide call log' : 'Your extension calls'}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-2.5">
              {callsQ.isLoading && (
                <div className="flex justify-center py-12"><Loader2 className="animate-spin text-[#6B7280]" /></div>
              )}
              {!callsQ.isLoading && filteredCalls.length === 0 && (
                <div className="rounded-2xl border border-dashed border-[#D3D8D9] dark:border-[#283436] bg-white dark:bg-[#193b3f] p-10 text-center">
                  <PhoneCall size={28} className="mx-auto text-[#31757E] mb-2" />
                  <h3 className="m-0 text-[16px] font-semibold text-[#1d2f32] dark:text-[#F2F4F4]">No SWK Phone calls recorded yet</h3>
                  <p className="mt-1.5 mb-0 text-[13px] text-[#6B7280] max-w-md mx-auto">
                    Place a call from the dialpad on the left or configure your Cloud PBX webhook so inbound &amp; outbound extension calls appear live with cloud recordings.
                  </p>
                </div>
              )}

              {filteredCalls.map((c) => {
                const isMissed = c.direction === 'in' && ['cancel', 'no answer', 'busy', 'failed'].includes(c.disposition.toLowerCase())
                const peer = c.is_vault_masked
                  ? '•••••••••• (Vault Masked)'
                  : c.direction === 'out'
                    ? c.destination
                    : c.caller_id
                const callbackTarget = c.is_vault_masked && c.vault_ref ? `vault:${c.vault_ref}` : peer
                return (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-[#E3E6E7] dark:border-[#212C2E] bg-white dark:bg-[#193b3f] p-3.5 transition hover:border-[#64ABB4]/60"
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                          c.is_vault_masked
                            ? 'bg-[#113236] text-[#64ABB4]'
                            : isMissed
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                              : c.direction === 'out'
                                ? 'bg-[#1d5057]/10 text-[#1d5057] dark:bg-sky-500/15 dark:text-sky-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {c.is_vault_masked ? <Lock size={15} /> : isMissed ? <PhoneMissed size={16} /> : c.direction === 'out' ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[14.5px] font-semibold text-[#1d2f32] dark:text-[#F2F4F4]">
                            {c.contact_name || peer || 'Unknown'}
                          </span>
                          {c.is_vault_masked ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#64ABB4]/20 px-2 py-0.5 text-[10.5px] font-semibold text-[#1d5057] dark:text-[#C3E4E9]">
                              <Lock size={10} /> Vault Masked
                            </span>
                          ) : (
                            c.contact_name && peer && <span className="font-mono text-[12px] text-[#6B7280]">{peer}</span>
                          )}
                          {c.internal_ext && (
                            <span className="rounded-md bg-[#F0F5F5] dark:bg-[#163134] px-2 py-0.5 font-mono text-[11px] font-medium text-[#1d5057] dark:text-[#64ABB4]">
                              Ext {c.internal_ext}{c.user_name ? ` · ${c.user_name}` : ''}
                            </span>
                          )}
                          {c.event_state !== 'ended' && (
                            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 animate-pulse">
                              {c.event_state}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[#6B7280] dark:text-[#919D9F]">
                          <span>{fmtWhen(c.started_at)}</span>
                          <span>·</span>
                          <span className="font-mono">{fmtDur(c.duration_sec)}</span>
                          {c.disposition && <><span>·</span><span className="capitalize">{c.disposition}</span></>}
                          {!c.is_vault_masked && c.called_did && <><span>·</span><span>DID {c.called_did}</span></>}
                          {!c.is_vault_masked && c.party_id && (
                            <Link to={`/e/parties/${c.party_id}`} target="_blank" className="inline-flex items-center gap-0.5 text-[#1d5057] dark:text-[#64ABB4] hover:underline no-underline">
                              Client <ExternalLink size={10} />
                            </Link>
                          )}
                          {!c.is_vault_masked && c.lead_id && (
                            <Link to={`/e/leads/${c.lead_id}`} target="_blank" className="inline-flex items-center gap-0.5 text-[#1d5057] dark:text-[#64ABB4] hover:underline no-underline">
                              Lead <ExternalLink size={10} />
                            </Link>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {c.has_recording && (
                          <button
                            type="button"
                            disabled={loadingRecId === c.id}
                            onClick={() => void loadRecording(c.id)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#64ABB4]/50 bg-[#64ABB4]/10 px-2.5 text-[12px] font-medium text-[#1d5057] dark:text-[#C3E4E9] hover:bg-[#64ABB4]/20 cursor-pointer"
                          >
                            {loadingRecId === c.id ? <Loader2 size={13} className="animate-spin" /> : playingCallId === c.id ? <Volume2 size={13} /> : <Play size={13} />}
                            Recording
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (editingNoteId === c.id) setEditingNoteId(null)
                            else {
                              setEditingNoteId(c.id)
                              setNoteDraft(c.notes || '')
                            }
                          }}
                          title="Call notes"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E3E6E7] dark:border-[#283436] bg-transparent px-2 text-[12px] text-[#3F4B4D] dark:text-slate-300 hover:bg-[#F0F5F5] dark:hover:bg-[#163134] cursor-pointer"
                        >
                          <StickyNote size={13} />
                        </button>
                        {callbackTarget && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!c.is_vault_masked) setDial(callbackTarget)
                              void triggerCallback(callbackTarget)
                            }}
                            title={c.is_vault_masked ? `Masked callback to Vault Lead ${c.vault_ref}` : `Call back ${peer}`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border-0 bg-[#166534] px-2.5 text-[12px] font-medium text-white hover:bg-[#14532d] cursor-pointer"
                          >
                            <PhoneForwarded size={13} /> {c.is_vault_masked ? 'Call with hidden number' : 'Call'}
                          </button>
                        )}
                      </div>
                    </div>

                    {c.notes && editingNoteId !== c.id && (
                      <div className="mt-2 rounded-xl bg-[#F0F5F5] dark:bg-[#163134] px-3 py-2 text-[12.5px] text-[#324143] dark:text-slate-200">
                        {c.notes}
                      </div>
                    )}

                    {playingCallId === c.id && recordingUrls[c.id] && (
                      <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-[#113236] p-2.5">
                        <Volume2 size={15} className="text-[#64ABB4] shrink-0" />
                        <audio controls autoPlay src={recordingUrls[c.id]} className="h-8 w-full" />
                      </div>
                    )}

                    {editingNoteId === c.id && (
                      <div className="mt-2.5 flex gap-2">
                        <input
                          value={noteDraft}
                          onChange={e => setNoteDraft(e.target.value)}
                          placeholder="Enter call summary or client follow-up note…"
                          className="h-9 min-w-0 flex-1 rounded-xl border border-[#E3E6E7] dark:border-[#283436] bg-[#FAFAF8] dark:bg-[#163134] px-3 text-[13px] text-[#1d2f32] dark:text-[#F2F4F4] outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingNote}
                          onClick={() => void saveCallNote(c.id)}
                          className="inline-flex h-9 items-center gap-1 rounded-xl border-0 bg-[#113236] px-3 text-[12.5px] font-semibold text-white cursor-pointer"
                        >
                          <Save size={13} /> Save
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {rightTab === 'directory' && (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredDirectory.map((person) => (
                <div
                  key={person.user_id}
                  className="flex items-center gap-3 rounded-2xl border border-[#E3E6E7] dark:border-[#212C2E] bg-white dark:bg-[#193b3f] p-3.5"
                >
                  <div className="relative size-11 shrink-0">
                    <span className="flex size-full items-center justify-center overflow-hidden rounded-full bg-[#113236] text-[13px] font-semibold text-[#64ABB4]">
                      <StaffPhoto
                        email={person.email}
                        name={person.name}
                        className="size-full object-cover object-top"
                        fallback={person.name.split(/\s+/).slice(0, 2).map(s => s[0]?.toUpperCase()).join('')}
                      />
                    </span>
                    {person.has_extension && (
                      <span
                        className={`absolute bottom-0 right-0 size-3 rounded-full border-2 border-white dark:border-[#222d2e] ${person.is_online ? 'bg-emerald-500' : 'bg-slate-400'}`}
                        title={person.is_online ? 'Extension online' : 'Extension standby'}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14.5px] font-semibold text-[#1d2f32] dark:text-[#F2F4F4]">{person.name}</div>
                    <div className="truncate text-[12px] text-[#6B7280] dark:text-[#919D9F]">{person.designation || person.email}</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      {person.has_extension ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#113236]/8 dark:bg-[#64ABB4]/15 px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[#113236] dark:text-[#64ABB4]">
                          Ext {person.extension_no}
                        </span>
                      ) : (
                        <span className="text-[11px] italic text-[#919D9F]">No PBX extension</span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenChatWithUser(person.user_id)}
                      title={`Message ${person.name} in Inside Chat`}
                      className="flex size-9 items-center justify-center rounded-xl border border-[#E3E6E7] dark:border-[#283436] bg-white dark:bg-[#163134] text-[#1d5057] dark:text-slate-200 hover:bg-[#F0F5F5] cursor-pointer"
                    >
                      <MessageSquare size={15} />
                    </button>
                    {person.has_extension && (
                      <button
                        type="button"
                        onClick={() => {
                          setDial(person.extension_no!)
                          void triggerCallback(person.extension_no!)
                        }}
                        title={`Call Ext ${person.extension_no}`}
                        className="inline-flex h-9 items-center gap-1 rounded-xl border-0 bg-[#166534] px-3 text-[12px] font-semibold text-white hover:bg-[#14532d] cursor-pointer"
                      >
                        <Phone size={13} /> Call
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
