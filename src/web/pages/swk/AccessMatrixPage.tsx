import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw, Save, ShieldCheck, UserCog } from 'lucide-react'
import { get, put } from '../../lib/api'
import { ErrorBox, Loading } from '../../ui/kit'

/**
 * Owner-only access matrix. Every area is on by default, so SWK OS works as before until the Owner
 * switches something off for a role or for one person. The matrix can only narrow access; the base
 * role rules (Owner, Admin, Manager, Independent, HR, Office Admin, Staff) still apply underneath.
 */
interface Catalog {
  roles: { role: string; label: string; tier: string; scope: string }[]
  modules: { id: string; title: string; description: string }[]
  permissions: { key: string; moduleId: string; label: string; description: string }[]
}
interface MatrixResp extends Catalog { roleOverrides: Record<string, Record<string, boolean>>; matrix: Record<string, Record<string, boolean>> }
interface UserRow { id: number; name: string; email: string; role_name: string | null; overrides: Record<string, boolean>; effective: Record<string, boolean> }

export default function AccessMatrixPage() {
  const qc = useQueryClient()
  const mq = useQuery({ queryKey: ['owner-rbac'], queryFn: () => get<MatrixResp>('/api/owner/rbac') })
  const uq = useQuery({ queryKey: ['owner-rbac-users'], queryFn: () => get<{ users: UserRow[] }>('/api/owner/rbac/users') })
  const [tab, setTab] = useState<'roles' | 'people'>('roles')
  const [draft, setDraft] = useState<Record<string, Record<string, boolean>> | null>(null)
  const [userId, setUserId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const [saved, setSaved] = useState('')

  const data = mq.data
  const overrides = draft ?? data?.roleOverrides ?? {}
  const byModule = useMemo(() => (data?.modules ?? []).map(m => ({ ...m, perms: (data?.permissions ?? []).filter(p => p.moduleId === m.id) })), [data])
  const users = uq.data?.users ?? []
  const user = users.find(u => u.id === userId) ?? null

  if (mq.isLoading) return <Loading />
  if (mq.error) return <ErrorBox error={mq.error} onRetry={() => mq.refetch()} />
  if (!data) return null

  const allowed = (role: string, key: string) => overrides[role]?.[key] ?? true
  const toggleRole = (role: string, key: string) => {
    const next = { ...overrides, [role]: { ...(overrides[role] ?? {}) } }
    if (allowed(role, key)) next[role][key] = false
    else delete next[role][key]
    setDraft(next); setSaved('')
  }

  const saveRoles = async (reset = false) => {
    setBusy(true); setErr(null)
    try {
      await put('/api/owner/rbac', reset ? { reset: true } : { roleOverrides: overrides })
      setDraft(null); setSaved(reset ? 'Every area is switched back on for every role.' : 'Access matrix saved.')
      await qc.invalidateQueries({ queryKey: ['owner-rbac'] }); await qc.invalidateQueries({ queryKey: ['owner-rbac-users'] })
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  const setUserPerm = async (key: string, value: boolean | null) => {
    if (!user) return
    setBusy(true); setErr(null)
    try {
      await put(`/api/owner/rbac/users/${user.id}`, { overrides: { [key]: value } })
      await qc.invalidateQueries({ queryKey: ['owner-rbac-users'] })
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }
  const resetUser = async () => {
    if (!user) return
    setBusy(true); setErr(null)
    try { await put(`/api/owner/rbac/users/${user.id}`, { overrides: {}, reset: true }); await qc.invalidateQueries({ queryKey: ['owner-rbac-users'] }) }
    catch (e) { setErr(e) } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="cbx-faint m-0 text-[12.5px] font-semibold">Owner & Governance</p>
          <h1 className="cbx-title">Access matrix</h1>
          <p className="cbx-muted m-0 mt-1 max-w-2xl text-[13.5px]">Switch SWK OS areas off for a role or for one person. Everything is on by default, and the normal role rules still apply. Only the Owner can change this, and every change is kept in the audit log.</p>
        </div>
        <div className="flex gap-2" role="tablist" aria-label="Access matrix view">
          <button type="button" role="tab" aria-selected={tab === 'roles'} className={tab === 'roles' ? 'btn' : 'btn btn-outline'} onClick={() => setTab('roles')}><ShieldCheck size={15} /> By role</button>
          <button type="button" role="tab" aria-selected={tab === 'people'} className={tab === 'people' ? 'btn' : 'btn btn-outline'} onClick={() => setTab('people')}><UserCog size={15} /> By person</button>
        </div>
      </header>

      {err ? <ErrorBox error={err} /> : null}
      {saved ? <p className="cbx-chip m-0" role="status">{saved}</p> : null}

      {tab === 'roles' ? (
        <section className="grid gap-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" disabled={busy || !draft} onClick={() => saveRoles(false)}><Save size={15} /> Save changes</button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => { if (confirm('Switch every area back on for every role?')) void saveRoles(true) }}><RotateCcw size={15} /> Switch all back on</button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[var(--bw-border,rgba(0,0,0,0.1))]">
            <table className="w-full text-[13px]">
              <thead>
                <tr>
                  <th className="p-2 text-left">Area</th>
                  {data.roles.map(r => <th key={r.role} className="p-2 text-center" title={r.scope}>{r.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {byModule.map(m => [
                  <tr key={m.id}><td colSpan={data.roles.length + 1} className="p-2 pt-4 font-semibold">{m.title}<div className="cbx-muted text-[12px] font-normal">{m.description}</div></td></tr>,
                  ...m.perms.map(p => (
                    <tr key={p.key} className="border-t border-[var(--bw-border,rgba(0,0,0,0.06))]">
                      <td className="p-2"><div>{p.label}</div><div className="cbx-muted text-[12px]">{p.description}</div></td>
                      {data.roles.map(r => (
                        <td key={r.role} className="p-2 text-center">
                          <input type="checkbox" aria-label={`${p.label} for ${r.label}`} checked={allowed(r.role, p.key)} onChange={() => toggleRole(r.role, p.key)} disabled={busy} />
                        </td>
                      ))}
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="grid gap-3 md:grid-cols-[280px_1fr]">
          <div className="grid content-start gap-1">
            {uq.isLoading ? <Loading /> : users.map(u => (
              <button key={u.id} type="button" className={u.id === userId ? 'btn justify-start' : 'btn btn-outline justify-start'} onClick={() => setUserId(u.id)}>
                <span className="text-left"><span className="block">{u.name}</span><span className="cbx-muted block text-[11.5px]">{u.role_name ?? 'No role'}{Object.keys(u.overrides).length ? ` · ${Object.keys(u.overrides).length} personal setting${Object.keys(u.overrides).length === 1 ? '' : 's'}` : ''}</span></span>
              </button>
            ))}
          </div>
          {user ? (
            <div className="grid content-start gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="m-0 text-[16px] font-semibold">{user.name}</h2><p className="cbx-muted m-0 text-[12.5px]">{user.email} · {user.role_name ?? 'No role'}</p></div>
                <button type="button" className="btn btn-outline" disabled={busy || !Object.keys(user.overrides).length} onClick={resetUser}><RotateCcw size={15} /> Use role settings</button>
              </div>
              {byModule.map(m => (
                <div key={m.id} className="grid gap-1">
                  <h3 className="m-0 mt-2 text-[13.5px] font-semibold">{m.title}</h3>
                  {m.perms.map(p => {
                    const own = user.overrides[p.key]
                    return (
                      <div key={p.key} className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bw-border,rgba(0,0,0,0.06))] py-1.5">
                        <span className="text-[13px]">{p.label} <span className="cbx-muted text-[12px]">· {user.effective[p.key] ? 'On' : 'Off'}{own === undefined ? ' (from role)' : ' (personal)'}</span></span>
                        <select aria-label={`${p.label} for ${user.name}`} value={own === undefined ? 'role' : own ? 'on' : 'off'} disabled={busy}
                          onChange={e => void setUserPerm(p.key, e.target.value === 'role' ? null : e.target.value === 'on')}>
                          <option value="role">Use role setting</option>
                          <option value="on">On for this person</option>
                          <option value="off">Off for this person</option>
                        </select>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          ) : <p className="cbx-muted m-0">Choose a person to see and change their access.</p>}
        </section>
      )}
    </div>
  )
}
