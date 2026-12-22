import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2, Lock, MessageSquareText, PhoneCall, Plus, Search, Send, Settings2 } from 'lucide-react'
import { get, post } from '../../lib/api'
import { useToast } from '../../lib/toast'
import type { PbxSmsMessage, PbxSmsThread } from '../../lib/pbxLive'

function fmtSmsTime(iso: string): string {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      day: '2-digit',
      month: '2-digit', year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso))
  } catch {
    return iso.slice(0, 16)
  }
}

function isVaultTarget(phone: string): boolean {
  return phone.toLowerCase().startsWith('vault:')
}

function formatPeerLabel(phone: string, displayPhone?: string, contactName?: string): { title: string; subtitle: string } {
  if (isVaultTarget(phone)) {
    const ref = phone.slice(6)
    return {
      title: contactName || `Vault Lead ${ref}`,
      subtitle: `${displayPhone || '•••••••••• (Vault Masked)'} · SWK Masked SMS`,
    }
  }
  return {
    title: contactName || `+${phone}`,
    subtitle: `+${phone} · SWK Business SMS`,
  }
}

export function PbxSmsPanel({
  initialPhone,
  onClearInitialPhone,
  onCallNumber,
  isAdmin,
  onOpenAdmin,
}: {
  initialPhone?: string
  onClearInitialPhone?: () => void
  onCallNumber: (phone: string) => void
  isAdmin: boolean
  onOpenAdmin: () => void
}) {
  const toast = useToast()
  const qc = useQueryClient()
  const [selectedPhone, setSelectedPhone] = useState<string>('')
  const [newNumber, setNewNumber] = useState('')
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (initialPhone) {
      if (isVaultTarget(initialPhone)) {
        setSelectedPhone(initialPhone)
      } else {
        const clean = initialPhone.replace(/[^\d]/g, '')
        if (clean.length >= 6) setSelectedPhone(clean)
      }
      onClearInitialPhone?.()
    }
  }, [initialPhone, onClearInitialPhone])

  const threadsQ = useQuery({
    queryKey: ['pbx-sms-threads'],
    queryFn: () => get<{ configured: boolean; sender_id: string; threads: PbxSmsThread[] }>('/api/pbx/sms'),
    refetchInterval: 15_000,
  })

  const msgsQ = useQuery({
    queryKey: ['pbx-sms-thread', selectedPhone],
    enabled: Boolean(selectedPhone),
    queryFn: () => get<{ configured: boolean; phone: string; is_vault_masked?: boolean; messages: PbxSmsMessage[] }>('/api/pbx/sms', { phone: selectedPhone }),
    refetchInterval: 10_000,
  })

  const threads = threadsQ.data?.threads ?? []
  const filteredThreads = threads.filter(t => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      (!t.is_vault_masked && t.phone.includes(q)) ||
      (t.contact_name || '').toLowerCase().includes(q) ||
      (t.vault_ref || '').toLowerCase().includes(q) ||
      (t.last_body || '').toLowerCase().includes(q)
    )
  })

  useEffect(() => {
    if (!selectedPhone && threads.length > 0) {
      setSelectedPhone(threads[0]!.phone)
    }
  }, [threads, selectedPhone])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgsQ.data?.messages?.length])

  const startNewThread = () => {
    const digits = newNumber.replace(/[^\d]/g, '')
    if (digits.length < 7) {
      toast.error('Enter a valid phone number (e.g. 971501234567)')
      return
    }
    setSelectedPhone(digits)
    setNewNumber('')
  }

  const sendSms = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedPhone || !draft.trim() || sending) return
    setSending(true)
    try {
      await post('/api/pbx/sms/send', { number: selectedPhone, message: draft.trim() })
      setDraft('')
      void qc.invalidateQueries({ queryKey: ['pbx-sms-thread', selectedPhone] })
      void qc.invalidateQueries({ queryKey: ['pbx-sms-threads'] })
      toast.ok('SMS sent via SWK Cloud PBX')
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setSending(false)
    }
  }

  const currentThread = threads.find(t => t.phone === selectedPhone)
  const selectedIsVault = isVaultTarget(selectedPhone) || Boolean(currentThread?.is_vault_masked)
  const peerHeader = selectedPhone ? formatPeerLabel(selectedPhone, currentThread?.display_phone, currentThread?.contact_name) : null

  return (
    <div className="grid h-full min-h-0 grid-cols-1 md:grid-cols-[330px_minmax(0,1fr)] bg-[#EEF2F7] dark:bg-[#040d1a]">
      {/* Thread list */}
      <aside className={`flex min-h-0 flex-col border-r border-[#E2E4E8] dark:border-[#242B38] bg-white dark:bg-[#0c1b31] ${selectedPhone ? 'hidden md:flex' : 'flex'}`}>
        <div className="border-b border-[#E2E4E8] dark:border-[#242B38] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#2A6DB0]">SWK External Line</div>
              <h2 className="m-0 text-[20px] font-semibold tracking-tight text-[#111824] dark:text-[#F1F3F5]">SMS Inbox</h2>
            </div>
            {threadsQ.data?.sender_id && (
              <span className="rounded-lg bg-[#EEF2F7] dark:bg-[#122644] px-2 py-1 font-mono text-[11px] text-[#144272] dark:text-[#5E9ED2]">
                {threadsQ.data.sender_id}
              </span>
            )}
          </div>

          <div className="flex gap-1.5">
            <input
              value={newNumber}
              onChange={e => setNewNumber(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') startNewThread() }}
              placeholder="New SMS: +971 50…"
              className="h-9 min-w-0 flex-1 rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#122644] px-3 text-[13px] text-[#111824] dark:text-[#F1F3F5] outline-none"
            />
            <button
              type="button"
              onClick={startNewThread}
              className="inline-flex h-9 items-center gap-1 rounded-xl border-0 bg-[#061428] px-3 text-[12.5px] font-semibold text-white cursor-pointer"
            >
              <Plus size={14} /> New
            </button>
          </div>

          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search SMS conversations…"
              className="h-9 w-full rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#122644] pl-8 pr-3 text-[13px] text-[#111824] dark:text-[#F1F3F5] outline-none"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {threadsQ.isLoading && <div className="flex justify-center py-8"><Loader2 className="animate-spin text-[#6B7280]" /></div>}
          {!threadsQ.isLoading && filteredThreads.length === 0 && (
            <div className="p-6 text-center text-[13px] text-[#6B7280]">
              No SMS threads yet. Enter a client mobile number above or message a shared Vault Lead.
            </div>
          )}
          {filteredThreads.map(t => {
            const label = formatPeerLabel(t.phone, t.display_phone, t.contact_name)
            return (
              <button
                key={t.phone}
                type="button"
                onClick={() => setSelectedPhone(t.phone)}
                className={`block w-full border-0 border-b border-[#F0F1F4] dark:border-[#242B38] px-4 py-3 text-left transition cursor-pointer ${
                  selectedPhone === t.phone
                    ? 'bg-[#EEF2F7] dark:bg-[#122644]'
                    : 'bg-transparent hover:bg-[#FAFAF8] dark:hover:bg-[#122644]/60'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {t.is_vault_masked && <Lock size={12} className="shrink-0 text-[#2A6DB0]" />}
                  <span className="truncate text-[14.5px] font-semibold text-[#111824] dark:text-[#F1F3F5]">
                    {label.title}
                  </span>
                  <span className="ml-auto shrink-0 text-[11px] text-[#6B7280]">{fmtSmsTime(t.last_at)}</span>
                </div>
                <div className="mt-0.5 truncate text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF]">
                  {t.last_direction === 'out' ? 'You: ' : ''}{t.last_body}
                </div>
              </button>
            )
          })}
        </div>
      </aside>

      {/* Conversation view */}
      <section className={`flex min-h-0 flex-col overflow-hidden ${selectedPhone ? 'flex' : 'hidden md:flex'}`}>
        {selectedPhone && peerHeader ? (
          <>
            <header className="flex items-center gap-3 border-b border-[#E2E4E8] dark:border-[#242B38] bg-white dark:bg-[#0c1b31] px-4 py-3">
              <button
                type="button"
                onClick={() => setSelectedPhone('')}
                className="md:hidden flex size-8 items-center justify-center rounded-lg border border-[#E2E4E8] bg-transparent text-[#111824] dark:text-white cursor-pointer"
                aria-label="Back to SMS list"
              >
                <ArrowLeft size={16} />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[15.5px] font-semibold text-[#111824] dark:text-[#F1F3F5]">
                    {peerHeader.title}
                  </span>
                  {selectedIsVault && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#5E9ED2]/20 px-2 py-0.5 text-[10.5px] font-semibold text-[#144272] dark:text-[#B8D8F4]">
                      <Lock size={10} /> Hardcoded Masked
                    </span>
                  )}
                </div>
                <div className="font-mono text-[12px] text-[#6B7280]">{peerHeader.subtitle}</div>
              </div>
              <button
                type="button"
                onClick={() => onCallNumber(selectedIsVault ? selectedPhone : `+${selectedPhone}`)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border-0 bg-[#166534] px-3 text-[12.5px] font-semibold text-white hover:bg-[#14532d] cursor-pointer"
              >
                <PhoneCall size={14} /> {selectedIsVault ? 'Masked Call' : 'Call via SWK Line'}
              </button>
            </header>

            {threadsQ.data && !threadsQ.data.configured && (
              <div className="flex items-center justify-between gap-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 px-4 py-2.5 text-[12.5px] text-amber-900 dark:text-amber-200">
                <span>SWK Cloud PBX API is not connected yet. Connect your Cloud PBX credentials to send and receive SMS.</span>
                {isAdmin && (
                  <button type="button" onClick={onOpenAdmin} className="inline-flex items-center gap-1 rounded-lg border-0 bg-amber-900 px-2.5 py-1 text-[12px] font-semibold text-white cursor-pointer">
                    <Settings2 size={12} /> Setup Cloud PBX
                  </button>
                )}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-2.5">
              {msgsQ.isLoading && <div className="flex justify-center py-10"><Loader2 className="animate-spin text-[#6B7280]" /></div>}
              {!msgsQ.isLoading && (msgsQ.data?.messages ?? []).length === 0 && (
                <div className="py-12 text-center text-[13px] text-[#6B7280]">
                  Start an SMS conversation with {peerHeader.title}.
                </div>
              )}
              {(msgsQ.data?.messages ?? []).map(m => {
                const mine = m.direction === 'out'
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[min(520px,82%)] rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed shadow-xs ${
                        mine
                          ? 'rounded-tr-sm bg-[#061428] text-white'
                          : 'rounded-tl-sm border border-[#E2E4E8] dark:border-[#242B38] bg-white dark:bg-[#0c1b31] text-[#111824] dark:text-[#F1F3F5]'
                      }`}
                    >
                      <div className="whitespace-pre-wrap break-words">{m.body}</div>
                      <div className={`mt-1 flex items-center justify-end gap-2 text-[10.5px] ${mine ? 'text-white/65' : 'text-[#6B7280]'}`}>
                        {m.user_name && mine && <span>{m.user_name}</span>}
                        <span>{fmtSmsTime(m.created_at)}</span>
                        {mine && <span className={m.status === 'failed' ? 'text-rose-300 font-semibold' : ''}>{m.status}</span>}
                      </div>
                      {m.error && <div className="mt-1 text-[11px] text-rose-300">{m.error}</div>}
                    </div>
                  </div>
                )
              })}
              <div ref={endRef} />
            </div>

            <form onSubmit={e => void sendSms(e)} className="flex items-end gap-2 border-t border-[#E2E4E8] dark:border-[#242B38] bg-white dark:bg-[#0c1b31] p-3">
              <textarea
                rows={2}
                maxLength={1000}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void sendSms(e)
                  }
                }}
                placeholder={selectedIsVault ? `Send blind masked SMS to ${peerHeader.title}…` : `Write SMS to +${selectedPhone}…`}
                className="min-h-[44px] max-h-[120px] flex-1 resize-none rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#122644] px-3.5 py-2.5 text-[14px] text-[#111824] dark:text-[#F1F3F5] outline-none focus:border-[#1E3A5F]"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim() || !threadsQ.data?.configured}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border-0 bg-[#166534] px-4 text-[13.5px] font-semibold text-white hover:bg-[#14532d] cursor-pointer disabled:opacity-45"
              >
                {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send
              </button>
            </form>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <MessageSquareText size={36} className="text-[#2A6DB0] mb-3" />
            <h3 className="m-0 text-[20px] font-semibold text-[#111824] dark:text-[#F1F3F5]">SWK Business SMS</h3>
            <p className="mt-1.5 max-w-md text-[13.5px] text-[#6B7280]">
              Send and receive external client SMS messages through your SWK Cloud PBX numbers and approved sender IDs — including blind masked SMS for shared Vault Leads.
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
