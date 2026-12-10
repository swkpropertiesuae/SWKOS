import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import QRCode from 'qrcode'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Camera,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MonitorSmartphone,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react'
import { api, del, get, post, upload } from '../lib/api'
import { teamProfileByEmail } from '@shared/swk-team-profiles'
import { useMeta } from '../lib/meta'
import { Badge, ErrorBox, PageHeader, Spinner } from '../ui/kit'
import { useToast } from '../lib/toast'
import { forgetPhotoMiss } from '../components/ui/staff-photo'
import { fmtIsoStamp } from '../lib/format'
import {
  CorporateActionButton,
  PasswordStrengthMeter,
  SpotlightSurface,
} from '../components/ui/CorporatePrimitives21'

export function ProfilePage() {
  const { me, reload } = useMeta()
  const toast = useToast()
  const qc = useQueryClient()
  const nav = useNavigate()

  const [cur, setCur] = useState('')
  const [nw, setNw] = useState('')
  const [nw2, setNw2] = useState('')
  const [showCur, setShowCur] = useState(false)
  const [showNw, setShowNw] = useState(false)
  const [showNw2, setShowNw2] = useState(false)
  const [busy, setBusy] = useState(false)

  const [setup, setSetup] = useState<null | { secret: string; uri: string; qr: string }>(null)
  const [code, setCode] = useState('')
  const [pwOff, setPwOff] = useState('')
  const [pwSetup, setPwSetup] = useState('')
  const [offCode, setOffCode] = useState('')

  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => get<any[]>('/api/auth/sessions') })
  const history = useQuery({ queryKey: ['loginhist'], queryFn: () => get<any[]>('/api/auth/login-history') })

  useEffect(() => {
    void reload()
  }, [])

  const changePw = async (e: React.FormEvent) => {
    e.preventDefault()
    if (nw !== nw2) {
      toast.error('The new passwords do not match')
      return
    }
    const wasForced = Boolean(me?.mustChangePassword)
    setBusy(true)
    try {
      await post('/api/auth/change-password', { current: cur, next: nw })
      toast.ok('Password changed — other sessions were signed out')
      setCur('')
      setNw('')
      setNw2('')
      await reload()
      if (wasForced) nav('/home', { replace: true })
    } catch (er: any) {
      toast.error(er.message)
    } finally {
      setBusy(false)
    }
  }

  const start2fa = async () => {
    try {
      const r = await post<{ secret: string; uri: string }>('/api/auth/totp/setup', { password: pwSetup })
      setSetup({ ...r, qr: await QRCode.toDataURL(r.uri, { margin: 1, width: 180 }) })
      setPwSetup('')
    } catch (er: any) {
      toast.error(er.message)
    }
  }

  return (
    <div className="fade-in max-w-5xl space-y-4">
      <PageHeader
        icon={<KeyRound size={20} />}
        title="Profile & security"
        subtitle={`${me?.name} · ${me?.email} · ${me?.role}`}
      />
      {me?.mustChangePassword && (
        <div className="p-4 rounded-[14px] border border-[#bfd7ee] bg-[#eef5fc] text-[#061428] text-[13.5px] shadow-xs">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 size-8 shrink-0 rounded-[10px] bg-[#144272] text-white grid place-items-center">
              <KeyRound size={16} />
            </div>
            <div>
              <div className="font-bold text-[14.5px] text-[#061428]">Reset your temporary demo password to continue</div>
              <p className="m-0 mt-1 text-[#26415e] leading-relaxed">
                Your account was reset to a temporary demo password (<code className="px-1.5 py-0.5 rounded bg-white/80 font-mono text-[12px] text-[#144272]">Name@swk2026</code>). Enter it below as your current password and set a strong personal password (10+ characters with uppercase, lowercase, and a number or symbol) — SWK OS unlocks immediately after saving.
              </p>
            </div>
          </div>
        </div>
      )}
      {!me?.mustChangePassword && <MyProfileCard />}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Active Change Password Card */}
        <SpotlightSurface className="card p-5" spotlightColor="rgba(154, 123, 79, 0.08)">
          <form onSubmit={changePw} className="grid gap-3.5 content-start">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-line">
              <h3 className="m-0 text-[16px] flex items-center gap-2">
                <Lock size={16} className="text-[#144272]" /> Change password
              </h3>
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Security
              </span>
            </div>

            {me?.defaultPassword && (
              <div className="text-xs bg-[#fffbeb] border border-[#fde68a] text-[#92400e] rounded-[9px] px-3 py-2 font-semibold">
                You are signed in with a temporary demo password — please reset it to your own personal password now.
              </div>
            )}

            <div>
              <label className="label" htmlFor="prof-cur-pw">Current password</label>
              <div className="relative">
                <input
                  id="prof-cur-pw"
                  className="input pr-10"
                  type={showCur ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={cur}
                  onChange={e => setCur(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowCur(v => !v)}
                  aria-label={showCur ? 'Hide current password' : 'Show current password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 size-7 rounded-[6px] grid place-items-center bg-transparent border-0 text-muted hover:text-ink cursor-pointer"
                >
                  {showCur ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <div>
              <label className="label" htmlFor="prof-new-pw">New password</label>
              <div className="relative">
                <input
                  id="prof-new-pw"
                  className="input pr-10"
                  type={showNw ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={10}
                  value={nw}
                  onChange={e => setNw(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowNw(v => !v)}
                  aria-label={showNw ? 'Hide new password' : 'Show new password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 size-7 rounded-[6px] grid place-items-center bg-transparent border-0 text-muted hover:text-ink cursor-pointer"
                >
                  {showNw ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <div>
              <label className="label" htmlFor="prof-new-pw2">Repeat new password</label>
              <div className="relative">
                <input
                  id="prof-new-pw2"
                  className="input pr-10"
                  type={showNw2 ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={nw2}
                  onChange={e => setNw2(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowNw2(v => !v)}
                  aria-label={showNw2 ? 'Hide repeated password' : 'Show repeated password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 size-7 rounded-[6px] grid place-items-center bg-transparent border-0 text-muted hover:text-ink cursor-pointer"
                >
                  {showNw2 ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <PasswordStrengthMeter password={nw} confirmPassword={nw2} showMatch />

            <CorporateActionButton type="submit" disabled={busy} className="w-fit min-h-[40px] px-5">
              {busy ? 'Updating…' : 'Update password'}
            </CorporateActionButton>
          </form>
        </SpotlightSurface>

        {/* Two-Step Verification Card */}
        <SpotlightSurface className="card p-5" spotlightColor="rgba(154, 123, 79, 0.08)">
          <div className="grid gap-3.5 content-start">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-line">
              <h3 className="m-0 text-[16px] flex items-center gap-2">
                <Smartphone size={17} className="text-[#144272]" /> Two-step verification
              </h3>
              {me?.totp ? <Badge value="Protected · On" tone="green" /> : <Badge value="Not enabled" tone="grey" />}
            </div>

            <p className="text-sm text-muted m-0 leading-relaxed">
              Add a 6-digit code from an authenticator app (Microsoft Authenticator, Google Authenticator, 1Password…) to protect your SWK OS sign-in.
            </p>

            {me?.totp ? (
              <div className="grid gap-2.5 max-w-xs">
                <input
                  className="input"
                  type="password"
                  placeholder="Confirm your password"
                  value={pwOff}
                  onChange={e => setPwOff(e.target.value)}
                />
                <input
                  className="input text-center font-mono tracking-[0.3em]"
                  aria-label="Current authenticator code"
                  placeholder="Current 6-digit code"
                  inputMode="numeric"
                  maxLength={6}
                  value={offCode}
                  onChange={e => setOffCode(e.target.value.replace(/\D/g, ''))}
                />
                <button
                  className="btn red w-fit"
                  disabled={me?.mustChangePassword || !pwOff || offCode.length !== 6}
                  onClick={async () => {
                    try {
                      await post('/api/auth/totp/disable', { password: pwOff, code: offCode })
                      toast.ok('Two-step verification turned off')
                      setPwOff('')
                      setOffCode('')
                      await reload()
                      void qc.invalidateQueries({ queryKey: ['sessions'] })
                    } catch (er: any) {
                      toast.error(er.message)
                    }
                  }}
                >
                  Turn off
                </button>
              </div>
            ) : setup ? (
              <div className="grid gap-3">
                <div className="flex gap-4 items-center flex-wrap rounded-[10px] border border-line bg-soft p-3">
                  <img
                    src={setup.qr}
                    alt="QR code to scan with your authenticator app"
                    width="140"
                    height="140"
                    className="rounded-[8px] border border-line bg-white p-1"
                  />
                  <div className="text-sm min-w-0 flex-1">
                    <div className="text-muted text-xs">Can't scan? Enter this setup key:</div>
                    <code className="block font-mono text-[12.5px] bg-card border border-line rounded-[7px] px-2.5 py-1.5 mt-1.5 break-all">
                      {setup.secret}
                    </code>
                  </div>
                </div>
                <div className="space-y-2 max-w-xs">
                  <div className="flex gap-2">
                    <input
                      className="input text-center font-mono tracking-[0.3em]"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={code}
                      onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
                    />
                    <button
                      className="btn green"
                      disabled={code.length !== 6}
                      onClick={async () => {
                        try {
                          await post('/api/auth/totp/enable', { code })
                          toast.ok('Two-step verification is on')
                          setSetup(null)
                          setCode('')
                          await reload()
                          void qc.invalidateQueries({ queryKey: ['sessions'] })
                        } catch (er: any) {
                          toast.error(er.message)
                        }
                      }}
                    >
                      Verify
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    {[0, 1, 2, 3, 4, 5].map(n => (
                      <span
                        key={n}
                        className={`h-1 flex-1 rounded-full transition-colors ${
                          code.length > n ? 'bg-[#144272]' : 'bg-line'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-2.5 max-w-xs">
                <label className="label" htmlFor="totp-password">Confirm your password</label>
                <input
                  id="totp-password"
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={pwSetup}
                  onChange={e => setPwSetup(e.target.value)}
                />
                <CorporateActionButton
                  type="button"
                  disabled={me?.mustChangePassword || !pwSetup}
                  onClick={() => void start2fa()}
                  className="w-fit min-h-[40px] px-5"
                >
                  <ShieldCheck size={15} /> Set up 2FA
                </CorporateActionButton>
              </div>
            )}
          </div>
        </SpotlightSurface>

        {/* Active Sessions */}
        <div className="card p-5 lg:col-span-2">
          <h3 className="m-0 mb-3 text-[16px] flex items-center gap-2">
            <MonitorSmartphone size={18} className="text-[#144272]" /> Active sessions
          </h3>
          {!sessions.data ? (
            <Spinner />
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th>Device</th>
                    <th>IP</th>
                    <th>Signed in</th>
                    <th>Last active</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sessions.data.map(s => (
                    <tr key={s.id}>
                      <td className="max-w-[360px] truncate" title={s.user_agent}>
                        {(s.user_agent ?? '').slice(0, 70) || 'Unknown'}{' '}
                        {s.current && <Badge value="This device" tone="green" />}
                      </td>
                      <td className="font-mono-num">{s.ip}</td>
                      <td>{fmtIsoStamp(s.created_at)}</td>
                      <td>{fmtIsoStamp(s.last_seen)}</td>
                      <td>
                        {!s.current && (
                          <button
                            className="btn outline sm"
                            onClick={async () => {
                              try {
                                await del(`/api/auth/sessions/${s.id}`)
                                toast.ok('Session signed out')
                                void qc.invalidateQueries({ queryKey: ['sessions'] })
                              } catch (er: any) {
                                toast.error(er.message)
                              }
                            }}
                          >
                            Sign out
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Sign-in History */}
        <div className="card p-5 lg:col-span-2">
          <h3 className="m-0 mb-3 text-[16px]">Recent sign-in activity</h3>
          {!history.data ? (
            <Spinner />
          ) : (
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Result</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {history.data.map((h, i) => (
                    <tr key={i}>
                      <td>{fmtIsoStamp(h.at)}</td>
                      <td>
                        <Badge
                          value={h.success ? 'Success' : `Failed – ${h.reason}`}
                          tone={h.success ? 'green' : 'red'}
                        />
                      </td>
                      <td className="font-mono-num">{h.ip}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

type Profile = {
  name: string
  email: string
  designation: string | null
  work_phone: string
  about: string
  languages: string
  has_photo: boolean
  photo_url: string | null
}

/** Own profile for internal use: photo, internal phone, languages and a short about line. Name, e-mail, role and designation are managed by HR / Admin. */
function MyProfileCard() {
  const toast = useToast()
  const qc = useQueryClient()
  const prof = useQuery({ queryKey: ['my-profile'], queryFn: () => get<Profile>('/api/auth/profile') })
  const [form, setForm] = useState<{ work_phone: string; languages: string; about: string } | null>(null)
  const [stamp, setStamp] = useState(Date.now())
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (prof.data && !form) {
      setForm({ work_phone: prof.data.work_phone, languages: prof.data.languages, about: prof.data.about })
    }
  }, [prof.data, form])

  const p = prof.data
  const web = teamProfileByEmail(p?.email)
  const photo = p?.has_photo && p.photo_url ? `${p.photo_url}?v=${stamp}` : web?.photo
  const refresh = () => {
    setStamp(Date.now())
    void qc.invalidateQueries({ queryKey: ['my-profile'] })
  }
  const choose = async (f?: File) => {
    if (!f) return
    setBusy(true)
    try {
      await upload([f], {}, '/api/auth/profile/photo')
      forgetPhotoMiss(p?.email)
      toast.ok('Photo updated')
      refresh()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api('PATCH', '/api/auth/profile', form)
      toast.ok('Profile saved')
      refresh()
    } catch (er: any) {
      toast.error(er.message)
    } finally {
      setBusy(false)
    }
  }

  if (prof.error) return <div className="mb-4"><ErrorBox error={prof.error} onRetry={() => void prof.refetch()} /></div>
  if (!p || !form) return <div className="card p-5 mb-4"><Spinner /></div>

  const bioPct = Math.min(100, Math.round((form.about.length / 280) * 100))

  return (
    <SpotlightSurface className="web-card p-6" spotlightColor="rgba(154, 123, 79, 0.08)">
      <form onSubmit={save} className="grid gap-6 md:grid-cols-[190px_1fr]">
        <div className="flex flex-col items-center gap-3">
          <span className="flex size-36 items-center justify-center overflow-hidden rounded-full bg-[#121c2b] text-3xl font-semibold text-[#5e9ed2] ring-4 ring-[#f5f4f0] border-2 border-[#5e9ed2]/50 shadow-[0_12px_28px_rgba(17,24,36,0.16)]">
            {photo ? (
              <img src={photo} alt="Your profile photo" className="size-full object-cover object-top" />
            ) : (
              p.name.split(' ').map(x => x[0]).slice(0, 2).join('')
            )}
          </span>
          <label className="web-btn light cursor-pointer" style={{ height: 38 }}>
            <Camera size={14} /> {p.has_photo ? 'Change photo' : 'Upload photo'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              disabled={busy}
              onChange={e => {
                void choose(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          {p.has_photo && (
            <button
              type="button"
              className="btn ghost sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await del('/api/auth/profile/photo')
                  toast.ok('Photo removed')
                  refresh()
                } catch (er: any) {
                  toast.error(er.message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Trash2 size={14} /> Remove
            </button>
          )}
          <p className="m-0 text-center text-[11px] text-muted">
            JPG, PNG or WebP, up to 5 MB. Seen by colleagues inside SWK OS only.
          </p>
        </div>

        <div className="grid content-start gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2 pb-2.5 border-b border-line">
            <div className="web-eyebrow">My profile · internal</div>
            <h3 className="m-0 mt-1 text-[22px] font-bold tracking-[-0.03em] text-ink">{p.name}</h3>
            <p className="m-0 text-[13px] text-muted">
              {p.designation || 'SWK Properties LLC'} · {p.email}
            </p>
          </div>

          <label>
            <span className="label">Internal phone / extension</span>
            <input
              className="input"
              value={form.work_phone}
              maxLength={40}
              onChange={e => setForm({ ...form, work_phone: e.target.value })}
              placeholder="+971 …"
            />
          </label>
          <label>
            <span className="label">Languages</span>
            <input
              className="input"
              value={form.languages}
              maxLength={120}
              onChange={e => setForm({ ...form, languages: e.target.value })}
              placeholder={web?.languages.join(', ') || 'English, Arabic'}
            />
          </label>
          <label className="sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <span className="label">About me (shown to colleagues)</span>
              <span className="font-mono-num text-[11px] text-muted">{form.about.length}/280</span>
            </div>
            <textarea
              className="textarea"
              value={form.about}
              maxLength={280}
              onChange={e => setForm({ ...form, about: e.target.value })}
              placeholder="What you handle, how to reach you"
            />
            <div className="mt-1.5 h-1 w-full rounded-full bg-line overflow-hidden" aria-hidden="true">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${bioPct}%`,
                  background: bioPct > 90 ? '#144272' : '#121c2b',
                }}
              />
            </div>
          </label>

          <p className="m-0 text-[12px] text-muted sm:col-span-2">
            Name, e-mail, role and designation are set by HR and the Admin.
          </p>
          <div className="sm:col-span-2">
            <CorporateActionButton type="submit" disabled={busy} className="min-h-[40px] px-5">
              {busy ? 'Saving…' : 'Save profile'}
            </CorporateActionButton>
          </div>
        </div>
      </form>
    </SpotlightSurface>
  )
}
