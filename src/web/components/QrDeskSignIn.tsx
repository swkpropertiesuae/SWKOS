import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { CheckCircle2, Clock, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react'
import { post } from '../lib/api'

type Status = 'loading' | 'pending' | 'approved' | 'expired' | 'denied' | 'error'

/** Desktop QR desk sign-in matched to Betterway OS's QrCodeScanLogin presentation in SWK Navy/Sapphire/Chrome. */
export function QrDeskSignIn({ onSignedIn }: { onSignedIn: () => Promise<void> | void }) {
  const [status, setStatus] = useState<Status>('loading')
  const [code, setCode] = useState('')
  const [qr, setQr] = useState('')
  const [left, setLeft] = useState(120)
  const req = useRef<{ code: string; pollSecret: string } | null>(null)
  const done = useRef(onSignedIn)
  done.current = onSignedIn

  const start = useCallback(async () => {
    setStatus('loading')
    try {
      const r = await post<{ code: string; pollSecret: string; expiresAt: string }>('/api/public/qr-login/start', {})
      req.current = { code: r.code, pollSecret: r.pollSecret }
      setCode(r.code)
      setQr(
        await QRCode.toDataURL(`${window.location.origin}/qr-approve?code=${encodeURIComponent(r.code)}`, {
          width: 212,
          margin: 2,
          color: { dark: '#113236', light: '#ffffff' },
          errorCorrectionLevel: 'M',
        }),
      )
      setLeft(Math.max(10, Math.round((Date.parse(r.expiresAt) - Date.now()) / 1000)))
      setStatus('pending')
    } catch {
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    void start()
  }, [start])

  useEffect(() => {
    if (status !== 'pending') return
    const tick = window.setInterval(
      () =>
        setLeft(s => {
          if (s <= 1) {
            setStatus('expired')
            return 0
          }
          return s - 1
        }),
      1000,
    )
    const poll = window.setInterval(async () => {
      if (!req.current) return
      try {
        const r = await post<{ status: Status }>('/api/public/qr-login/poll', req.current)
        if (r.status === 'approved') {
          setStatus('approved')
          await done.current()
        } else if (r.status !== 'pending') {
          setStatus(r.status)
        }
      } catch {
        /* network blip: keep polling until expiry */
      }
    }, 2000)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
    }
  }, [status])

  const mins = Math.floor(left / 60)
  const secs = String(left % 60).padStart(2, '0')

  return (
    <div className="space-y-4 text-center">
      <div className="text-xs text-[var(--bwos-muted,#455d60)] leading-relaxed">
        Scan with a signed-in <span className="font-semibold text-[var(--bwos-ink,#113236)]">SWK Properties OS</span> mobile
        session to authorize this workstation.
      </div>

      <div
        className="relative mx-auto w-[216px] h-[216px] rounded-2xl bg-white p-3 border border-[#64abb4]/45 shadow-md flex items-center justify-center overflow-hidden"
        aria-live="polite"
      >
        <span aria-hidden="true" className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-[#1d5057] rounded-tl" />
        <span aria-hidden="true" className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-[#64abb4] rounded-tr" />
        <span aria-hidden="true" className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-[#64abb4] rounded-bl" />
        <span aria-hidden="true" className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-[#1d5057] rounded-br" />

        {status === 'loading' && <div className="text-xs text-[#455d60] font-medium">Generating QR token…</div>}

        {status === 'pending' && qr && (
          <>
            <img
              src={qr}
              alt="QR code to sign in to SWK OS on this computer"
              className="w-[188px] h-[188px] object-contain rounded-lg"
            />
            <div className="bw-qr-scan-beam" aria-hidden="true" />
          </>
        )}

        {status === 'approved' && (
          <div className="flex flex-col items-center gap-2 text-[#1d5057]">
            <CheckCircle2 className="w-10 h-10 text-emerald-600" />
            <span className="text-xs font-bold">Session Authorized</span>
          </div>
        )}

        {(status === 'expired' || status === 'denied' || status === 'error') && (
          <div className="flex flex-col items-center gap-2 px-3">
            <span className="text-xs font-semibold text-rose-700">
              {status === 'expired'
                ? 'QR token expired'
                : status === 'denied'
                  ? 'Sign-in declined on phone'
                  : 'QR login unavailable'}
            </span>
            <button
              type="button"
              onClick={() => void start()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1d5057] text-white text-xs font-semibold cursor-pointer border-0 hover:bg-[#11363a]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh QR
            </button>
          </div>
        )}
      </div>

      {status === 'pending' && code && (
        <div className="rounded-xl bg-[var(--bwos-surface-2,#e9f2f3)] dark:bg-white/[0.05] border border-[var(--bwos-border,#dae6e8)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-[var(--bwos-muted,#455d60)]">
            <Clock className="w-3.5 h-3.5 text-[#1d5057] dark:text-[#64abb4]" />
            <span className="font-mono-num font-semibold">
              {mins}:{secs}
            </span>
          </div>
          <div
            className="font-mono-num text-[11px] font-bold tracking-wider text-[#1d5057] dark:text-[#c3e4e9] truncate max-w-[140px]"
            title={code}
          >
            {code.slice(0, 10)}…
          </div>
          <button
            type="button"
            onClick={() => void start()}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1d5057] dark:text-[#64abb4] hover:underline cursor-pointer bg-transparent border-0"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>
      )}

      <div className="flex items-center justify-center gap-4 text-[11px] text-[var(--bwos-muted,#455d60)]">
        <span className="inline-flex items-center gap-1">
          <Smartphone className="w-3.5 h-3.5 text-[#1d5057] dark:text-[#64abb4]" />
          SWK Mobile App
        </span>
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-[#1d5057] dark:text-[#64abb4]" />
          120s Expiring Handshake
        </span>
      </div>
    </div>
  )
}
