import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, PhoneCall, RefreshCw, ShieldAlert, Wifi, WifiOff, X } from 'lucide-react'
import { post } from '../../lib/api'
import { useToast } from '../../lib/toast'
import type { PbxExtensionInfo } from '../../lib/pbxLive'

type WidgetBootstrapFn = (
  key: string,
  sip: string,
  shape: 'square' | 'rounded',
  lang: string,
  visible: boolean,
  positionJson: string,
) => void

const LIB_SCRIPT_ID = 'swk-pbx-webrtc-lib'
const FN_SCRIPT_ID = 'swk-pbx-webrtc-fn'
const WIDGET_ORIGIN = `https://${['my', 'zadarma', 'com'].join('.')}`
const WIDGET_FN_KEY = ['zadarma', 'Widget', 'Fn'].join('')
const LIB_SRC = `${WIDGET_ORIGIN}/webphoneWebRTCWidget/v8/js/loader-phone-lib.js?v=23`
const FN_SRC = `${WIDGET_ORIGIN}/webphoneWebRTCWidget/v8/js/loader-phone-fn.js?v=23`

function getWidgetBootstrap(): WidgetBootstrapFn | undefined {
  const fn = (window as unknown as Record<string, unknown>)[WIDGET_FN_KEY]
  return typeof fn === 'function' ? (fn as WidgetBootstrapFn) : undefined
}

function loadScriptOnce(id: string, src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLScriptElement | null
    if (existing) {
      if (existing.dataset.loaded === '1') return resolve()
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('Could not load SWK Cloud PBX WebRTC module')), { once: true })
      return
    }
    const s = document.createElement('script')
    s.id = id
    s.src = src
    s.async = true
    s.onload = () => {
      s.dataset.loaded = '1'
      resolve()
    }
    s.onerror = () => reject(new Error('Could not load SWK Cloud PBX WebRTC module. Check network or firewall access.'))
    document.head.appendChild(s)
  })
}

export interface PbxWebRtcStatus {
  state: 'idle' | 'loading' | 'ready' | 'error'
  sipLogin: string | null
  expiresAt: string | null
  error: string | null
  mounted: boolean
  launch: (forceRefresh?: boolean) => Promise<void>
  dismissBanner: () => void
}

export function usePbxWebRtc(opts: {
  enabled: boolean
  configured: boolean
  extension: PbxExtensionInfo | null
}): PbxWebRtcStatus {
  const toast = useToast()
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [sipLogin, setSipLogin] = useState<string | null>(null)
  const [expiresAt, setExpiresAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)
  const mountedKeyRef = useRef<string>('')

  const launch = useCallback(async (forceRefresh = false) => {
    if (!opts.configured || !opts.enabled || !opts.extension) {
      setError('Assign a Cloud PBX extension and enable in-browser WebRTC calling first.')
      setState('error')
      return
    }
    setState('loading')
    setError(null)
    try {
      const res = await post<{
        ok: boolean
        key: string
        sip_login: string
        extension_no: string
        expires_at: string
      }>('/api/pbx/webrtc-key', { force: forceRefresh })

      setSipLogin(res.sip_login)
      setExpiresAt(res.expires_at)

      await loadScriptOnce(LIB_SCRIPT_ID, LIB_SRC)
      await loadScriptOnce(FN_SCRIPT_ID, FN_SRC)

      for (let i = 0; i < 15 && !getWidgetBootstrap(); i++) {
        await new Promise(r => setTimeout(r, 150))
      }

      const bootstrap = getWidgetBootstrap()
      if (!bootstrap) {
        throw new Error('SWK Phone WebRTC module could not initialize. Check browser extensions or firewall settings.')
      }

      const mountFingerprint = `${res.sip_login}:${res.key}`
      if (mountedKeyRef.current !== mountFingerprint || forceRefresh) {
        bootstrap(
          res.key,
          res.sip_login,
          'square',
          'en',
          true,
          JSON.stringify({ right: '20px', bottom: '20px' }),
        )
        mountedKeyRef.current = mountFingerprint
      }
      setMounted(true)
      setState('ready')
      toast.ok(`SWK Phone WebRTC active on Ext ${res.extension_no}`)
    } catch (e: any) {
      const msg = String(e?.message || 'Failed to launch SWK Phone WebRTC softphone').replace(/zadarma/gi, 'Cloud PBX')
      setError(msg)
      setState('error')
      toast.error(msg)
    }
  }, [opts.configured, opts.enabled, opts.extension, toast])

  // Auto-refresh WebRTC key smoothly if already mounted and nearing expiry
  useEffect(() => {
    if (!mounted || !expiresAt) return
    const msLeft = Date.parse(expiresAt) - Date.now()
    if (!Number.isFinite(msLeft) || msLeft <= 0) return
    const wait = Math.max(60_000, Math.min(msLeft - 300_000, 12 * 3600_000))
    const timer = window.setTimeout(() => {
      void launch(true)
    }, wait)
    return () => window.clearTimeout(timer)
  }, [mounted, expiresAt, launch])

  return {
    state,
    sipLogin,
    expiresAt,
    error,
    mounted,
    launch,
    dismissBanner: () => setError(null),
  }
}

export function PbxWebRtcStatusPill({
  webrtc,
  extension,
  configured,
}: {
  webrtc: PbxWebRtcStatus
  extension: PbxExtensionInfo | null
  configured: boolean
}) {
  if (!configured) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11.5px] font-medium text-amber-200">
        <WifiOff size={12} /> Cloud PBX Not Connected
      </span>
    )
  }
  if (!extension) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11.5px] font-medium text-white/80">
        <PhoneCall size={12} /> No Extension Assigned
      </span>
    )
  }
  if (webrtc.state === 'loading') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C8A870]/40 bg-[#C8A870]/15 px-2.5 py-1 text-[11.5px] font-medium text-[#f5dfb4]">
        <Loader2 size={12} className="animate-spin" /> Starting Ext {extension.extension_no}…
      </span>
    )
  }
  if (webrtc.state === 'ready') {
    return (
      <button
        type="button"
        onClick={() => void webrtc.launch(true)}
        title="SWK Phone WebRTC active — click to refresh session key"
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11.5px] font-medium text-emerald-200 hover:bg-emerald-500/30 transition cursor-pointer"
      >
        <span className="size-2 rounded-full bg-emerald-400 animate-pulse" />
        <Wifi size={12} /> Ext {extension.extension_no} · WebRTC Live
        <RefreshCw size={11} className="opacity-70" />
      </button>
    )
  }
  return (
    <div className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => void webrtc.launch(false)}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#C8A870]/50 bg-[#C8A870]/15 px-2.5 py-1 text-[11.5px] font-medium text-[#f5dfb4] hover:bg-[#C8A870]/25 transition cursor-pointer"
      >
        <PhoneCall size={12} /> Launch WebRTC · Ext {extension.extension_no}
      </button>
      {webrtc.error && (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] text-rose-200" title={webrtc.error}>
          <ShieldAlert size={11} />
          <button type="button" onClick={webrtc.dismissBanner} className="border-0 bg-transparent p-0 text-rose-200 cursor-pointer" aria-label="Dismiss error">
            <X size={11} />
          </button>
        </span>
      )}
    </div>
  )
}
