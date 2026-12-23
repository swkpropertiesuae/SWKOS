import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Download,
  ExternalLink,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  MessageSquareText,
  MessagesSquare,
  Moon,
  PhoneCall,
  Radio,
  Settings2,
  Sun,
} from 'lucide-react'
import { get, post } from '../../lib/api'
import { clearClientSessionCaches, useMeta } from '../../lib/meta'
import { useToast } from '../../lib/toast'
import { clearFastQueryCache } from '../../lib/prefetch'
import { clearMobileSession } from '../../lib/mobileBridge'
import { ChatPage } from '../ChatPage'
import { ChatNotifier } from '../../components/ChatNotifier'
import { LiveKitCallOverlay } from '../../components/LiveKitCallOverlay'
import { BRAND } from '@/lib/brand'
import { Animated3dAppIcon } from '../../components/Animated3dAppIcon'
import { StaffPhoto } from '../../components/ui/staff-photo'
import {
  subscribePbx,
  type PbxDirectoryEntry,
  type PbxExtensionInfo,
  type PbxLiveEvent,
} from '../../lib/pbxLive'
import { usePbxWebRtc, PbxWebRtcStatusPill } from './PbxWebRtcBridge'
import { PbxCallPopup } from './PbxCallPopup'
import { PbxDialerPanel } from './PbxDialerPanel'
import { PbxSmsPanel } from './PbxSmsPanel'
import { PbxAdminPanel } from './PbxAdminPanel'
import { LeadsVaultPanel } from './LeadsVaultPanel'
import { InsideEmailPanel, InsideSipVaultPanel, InsideWhatsAppPanel } from './ExternalLinesPanels'

type InsideTab = 'chat' | 'vault' | 'phone' | 'sms' | 'whatsapp' | 'email' | 'sip' | 'admin'

interface InsideSummary {
  chat_unread: number
  pbx_missed_today: number
  pbx_sms_today: number
  whatsapp_threads: number
  vault_my_count: number
  vault_total_count: number
  pbx_configured: boolean
  pbx_webrtc_enabled: boolean
  whatsapp_configured: boolean
  sip_configured: boolean
  my_extension: PbxExtensionInfo | null
  permissions: {
    can_admin: boolean
    can_manage_vault: boolean
    can_view_all_calls: boolean
    can_whatsapp: boolean
    can_email: boolean
  }
}

interface PbxMeResp {
  configured: boolean
  enabled: boolean
  webrtc_enabled: boolean
  pbx_id: string
  default_did: string
  sms_sender_id: string
  direct_numbers: { number: string; description?: string; status?: string }[]
  extension: PbxExtensionInfo | null
  is_admin: boolean
  can_manage_vault: boolean
  can_view_all_calls: boolean
  can_whatsapp: boolean
  can_email: boolean
}

