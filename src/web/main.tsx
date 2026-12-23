try {
  const savedTheme = localStorage.getItem('swk-theme')
  const theme = savedTheme === 'dark' ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
  document.documentElement.classList.toggle('dark', theme === 'dark')
  const isNative = Boolean((window as any).Capacitor?.isNativePlatform?.() || (window as any).__SWK_CONFIG__?.MOBILE_SHELL)
  const isSmallTouch = typeof window !== 'undefined' && (window.innerWidth < 1024 || window.matchMedia?.('(pointer: coarse)').matches)
  if (isNative) document.documentElement.classList.add('swk-native-app')
  if (isNative || isSmallTouch) document.documentElement.classList.add('swk-mobile-perf')
} catch { /* ignore */ }
import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import './index.css';
import App from './App';
import { FilePreviewGate } from './components/FilePreviewGate';
import { MetaProvider } from './lib/meta';
import { UiCustomizationProvider } from './lib/uiCustomization';
import { UiCustomiserProvider } from './context/UiCustomiserContext';
import { ToastProvider } from './lib/toast';
import { DialogProvider } from './ui/kit';
import { applyLangToDocument,startDomTranslator } from './lib/i18n';
import { startOfflineSync } from './lib/offlineQueue';
import { installFastQueryCacheSync, warmCoreRoutesOnIdle } from './lib/prefetch';
import { installNativeShell } from './lib/nativeShell';

// After a new version is deployed, an open page can ask for page code that no longer exists. Reload once, quietly, to
// pick up the new version instead of showing an error.
const STALE_CODE = /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [\w-]+ failed|Unable to preload CSS/i
function reloadOnceForNewVersion(): boolean {
  try {
    const key = 'swk.reloaded-for-update'
    const last = Number(sessionStorage.getItem(key) || 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem(key, String(Date.now()))
  } catch {
    return false
  }
  window.location.reload()
  return true
}
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnceForNewVersion()) event.preventDefault()
})

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[SWK OS] Unhandled UI error:', error, info?.componentStack)
    if (STALE_CODE.test(String(error?.message || ''))) reloadOnceForNewVersion()
  }
  render() {
    if (!this.state.error) return this.props.children
    const btn = { flex: '1 1 140px', minHeight: 44, borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: 'pointer' } as const
    return (
      <div style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', padding: 20, background: '#f2f7fb', color: '#162b3d', fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }}>
        <div role="alert" style={{ maxWidth: 420, width: '100%', background: '#FFFFFF', border: '1px solid #d3e4f0', borderRadius: 16, padding: 24, boxShadow: '0 6px 24px rgba(22, 43, 61, 0.06)' }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#096ca3', marginBottom: 8 }}>SWK OS</div>
          <h2 style={{ margin: '0 0 8px', fontSize: 20, lineHeight: 1.3 }}>Something went wrong on this screen</h2>
          <p style={{ margin: '0 0 18px', fontSize: 14, color: '#435361', lineHeight: 1.55 }}>
            Nothing you saved was lost. Reload to carry on, or go back to Home.
          </p>
          {import.meta.env.DEV && (
            <pre style={{ margin: '0 0 16px', padding: 10, borderRadius: 10, background: '#FFF1F2', fontSize: 11, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#9F1239' }}>
              {this.state.error.message || 'Unknown error'}
            </pre>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" onClick={() => window.location.reload()} style={{ ...btn, border: 0, background: '#2f5f8f', color: '#FFFFFF' }}>
              Reload
            </button>
            <button type="button" onClick={() => window.location.assign('/home')} style={{ ...btn, border: '1px solid #d3e4f0', background: '#FFFFFF', color: '#162b3d' }}>
              Go to Home
            </button>
          </div>
        </div>
      </div>
    )
  }
}

applyLangToDocument()
installNativeShell()
startOfflineSync()
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !(window as any).Capacitor?.isNativePlatform?.()) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 90_000,
      gcTime: 20 * 60_000,
      placeholderData: (prev: unknown) => prev,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})
installFastQueryCacheSync(qc)
if (typeof window !== 'undefined') {
  window.addEventListener('swk:app-resume', () => {
    void qc.invalidateQueries({ refetchType: 'active' })
  })
}
warmCoreRoutesOnIdle()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={qc}>
          <BrowserRouter>
            <ToastProvider>
              <DialogProvider>
                <MetaProvider>
                  <UiCustomizationProvider>
                    <UiCustomiserProvider>
                      <App />
                      <FilePreviewGate />
                    </UiCustomiserProvider>
                  </UiCustomizationProvider>
                </MetaProvider>
              </DialogProvider>
            </ToastProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </MotionConfig>
    </AppErrorBoundary>
  </StrictMode>,
)
startDomTranslator()

