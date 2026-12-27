/**
 * Direct Connect, Publishers (Role & Person Assignment) & OS Inventory Sync Panel for Website Studio.
 * - Owner (Shabib) & Admin: assign Website Listing roles/persons, toggle auto-deploy, and set the publishing connection.
 * - Owner, Admin, and assigned Website Publishers: push any OS Property or Unit straight to swkpropertiesuae.com in 1 click.
 */
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, CheckCircle2, Copy, EyeOff, Globe, KeyRound, Loader2, RefreshCw, Save, ShieldCheck, UserPlus } from 'lucide-react'
import { get, post, put } from '../lib/api'
import { useToast } from '../lib/toast'
import { PublishWithPermit, websiteOutcome } from './WebsiteDirectPublishButton'

type PublisherData = {
  publishers: { user_ids: number[]; role_names: string[]; auto_deploy: boolean; updated_at: string | null; updated_by: string | null }
  staff: { id: number; name: string; email: string; role_name: string | null }[]
  roles: string[]
  canManage: boolean
}

type OsInvItem = {
  entity: 'properties' | 'units'
  id: number
  code: string
  title: string
  kind: string
  property_type: string
  status: string
  price_aed: number
  needs_permit: boolean
  website: { id: number; slug: string; published: boolean; hot_offer: boolean; liveUrl: string } | null
}

