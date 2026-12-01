import type { CapacitorConfig } from '@capacitor/cli'

// Brand kit: Deep Navy Ink for the app chrome, Deep Abyssal Midnight (the app icon's background) for the splash.
const PETROL = '#0A192F'
const SPLASH = '#071324'

const config: CapacitorConfig = {
  appId: 'ae.swkproperties.os',
  appName: 'SWK OS',
  webDir: 'www',
  backgroundColor: PETROL,
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    // Only the SWK API host may load inside the app WebView. Every other http(s) link opens in the
    // system browser / in-app browser sheet (see src/web/lib/nativeShell.ts).
    allowNavigation: ['os.swk.properties'],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    // The web layer pads itself with env(safe-area-inset-*) (viewport-fit=cover), so the scroll view
    // must not add its own automatic inset on top of that.
    contentInset: 'never',
    allowsLinkPreview: false,
    scrollEnabled: true,
  },
  plugins: {
    // Keep CapacitorHttp disabled so WebView fetch() + ReadableStream SSE streaming
    // works intact for Omni-AI (/api/omni-ai/chat/stream) and live streams.
    CapacitorHttp: {
      enabled: false,
    },
    // Android 15/16 edge-to-edge: on WebView < 140 the WebView is padded natively, on newer WebViews the
    // real insets are passed through and exposed as --safe-area-inset-* / env(safe-area-inset-*).
    SystemBars: {
      insetsHandling: 'css',
      style: 'DARK',
      initialViewportFitValueHint: 'cover',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    SplashScreen: {
      // Held until the web app has painted its first screen (nativeShell.ts hides it), with a
      // hard cap so a slow device never sees a stuck splash.
      launchShowDuration: 4000,
      launchAutoHide: true,
      launchFadeOutDuration: 200,
      backgroundColor: SPLASH,
      showSpinner: false,
      androidScaleType: 'CENTER_INSIDE',
      splashFullScreen: false,
      splashImmersive: false,
    },
    Keyboard: {
      // Inputs stay visible above the keyboard; the accessory bar adds Done on iOS.
      resize: 'native',
    },
  },
}

export default config
