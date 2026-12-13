import { ArrowLeft, Compass, Home, Lock } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

/**
 * A calm full-page notice for "you can't open this" and "this page doesn't exist", with a way out
 * (Home, and Back when there is somewhere to go back to), instead of a bare red error line.
 */
export function NoticePanel({ kind, message, title }: { kind: 'no-access' | 'not-found'; message?: string; title?: string }) {
  const navigate = useNavigate()
  const canGoBack = typeof window !== 'undefined' && window.history.length > 1
  const heading = title ?? (kind === 'no-access' ? 'You don’t have access to this page' : 'We couldn’t find that page')
  const body =
    message ??
    (kind === 'no-access'
      ? 'If you need it for your work, ask your manager or the Owner to give you access.'
      : 'The link may be old or mistyped. Use Home to find what you need.')
  return (
    <div className="flex justify-center px-4 py-10 sm:py-16">
      <section
        role="status"
        aria-live="polite"
        className="w-full max-w-md rounded-2xl border border-line bg-card p-6 text-center shadow-sm sm:p-8"
      >
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-[#eef5fc] text-[#144272]">
          {kind === 'no-access' ? <Lock size={26} aria-hidden /> : <Compass size={26} aria-hidden />}
        </div>
        <h1 className="m-0 font-display text-[20px] font-bold leading-tight text-ink">{heading}</h1>
        <p className="mx-auto mb-0 mt-2 max-w-sm text-[14px] leading-relaxed text-muted">{body}</p>
        {kind === 'no-access' && message ? (
          <p className="mx-auto mb-0 mt-2 max-w-sm text-[13px] leading-relaxed text-muted">
            If you need it for your work, ask your manager or the Owner to give you access.
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link to="/home" className="btn green no-underline">
            <Home size={15} aria-hidden /> Go to Home
          </Link>
          {canGoBack ? (
            <button type="button" className="btn outline" onClick={() => navigate(-1)}>
              <ArrowLeft size={15} aria-hidden /> Go back
            </button>
          ) : null}
        </div>
      </section>
    </div>
  )
}
