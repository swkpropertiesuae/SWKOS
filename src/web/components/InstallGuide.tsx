import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Bell, Check, Plus, Share, Smartphone, X } from 'lucide-react'
import { registerWebPush } from '../lib/chatLive'

/**
 * Installing SWK on a phone.
 * - iPhone / iPad: there is no app file. Safari's Share → "Add to Home Screen" installs the web app, which then
 *   opens full screen like an app and (iOS 16.4+) can receive notifications.
 * - Android: the native app (APK / Play Store), or Chrome's own "Install app" prompt for the web app.
 */

export type DeviceKind = 'iphone' | 'android' | 'desktop'

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

export function detectDevice(): DeviceKind {
  if (typeof navigator === 'undefined') return 'desktop'
  const ua = navigator.userAgent || ''
  if (/android/i.test(ua)) return 'android'
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iphone'
  return 'desktop'
}

/** True when the page runs as an installed app (Home Screen on iPhone, installed PWA or the Android app). */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false
  if ((window as any).Capacitor?.isNativePlatform?.() || (window as any).__SWK_CONFIG__?.MOBILE_SHELL) return true
  if ((navigator as any).standalone === true) return true
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: fullscreen)').matches)
}

/** Safari is the only iPhone browser that can add a web app to the Home Screen with notifications. */
export function isIphoneSafari(): boolean {
  if (detectDevice() !== 'iphone') return false
  const ua = navigator.userAgent || ''
  return /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|Instagram|FBAN|FBAV|WhatsApp|Line\//i.test(ua)
}

export function iosVersion(): number | null {
  const m = (navigator.userAgent || '').match(/OS (\d+)[._](\d+)/)
  return m ? Number(m[1]) + Number(m[2]) / 10 : null
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
const promptListeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    deferredPrompt = e as BeforeInstallPromptEvent
    promptListeners.forEach(l => l())
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    promptListeners.forEach(l => l())
  })
}

/** Chrome/Edge on Android and desktop offer their own install prompt; this exposes it as a button. */
export function useBrowserInstallPrompt() {
  const [, force] = useState(0)
  useEffect(() => {
    const l = () => force(n => n + 1)
    promptListeners.add(l)
    return () => { promptListeners.delete(l) }
  }, [])
  const install = useCallback(async () => {
    const p = deferredPrompt
    if (!p) return false
    await p.prompt()
    const choice = await p.userChoice.catch(() => ({ outcome: 'dismissed' as const }))
    deferredPrompt = null
    force(n => n + 1)
    return choice.outcome === 'accepted'
  }, [])
  return { canInstall: Boolean(deferredPrompt), install }
}

/** Numbered iPhone steps with the same icons Safari shows, so a first-time user can follow them. */
export function IphoneInstallSteps({ appName = 'SWK OS', compact = false }: { appName?: string; compact?: boolean }) {
  const inSafari = isIphoneSafari()
  const steps = [
    inSafari
      ? <>You are in <b>Safari</b>. Good — keep this page open.</>
      : <>Open this page in <b>Safari</b>. Other browsers (Chrome, WhatsApp, Instagram) cannot add apps to the Home Screen.</>,
    <>Tap <b>Share</b> <span className="swk-ig-key" aria-label="Share icon"><Share size={13} /></span> at the bottom of the screen (on iPad: top right).</>,
    <>Scroll down and tap <b>Add to Home Screen</b> <span className="swk-ig-key" aria-label="Add icon"><Plus size={13} /></span>, then tap <b>Add</b>.</>,
    <>Open <b>{appName}</b> from your Home Screen, sign in, and tap <b>Turn on notifications</b>.</>,
  ]
  return (
    <ol className={`swk-ig-steps${compact ? ' compact' : ''}`}>
      {steps.map((s, i) => (
        <li key={i}><span className="swk-ig-num">{i + 1}</span><span className="swk-ig-text">{s}</span></li>
      ))}
    </ol>
  )
}

type PushState = 'unsupported' | 'needs-install' | 'off' | 'blocked' | 'on'

function currentPushState(): PushState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return detectDevice() === 'iphone' && !isInstalledApp() ? 'needs-install' : 'unsupported'
  }
  if (Notification.permission === 'granted') return 'on'
  if (Notification.permission === 'denied') return 'blocked'
  return 'off'
}

