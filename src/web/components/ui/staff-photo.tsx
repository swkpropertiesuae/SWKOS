import { useEffect, useState } from 'react'
import { useAuthObjectUrl } from '../../lib/api'

// E-mails with no uploaded photo, remembered for this page load so every screen does not re-request a 404.
const missing = new Set<string>()
export const forgetPhotoMiss = (email?: string | null) => { if (email) missing.delete(email.toLowerCase()) }

/** Photo for a staff member. The server answers with their own uploaded photo, else the company portrait, else nothing (caller shows initials). */
export function StaffPhoto({ email, name, className, fallback }: { email?: string | null; name?: string | null; className?: string; fallback: React.ReactNode }) {
  const key = (email || name || '').trim().toLowerCase()
  const [failed, setFailed] = useState(false)
  useEffect(() => { setFailed(false) }, [key])
  const none = !key || failed || missing.has(key)
  const onFail = () => { missing.add(key); setFailed(true) }
  const resolved = useAuthObjectUrl(none ? undefined : `/api/users/${encodeURIComponent(key)}/photo`, onFail)
  if (none || !resolved) return <>{fallback}</>
  return (
    <img
      src={resolved}
      alt={name || ''}
      decoding="async"
      className={className}
      onError={onFail}
      onLoad={(e) => { if (e.currentTarget.naturalWidth === 0) onFail() }}
    />
  )
}
