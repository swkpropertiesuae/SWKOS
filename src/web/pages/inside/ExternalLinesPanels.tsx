import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Eye, Loader2, Lock, MessageCircle, PhoneCall, Plus, RefreshCw, Send, Settings2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { get, post } from '../../lib/api'
import { useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { fmtIsoStamp } from '../../lib/format'
import { dubaiTime } from '@shared/dates'
import { WhatsAppLinkManager, useWhatsAppBaileysStatus } from '../../components/WhatsAppLinkManager'

const EmailPage = lazy(() => import('../EmailPage'))
const PhonePage = lazy(() => import('../swk/PhonePage'))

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

/**
 * Native WhatsApp 2-pane workspace embedded cleanly inside the Standalone Inside App.
 * Supports Linked-Device Baileys QR phones (Personal SIM / Company SIM), Meta Cloud API,
 * Owner/Admin Company SIM replies, Manager view-only oversight, and masked Vault Lead threads.
 */
export function InsideWhatsAppPanel({
  canAdmin,
  onCallViaPbx,
}: {
  canAdmin: boolean
  onCallViaPbx: (phone: string) => void
}) {
  const { can } = useMeta()
  const toast = useToast()
  const canCrmView = can('crm', 'view')
  const baileysStatus = useWhatsAppBaileysStatus()

  const [scope, setScope] = useState<string>(() => (canCrmView ? 'company' : 'mine'))
  const [sel, setSel] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [newNo, setNewNo] = useState('')
  const [busy, setBusy] = useState(false)
  const [syncingThread, setSyncingThread] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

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
    setScope(next)
    setSel(null)
    setText('')
  }

  useEffect(() => {
    const list = th.data?.threads ?? []
    if (!sel && list.length) {
      setSel(list[0].wa_id)
    } else if (sel && list.length && !list.some((t: any) => t.wa_id === sel) && !/^\d{7,}$/.test(sel)) {
      setSel(list[0].wa_id)
    }
  }, [th.data, sel])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs.data?.length])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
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
        setText('')
        void msgs.refetch()
        void th.refetch()
      }
    } catch (err: any) {
      toast.error(err.message)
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
    } catch (err: any) {
      toast.error(err.message || 'Create a Lead or Client Contact for this number first.')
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

  return (
    <div className="grid h-full min-h-0 grid-cols-1 md:grid-cols-[350px_minmax(0,1fr)] bg-[#eef3f7] dark:bg-[#111b23]">
      <aside className={`flex min-h-0 flex-col border-r border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] ${sel ? 'hidden md:flex' : 'flex'}`}>
        <div className="border-b border-[#dce7ee] dark:border-[#21282e] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">External Line</div>
              <h2 className="m-0 text-[19px] font-semibold tracking-tight text-[#1d2932] dark:text-[#f1f3f5]">WhatsApp</h2>
            </div>
            {canAdmin && (
              <Link
                to="/admin/integrations"
                target="_blank"
                className="inline-flex size-8 items-center justify-center rounded-xl border border-[#dce7ee] dark:border-[#273037] text-[#394753] dark:text-slate-300 no-underline hover:bg-[#eef3f7]"
                title="WhatsApp Cloud API settings"
              >
                <Settings2 size={15} />
              </Link>
            )}
          </div>

          <WhatsAppLinkManager
            compact
            activeScope={scope}
            onSelectScope={switchScope}
            onRefreshThreads={() => {
              void th.refetch()
              void msgs.refetch()
            }}
          />

          {/* Scope switcher */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => switchScope('mine')}
              className={`h-8 rounded-lg border px-2.5 text-[12px] font-semibold cursor-pointer ${
                scope === 'mine'
                  ? 'border-emerald-700 bg-[#166534] text-white'
                  : 'border-[#dce7ee] dark:border-[#273037] bg-transparent text-[#394753] dark:text-slate-200'
              }`}
            >
              My WhatsApp
            </button>
            <button
              type="button"
              onClick={() => switchScope('company')}
              className={`h-8 rounded-lg border px-2.5 text-[12px] font-semibold cursor-pointer ${
                scope === 'company'
                  ? 'border-emerald-700 bg-[#166534] text-white'
                  : 'border-[#dce7ee] dark:border-[#273037] bg-transparent text-[#394753] dark:text-slate-200'
              }`}
            >
              {canCrmView ? 'Company & CRM' : 'Vault Leads'}
            </button>
            {teamSessions.length > 0 && (
              <select
                aria-label="Team Company SIM"
                value={isSessionScope ? scope : ''}
                onChange={e => {
                  if (e.target.value) switchScope(e.target.value)
                }}
                className="h-8 min-w-0 flex-1 rounded-lg border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-2 text-[12px] text-[#1d2932] dark:text-[#f1f3f5]"
              >
                <option value="">Team SIMs ({teamSessions.length})…</option>
                {teamSessions.map(s => (
                  <option key={s.id} value={`session:${s.id}`}>
                    {s.label}{s.can_reply ? '' : ' (View-only)'}
                  </option>
                ))}
              </select>
            )}
          </div>

          {canMessageAnyNumber && (
            <div className="flex gap-1.5">
              <input
                value={newNo}
                inputMode="tel"
                onChange={e => setNewNo(e.target.value)}
                placeholder="New chat: 0501234567"
                className="h-9 min-w-0 flex-1 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3 text-[13px] text-[#1d2932] dark:text-[#f1f3f5] outline-none"
              />
              <button
                type="button"
                disabled={normalizeNewChatDigits(newNo).length < 7}
                onClick={() => {
                  setSel(normalizeNewChatDigits(newNo))
                  setNewNo('')
                }}
                className="inline-flex h-9 items-center gap-1 rounded-xl border-0 bg-[#166534] px-3 text-[12.5px] font-semibold text-white cursor-pointer disabled:opacity-45"
              >
                <Plus size={14} /> Open
              </button>
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {th.isLoading && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-[#6B7280]" /></div>}
          {th.error && (
            <div role="alert" className="m-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-[12.5px] text-rose-800 dark:text-rose-200 space-y-2">
              <div>{(th.error as any)?.message || 'Could not load WhatsApp conversations.'}</div>
              <button type="button" onClick={() => void th.refetch()} className="rounded-lg border border-rose-300 dark:border-rose-700 bg-transparent px-2.5 py-1 text-[11.5px] font-semibold cursor-pointer">
                Retry
              </button>
            </div>
          )}
          {!th.isLoading && !th.error && (th.data?.threads ?? []).length === 0 && (
            <div className="p-6 text-center text-[13px] text-[#6B7280]">
              {scope === 'mine' ? 'Link your WhatsApp above to view and reply to chats here.' : 'No conversations yet.'}
            </div>
          )}
          {(th.data?.threads ?? []).map((t: any) => {
            const isVault = isVaultWaId(t.wa_id) || Boolean(t.is_vault_masked)
            return (
              <button
                key={t.wa_id}
                type="button"
                onClick={() => setSel(t.wa_id)}
                className={`block w-full border-0 border-b border-[#edf3f7] dark:border-[#21282e] px-4 py-3 text-left transition cursor-pointer ${
                  sel === t.wa_id ? 'bg-[#eef3f7] dark:bg-[#182632]' : 'bg-transparent hover:bg-[#FAFAF8] dark:hover:bg-[#182632]/60'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {isVault && <Lock size={12} className="shrink-0 text-[#2f5f8f]" />}
                  <span className="truncate text-[14.5px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">
                    {t.name || (isVault ? `Vault Lead ${String(t.wa_id).slice(6)}` : '+' + t.wa_id)}
                  </span>
                  <span className="ml-auto shrink-0 text-[11px] text-[#6B7280]">{fmtIsoStamp(t.at)}</span>
                </div>
                <div className="mt-0.5 truncate text-[12.5px] text-[#6B7280] dark:text-[#5fbaef]">
                  {t.direction === 'out' ? '✓ ' : ''}{t.last}
                </div>
                {scope === 'company' && t.line_label && (
                  <div className="mt-1">
                    <span className="inline-block rounded-full bg-[#eef3f7] dark:bg-[#111b23] px-2 py-0.5 text-[10px] text-[#6B7280]">
                      {t.line_label}
                    </span>
                  </div>
                )}
              </button>
            )
          })}
        </div>
      </aside>

      <section className={`flex min-h-0 flex-col overflow-hidden ${sel ? 'flex' : 'hidden md:flex'}`}>
        {th.data && !th.data.configured && (
          <div className="flex items-center justify-between gap-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 px-4 py-2.5 text-[12.5px] text-amber-900 dark:text-amber-200">
            <span>
              {scope === 'mine'
                ? 'Scan QR code in “Connect My WhatsApp (QR)” to link your phone ($0/month).'
                : 'No Company WhatsApp relay connected yet. Link a Dedicated Company SIM or configure Meta Cloud API.'}
            </span>
          </div>
        )}

        {sel ? (
          <>
            <header className="flex items-center gap-3 border-b border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] px-4 py-3">
              <button
                type="button"
                onClick={() => setSel(null)}
                className="md:hidden flex size-8 items-center justify-center rounded-lg border border-[#dce7ee] bg-transparent text-[#1d2932] dark:text-white cursor-pointer"
                aria-label="Back to WhatsApp threads"
              >
                <ArrowLeft size={16} />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[15.5px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">
                    {cur?.name || (selIsVault ? `Vault Lead ${sel.slice(6)}` : '+' + sel)}
                  </span>
                  {selIsVault && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#35aded]/20 px-2 py-0.5 text-[10.5px] font-semibold text-[#096ca3] dark:text-[#b9dcf2]">
                      <Lock size={10} /> Hardcoded Masked
                    </span>
                  )}
                </div>
                <div className="font-mono text-[12px] text-[#6B7280]">
                  {selIsVault ? '•••••••••• (Vault Masked)' : `+${sel}${cur?.party ? ` · ${cur.party}` : ''}`}
                </div>
              </div>
              {scope === 'mine' && cur?.can_sync_to_crm && (
                <button
                  type="button"
                  disabled={syncingThread}
                  onClick={() => void syncThreadToCrm(sel)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-transparent px-3 text-[12px] font-semibold text-[#1d2932] dark:text-slate-100 cursor-pointer"
                >
                  <RefreshCw size={13} className={syncingThread ? 'animate-spin' : ''} /> Sync to CRM
                </button>
              )}
              <button
                type="button"
                onClick={() => onCallViaPbx(selIsVault ? sel : `+${sel}`)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border-0 bg-[#166534] px-3 text-[12.5px] font-semibold text-white hover:bg-[#14532d] cursor-pointer"
              >
                <PhoneCall size={14} /> {selIsVault ? 'Call with hidden number' : 'Call via SWK Line'}
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-2">
              {msgs.error && (
                <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-[12.5px] text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
                  <span>{(msgs.error as any)?.message || 'Could not load messages.'}</span>
                  <button type="button" onClick={() => void msgs.refetch()} className="rounded-lg border border-rose-300 dark:border-rose-700 bg-transparent px-2.5 py-1 text-[11.5px] font-semibold cursor-pointer">
                    Retry
                  </button>
                </div>
              )}
              {(msgs.data ?? []).map((m: any) => (
                <div key={m.id} className={`flex ${m.direction === 'out' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[min(520px,82%)] rounded-2xl px-3.5 py-2 text-[14px] whitespace-pre-wrap ${
                      m.direction === 'out'
                        ? 'rounded-tr-sm bg-[#dcfce9] text-[#122535]'
                        : 'rounded-tl-sm border border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] text-[#1d2932] dark:text-[#f1f3f5]'
                    }`}
                  >
                    {m.body}
                    <div className="mt-1 flex flex-wrap justify-end gap-2 text-[10.5px] text-[#6B7280] items-center">
                      {scope === 'company' && m.line_label && (
                        <span className="rounded bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-[10px]">{m.line_label}</span>
                      )}
                      <span>{m.at && dubaiTime(m.at).slice(11, 16)}</span>
                      {m.direction === 'out' && <span className={m.status === 'failed' ? 'text-rose-600 font-semibold' : ''}>{m.status}</span>}
                    </div>
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>

            {!canReplyHere ? (
              <div className="flex items-center gap-2 border-t border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] p-3.5 text-[13px] text-[#6B7280]">
                <Eye size={15} className="shrink-0 text-sky-600" />
                <span>
                  {isSessionScope
                    ? 'View-only oversight mode — only Owner & Admin can reply from a staff member’s Company SIM.'
                    : 'You have view-only access here. Switch to My WhatsApp or select an assigned Vault Lead to reply.'}
                </span>
              </div>
            ) : (
              <form onSubmit={e => void send(e)} className="flex items-end gap-2 border-t border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] p-3">
                <textarea
                  rows={2}
                  maxLength={4096}
                  value={text}
                  onChange={e => setText(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void send(e)
                    }
                  }}
                  placeholder={selIsVault ? 'Send blind masked WhatsApp reply…' : 'Reply on WhatsApp…'}
                  className="min-h-[44px] max-h-[120px] flex-1 resize-none rounded-xl border border-[#dce7ee] dark:border-[#273037] bg-[#FAFAF8] dark:bg-[#182632] px-3.5 py-2.5 text-[14px] text-[#1d2932] dark:text-[#f1f3f5] outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !th.data?.configured || !text.trim()}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl border-0 bg-[#166534] px-4 text-[13.5px] font-semibold text-white cursor-pointer disabled:opacity-45"
                >
                  <Send size={15} /> Send
                </button>
              </form>
            )}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <MessageCircle size={36} className="text-emerald-700 mb-3" />
            <h3 className="m-0 text-[20px] font-semibold text-[#1d2932] dark:text-[#f1f3f5]">SWK WhatsApp Workspace</h3>
            <p className="mt-1.5 max-w-md text-[13.5px] text-[#6B7280]">
              Connect your own WhatsApp free by QR code or select a client conversation from the left to reply.
            </p>
          </div>
        )}
      </section>
    </div>
  )
}

export function InsideEmailPanel() {
  return (
    <div className="h-full overflow-y-auto bg-[#eef3f7] dark:bg-[#111b23] p-4 sm:p-6">
      <div className="mx-auto max-w-5xl rounded-2xl border border-[#dce7ee] dark:border-[#21282e] bg-white dark:bg-[#1d2d3b] p-5 sm:p-6">
        <Suspense fallback={<div className="flex justify-center py-12"><Loader2 className="animate-spin text-[#6B7280]" /></div>}>
          <EmailPage />
        </Suspense>
      </div>
    </div>
  )
}

export function InsideSipVaultPanel() {
  return (
    <div className="h-full overflow-y-auto bg-[#eef3f7] dark:bg-[#111b23] p-4 sm:p-6">
      <div className="mx-auto max-w-6xl">
        <Suspense fallback={<div className="flex justify-center py-12"><Loader2 className="animate-spin text-[#6B7280]" /></div>}>
          <PhonePage embeddedInInside />
        </Suspense>
      </div>
    </div>
  )
}