/** "Turn on notifications" for the web app. iPhone only allows the request from a tap inside the Home Screen app. */
export function useWebPushSwitch() {
  const [state, setState] = useState<PushState>(currentPushState)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (state === 'on') void registerWebPush()
  }, [state])
  const enable = useCallback(async () => {
    if (typeof Notification === 'undefined') return
    setBusy(true)
    try {
      const p = await Notification.requestPermission()
      if (p === 'granted') await registerWebPush()
    } finally {
      setBusy(false)
      setState(currentPushState())
    }
  }, [])
  return { state, busy, enable }
}

const DISMISS_KEY = 'swk.install.banner.dismissed'

/**
 * A slim card inside the web app that helps people finish setting up their phone:
 * on iPhone Safari it explains Add to Home Screen; inside the installed app it offers notifications.
 * It never shows on desktop or inside the native Android app (which handles its own notifications).
 */
export function InstallAppBanner({ appName = 'SWK OS' }: { appName?: string }) {
  const device = detectDevice()
  const installed = isInstalledApp()
  const native = typeof window !== 'undefined' && Boolean((window as any).Capacitor?.isNativePlatform?.())
  const { canInstall, install } = useBrowserInstallPrompt()
  const push = useWebPushSwitch()
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState(() => {
    try { return Number(localStorage.getItem(DISMISS_KEY) || 0) > Date.now() } catch { return false }
  })
  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 7 * 86_400_000)) } catch { /* private mode */ }
    setDismissed(true)
  }

  if (native || device === 'desktop' || dismissed) return null

  let title = ''
  let body = ''
  let action: { label: string; run: () => void; icon: ReactNode } | null = null
  if (!installed && device === 'iphone') {
    title = `Install ${appName} on your iPhone`
    body = 'Add it to your Home Screen to open it like an app and get message and call alerts.'
    action = { label: 'Show me how', run: () => setOpen(true), icon: <Smartphone size={15} /> }
  } else if (!installed && device === 'android' && canInstall) {
    title = `Install ${appName}`
    body = 'Add it to your phone to open it like an app and get alerts.'
    action = { label: 'Install', run: () => void install(), icon: <Plus size={15} /> }
  } else if (installed && (push.state === 'off')) {
    title = 'Turn on notifications'
    body = 'Get new messages, calls and lead alerts even when the app is closed.'
    action = { label: push.busy ? 'Turning on…' : 'Turn on', run: () => void push.enable(), icon: <Bell size={15} /> }
  } else if (installed && push.state === 'blocked') {
    title = 'Notifications are blocked'
    body = device === 'iphone'
      ? `Open iPhone Settings, Notifications, ${appName}, and switch on Allow Notifications.`
      : 'Open your phone Settings, Apps, then allow notifications for this app.'
  } else {
    return null
  }

  return (
    <>
      <div className="swk-install-banner" role="region" aria-label={title}>
        <div className="swk-install-banner-icon"><Bell size={16} /></div>
        <div className="swk-install-banner-text">
          <b>{title}</b>
          <span>{body}</span>
        </div>
        {action && (
          <button type="button" className="btn primary sm" onClick={action.run} disabled={push.busy}>
            {action.icon}{action.label}
          </button>
        )}
        <button type="button" className="swk-install-banner-close" aria-label="Hide for a week" onClick={dismiss}><X size={16} /></button>
      </div>
      {open && (
        <div className="swk-ig-overlay" role="dialog" aria-modal="true" aria-label={`Install ${appName} on iPhone`} onClick={() => setOpen(false)}>
          <div className="swk-ig-sheet" onClick={e => e.stopPropagation()}>
            <div className="swk-ig-sheet-head">
              <b>Install {appName} on iPhone</b>
              <button type="button" className="swk-install-banner-close" aria-label="Close" onClick={() => setOpen(false)}><X size={18} /></button>
            </div>
            <IphoneInstallSteps appName={appName} />
            {iosVersion() !== null && (iosVersion() ?? 0) < 16.4 && (
              <p className="swk-ig-note">Your iPhone runs iOS {iosVersion()}. Update to iOS 16.4 or later (Settings, General, Software Update) to get notifications.</p>
            )}
            <button type="button" className="btn primary block" onClick={() => setOpen(false)}><Check size={15} /> Got it</button>
          </div>
        </div>
      )}
    </>
  )
}
