import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bell,
  Building2,
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Moon,
  Power,
  QrCode,
  RefreshCw,
  Send,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { get, patch, post, put } from '../lib/api'
import { useToast } from '../lib/toast'
import { cls } from '../lib/format'

export interface BaileysSessionDto {
  id: number
  owner_user_id: number | null
  slot_key: string
  label: string
  phone_digits: string | null
  privacy_mode: 'personal_crm' | 'company_full'
  mode_locked: number
  is_company_default: number
  is_brief_sender: number
  status: 'disconnected' | 'connecting' | 'qr' | 'connected' | 'sleeping' | 'logged_out' | 'error'
  last_error: string | null
  last_connected_at: string | null
  last_active_at: string | null
  qrDataUrl?: string | null
  qrExpiresAt?: number | null
  pairingCode?: string | null
  owner_name?: string | null
  owner_email?: string | null
  can_view?: boolean
  can_reply?: boolean
}

export interface BriefingsConfigDto {
  morning_enabled: boolean
  morning_time: string
  night_enabled: boolean
  night_time: string
  send_to_owner_self: boolean
  include_1030_attendance: boolean
  allow_baileys_automations: boolean
  owner_numbers: string
  resolved_sender: string | null
  resolved_recipients: string[]
  morning_preview: string
  night_preview: string
}

export interface BaileysStatusDto {
  enabled: boolean
  maxActive: number
  cloudApiConfigured: boolean
  companyRelayConfigured: boolean
  anyConfigured: boolean
  is_owner_or_admin: boolean
  is_manager: boolean
  mySession: BaileysSessionDto | null
  qrDataUrl: string | null
  qrExpiresAt: number | null
  pairingCode: string | null
  teamSessions: BaileysSessionDto[]
  allSessions?: BaileysSessionDto[]
  briefings?: BriefingsConfigDto
}

export function useWhatsAppBaileysStatus(fastPoll = false) {
  return useQuery<BaileysStatusDto>({
    queryKey: ['wa-baileys-status'],
    queryFn: () => get<BaileysStatusDto>('/api/whatsapp/baileys/status'),
    refetchInterval: (q) => {
      if (fastPoll) return 2500
      const d = q.state.data
      const myS = d?.mySession?.status
      const anyQr = d?.allSessions?.some(s => s.status === 'connecting' || s.status === 'qr')
      if (myS === 'connecting' || myS === 'qr' || anyQr) return 2500
      return 15000
    },
  })
}

