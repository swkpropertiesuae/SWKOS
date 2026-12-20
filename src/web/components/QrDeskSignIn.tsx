import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { RefreshCw, ShieldCheck, Smartphone } from 'lucide-react'
import { post } from '../lib/api'

type Status = 'loading' | 'pending' | 'approved' | 'expired' | 'denied' | 'error'

/** Desktop half of QR desk sign-in (ported from Betterway OS): show a QR, wait for a signed-in SWK phone to approve. */
export function QrDeskSignIn({ onSignedIn }: { onSignedIn: () => Promise<void> | void }) {
  const [status, setStatus] = useState<Status>('loading')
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
      setQr(await QRCode.toDataURL(`${window.location.origin}/qr-approve?code=${encodeURIComponent(r.code)}`, { width: 220, margin: 1, color: { dark: '#061428', light: '#ffffff' } }))
      setLeft(Math.max(10, Math.round((Date.parse(r.expiresAt) - Date.now()) / 1000)))
      setStatus('pending')
    } catch {
      setStatus('error')
    }
  }, [])

  useEffect(() => { void start() }, [start])

  useEffect(() => {
    if (status !== 'pending') return
    const tick = window.setInterval(() => setLeft(s => { if (s <= 1) { setStatus('expired'); return 0 } return s - 1 }), 1000)
    const poll = window.setInterval(async () => {
      if (!req.current) return
      try {
        const r = await post<{ status: Status }>('/api/public/qr-login/poll', req.current)
        if (r.status === 'approved') { setStatus('approved'); await done.current() }
        else if (r.status !== 'pending') setStatus(r.status)
      } catch { /* network blip: keep polling until expiry */ }
    }, 2000)
    return () => { clearInterval(tick); clearInterval(poll) }
  }, [status])

  return (
    <div className="rounded-2xl border border-[#d6e0ec] bg-white p-3.5 text-[#061428]">
      <div className="flex items-center gap-2 text-xs font-extrabold"><Smartphone size={14} className="text-[#144272]" /> Sign in with your phone</div>
      <p className="text-[11px] text-[#395575] mt-1 mb-2.5">Open SWK OS on your signed-in phone, scan this code and confirm. The code works once and lasts 2 minutes.</p>
      <div className="grid place-items-center min-h-[220px]" aria-live="polite">
        {status === 'loading' && <span className="text-xs text-[#50647e]">Preparing code…</span>}
        {status === 'pending' && qr && (
          <>
            <img src={qr} alt="QR code to sign in to SWK OS on this computer" width={220} height={220} />
            <span className="text-[11px] text-[#50647e] mt-1">Expires in {left}s</span>
          </>
        )}
        {status === 'approved' && <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-700"><ShieldCheck size={15} /> Approved. Signing you in…</span>}
        {(status === 'expired' || status === 'denied' || status === 'error') && (
          <div className="grid place-items-center gap-2 text-center">
            <span className="text-xs text-[#50647e]">
              {status === 'expired' ? 'This code has expired.' : status === 'denied' ? 'The sign-in was declined on the phone.' : 'Could not create a sign-in code. Check your connection.'}
            </span>
            <button type="button" className="btn outline sm" onClick={() => void start()}><RefreshCw /> New code</button>
          </div>
        )}
      </div>
    </div>
  )
}