export default function InsideApp() {
  const { me, reload } = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()

  const rawTab = (sp.get('tab') || 'chat').toLowerCase() as InsideTab
  const validTabs: InsideTab[] = ['chat', 'vault', 'phone', 'sms', 'whatsapp', 'email', 'sip', 'admin']
  const tab: InsideTab = validTabs.includes(rawTab) ? rawTab : 'chat'

  const setTab = useCallback((next: InsideTab, extraParams?: Record<string, string>) => {
    const p = new URLSearchParams(sp)
    p.set('tab', next)
    if (next !== 'chat') p.delete('t')
    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) p.set(k, v)
    }
    setSp(p, { replace: false })
  }, [sp, setSp])

  const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'))
  const [installEvt, setInstallEvt] = useState<any>(null)
  const [activeCallEvt, setActiveCallEvt] = useState<PbxLiveEvent | null>(null)
  const [dialPrefill, setDialPrefill] = useState<string>('')
  const [smsPrefill, setSmsPrefill] = useState<string>(() => sp.get('phone') || '')

  // Set standalone document title and capture PWA install prompt
  useEffect(() => {
    const prevTitle = document.title
    document.title = 'SWK Inside · Team Messenger & Cloud PBX'
    // iPhone "Add to Home Screen" and Android "Install" read these: install SWK Inside, not SWK OS, from /inside.
    const swap: Array<[Element, string, string]> = []
    const setAttr = (sel: string, attr: string, value: string) => {
      const el = document.head.querySelector(sel)
      if (!el) return
      swap.push([el, attr, el.getAttribute(attr) ?? ''])
      el.setAttribute(attr, value)
    }
    setAttr('link[rel="manifest"]', 'href', '/inside-manifest.webmanifest?v=swk-inside-v4')
    setAttr('meta[name="apple-mobile-web-app-title"]', 'content', 'SWK Inside')
    setAttr('link[rel="apple-touch-icon"]', 'href', '/brand/apps/inside-apple-touch-icon.png?v=swk-inside-v4')
    const onBip = (e: Event) => {
      e.preventDefault()
      setInstallEvt(e)
    }
    window.addEventListener('beforeinstallprompt', onBip)
    return () => {
      document.title = prevTitle
      for (const [el, attr, value] of swap) el.setAttribute(attr, value)
      window.removeEventListener('beforeinstallprompt', onBip)
    }
  }, [])

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    try { localStorage.setItem('swk.theme', next ? 'dark' : 'light') } catch { /* ignore */ }
  }

  const triggerInstallPwa = async () => {
    if (!installEvt) return
    try {
      await installEvt.prompt()
      await installEvt.userChoice
    } finally {
      setInstallEvt(null)
    }
  }

  const summaryQ = useQuery({
    queryKey: ['inside-summary'],
    queryFn: () => get<InsideSummary>('/api/inside/summary'),
    refetchInterval: 20_000,
  })

  const pbxMeQ = useQuery({
    queryKey: ['pbx-me'],
    queryFn: () => get<PbxMeResp>('/api/pbx/me'),
    refetchInterval: 30_000,
  })

  const dirQ = useQuery({
    queryKey: ['pbx-directory'],
    queryFn: () => get<{ entries: PbxDirectoryEntry[] }>('/api/pbx/directory'),
    refetchInterval: 60_000,
  })

  const userExtensions = useMemo(() => {
    const map: Record<number, { extension_no: string; is_online: boolean }> = {}
    for (const entry of dirQ.data?.entries ?? []) {
      if (entry.has_extension && entry.extension_no) {
        map[entry.user_id] = { extension_no: entry.extension_no, is_online: entry.is_online }
      }
    }
    return map
  }, [dirQ.data])

  const webrtc = usePbxWebRtc({
    enabled: Boolean(pbxMeQ.data?.webrtc_enabled),
    configured: Boolean(pbxMeQ.data?.configured),
    extension: pbxMeQ.data?.extension ?? null,
  })

  // Live Cloud PBX SSE subscription for incoming/active call popups & instant SMS refresh
  useEffect(() => {
    return subscribePbx((ev) => {
      if (
        ev.type === 'call_start' ||
        ev.type === 'call_ringing' ||
        ev.type === 'call_out_start' ||
        ev.type === 'call_answered' ||
        ev.type === 'call_ended'
      ) {
        setActiveCallEvt(ev)
        void qc.invalidateQueries({ queryKey: ['pbx-calls'] })
        void qc.invalidateQueries({ queryKey: ['inside-summary'] })
      } else if (ev.type === 'call_record_ready') {
        void qc.invalidateQueries({ queryKey: ['pbx-calls'] })
      } else if (ev.type === 'sms_received' || ev.type === 'sms_sent') {
        void qc.invalidateQueries({ queryKey: ['pbx-sms-threads'] })
        void qc.invalidateQueries({ queryKey: ['pbx-sms-thread'] })
        void qc.invalidateQueries({ queryKey: ['inside-vault-history'] })
        void qc.invalidateQueries({ queryKey: ['inside-summary'] })
        if (ev.type === 'sms_received' && ev.sms) {
          const fromLabel = ev.sms.is_vault_masked
            ? (ev.sms.contact_name || `Vault Lead ${ev.sms.vault_ref || ''}`)
            : (ev.sms.contact_name || '+' + ev.sms.phone)
          toast.ok(`New SWK SMS from ${fromLabel}`)
        }
      }
    })
  }, [qc, toast])

  const handleOpenChatWithUser = useCallback(async (userId: number) => {
    try {
      const r = await post<{ id: number }>('/api/chat/threads', { user_ids: [userId] })
      void qc.invalidateQueries({ queryKey: ['chat-threads'] })
      const p = new URLSearchParams()
      p.set('tab', 'chat')
      p.set('t', String(r.id))
      setSp(p)
    } catch (e: any) {
      toast.error(e.message)
    }
  }, [qc, setSp, toast])

  const handleCallViaPbx = useCallback((target: string, label?: string) => {
    setDialPrefill(target)
    setTab('phone')
    if (label && !target.startsWith('vault:')) {
      toast.ok(`Ready to call ${label} (${target}) on SWK Phone`)
    }
  }, [setTab, toast])

  const handleOpenSmsWithNumber = useCallback((phone: string) => {
    setSmsPrefill(phone)
    setTab('sms')
  }, [setTab])

  const signOut = async () => {
    try { await post('/api/auth/logout', {}) } catch { /* ignore */ }
    await clearMobileSession()
    clearClientSessionCaches()
    clearFastQueryCache(qc)
    await reload()
    nav('/login', { replace: true })
  }

  const perms = summaryQ.data?.permissions ?? {
    can_admin: Boolean(pbxMeQ.data?.is_admin),
    can_manage_vault: Boolean(pbxMeQ.data?.can_manage_vault),
    can_view_all_calls: Boolean(pbxMeQ.data?.can_view_all_calls),
    can_whatsapp: Boolean(pbxMeQ.data?.can_whatsapp),
    can_email: Boolean(pbxMeQ.data?.can_email),
  }

  const vaultBadge = perms.can_manage_vault
    ? (summaryQ.data?.vault_total_count || 0)
    : (summaryQ.data?.vault_my_count || 0)

  const allNavItems: {
    key: InsideTab
    label: string
    short: string
    icon: typeof MessagesSquare
    badge?: number
    show: boolean
  }[] = [
    { key: 'chat', label: 'Team Chat (Internal WhatsApp)', short: 'Chat', icon: MessagesSquare, badge: summaryQ.data?.chat_unread || 0, show: true },
    { key: 'vault', label: 'Protected Leads Vault (Hardcoded Masked)', short: 'Vault', icon: Lock, badge: vaultBadge, show: true },
    { key: 'phone', label: 'SWK Cloud PBX Phone & Extensions', short: 'Phone', icon: PhoneCall, badge: summaryQ.data?.pbx_missed_today || 0, show: true },
    { key: 'sms', label: 'SWK Business SMS', short: 'SMS', icon: MessageSquareText, show: true },
    { key: 'whatsapp', label: 'WhatsApp Business (Clients)', short: 'WhatsApp', icon: MessageCircle, show: perms.can_whatsapp },
    { key: 'email', label: 'Corporate Email Lines', short: 'Email', icon: Mail, show: perms.can_email },
    { key: 'sip', label: 'SIP Trunk Lines', short: 'SIP', icon: Radio, show: true },
    { key: 'admin', label: 'SWK Cloud PBX Admin', short: 'Admin', icon: Settings2, show: perms.can_admin },
  ]
  const navItems = allNavItems.filter(i => i.show)

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#F0F5F5] dark:bg-[#0c2528] text-[#1d2f32] dark:text-[#F2F4F4]">
      <ChatNotifier headless />
      <LiveKitCallOverlay />
      <PbxCallPopup
        activeEvent={activeCallEvt}
        onDismiss={() => setActiveCallEvt(null)}
        onNotesSaved={() => void qc.invalidateQueries({ queryKey: ['pbx-calls'] })}
      />

      {/* =============================================== TOP EXECUTIVE BAR */}
      <header className="flex h-13 shrink-0 items-center gap-3 border-b border-[#1d3539] bg-[#113236] px-3 sm:px-4 text-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <Animated3dAppIcon src={BRAND.insideIcon} size={36} glow={false} priority alt="SWK Inside" />
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-[14.5px] font-semibold tracking-tight text-white">SWK Inside</span>
              <span className="hidden sm:inline rounded-full border border-[#64ABB4]/40 bg-[#64ABB4]/15 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#C3E4E9]">
                Unified Comms
              </span>
            </div>
            <div className="hidden md:block text-[11px] text-white/60 truncate">
              Internal Messenger · Leads Vault · Cloud PBX &amp; External Lines
            </div>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <PbxWebRtcStatusPill
            webrtc={webrtc}
            extension={pbxMeQ.data?.extension ?? null}
            configured={Boolean(pbxMeQ.data?.configured)}
          />

          {installEvt ? (
            <button
              type="button"
              onClick={() => void triggerInstallPwa()}
              className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-full border border-[#64ABB4]/50 bg-[#64ABB4] px-3 text-[11.5px] font-semibold text-[#113236] cursor-pointer"
            >
              <Download size={12} /> Install App
            </button>
          ) : (
            <Link
              to="/get-inside"
              className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-full border border-[#64ABB4]/45 bg-[#64ABB4]/15 hover:bg-[#64ABB4]/25 px-3 text-[11.5px] font-semibold text-[#C3E4E9] no-underline"
              title="Download or install Standalone SWK Inside App (Android APK, Desktop & iOS)"
            >
              <Download size={12} /> Get App
            </Link>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className="flex size-8 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/85 hover:bg-white/20 cursor-pointer"
            title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label="Toggle theme"
          >
            {dark ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <Link
            to="/home"
            className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-[11.5px] font-medium text-white/90 no-underline hover:bg-white/20"
            title="Open SWK OS Workspace"
          >
            SWK OS <ExternalLink size={11} />
          </Link>

          <div className="hidden sm:flex items-center gap-2 pl-1 border-l border-white/15">
            <span className="flex size-7 items-center justify-center overflow-hidden rounded-full bg-[#1d5057] text-[11px] font-semibold text-[#64ABB4]">
              <StaffPhoto
                email={me?.email}
                name={me?.name || ''}
                className="size-full object-cover object-top"
                fallback={(me?.name || 'S').slice(0, 2).toUpperCase()}
              />
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex size-7 items-center justify-center rounded-full border-0 bg-transparent text-white/70 hover:bg-white/15 hover:text-white cursor-pointer"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* =============================================== BODY: LEFT APP RAIL + ACTIVE CHANNEL */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <nav
          aria-label="Inside App channels"
          className="hidden md:flex w-[74px] shrink-0 flex-col items-center gap-1.5 border-r border-[#1d3539] bg-[#1C4044] py-3 px-1.5 text-white overflow-y-auto"
        >
          {navItems.map(item => {
            const Icon = item.icon
            const active = tab === item.key
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`relative flex w-full flex-col items-center justify-center gap-1 rounded-xl border-0 py-2.5 transition cursor-pointer ${
                  active
                    ? 'bg-[#64ABB4] text-[#113236] shadow-sm'
                    : 'bg-transparent text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon size={19} />
                <span className="text-[10px] font-semibold tracking-tight leading-none">{item.short}</span>
                {!!item.badge && item.badge > 0 && (
                  <span className={`absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9.5px] font-bold text-white ${item.key === 'vault' ? 'bg-[#1d5057] border border-[#64ABB4]/60' : 'bg-rose-600'}`}>
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
          {tab === 'chat' && (
            <ChatPage
              standalone
              userExtensions={userExtensions}
              onPbxCall={(ext, name) => handleCallViaPbx(ext, name)}
            />
          )}
          {tab === 'vault' && (
            <LeadsVaultPanel canManageVault={perms.can_manage_vault} />
          )}
          {tab === 'phone' && (
            <PbxDialerPanel
              meInfo={pbxMeQ.data}
              webrtc={webrtc}
              initialDialNumber={dialPrefill}
              onClearInitialDial={() => setDialPrefill('')}
              onOpenChatWithUser={uid => void handleOpenChatWithUser(uid)}
              onOpenSmsWithNumber={handleOpenSmsWithNumber}
              onOpenAdmin={() => setTab('admin')}
            />
          )}
          {tab === 'sms' && (
            <PbxSmsPanel
              initialPhone={smsPrefill}
              onClearInitialPhone={() => setSmsPrefill('')}
              onCallNumber={phone => handleCallViaPbx(phone)}
              isAdmin={perms.can_admin}
              onOpenAdmin={() => setTab('admin')}
            />
          )}
          {tab === 'whatsapp' && perms.can_whatsapp && (
            <InsideWhatsAppPanel
              canAdmin={perms.can_admin}
              onCallViaPbx={phone => handleCallViaPbx(phone)}
            />
          )}
          {tab === 'email' && perms.can_email && <InsideEmailPanel />}
          {tab === 'sip' && <InsideSipVaultPanel />}
          {tab === 'admin' && perms.can_admin && <PbxAdminPanel />}
        </main>
      </div>

      {/* =============================================== MOBILE BOTTOM TAB BAR */}
      <nav
        aria-label="Inside App mobile navigation"
        className="flex md:hidden shrink-0 items-center justify-around border-t border-[#1d3539] bg-[#113236] px-1 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom,0px))] text-white"
      >
        {navItems.slice(0, 6).map(item => {
          const Icon = item.icon
          const active = tab === item.key
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg border-0 py-1.5 text-[10px] font-semibold cursor-pointer ${
                active ? 'text-[#64ABB4] bg-white/10' : 'text-white/70 bg-transparent'
              }`}
            >
              <Icon size={18} />
              <span className="truncate">{item.short}</span>
              {!!item.badge && item.badge > 0 && (
                <span className="absolute right-2 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>
    </div>
  )
}