export function WebsiteDirectConnectPanel({
  config,
  onSynced,
}: {
  config?: { tokenSet: boolean; hookSet: boolean; siteUrl?: string; cmsFeedPath?: string; listingsFeedPath?: string }
  onSynced: () => void
}) {
  const toast = useToast()
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [permitFor, setPermitFor] = useState<OsInvItem | null>(null)

  const pubQ = useQuery({ queryKey: ['website', 'publishers'], queryFn: () => get<PublisherData>('/api/website/publishers') })
  const invQ = useQuery({ queryKey: ['website', 'os-inventory', search], queryFn: () => get<{ items: OsInvItem[] }>('/api/website/os-inventory', search ? { q: search } : undefined) })

  const [roleNames, setRoleNames] = useState<string[]>([])
  const [userIds, setUserIds] = useState<number[]>([])
  const [autoDeploy, setAutoDeploy] = useState(true)
  const [pickUser, setPickUser] = useState('')

  const [repo, setRepo] = useState('')
  const [branch, setBranch] = useState('')
  const [token, setToken] = useState(config?.tokenSet ? '********' : '')
  const [hookUrl, setHookUrl] = useState(config?.hookSet ? '********' : '')

  useEffect(() => {
    if (pubQ.data?.publishers) {
      setRoleNames(pubQ.data.publishers.role_names)
      setUserIds(pubQ.data.publishers.user_ids)
      setAutoDeploy(pubQ.data.publishers.auto_deploy)
    }
  }, [pubQ.data])

  useEffect(() => {
    if (config) {
      setToken(config.tokenSet ? '********' : '')
      setHookUrl(config.hookSet ? '********' : '')
    }
  }, [config])

  const savePublishers = async () => {
    setBusyKey('pub')
    try {
      await put('/api/website/publishers', { role_names: roleNames, user_ids: userIds, auto_deploy: autoDeploy })
      toast.ok('Website listing publisher access saved')
      await qc.invalidateQueries({ queryKey: ['website'] })
    } catch (e: any) {
      toast.error(String(e?.message || e))
    } finally {
      setBusyKey(null)
    }
  }

  const saveConnection = async () => {
    setBusyKey('conn')
    try {
      await put('/api/website/connection', {
        website_github_repo: repo.trim() || undefined,
        website_github_branch: branch.trim() || undefined,
        website_github_token: token,
        website_deploy_hook_url: hookUrl,
      })
      toast.ok('Main Website direct connection saved securely')
      onSynced()
      await qc.invalidateQueries({ queryKey: ['website'] })
    } catch (e: any) {
      toast.error(String(e?.message || e))
    } finally {
      setBusyKey(null)
    }
  }

  const publishItem = async (item: OsInvItem) => {
    if (item.needs_permit && !item.website?.published) { setPermitFor(item); return }
    const k = `${item.entity}:${item.id}`
    setBusyKey(k)
    try {
      const { ok, text } = websiteOutcome((await post<any>('/api/website/publish-record', { entity: item.entity, record_id: item.id })).deploy)
      toast[ok ? 'ok' : 'error'](`${item.title}: ${text}`)
      onSynced()
      await qc.invalidateQueries({ queryKey: ['website'] })
    } catch (e: any) {
      toast.error(String(e?.message || e))
    } finally {
      setBusyKey(null)
    }
  }

  const unpublishItem = async (item: OsInvItem) => {
    const k = `un:${item.entity}:${item.id}`
    setBusyKey(k)
    try {
      await post('/api/website/unpublish-record', { entity: item.entity, record_id: item.id })
      toast.ok(`${item.title} hidden from main website`)
      onSynced()
      await qc.invalidateQueries({ queryKey: ['website'] })
    } catch (e: any) {
      toast.error(String(e?.message || e))
    } finally {
      setBusyKey(null)
    }
  }

  const canManage = !!pubQ.data?.canManage
  const staff = pubQ.data?.staff || []
  const roles = pubQ.data?.roles || []
  const assignedStaff = staff.filter(s => userIds.includes(s.id))
  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  return (
    <div className="space-y-6">
      {permitFor && <PublishWithPermit entity={permitFor.entity} recordId={permitFor.id} title={permitFor.title} onClose={() => setPermitFor(null)} onDone={() => { onSynced(); void qc.invalidateQueries({ queryKey: ['website'] }) }} />}
      {/* 1. Direct OS Inventory -> Main Website Publisher */}
      <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#162b3d]">
              <Globe size={18} className="text-sky-600" /> Properties and units on the website
            </h3>
            <p className="text-xs text-slate-600">
              Publish a property or unit to <b>swkpropertiesuae.com</b> with one click. Later changes to its price, status or photos go by themselves within five minutes.
            </p>
          </div>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter OS properties & units…"
            className="w-full max-w-xs rounded-lg border border-black/15 px-3 py-1.5 text-sm"
          />
        </div>

        <div className="mt-4 max-h-96 overflow-auto rounded-xl border border-black/10">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Property / Unit</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Price (AED)</th>
                <th className="px-3 py-2">Main Website</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {(invQ.data?.items || []).map(item => {
                const live = item.website?.published
                const k = `${item.entity}:${item.id}`
                return (
                  <tr key={k} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2">
                      <div className="font-medium text-[#162b3d]">{item.title}</div>
                      <div className="text-xs text-slate-500">{item.code} · {item.kind}</div>
                    </td>
                    <td className="px-3 py-2 text-xs">{item.property_type}</td>
                    <td className="px-3 py-2 text-xs font-medium">{item.price_aed ? `AED ${Math.round(item.price_aed).toLocaleString('en-US')}` : '—'}</td>
                    <td className="px-3 py-2 text-xs">
                      {live ? (
                        <a href={item.website!.liveUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-emerald-700 underline">
                          <CheckCircle2 size={13} /> Published <ArrowUpRight size={12} />
                        </a>
                      ) : item.website ? (
                        <span className="text-slate-500">Hidden</span>
                      ) : (
                        <span className="text-slate-400">Not published</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyKey === k}
                          onClick={() => void publishItem(item)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#2f5f8f] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#2f5f8f] disabled:opacity-50"
                        >
                          {busyKey === k ? <Loader2 size={12} className="animate-spin" /> : live ? <RefreshCw size={12} /> : <Globe size={12} />}
                          {live ? 'Send again' : 'Publish'}
                        </button>
                        {live && (
                          <button
                            type="button"
                            disabled={busyKey === `un:${k}`}
                            onClick={() => void unpublishItem(item)}
                            className="rounded-lg border border-black/15 p-1 text-xs text-rose-700 hover:bg-rose-50"
                            title="Hide from main website"
                          >
                            <EyeOff size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!invQ.isLoading && !(invQ.data?.items || []).length && (
                <tr><td colSpan={5} className="px-3 py-6 text-center text-xs text-slate-500">No OS properties or units matched.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Owner/Admin: Role & Person Assignment for Website Listings */}
      {canManage && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#162b3d]">
              <ShieldCheck size={18} className="text-emerald-600" /> Who Can List on the Main Website
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Owner (Shabib) &amp; Admin always have full access. Assign additional <b>Roles</b> or <b>Specific Staff Persons</b> allowed to publish and sync listings to swkpropertiesuae.com.
            </p>

            <div className="mt-4 space-y-4 text-sm">
              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">Assigned Roles</div>
                <div className="flex flex-wrap gap-1.5">
                  {roles.map(r => {
                    const on = roleNames.includes(r)
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRoleNames(cur => (on ? cur.filter(x => x !== r) : [...cur, r]))}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                          on ? 'border-[#2f5f8f] bg-[#2f5f8f] text-amber-200' : 'border-black/15 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {on ? '✓ ' : '+ '}{r}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">Assigned Specific Persons</div>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {assignedStaff.length ? assignedStaff.map(s => (
                    <span key={s.id} className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-sky-900">
                      {s.name} ({s.role_name || s.email})
                      <button type="button" className="font-bold" onClick={() => setUserIds(ids => ids.filter(x => x !== s.id))}>×</button>
                    </span>
                  )) : <span className="text-xs text-slate-500">No individual overrides assigned.</span>}
                </div>
                <div className="flex gap-2">
                  <select value={pickUser} onChange={e => setPickUser(e.target.value)} className="flex-1 rounded-lg border border-black/15 px-2.5 py-1.5 text-xs">
                    <option value="">Select staff person…</option>
                    {staff.filter(s => !userIds.includes(s.id)).map(s => (
                      <option key={s.id} value={s.id}>{s.name} — {s.role_name || s.email}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!pickUser}
                    onClick={() => { setUserIds(ids => [...ids, Number(pickUser)]); setPickUser('') }}
                    className="inline-flex items-center gap-1 rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium hover:bg-black/5 disabled:opacity-40"
                  >
                    <UserPlus size={13} /> Add
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-black/10 bg-slate-50 px-3 py-2 text-xs">
                <input type="checkbox" checked={autoDeploy} onChange={e => setAutoDeploy(e.target.checked)} />
                <span><b>Auto-deploy to swkpropertiesuae.com</b> immediately whenever a listing is published or updated</span>
              </label>

              <button
                type="button"
                disabled={busyKey === 'pub'}
                onClick={() => void savePublishers()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2f5f8f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2f5f8f]"
              >
                {busyKey === 'pub' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Publisher Access
              </button>
            </div>
          </div>

          {/* 3. Main Website Direct Connection (Encrypted) */}
          <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#162b3d]">
              <KeyRound size={18} className="text-amber-600" /> Direct Connection to swkpropertiesuae.com
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Save the publishing key (encrypted at rest) so approved listings go live automatically. The website can also read the public feeds below.
            </p>
            <div className="mt-4 space-y-2.5 text-xs">
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="font-medium text-slate-600">Website source (empty = keep saved)</label>
                  <input value={repo} onChange={e => setRepo(e.target.value)} className="mt-1 w-full rounded-lg border border-black/15 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="font-medium text-slate-600">Source version (empty = keep saved)</label>
                  <input value={branch} onChange={e => setBranch(e.target.value)} className="mt-1 w-full rounded-lg border border-black/15 px-2.5 py-1.5" />
                </div>
              </div>
              <div>
                <label className="font-medium text-slate-600">Publishing key</label>
                <input type="password" value={token} onChange={e => setToken(e.target.value)} className="mt-1 w-full rounded-lg border border-black/15 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="font-medium text-slate-600">Publish signal address (optional)</label>
                <input type="password" value={hookUrl} onChange={e => setHookUrl(e.target.value)} placeholder="https://…" className="mt-1 w-full rounded-lg border border-black/15 px-2.5 py-1.5" />
              </div>
              <button
                type="button"
                disabled={busyKey === 'conn'}
                onClick={() => void saveConnection()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black hover:bg-amber-400"
              >
                {busyKey === 'conn' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Connection
              </button>

              <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3">
                <div className="font-semibold text-slate-700">Real-Time Public Feeds (Zero-Shabib Guarded)</div>
                {[
                  ['Live Listings JSON', `${origin}/api/public/website/listings`],
                  ['Live CMS & Promos JSON', `${origin}/api/public/website/cms`],
                ].map(([label, url]) => (
                  <div key={label} className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] text-slate-600">{label}: {url}</span>
                    <button
                      type="button"
                      onClick={() => { void navigator.clipboard.writeText(url); toast.ok(`${label} URL copied`) }}
                      className="shrink-0 rounded border border-black/15 bg-white px-2 py-0.5 text-[11px] hover:bg-black/5"
                    >
                      <Copy size={11} className="inline" /> Copy
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