function statusMeta(status?: string | null): { label: string; dot: string; badge: string } {
  switch (status) {
    case 'connected':
      return { label: 'Connected', dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800' }
    case 'sleeping':
      return { label: 'Standby (auto-resumes)', dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' }
    case 'qr':
      return { label: 'Scan QR Code', dot: 'bg-sky-500 animate-pulse', badge: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800' }
    case 'connecting':
      return { label: 'Connecting…', dot: 'bg-sky-500 animate-pulse', badge: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800' }
    case 'logged_out':
      return { label: 'Unlinked (re-scan)', dot: 'bg-rose-500', badge: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' }
    case 'error':
      return { label: 'Attention needed', dot: 'bg-rose-500', badge: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' }
    default:
      return { label: 'Not linked', dot: 'bg-slate-400', badge: 'bg-soft text-muted border-line' }
  }
}

function formatPhonePretty(digits?: string | null): string {
  if (!digits) return ''
  const d = digits.replace(/\D/g, '')
  if (d.startsWith('971') && d.length >= 11) {
    return `+${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}`
  }
  return `+${d}`
}

function formatPairingCode(code?: string | null): string {
  if (!code) return ''
  const c = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c
}

/** Native modal <dialog closedby="any"> opened via showModal() with Safari light-dismiss fallback. */
function NativeModal({
  open,
  onClose,
  titleId,
  maxWidthClass = 'max-w-xl',
  children,
}: {
  open: boolean
  onClose: () => void
  titleId: string
  maxWidthClass?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if ('closedBy' in HTMLDialogElement.prototype) return
    const onBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return
      const rect = dialog.getBoundingClientRect()
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width
      if (!inside) dialog.close()
    }
    dialog.addEventListener('click', onBackdropClick)
    return () => dialog.removeEventListener('click', onBackdropClick)
  }, [])

  return (
    <dialog
      ref={ref}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={onClose}
      className={cls(
        'm-auto w-[min(95vw,54rem)] max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-card p-0 text-ink shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-[2px]',
        maxWidthClass,
      )}
    >
      {open ? children : null}
    </dialog>
  )
}

export function WhatsAppLinkManager({
  compact = false,
  onSelectScope,
  onRefreshThreads,
}: {
  compact?: boolean
  activeScope?: string
  onSelectScope: (scope: string) => void
  onRefreshThreads?: () => void
}) {
  const toast = useToast()
  const qc = useQueryClient()
  const [connectModal, setConnectModal] = useState<{ open: boolean; slot: 'mine' | 'company' }>({ open: false, slot: 'mine' })
  const [briefingsOpen, setBriefingsOpen] = useState(false)
  const [connectTab, setConnectTab] = useState<'qr' | 'pairing'>('qr')
  const [pairingPhone, setPairingPhone] = useState('')
  const [privacyDraft, setPrivacyDraft] = useState<'personal_crm' | 'company_full'>('personal_crm')
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [confirmUnlink, setConfirmUnlink] = useState(false)
  const [confirmUnlinkRowId, setConfirmUnlinkRowId] = useState<number | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  // Owner briefings draft form (hydrated ONLY on modal open transition so background polling never wipes user edits or feedback)
  const [briefForm, setBriefForm] = useState<Partial<BriefingsConfigDto>>({})
  const [sendFeedback, setSendFeedback] = useState<{ kind: string; ok: boolean; detail: string } | null>(null)
  const wasBriefingsOpenRef = useRef(false)

  const statusQ = useWhatsAppBaileysStatus(connectModal.open)
  const data = statusQ.data
  const isOwnerOrAdmin = Boolean(data?.is_owner_or_admin)
  const mySess = data?.mySession ?? null
  const companySess = (data?.allSessions ?? []).find(s => s.slot_key === 'company') ?? null
  const activeTargetSess = connectModal.slot === 'company' ? companySess : mySess

  useEffect(() => {
    if (connectModal.open) {
      setConfirmUnlink(false)
      setPrivacyDraft(connectModal.slot === 'company' ? 'company_full' : (mySess?.privacy_mode ?? 'personal_crm'))
    }
  }, [connectModal.open, connectModal.slot, mySess?.privacy_mode])

  useEffect(() => {
    if (!briefingsOpen) {
      wasBriefingsOpenRef.current = false
      setConfirmUnlinkRowId(null)
      return
    }
    if (!wasBriefingsOpenRef.current && data?.briefings) {
      wasBriefingsOpenRef.current = true
      setBriefForm({
        morning_enabled: data.briefings.morning_enabled,
        morning_time: data.briefings.morning_time,
        night_enabled: data.briefings.night_enabled,
        night_time: data.briefings.night_time,
        send_to_owner_self: data.briefings.send_to_owner_self,
        include_1030_attendance: data.briefings.include_1030_attendance,
        allow_baileys_automations: data.briefings.allow_baileys_automations,
        owner_numbers: data.briefings.owner_numbers,
      })
      setSendFeedback(null)
    }
  }, [briefingsOpen, data?.briefings])

  const refreshAll = async () => {
    await qc.invalidateQueries({ queryKey: ['wa-baileys-status'] })
    onRefreshThreads?.()
  }

  const startConnect = async (slot: 'mine' | 'company', opts?: { pairingPhone?: string; mode?: 'personal_crm' | 'company_full' }) => {
    setBusyAction('connect')
    try {
      await post('/api/whatsapp/baileys/connect', {
        slot,
        // Never send stale privacyDraft on connect/reconnect — preserve existing session mode unless explicitly changed
        ...(slot === 'company' ? { privacy_mode: 'company_full' } : opts?.mode ? { privacy_mode: opts.mode } : {}),
        pairing_phone: opts?.pairingPhone?.trim() || undefined,
      })
      await refreshAll()
      if (opts?.pairingPhone) {
        toast.ok('8-digit pairing code requested — enter it in WhatsApp Linked Devices.')
      }
    } catch (e: any) {
      toast.error(e.message || 'Could not start WhatsApp link')
    } finally {
      setBusyAction(null)
    }
  }

  const handleDisconnect = async (sessionId: number, logout: boolean) => {
    setBusyAction(logout ? 'unlink' : 'disconnect')
    try {
      await post('/api/whatsapp/baileys/disconnect', { sessionId, logout })
      setConfirmUnlink(false)
      await refreshAll()
      toast.ok(logout ? 'WhatsApp device unlinked and encrypted keys wiped.' : 'WhatsApp session paused.')
    } catch (e: any) {
      toast.error(e.message || 'Could not update session')
    } finally {
      setBusyAction(null)
    }
  }

  const handleUpdateSession = async (
    sessionId: number,
    payload: {
      label?: string
      privacy_mode?: 'personal_crm' | 'company_full'
      mode_locked?: boolean
      is_company_default?: boolean
      is_brief_sender?: boolean
    },
  ) => {
    setBusyAction(`patch-${sessionId}`)
    try {
      await patch(`/api/whatsapp/baileys/session/${sessionId}`, payload)
      await refreshAll()
      toast.ok('WhatsApp line settings saved.')
    } catch (e: any) {
      toast.error(e.message || 'Could not save line settings')
    } finally {
      setBusyAction(null)
    }
  }

  const handleSaveBriefings = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusyAction('save-brief')
    try {
      await put('/api/whatsapp/briefings/config', briefForm)
      await refreshAll()
      toast.ok('Owner Morning & Night briefing schedule saved.')
    } catch (err: any) {
      toast.error(err.message || 'Could not save briefing settings')
    } finally {
      setBusyAction(null)
    }
  }

  const handleSendBriefNow = async (kind: 'morning' | 'night') => {
    setBusyAction(`send-${kind}`)
    setSendFeedback(null)
    try {
      const res = await post<{ ok: boolean; sentTo: string[]; transport: string | null; errors: string[] }>('/api/whatsapp/briefings/send-now', { kind })
      if (res.ok) {
        const msg = `Sent ${kind} brief to ${res.sentTo.map(formatPhonePretty).join(', ')} via ${res.transport || 'WhatsApp'}.`
        setSendFeedback({ kind, ok: true, detail: msg })
        toast.ok(msg)
      } else {
        const msg = res.errors?.[0] || 'Connect Owner WhatsApp or Company SIM first.'
        setSendFeedback({ kind, ok: false, detail: msg })
        toast.error(msg)
      }
      await refreshAll()
    } catch (err: any) {
      setSendFeedback({ kind, ok: false, detail: err.message || 'Failed to send brief' })
      toast.error(err.message || 'Failed to send brief')
    } finally {
      setBusyAction(null)
    }
  }

  const copyPairingCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(formatPairingCode(code))
      setCopiedCode(true)
      toast.ok('Pairing code copied!')
      setTimeout(() => setCopiedCode(false), 2000)
    } catch {
      toast.error('Copy failed — please read the code manually.')
    }
  }

  const st = statusMeta(mySess?.status)
  const myPhone = formatPhonePretty(mySess?.phone_digits)
  const modeLockedForUser = Boolean(activeTargetSess?.mode_locked && !isOwnerOrAdmin) || connectModal.slot === 'company'

  return (
    <>
      {/* Top Connection Bar */}
      <div
        className={cls(
          'rounded-2xl border border-line bg-card',
          compact ? 'p-2.5 space-y-2' : 'mb-4 px-4 py-3 flex flex-wrap items-center justify-between gap-3',
        )}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className={cls('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold', st.badge)}>
            <span className={cls('size-2 rounded-full', st.dot)} />
            <span>
              {mySess?.status === 'connected' && myPhone ? `Connected · ${myPhone}` : st.label}
            </span>
          </span>

          {mySess && (
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-soft px-2.5 py-1 text-[11.5px] font-medium text-muted">
              {mySess.privacy_mode === 'company_full' ? (
                <>
                  <Building2 size={12} className="text-sky-600" />
                  Company SIM · Owner visibility
                </>
              ) : (
                <>
                  <ShieldCheck size={12} className="text-emerald-600" />
                  Personal SIM · CRM sync
                </>
              )}
              {Boolean(mySess.mode_locked) && <Lock size={11} className="text-amber-600 ml-0.5" />}
            </span>
          )}

          {!compact && data?.companyRelayConfigured && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-2.5 py-1 text-[11.5px] font-medium text-emerald-800 dark:text-emerald-300">
              <Link2 size={12} /> Company Relay Ready ($0)
            </span>
          )}
        </div>

        <div className={cls('flex flex-wrap items-center gap-2', compact ? 'justify-between' : '')}>
          <button
            type="button"
            className={cls('btn', mySess?.status === 'connected' ? 'outline' : 'green', compact ? 'sm' : '')}
            onClick={() => {
              setConnectModal({ open: true, slot: 'mine' })
              if (!mySess || mySess.status === 'disconnected' || mySess.status === 'logged_out' || mySess.status === 'error') {
                void startConnect('mine')
              }
            }}
          >
            <QrCode size={15} />
            {mySess?.status === 'connected' || mySess?.status === 'sleeping' ? 'Manage My WhatsApp' : 'Connect My WhatsApp (QR)'}
          </button>

          {isOwnerOrAdmin && (
            <button
              type="button"
              className={cls('btn outline', compact ? 'sm' : '')}
              onClick={() => setBriefingsOpen(true)}
            >
              <Bell size={15} />
              <span>Owner Briefings (2x) & Team SIMs</span>
              {data?.briefings && (
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-soft px-2 py-0.5 text-[11px] text-muted">
                  {data.briefings.morning_time} · {data.briefings.night_time}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Modal 1: Connect / Manage WhatsApp (QR & 8-digit Pairing Code) */}
      <NativeModal
        open={connectModal.open}
        onClose={() => setConnectModal(prev => ({ ...prev, open: false }))}
        titleId="wa-connect-modal-title"
        maxWidthClass="max-w-xl"
      >
        <div className="p-5 space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
            <div>
              <h2 id="wa-connect-modal-title" className="m-0 text-[18px] font-bold flex items-center gap-2">
                <Smartphone size={18} className="text-emerald-600" />
                {connectModal.slot === 'company' ? 'Link Shared Company Desk SIM' : 'Connect Your WhatsApp ($0 Free)'}
              </h2>
              <p className="m-0 mt-1 text-[13px] text-muted">
                {connectModal.slot === 'company'
                  ? 'Shared company phone used for blind Vault Lead messaging, automated reminders, and Owner briefings.'
                  : 'Link your existing personal or Business WhatsApp via Linked Devices — works with zero monthly fees.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConnectModal(prev => ({ ...prev, open: false }))}
              className="btn outline sm !px-2"
              aria-label="Close WhatsApp connection dialog"
            >
              <X size={16} />
            </button>
          </div>

          {/* Live session status strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-soft px-3.5 py-2.5 text-[13px]">
            <div className="flex items-center gap-2">
              <span className={cls('size-2.5 rounded-full', statusMeta(activeTargetSess?.status).dot)} />
              <b>{statusMeta(activeTargetSess?.status).label}</b>
              {activeTargetSess?.phone_digits && (
                <span className="font-mono text-muted">{formatPhonePretty(activeTargetSess.phone_digits)}</span>
              )}
            </div>
            {activeTargetSess?.last_error && (
              <span className="text-[12px] text-rose-600 dark:text-rose-400">{activeTargetSess.last_error}</span>
            )}
          </div>

          {/* Link method tabs (shown whenever not actively connected, or on user refresh) */}
          {activeTargetSess?.status !== 'connected' && (
            <div className="space-y-4">
              <div
                className="flex gap-2 border-b border-line pb-2"
                role="tablist"
                aria-label="WhatsApp linking method"
                onKeyDown={e => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    e.preventDefault()
                    setConnectTab(t => (t === 'qr' ? 'pairing' : 'qr'))
                  }
                }}
              >
                <button
                  id="wa-tab-qr"
                  type="button"
                  role="tab"
                  aria-selected={connectTab === 'qr'}
                  aria-controls="wa-panel-qr"
                  tabIndex={connectTab === 'qr' ? 0 : -1}
                  className={cls('btn sm', connectTab === 'qr' ? 'green' : 'outline')}
                  onClick={() => setConnectTab('qr')}
                >
                  <QrCode size={14} /> Scan QR Code
                </button>
                <button
                  id="wa-tab-pairing"
                  type="button"
                  role="tab"
                  aria-selected={connectTab === 'pairing'}
                  aria-controls="wa-panel-pairing"
                  tabIndex={connectTab === 'pairing' ? 0 : -1}
                  className={cls('btn sm', connectTab === 'pairing' ? 'green' : 'outline')}
                  onClick={() => setConnectTab('pairing')}
                >
                  <KeyRound size={14} /> Link with Phone Number (8-Digit Code)
                </button>
              </div>

              {connectTab === 'qr' ? (
                <div id="wa-panel-qr" role="tabpanel" aria-labelledby="wa-tab-qr" className="grid sm:grid-cols-[210px_1fr] gap-4 items-center">
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-line bg-white p-3 min-h-[200px]">
                    {activeTargetSess?.qrDataUrl ? (
                      <img
                        src={activeTargetSess.qrDataUrl}
                        alt="WhatsApp Linked Device QR code"
                        className="w-[184px] h-[184px] object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-center text-[12.5px] text-slate-600 px-2">
                        {busyAction === 'connect' || activeTargetSess?.status === 'connecting' ? (
                          <>
                            <Loader2 size={24} className="animate-spin text-emerald-600" />
                            <span>Generating live QR code…</span>
                          </>
                        ) : (
                          <>
                            <QrCode size={32} className="text-slate-400" />
                            <span>Click Generate QR to link this phone.</span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="space-y-2.5 text-[13px]">
                    <div className="font-semibold">How to connect in 15 seconds:</div>
                    <ol className="m-0 pl-5 space-y-1.5 text-muted">
                      <li>Open <b>WhatsApp</b> or <b>WhatsApp Business</b> on your phone.</li>
                      <li>Tap <b>Settings</b> (iPhone) or <b>⋮ Menu</b> (Android) → <b>Linked Devices</b>.</li>
                      <li>Tap <b>Link a Device</b> and scan this QR code.</li>
                    </ol>
                    <div className="pt-1 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn outline sm"
                        disabled={busyAction === 'connect'}
                        onClick={() => void startConnect(connectModal.slot)}
                      >
                        <RefreshCw size={14} className={busyAction === 'connect' ? 'animate-spin' : ''} />
                        {activeTargetSess?.qrDataUrl ? 'Refresh QR' : 'Generate QR'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div id="wa-panel-pairing" role="tabpanel" aria-labelledby="wa-tab-pairing" className="space-y-3 rounded-xl border border-line bg-soft p-4">
                  <label className="block text-[13px] font-semibold" htmlFor="wa-pairing-phone">
                    Your WhatsApp Phone Number (with country code, no +)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      id="wa-pairing-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="971501234567"
                      value={pairingPhone}
                      onChange={e => setPairingPhone(e.target.value)}
                      className="input flex-1 min-w-[200px]"
                    />
                    <button
                      type="button"
                      className="btn green"
                      disabled={busyAction === 'connect' || pairingPhone.replace(/\D/g, '').length < 7}
                      onClick={() => void startConnect(connectModal.slot, { pairingPhone })}
                    >
                      {busyAction === 'connect' ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
                      Get 8-Digit Code
                    </button>
                  </div>
                  {activeTargetSess?.pairingCode && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3">
                      <div>
                        <div className="text-[11.5px] uppercase tracking-wider text-emerald-700 dark:text-emerald-300 font-semibold">
                          Enter in WhatsApp → Linked Devices → Link with phone number
                        </div>
                        <div className="mt-1 font-mono text-[26px] font-bold tracking-[0.18em] text-emerald-900 dark:text-emerald-100">
                          {formatPairingCode(activeTargetSess.pairingCode)}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn outline sm"
                        onClick={() => void copyPairingCode(activeTargetSess.pairingCode!)}
                      >
                        {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                        {copiedCode ? 'Copied' : 'Copy Code'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SIM Privacy Mode Selector (semantic fieldset + legend) */}
          <fieldset className="border-0 p-0 m-0 space-y-2.5">
            <legend className="text-[13.5px] font-semibold mb-2 flex items-center gap-1.5">
              <Shield size={15} className="text-emerald-600" />
              SIM Privacy Mode
              {modeLockedForUser && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                  <Lock size={11} /> Locked
                </span>
              )}
            </legend>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <label
                className={cls(
                  'block rounded-xl border p-3 cursor-pointer transition',
                  privacyDraft === 'personal_crm' ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/30' : 'border-line bg-soft',
                  modeLockedForUser ? 'opacity-60 cursor-not-allowed' : '',
                )}
              >
                <div className="flex items-center gap-2 font-semibold text-[13.5px]">
                  <input
                    type="radio"
                    name="wa-privacy-mode"
                    value="personal_crm"
                    checked={privacyDraft === 'personal_crm'}
                    disabled={modeLockedForUser}
                    onChange={() => {
                      setPrivacyDraft('personal_crm')
                      if (activeTargetSess) void handleUpdateSession(activeTargetSess.id, { privacy_mode: 'personal_crm' })
                    }}
                  />
                  Personal SIM (Private + CRM Sync)
                </div>
                <p className="m-0 mt-1 text-[12px] text-muted">
                  Personal & family chats stay 100% private. Only chats matching SWK Leads/Clients attach to CRM.
                </p>
              </label>

              <label
                className={cls(
                  'block rounded-xl border p-3 cursor-pointer transition',
                  privacyDraft === 'company_full' ? 'border-sky-600 bg-sky-50/60 dark:bg-sky-950/30' : 'border-line bg-soft',
                  modeLockedForUser ? 'opacity-60 cursor-not-allowed' : '',
                )}
              >
                <div className="flex items-center gap-2 font-semibold text-[13.5px]">
                  <input
                    type="radio"
                    name="wa-privacy-mode"
                    value="company_full"
                    checked={privacyDraft === 'company_full'}
                    disabled={modeLockedForUser}
                    onChange={() => {
                      setPrivacyDraft('company_full')
                      if (activeTargetSess) void handleUpdateSession(activeTargetSess.id, { privacy_mode: 'company_full' })
                    }}
                  />
                  Company SIM (Full Owner Visibility)
                </div>
                <p className="m-0 mt-1 text-[12px] text-muted">
                  Company-issued SIM. Owner & Admin can view and reply directly; Operations Manager has view-only oversight.
                </p>
              </label>
            </div>
            {modeLockedForUser && connectModal.slot === 'mine' && (
              <p className="m-0 text-[12px] text-amber-700 dark:text-amber-300">
                This line is locked as a Company SIM by the Owner/Admin. Contact Owner Shabib or Admin to change it.
              </p>
            )}
          </fieldset>

          {/* Device action footer */}
          {activeTargetSess && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn outline sm"
                  disabled={busyAction !== null}
                  onClick={() => void startConnect(connectModal.slot)}
                >
                  <RefreshCw size={14} /> Reconnect
                </button>
                {activeTargetSess.status === 'connected' && (
                  <button
                    type="button"
                    className="btn outline sm"
                    disabled={busyAction !== null}
                    onClick={() => void handleDisconnect(activeTargetSess.id, false)}
                  >
                    <Power size={14} /> Disconnect
                  </button>
                )}
              </div>

              {!confirmUnlink ? (
                <button
                  type="button"
                  className="btn outline sm !text-rose-600 dark:!text-rose-400"
                  disabled={busyAction !== null}
                  onClick={() => setConfirmUnlink(true)}
                >
                  <Trash2 size={14} /> Unlink Device
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-rose-600 font-semibold">Wipe keys & unlink?</span>
                  <button
                    type="button"
                    className="btn sm !bg-rose-600 !text-white"
                    disabled={busyAction !== null}
                    onClick={() => void handleDisconnect(activeTargetSess.id, true)}
                  >
                    Confirm Unlink
                  </button>
                  <button type="button" className="btn outline sm" onClick={() => setConfirmUnlink(false)}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </NativeModal>

      {/* Modal 2: Owner 2x Daily Complete Briefings & Linked Team SIMs (Owner & Admin only) */}
      {isOwnerOrAdmin && (
        <NativeModal
          open={briefingsOpen}
          onClose={() => setBriefingsOpen(false)}
          titleId="wa-briefings-modal-title"
          maxWidthClass="max-w-4xl"
        >
          <div className="p-5 space-y-6">
            <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
              <div>
                <h2 id="wa-briefings-modal-title" className="m-0 text-[19px] font-bold flex items-center gap-2">
                  <Bell size={19} className="text-emerald-600" />
                  Owner Complete Briefings (2x Daily) & Linked Team SIMs
                </h2>
                <p className="m-0 mt-1 text-[13px] text-muted">
                  Configure automated Morning & Night complete company reports on WhatsApp and govern staff Company SIMs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBriefingsOpen(false)}
                className="btn outline sm !px-2"
                aria-label="Close Owner briefings dialog"
              >
                <X size={16} />
              </button>
            </div>

            {/* Section A: 2x Daily Complete Company Briefings */}
            <form onSubmit={handleSaveBriefings} className="space-y-4 rounded-2xl border border-line bg-soft/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 text-[15px] font-bold">2x Daily Complete Company Briefs (Dubai Time)</h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn outline sm"
                    disabled={busyAction !== null}
                    onClick={() => void handleSendBriefNow('morning')}
                  >
                    {busyAction === 'send-morning' ? <Loader2 size={14} className="animate-spin" /> : <Sun size={14} className="text-amber-500" />}
                    Send Morning Brief Now
                  </button>
                  <button
                    type="button"
                    className="btn outline sm"
                    disabled={busyAction !== null}
                    onClick={() => void handleSendBriefNow('night')}
                  >
                    {busyAction === 'send-night' ? <Loader2 size={14} className="animate-spin" /> : <Moon size={14} className="text-indigo-500" />}
                    Send Night Brief Now
                  </button>
                </div>
              </div>

              {sendFeedback && (
                <div
                  role="status"
                  className={cls(
                    'rounded-xl border px-3.5 py-2 text-[13px]',
                    sendFeedback.ok
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200',
                  )}
                >
                  {sendFeedback.detail}
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-line bg-card p-3 space-y-2">
                  <label className="flex items-center gap-2 font-semibold text-[13.5px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(briefForm.morning_enabled)}
                      onChange={e => setBriefForm(f => ({ ...f, morning_enabled: e.target.checked }))}
                    />
                    <Sun size={15} className="text-amber-500" />
                    Morning Complete Brief
                  </label>
                  <div className="flex items-center gap-2 text-[12.5px]">
                    <label htmlFor="wa-morning-time" className="text-muted">Time (05:00–11:30 Dubai):</label>
                    <input
                      id="wa-morning-time"
                      type="time"
                      min="05:00"
                      max="11:30"
                      value={briefForm.morning_time || '08:30'}
                      onChange={e => setBriefForm(f => ({ ...f, morning_time: e.target.value }))}
                      className="input !w-auto !min-h-[34px]"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-line bg-card p-3 space-y-2">
                  <label className="flex items-center gap-2 font-semibold text-[13.5px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(briefForm.night_enabled)}
                      onChange={e => setBriefForm(f => ({ ...f, night_enabled: e.target.checked }))}
                    />
                    <Moon size={15} className="text-indigo-500" />
                    Night Complete Brief
                  </label>
                  <div className="flex items-center gap-2 text-[12.5px]">
                    <label htmlFor="wa-night-time" className="text-muted">Time (17:00–23:30 Dubai):</label>
                    <input
                      id="wa-night-time"
                      type="time"
                      min="17:00"
                      max="23:30"
                      value={briefForm.night_time || '20:30'}
                      onChange={e => setBriefForm(f => ({ ...f, night_time: e.target.value }))}
                      className="input !w-auto !min-h-[34px]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5 text-[13px]">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={Boolean(briefForm.send_to_owner_self)}
                    onChange={e => setBriefForm(f => ({ ...f, send_to_owner_self: e.target.checked }))}
                  />
                  <span>
                    <b>Deliver to Owner’s linked WhatsApp (“Message Yourself”)</b>
                    <span className="block text-[11.5px] text-muted">Works automatically even if only Owner’s own phone is linked.</span>
                  </span>
                </label>

                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={Boolean(briefForm.include_1030_attendance)}
                    onChange={e => setBriefForm(f => ({ ...f, include_1030_attendance: e.target.checked }))}
                  />
                  <span>
                    <b>Include 10:30 AM Attendance Report (Mon–Sat)</b>
                    <span className="block text-[11.5px] text-muted">Late after 10:05 AM, field GPS check-ins, and repeat-late flags.</span>
                  </span>
                </label>

                <label className="flex items-start gap-2 cursor-pointer sm:col-span-2">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={Boolean(briefForm.allow_baileys_automations)}
                    onChange={e => setBriefForm(f => ({ ...f, allow_baileys_automations: e.target.checked }))}
                  />
                  <span>
                    <b>Allow automated client reminders over Dedicated Company Desk SIM</b>
                    <span className="block text-[11.5px] text-muted">Used for overdue invoice reminders, deal milestones & scheduled drafts when Meta Cloud API is not set (never sends from personal or staff phones).</span>
                  </span>
                </label>
              </div>

              <div className="grid sm:grid-cols-[1fr_auto] gap-2.5 items-end">
                <div>
                  <label htmlFor="wa-owner-numbers" className="block text-[12.5px] font-semibold mb-1">
                    Additional Owner / Leadership WhatsApp Numbers (comma-separated, e.g. 971501234567)
                  </label>
                  <input
                    id="wa-owner-numbers"
                    type="text"
                    placeholder="971501000001"
                    value={briefForm.owner_numbers ?? ''}
                    onChange={e => setBriefForm(f => ({ ...f, owner_numbers: e.target.value }))}
                    className="input"
                  />
                </div>
                <button type="submit" className="btn green" disabled={busyAction === 'save-brief'}>
                  {busyAction === 'save-brief' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                  Save Briefing Settings
                </button>
              </div>

              {data?.briefings && (
                <div className="text-[12px] text-muted flex flex-wrap gap-x-4 gap-y-1">
                  <span><b>Sender:</b> {data.briefings.resolved_sender || 'None connected yet'}</span>
                  <span>
                    <b>Recipients:</b>{' '}
                    {data.briefings.resolved_recipients.length
                      ? data.briefings.resolved_recipients.map(formatPhonePretty).join(', ')
                      : 'Link Owner phone or add a number above'}
                  </span>
                </div>
              )}

              {data?.briefings && (
                <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
                  <details className="rounded-xl border border-line bg-card p-3">
                    <summary className="cursor-pointer text-[13px] font-semibold">Preview Morning Brief</summary>
                    <pre className="mt-2 mb-0 max-h-56 overflow-auto whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-ink">
                      {data.briefings.morning_preview}
                    </pre>
                  </details>
                  <details className="rounded-xl border border-line bg-card p-3">
                    <summary className="cursor-pointer text-[13px] font-semibold">Preview Night Brief</summary>
                    <pre className="mt-2 mb-0 max-h-56 overflow-auto whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-ink">
                      {data.briefings.night_preview}
                    </pre>
                  </details>
                </div>
              )}
            </form>

            {/* Section B: Dedicated Company Desk SIM & Linked Team Lines */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="m-0 text-[15px] font-bold flex items-center gap-2">
                    <Users size={16} className="text-sky-600" />
                    Linked Team & Company Desk SIMs
                  </h3>
                  <p className="m-0 text-[12px] text-muted">
                    Lock company-issued staff phones to “Company SIM” for direct Owner/Admin reply access & Manager view-only oversight.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn green sm"
                  onClick={() => {
                    setBriefingsOpen(false)
                    setConnectModal({ open: true, slot: 'company' })
                    if (!companySess || companySess.status !== 'connected') {
                      void startConnect('company')
                    }
                  }}
                >
                  <Building2 size={14} />
                  {companySess?.status === 'connected' ? 'Manage Dedicated Company SIM' : 'Link Dedicated Company SIM (QR)'}
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-left text-[12.5px] border-collapse">
                  <thead className="bg-soft text-muted">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Line / Staff</th>
                      <th className="px-3 py-2 font-semibold">Phone & Status</th>
                      <th className="px-3 py-2 font-semibold">SIM Mode</th>
                      <th className="px-3 py-2 font-semibold">Lock</th>
                      <th className="px-3 py-2 font-semibold">Brief Sender</th>
                      <th className="px-3 py-2 font-semibold">Company Default</th>
                      <th className="px-3 py-2 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {(data?.allSessions ?? []).length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-muted">
                          No WhatsApp phones linked yet. Click “Connect My WhatsApp (QR)” or “Link Dedicated Company SIM (QR)”.
                        </td>
                      </tr>
                    )}
                    {(data?.allSessions ?? []).map(s => {
                      const sm = statusMeta(s.status)
                      const isCompanySlot = s.slot_key === 'company'
                      return (
                        <tr key={s.id} className="bg-card">
                          <td className="px-3 py-2.5">
                            <div className="font-semibold flex items-center gap-1.5">
                              {isCompanySlot && <Building2 size={13} className="text-emerald-600" />}
                              {s.label}
                            </div>
                            <div className="text-[11px] text-muted">{s.owner_name || 'Shared Company Desk'}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-mono text-[12px]">{formatPhonePretty(s.phone_digits) || '—'}</div>
                            <span className={cls('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold mt-0.5', sm.badge)}>
                              <span className={cls('size-1.5 rounded-full', sm.dot)} />
                              {sm.label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              aria-label={`SIM privacy mode for ${s.label}`}
                              value={s.privacy_mode}
                              disabled={isCompanySlot || busyAction === `patch-${s.id}`}
                              onChange={e =>
                                void handleUpdateSession(s.id, {
                                  privacy_mode: e.target.value as 'personal_crm' | 'company_full',
                                })
                              }
                              className="input !min-h-[30px] !py-1 !text-[12px]"
                            >
                              <option value="personal_crm">Personal (CRM sync)</option>
                              <option value="company_full">Company (Owner view & reply)</option>
                            </select>
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="checkbox"
                              aria-label={`Lock SIM mode for ${s.label}`}
                              checked={Boolean(s.mode_locked)}
                              disabled={isCompanySlot || busyAction === `patch-${s.id}`}
                              onChange={e => void handleUpdateSession(s.id, { mode_locked: e.target.checked })}
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="checkbox"
                              aria-label={`Use ${s.label} as Owner briefing sender`}
                              checked={Boolean(s.is_brief_sender)}
                              disabled={busyAction === `patch-${s.id}`}
                              onChange={e => void handleUpdateSession(s.id, { is_brief_sender: e.target.checked })}
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="checkbox"
                              aria-label={`Use ${s.label} as Company default relay`}
                              checked={Boolean(s.is_company_default)}
                              disabled={!isCompanySlot || busyAction === `patch-${s.id}`}
                              title={isCompanySlot ? 'Dedicated Company Desk relay' : 'Only the shared Company Desk slot can serve as the Company default relay'}
                              onChange={e => void handleUpdateSession(s.id, { is_company_default: e.target.checked })}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1.5">
                            {s.can_view && (
                              <button
                                type="button"
                                className="btn outline sm"
                                onClick={() => {
                                  onSelectScope(`session:${s.id}`)
                                  setBriefingsOpen(false)
                                }}
                              >
                                <Send size={12} /> Open Inbox
                              </button>
                            )}
                            {confirmUnlinkRowId === s.id ? (
                              <>
                                <button
                                  type="button"
                                  className="btn sm !bg-rose-600 !text-white"
                                  disabled={busyAction !== null}
                                  onClick={() => {
                                    setConfirmUnlinkRowId(null)
                                    void handleDisconnect(s.id, true)
                                  }}
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  className="btn outline sm"
                                  onClick={() => setConfirmUnlinkRowId(null)}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn outline sm !text-rose-600 dark:!text-rose-400"
                                disabled={busyAction !== null}
                                onClick={() => setConfirmUnlinkRowId(s.id)}
                              >
                                Unlink
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </NativeModal>
      )}
    </>
  )
}
