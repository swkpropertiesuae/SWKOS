import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Monitor, ShieldAlert, ShieldCheck } from 'lucide-react'
import { get, post } from '../../lib/api'
import { ErrorBox, Loading } from '../../ui/kit'
import { fmtDateTime } from '../../lib/format'

/** Phone half of QR desk sign-in: shows which computer is asking before the person confirms. */
export default function QrApprovePage() {
  const [sp] = useSearchParams()
  const code = sp.get('code') ?? ''
  const info = useQuery({
    queryKey: ['qr-login', code],
    enabled: /^[A-Za-z0-9_-]{20,40}$/.test(code),
    retry: false,
    queryFn: () => get<{ status: string; desktop?: { ip: string; browser: string; requestedAt: string } }>(`/api/auth/qr-login/${encodeURIComponent(code)}`),
  })
  const [done, setDone] = useState<'' | 'approved' | 'denied'>('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)

  const decide = async (approve: boolean) => {
    setBusy(true); setErr(null)
    try { await post(`/api/auth/qr-login/${encodeURIComponent(code)}/decision`, { approve }); setDone(approve ? 'approved' : 'denied') }
    catch (e) { setErr(e) }
    finally { setBusy(false) }
  }

  const d = info.data?.desktop
  return (
    <div className="fade-in max-w-md mx-auto py-6">
      <div className="card p-5 grid gap-4">
        <h1 className="cbx-title m-0 flex items-center gap-2 text-[19px]"><Monitor size={20} /> Sign in on a computer</h1>
        {!code || !info.isFetching && !info.data && !info.error ? (
          <p className="cbx-muted m-0">Scan the QR shown on the SWK OS sign-in screen of the computer.</p>
        ) : info.isLoading ? (
          <Loading />
        ) : info.error ? (
          <ErrorBox error={info.error} />
        ) : done === 'approved' ? (
          <p className="m-0 flex items-center gap-2 font-semibold text-emerald-700"><ShieldCheck size={18} /> Approved. The computer is signing in as you now.</p>
        ) : done === 'denied' ? (
          <p className="m-0 font-semibold">Declined. The computer was not signed in.</p>
        ) : info.data?.status !== 'pending' || !d ? (
          <p className="cbx-muted m-0">This request has expired or was already used. Refresh the QR on the computer and scan again.</p>
        ) : (
          <>
            <p className="m-0">A computer is asking to sign in to SWK OS <b>as you</b>. Approve only if it is the computer in front of you.</p>
            <dl className="m-0 grid grid-cols-[110px_1fr] gap-y-1.5 text-[13px]">
              <dt className="cbx-muted">Browser</dt><dd className="m-0 font-semibold">{d.browser}</dd>
              <dt className="cbx-muted">Network address</dt><dd className="m-0 font-semibold">{d.ip}</dd>
              <dt className="cbx-muted">Requested</dt><dd className="m-0 font-semibold">{fmtDateTime(d.requestedAt)}</dd>
            </dl>
            <p className="m-0 text-[12px] flex gap-1.5 text-amber-700"><ShieldAlert size={15} className="shrink-0" /> If someone sent you this link or code, decline it. SWK staff never ask you to approve a sign-in for them.</p>
            {err != null && <ErrorBox error={err} />}
            <div className="flex gap-2">
              <button className="btn outline flex-1" disabled={busy} onClick={() => void decide(false)}>Decline</button>
              <button className="btn green flex-1" disabled={busy} onClick={() => void decide(true)}>Approve sign-in</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
