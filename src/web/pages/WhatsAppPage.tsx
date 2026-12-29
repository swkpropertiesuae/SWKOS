import { AIWriting } from '../components/AIWriting'
import { WhatsAppLinkManager, useWhatsAppBaileysStatus } from '../components/WhatsAppLinkManager'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Eye, Lock, MessageCircle, Plus, RefreshCw, Send, Settings2 } from 'lucide-react'
import { get, post } from '../lib/api'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'
import { PageHeader, Loading, ErrorBox, Empty } from '../ui/kit'
import { cls, fmtIsoStamp } from '../lib/format'
import { dubaiTime } from '@shared/dates'

function isVaultWaId(id: string | null | undefined): boolean {
  return String(id || '').toLowerCase().startsWith('vault:')
}

function normalizeNewChatDigits(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.startsWith('+')) return trimmed.slice(1).replace(/\D/g, '')
  let d = trimmed.replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.startsWith('0') && d.length === 10) return '971' + d.slice(1)
  if (d.length === 9 && d.startsWith('5')) return '971' + d
  return d
}

export function WhatsAppPage() {
  const { can } = useMeta()
  const toast = useToast()
  const canCrmView = can('crm', 'view')
  const canAdmin = can('admin', 'view')
  const baileysStatus = useWhatsAppBaileysStatus()

  const [scope, setScope] = useState<string>(() => (canCrmView ? 'company' : 'mine'))
  const [sel, setSel] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [syncingThread, setSyncingThread] = useState(false)
  const [newNo, setNewNo] = useState('')
  const drafts = useRef<Record<string, string>>({})
  const end = useRef<HTMLDivElement>(null)

  // If user has no CRM view and scope somehow starts as 'company', keep them on 'mine' unless they explicitly switch
  const th = useQuery({
    queryKey: ['wa-threads', scope],
    queryFn: () => get<any>('/api/whatsapp/threads', { scope }),
    refetchInterval: 8000,
  })
  const msgs = useQuery({
    queryKey: ['wa-thread', scope, sel],
    enabled: Boolean(sel),
    queryFn: () => get<any[]>(`/api/whatsapp/thread/${encodeURIComponent(sel!)}`, { scope }),
    refetchInterval: 5000,
  })

  const switchScope = (next: string) => {
    if (sel) drafts.current[`${scope}:${sel}`] = text
    setScope(next)
    setSel(null)
    setText('')
  }

  const choose = (number: string) => {
    if (sel) drafts.current[`${scope}:${sel}`] = text
    setSel(number)
    setText(drafts.current[`${scope}:${number}`] || '')
  }

  useEffect(() => {
    end.current?.scrollIntoView()
  }, [msgs.data])

  useEffect(() => {
    const list = th.data?.threads ?? []
    if (!sel && list.length) {
      setSel(list[0].wa_id)
    } else if (sel && list.length && !list.some((t: any) => t.wa_id === sel) && !/^\d{7,}$/.test(sel)) {
      setSel(list[0].wa_id)
    }
  }, [th.data, sel])

  const send = async () => {
    if (!sel || !text.trim() || busy) return
    setBusy(true)
    try {
      const sessionId = scope.startsWith('session:') ? Number(scope.slice('session:'.length)) : undefined
      const res = await post<any>('/api/whatsapp/send', {
        to: sel,
        text: text.trim(),
        scope,
        session_id: sessionId,
      })
      if (res && res.ok === false) {
        toast.error(res.error || 'Message could not be sent')
      } else {
        drafts.current[`${scope}:${sel}`] = ''
        setText('')
        void msgs.refetch()
        void th.refetch()
      }
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const syncThreadToCrm = async (waId: string) => {
    setSyncingThread(true)
    try {
      const r = await post<{ ok: boolean; updated: number }>('/api/whatsapp/baileys/sync-thread', { waId })
      toast.ok(`Synced ${r.updated} message${r.updated === 1 ? '' : 's'} to CRM.`)
      void th.refetch()
      void msgs.refetch()
    } catch (e: any) {
      toast.error(e.message || 'Create a Lead or Client Contact for this number first.')
    } finally {
      setSyncingThread(false)
    }
  }

  const teamSessions = baileysStatus.data?.teamSessions ?? []
  const cur = (th.data?.threads ?? []).find((t: any) => t.wa_id === sel)
  const selIsVault = isVaultWaId(sel) || Boolean(cur?.is_vault_masked)
  const canReply = th.data?.can_reply !== false
  const canReplyHere = canReply || (scope === 'company' && selIsVault)
  const canMessageAnyNumber = th.data?.can_message_any_number !== false
  const isSessionScope = scope.startsWith('session:')
  const inspectedSession = isSessionScope
    ? [...teamSessions, ...(baileysStatus.data?.allSessions ?? [])].find(s => s.id === Number(scope.slice('session:'.length)))
    : null
  const isCloudOnly = scope === 'company' && Boolean(th.data?.cloud_api_configured)

  return (
    <div className="fade-in">
      <PageHeader
        icon={<MessageCircle size={20} />}
        title="WhatsApp"
        subtitle="Connect your personal or company WhatsApp free by QR code, manage CRM chats & Owner briefings."
        actions={canAdmin ? <Link className="btn outline" to="/admin/integrations"><Settings2 /> Cloud API & Integrations</Link> : undefined}
      />

      <WhatsAppLinkManager
        activeScope={scope}
        onSelectScope={switchScope}
        onRefreshThreads={() => {
          void th.refetch()
          void msgs.refetch()
        }}
      />

      {/* Scope Switcher Bar */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={cls('btn sm', scope === 'mine' ? 'green' : 'outline')}
          onClick={() => switchScope('mine')}
        >
          My WhatsApp
        </button>
        <button
          type="button"
          className={cls('btn sm', scope === 'company' ? 'green' : 'outline')}
          onClick={() => switchScope('company')}
        >
          {canCrmView ? 'Company & CRM' : 'Assigned Vault Leads'}
        </button>
        {teamSessions.length > 0 && (
          <select
            aria-label="Inspect Team Company SIM"
            className={cls('input !w-auto !min-h-[34px] !py-1 !text-[13px]', isSessionScope ? 'border-emerald-600 font-semibold' : '')}
            value={isSessionScope ? scope : ''}
            onChange={e => {
              if (e.target.value) switchScope(e.target.value)
            }}
          >
            <option value="">Team Company SIMs ({teamSessions.length})…</option>
            {teamSessions.map(s => (
              <option key={s.id} value={`session:${s.id}`}>
                {s.label}{s.owner_name && s.slot_key !== 'company' ? ` (${s.owner_name})` : ''}{s.can_reply ? ' · View & Reply' : ' · View-only'}
              </option>
            ))}
          </select>
        )}
      </div>

      {th.error ? (
        <ErrorBox error={th.error} onRetry={() => void th.refetch()} />
      ) : !th.data ? (
        <Loading />
      ) : (
        <>
          {!th.data.configured && (
            <div className="mb-4 p-3.5 rounded-xl border border-line bg-soft text-[13.5px]">
              {scope === 'mine' ? (
                <>Your WhatsApp phone is not linked yet. Click <b>Connect My WhatsApp (QR)</b> above to scan from WhatsApp → Linked Devices ($0 forever).</>
              ) : (
                <>
                  No Company WhatsApp relay is connected yet.
                  {canAdmin ? (
                    <> Link a <b>Dedicated Company SIM</b> in <b>Owner Briefings & Team SIMs</b> above (free) or configure <Link className="underline" to="/admin/integrations">Meta Cloud API</Link>.</>
                  ) : (
                    ' Contact the Owner or an administrator to connect a Company WhatsApp line.'
                  )}
                </>
              )}
            </div>
          )}

          <div className="card grid md:grid-cols-[330px_1fr] min-h-[540px] overflow-hidden">
            <div className="border-b md:border-b-0 md:border-r border-line overflow-auto max-h-[70vh]">
              {canMessageAnyNumber && (
                <div className="p-2 flex gap-2 border-b border-line">
                  <input
                    className="input !min-h-[34px]"
                    inputMode="tel"
                    placeholder="New chat: e.g. 0501234567"
                    value={newNo}
                    onChange={e => setNewNo(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn outline sm"
                    disabled={busy || normalizeNewChatDigits(newNo).length < 7}
                    onClick={() => {
                      choose(normalizeNewChatDigits(newNo))
                      setNewNo('')
                    }}
                    aria-label="Open new WhatsApp chat"
                  >
                    <Plus size={15} />
                  </button>
                </div>
              )}

              {th.data.threads.length === 0 && (
                <Empty
                  title="No conversations yet"
                  hint={scope === 'mine' ? 'Your linked WhatsApp chats will appear here as messages arrive.' : 'Synced CRM and Company line chats appear here.'}
                />
              )}

              {th.data.threads.map((t: any) => {
                const isVault = isVaultWaId(t.wa_id) || Boolean(t.is_vault_masked)
                return (
                  <button
                    key={t.wa_id}
                    type="button"
                    className={cls(
                      'w-full text-start px-3 py-2.5 border-0 border-b border-line cursor-pointer block',
                      sel === t.wa_id ? 'bg-mint' : 'bg-transparent hover:bg-soft',
                    )}
                    disabled={busy}
                    onClick={() => choose(t.wa_id)}
                  >
                    <div className="flex items-center gap-1.5">
                      {isVault && <Lock size={12} className="shrink-0 text-sky-600" />}
                      <b className="text-[14px] flex-1 truncate">{t.name || (isVault ? `Vault Lead ${String(t.wa_id).slice(6)}` : '+' + t.wa_id)}</b>
                      <span className="text-[11px] text-muted shrink-0">{fmtIsoStamp(t.at)}</span>
                    </div>
                    <div className="text-[12.5px] text-muted truncate mt-0.5">
                      {t.direction === 'out' ? '✓ ' : ''}{t.last}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {scope === 'company' && t.line_label && (
                        <span className="inline-block rounded-full bg-soft border border-line px-2 py-0.5 text-[10.5px] text-muted">
                          {t.line_label}
                        </span>
                      )}
                      {scope === 'mine' && (
                        <span
                          className={cls(
                            'inline-block rounded-full px-2 py-0.5 text-[10.5px] font-medium',
                            t.crm_synced
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-soft text-muted',
                          )}
                        >
                          {t.crm_synced ? 'CRM synced' : 'Private'}
                        </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="flex flex-col min-h-[420px]">
              {sel ? (
                <>
                  <div className="px-4 py-2.5 border-b border-line flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display font-bold flex items-center gap-2">
                        <span className="truncate">{cur?.name || (selIsVault ? `Vault Lead ${sel.slice(6)}` : '+' + sel)}</span>
                        {inspectedSession && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 px-2 py-0.5 text-[11px] font-medium text-sky-800 dark:text-sky-200">
                            {inspectedSession.label}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted font-normal">
                        {selIsVault ? '•••••••••• (Vault Masked)' : `+${sel}${cur?.party ? ' · ' + cur.party : ''}`}
                      </div>
                    </div>

                    {scope === 'mine' && cur?.can_sync_to_crm && (
                      <button
                        type="button"
                        className="btn outline sm"
                        disabled={syncingThread}
                        onClick={() => void syncThreadToCrm(sel)}
                      >
                        <RefreshCw size={13} className={syncingThread ? 'animate-spin' : ''} />
                        Sync to CRM
                      </button>
                    )}
                  </div>

                  <div className="flex-1 overflow-auto p-4 grid gap-2 content-start bg-soft max-h-[56vh]">
                    {msgs.error ? (
                      <ErrorBox error={msgs.error} onRetry={() => void msgs.refetch()} />
                    ) : (
                      (msgs.data ?? []).map((m: any) => (
                        <div
                          key={m.id}
                          className={cls(
                            'max-w-[78%] rounded-2xl px-3.5 py-2 text-[14px] whitespace-pre-wrap',
                            m.direction === 'out'
                              ? 'justify-self-end bg-[#d7f5e3] dark:bg-emerald-950/50 border border-[#dbe8f1] dark:border-emerald-800'
                              : 'bg-card border border-line',
                          )}
                        >
                          {m.body}
                          <div className="text-[10.5px] text-muted mt-1 flex flex-wrap gap-2 justify-end items-center">
                            {scope === 'company' && m.line_label && (
                              <span className="rounded bg-soft px-1.5 py-0.5 text-[10px]">{m.line_label}</span>
                            )}
                            {m.origin && m.origin !== 'customer' && m.origin !== 'unknown' && <span>{m.origin}</span>}
                            <span>{m.at && dubaiTime(m.at).slice(11, 16)}</span>
                            {m.direction === 'out' && <span className={m.status === 'failed' ? 'text-[#b4232f]' : ''}>{m.status}</span>}
                          </div>
                          {m.error && <div className="text-[11px] text-[#b4232f] mt-0.5">{m.error}</div>}
                        </div>
                      ))
                    )}
                    <div ref={end} />
                  </div>

                  {!canReplyHere ? (
                    <div className="p-3.5 border-t border-line bg-soft flex items-center gap-2 text-[13px] text-muted">
                      <Eye size={15} className="shrink-0 text-sky-600" />
                      <span>
                        {isSessionScope
                          ? 'View-only oversight mode — only Owner & Admin can reply directly from a staff member’s Company SIM.'
                          : 'You have view-only access on this line. Switch to My WhatsApp or open an assigned Vault Lead to reply.'}
                      </span>
                    </div>
                  ) : (
                    <>
                      <form
                        className="p-3 border-t border-line"
                        onSubmit={e => {
                          e.preventDefault()
                          void send()
                        }}
                      >
                        <textarea
                          className="textarea"
                          aria-label="WhatsApp message"
                          rows={3}
                          maxLength={4096}
                          disabled={busy}
                          placeholder={
                            selIsVault
                              ? 'Send blind masked WhatsApp reply via Company line…'
                              : isSessionScope && inspectedSession
                                ? `Reply directly from ${inspectedSession.label}…`
                                : 'Type a message… (Enter to send, Shift+Enter for new line)'
                          }
                          value={text}
                          onChange={e => setText(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                              e.preventDefault()
                              void send()
                            }
                          }}
                        />
                        {canCrmView && (
                          <AIWriting
                            key={`${scope}:${sel}`}
                            value={text}
                            onChange={setText}
                            module="crm"
                            label="WhatsApp message"
                            kind="whatsapp"
                            maxLength={4096}
                            disabled={busy}
                          />
                        )}
                        <button className="btn green" disabled={busy || !th.data.configured || !text.trim()}>
                          <Send size={15} /> Send
                        </button>
                      </form>
                      <div className="px-3 pb-2 text-[11.5px] text-muted">
                        {isCloudOnly
                          ? 'Meta Cloud API allows free-text replies within 24 hours of the customer’s last message; otherwise use an approved template.'
                          : 'Connected via WhatsApp Linked Device ($0/mo · no 24-hour window · keep messages 1-to-1).'}
                      </div>
                    </>
                  )}
                </>
              ) : (
                <Empty title="Select a conversation" />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
