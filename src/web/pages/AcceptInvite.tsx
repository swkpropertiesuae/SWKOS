import { useEffect, useState } from 'react';
import { post } from '../lib/api';

/** Public page for invitation and password-reset links. With ?token it sets a password; without one it asks for the email to send a reset link to. */
export function AcceptInvite() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') || '')
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [confirmPassword, setConfirmPassword] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    if (window.location.search.includes('token=')) {
      window.history.replaceState({}, '', '/accept-invite')
    }
  }, [])
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (token) {
      if (password.length < 10) { setErr('Password must be at least 10 characters.'); return }
      if (password !== confirmPassword) { setErr('Passwords do not match.'); return }
    }
    setBusy(true)
    try {
      if (token) { await post('/api/public/invite/accept', { token, password }); setPassword(''); setConfirmPassword(''); setMsg('Password saved. You can sign in now.') }
      else { await post('/api/public/invite/forgot', { email }); setMsg('If that address belongs to an account, a reset link is on its way.') }
    } catch (x: any) { setErr(x.message || 'Something went wrong') } finally { setBusy(false) }
  }
  return (
    <main style={{ maxWidth: 380, margin: '12vh auto', padding: '0 16px', fontFamily: 'inherit' }}>
      <h1 style={{ fontSize: 22 }}>{token ? 'Set your password' : 'Forgot your password?'}</h1>
      {msg ? <p>{msg} <a href="/">Go to sign in</a></p> : (
        <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
          {token
            ? <>
                <input type="password" required minLength={10} autoComplete="new-password" placeholder="New password (min 10 characters)" value={password} onChange={e => setPassword(e.target.value)} />
                <input type="password" required minLength={10} autoComplete="new-password" placeholder="Confirm new password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
              </>
            : <input type="email" required autoComplete="email" placeholder="Work email" value={email} onChange={e => setEmail(e.target.value)} />}
          {err && <div role="alert" style={{ color: '#8f1325' }}>{err}</div>}
          <button className="btn green" disabled={busy}>{token ? 'Save password' : 'Email me a reset link'}</button>
        </form>
      )}
    </main>
  )
}
