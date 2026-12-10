import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban,
  CheckCircle2,
  Copy,
  DownloadCloud,
  KeyRound,
  Loader2,
  PhoneCall,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  Webhook,
} from 'lucide-react'
import { del, get, post, put } from '../../lib/api'
import { useToast } from '../../lib/toast'
import type { PbxExtensionInfo } from '../../lib/pbxLive'

interface AdminConfigResp {
  pbx_enabled: boolean
  pbx_api_key: string
  pbx_api_key_set: boolean
  pbx_api_secret: string
  pbx_api_secret_set: boolean
  pbx_id: string
  pbx_default_did: string
  pbx_sms_sender_id: string
  pbx_webhook_secret: string
  pbx_webhook_secret_set: boolean
  webhook_url_preview: string
  pbx_auto_leads: boolean
  pbx_auto_route: boolean
  pbx_webrtc_enabled: boolean
  pbx_recording_default: boolean
  pbx_numbers: string[]
  direct_numbers: { number: string; description?: string; status?: string }[]
}

export function PbxAdminPanel() {
  const toast = useToast()
  const qc = useQueryClient()

  const cfgQ = useQuery({
    queryKey: ['pbx-admin-config'],
    queryFn: () => get<AdminConfigResp>('/api/pbx/admin/config'),
  })
  const extQ = useQuery({
    queryKey: ['pbx-admin-extensions'],
    queryFn: () =>
      get<{
        rows: PbxExtensionInfo[]
        staff: { id: number; name: string; email: string; designation: string; role_name: string }[]
        pbx_id: string
        pbx_numbers: string[]
        direct_numbers: { number: string; description?: string }[]
      }>('/api/pbx/admin/extensions'),
  })
  const blkQ = useQuery({
    queryKey: ['pbx-admin-blacklist'],
    queryFn: () => get<{ rows: { id: number; phone: string; reason: string; created_by_name?: string; created_at: string }[] }>('/api/pbx/admin/blacklist'),
  })

  const [form, setForm] = useState({
    pbx_enabled: false,
    pbx_api_key: '',
    pbx_api_secret: '',
    pbx_id: '',
    pbx_default_did: '',
    pbx_sms_sender_id: '',
    pbx_auto_leads: true,
    pbx_auto_route: true,
    pbx_webrtc_enabled: true,
    pbx_recording_default: true,
  })
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null)
  const [testInfo, setTestInfo] = useState<{ ok: boolean; message?: string; error?: string; balance?: number; currency?: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const [extForm, setExtForm] = useState({
    user_id: '',
    extension_no: '',
    caller_id: '',
    recording_enabled: true,
    is_default_responsible: false,
    apply_recording_to_pbx: false,
  })
  const [blkPhone, setBlkPhone] = useState('')
  const [blkReason, setBlkReason] = useState('')

  useEffect(() => {
    if (!cfgQ.data) return
    setForm({
      pbx_enabled: cfgQ.data.pbx_enabled,
      pbx_api_key: '',
      pbx_api_secret: '',
      pbx_id: cfgQ.data.pbx_id,
      pbx_default_did: cfgQ.data.pbx_default_did,
      pbx_sms_sender_id: cfgQ.data.pbx_sms_sender_id,
      pbx_auto_leads: cfgQ.data.pbx_auto_leads,
      pbx_auto_route: cfgQ.data.pbx_auto_route,
      pbx_webrtc_enabled: cfgQ.data.pbx_webrtc_enabled,
      pbx_recording_default: cfgQ.data.pbx_recording_default,
    })
  }, [cfgQ.data])

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: ['pbx-admin-config'] })
    void qc.invalidateQueries({ queryKey: ['pbx-admin-extensions'] })
    void qc.invalidateQueries({ queryKey: ['pbx-me'] })
    void qc.invalidateQueries({ queryKey: ['pbx-directory'] })
    void qc.invalidateQueries({ queryKey: ['inside-summary'] })
  }

  const saveConfig = async (extra?: { regenerate_webhook_secret?: boolean }) => {
    setBusy('save')
    try {
      const r = await put<{ ok: boolean; generated_webhook_url?: string }>('/api/pbx/admin/config', {
        ...form,
        ...(extra ?? {}),
      })
      if (r.generated_webhook_url) setGeneratedUrl(r.generated_webhook_url)
      toast.ok('SWK Cloud PBX configuration saved')
      refreshAll()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  const runTest = async () => {
    setBusy('test')
    setTestInfo(null)
    try {
      const r = await post<any>('/api/pbx/admin/test', {
        ...(form.pbx_api_key ? { pbx_api_key: form.pbx_api_key } : {}),
        ...(form.pbx_api_secret ? { pbx_api_secret: form.pbx_api_secret } : {}),
      })
      setTestInfo(r)
      if (r.ok) toast.ok(r.message || 'SWK Cloud PBX API connection verified')
      else toast.error(r.error || 'Connection test failed')
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  const syncPbx = async () => {
    setBusy('sync')
    try {
      const r = await post<{ ok: boolean; pbx_id: string; pbx_numbers: string[]; direct_numbers: any[]; balance: number; currency: string }>('/api/pbx/admin/sync-pbx', {})
      toast.ok(`Synced PBX ${r.pbx_id || '—'}: ${r.pbx_numbers.length} extensions & ${r.direct_numbers.length} DIDs (Balance: ${r.balance} ${r.currency})`)
      refreshAll()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  const syncHistory = async () => {
    setBusy('history')
    try {
      const r = await post<{ ok: boolean; count: number }>('/api/pbx/admin/sync-history', {})
      toast.ok(`Backfilled ${r.count} Cloud PBX call records`)
      void qc.invalidateQueries({ queryKey: ['pbx-calls'] })
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  const saveExtension = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!extForm.user_id || !extForm.extension_no.trim()) {
      toast.error('Select a staff member and enter their Cloud PBX extension number')
      return
    }
    setBusy('ext')
    try {
      const r = await put<{ ok: boolean; recording_sync_warning?: string }>('/api/pbx/admin/extensions', {
        user_id: Number(extForm.user_id),
        extension_no: extForm.extension_no.trim(),
        caller_id: extForm.caller_id.trim(),
        recording_enabled: extForm.recording_enabled,
        is_default_responsible: extForm.is_default_responsible,
        apply_recording_to_pbx: extForm.apply_recording_to_pbx,
        active: true,
      })
      toast.ok(r.recording_sync_warning ? `Extension saved (recording note: ${r.recording_sync_warning})` : 'Staff PBX extension assigned')
      setExtForm({ user_id: '', extension_no: '', caller_id: '', recording_enabled: true, is_default_responsible: false, apply_recording_to_pbx: false })
      refreshAll()
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setBusy(null)
    }
  }

  const deleteExtension = async (userId: number, name: string) => {
    setBusy(`del-${userId}`)
    try {
      await del(`/api/pbx/admin/extensions/${userId}`)
      toast.ok(`Removed PBX extension for ${name}`)
      refreshAll()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  const addBlacklist = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!blkPhone.trim()) return
    setBusy('blk')
    try {
      await post('/api/pbx/admin/blacklist', { phone: blkPhone.trim(), reason: blkReason.trim() })
      setBlkPhone('')
      setBlkReason('')
      toast.ok('Number added to caller blacklist')
      void qc.invalidateQueries({ queryKey: ['pbx-admin-blacklist'] })
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setBusy(null)
    }
  }

  const pbxNumbers = extQ.data?.pbx_numbers ?? cfgQ.data?.pbx_numbers ?? []
  const directNumbers = extQ.data?.direct_numbers ?? cfgQ.data?.direct_numbers ?? []

  return (
    <div className="h-full overflow-y-auto bg-[#F5F4F0] dark:bg-[#0E1116] p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0A192F] p-5 text-white">
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#C8A870]">Owner &amp; Admin Control</div>
            <h1 className="m-0 mt-1 text-[22px] font-semibold tracking-tight">SWK Cloud PBX &amp; Extensions</h1>
            <p className="m-0 mt-1 text-[13px] text-white/70">
              Connect your Cloud PBX gateway once to unlock in-browser WebRTC calling, Click-to-Call, masked Vault Lead calling, live call popups, cloud recordings, smart routing, and business SMS.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTest()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-[13px] font-medium text-white hover:bg-white/20 cursor-pointer"
            >
              {busy === 'test' ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />} Test API
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void syncPbx()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border-0 bg-[#C8A870] px-4 text-[13px] font-semibold text-[#0A192F] hover:bg-[#d8bb86] cursor-pointer"
            >
              {busy === 'sync' ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Sync PBX Extensions
            </button>
          </div>
        </div>

        {testInfo && (
          <div
            className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-[13.5px] ${
              testInfo.ok
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
            }`}
          >
            <CheckCircle2 size={17} />
            <span>{testInfo.ok ? testInfo.message : testInfo.error}</span>
          </div>
        )}

        {/* 1. API Credentials & Global Toggles */}
        <section className="rounded-2xl border border-[#E2E4E8] dark:border-[#242B38] bg-white dark:bg-[#151921] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound size={18} className="text-[#9A7B4F]" />
              <h2 className="m-0 text-[16px] font-semibold text-[#111824] dark:text-[#F1F3F5]">1. Cloud PBX API Credentials &amp; Settings</h2>
            </div>
            <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[#111824] dark:text-[#F1F3F5] cursor-pointer">
              <input
                type="checkbox"
                checked={form.pbx_enabled}
                onChange={e => setForm(f => ({ ...f, pbx_enabled: e.target.checked }))}
              />
              Enable SWK Cloud PBX
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[#4B5563] dark:text-slate-300">Cloud PBX API Key</span>
              <input
                type="password"
                autoComplete="new-password"
                value={form.pbx_api_key}
                onChange={e => setForm(f => ({ ...f, pbx_api_key: e.target.value }))}
                placeholder={cfgQ.data?.pbx_api_key_set ? 'Saved (encrypted) — enter new key to replace' : 'Paste Cloud PBX API Key'}
                className="h-10 w-full rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#1C222D] px-3 text-[13.5px] text-[#111824] dark:text-[#F1F3F5]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[#4B5563] dark:text-slate-300">Cloud PBX API Secret</span>
              <input
                type="password"
                autoComplete="new-password"
                value={form.pbx_api_secret}
                onChange={e => setForm(f => ({ ...f, pbx_api_secret: e.target.value }))}
                placeholder={cfgQ.data?.pbx_api_secret_set ? 'Saved (encrypted) — enter new secret to replace' : 'Paste Cloud PBX API Secret'}
                className="h-10 w-full rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#1C222D] px-3 text-[13.5px] text-[#111824] dark:text-[#F1F3F5]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[#4B5563] dark:text-slate-300">Cloud PBX ID (auto-detected on Sync)</span>
              <input
                value={form.pbx_id}
                onChange={e => setForm(f => ({ ...f, pbx_id: e.target.value }))}
                placeholder="e.g. 123456"
                className="h-10 w-full rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#1C222D] px-3 font-mono text-[13.5px] text-[#111824] dark:text-[#F1F3F5]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[#4B5563] dark:text-slate-300">Default Outbound DID / CallerID</span>
              <input
                value={form.pbx_default_did}
                onChange={e => setForm(f => ({ ...f, pbx_default_did: e.target.value }))}
                placeholder="e.g. +97145001234"
                className="h-10 w-full rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#1C222D] px-3 font-mono text-[13.5px] text-[#111824] dark:text-[#F1F3F5]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-[#4B5563] dark:text-slate-300">Approved Business SMS Sender ID</span>
              <input
                value={form.pbx_sms_sender_id}
                onChange={e => setForm(f => ({ ...f, pbx_sms_sender_id: e.target.value }))}
                placeholder="Optional alphanumeric sender or DID"
                className="h-10 w-full rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#1C222D] px-3 text-[13.5px] text-[#111824] dark:text-[#F1F3F5]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1 text-[13px] text-[#374151] dark:text-slate-200">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.pbx_webrtc_enabled} onChange={e => setForm(f => ({ ...f, pbx_webrtc_enabled: e.target.checked }))} />
              Enable in-browser WebRTC softphone
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.pbx_auto_route} onChange={e => setForm(f => ({ ...f, pbx_auto_route: e.target.checked }))} />
              Smart CRM &amp; Vault caller routing (Vault callers stay masked)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.pbx_auto_leads} onChange={e => setForm(f => ({ ...f, pbx_auto_leads: e.target.checked }))} />
              Auto-create CRM lead for unknown incoming callers
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.pbx_recording_default} onChange={e => setForm(f => ({ ...f, pbx_recording_default: e.target.checked }))} />
              Enable cloud call recording by default
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void saveConfig()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border-0 bg-[#166534] px-4 text-[13px] font-semibold text-white hover:bg-[#14532d] cursor-pointer"
            >
              {busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save Configuration
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void syncHistory()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-white dark:bg-[#1C222D] px-3.5 text-[13px] font-medium text-[#111824] dark:text-[#F1F3F5] cursor-pointer"
            >
              {busy === 'history' ? <Loader2 size={14} className="animate-spin" /> : <DownloadCloud size={14} />} Backfill Last 7d Calls
            </button>
          </div>
        </section>

        {/* 2. Webhook Setup */}
        <section className="rounded-2xl border border-[#E2E4E8] dark:border-[#242B38] bg-white dark:bg-[#151921] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Webhook size={18} className="text-[#9A7B4F]" />
              <h2 className="m-0 text-[16px] font-semibold text-[#111824] dark:text-[#F1F3F5]">2. Real-Time Cloud PBX Webhook URL</h2>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void saveConfig({ regenerate_webhook_secret: true })}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#1C222D] px-3 text-[12.5px] font-medium text-[#111824] dark:text-[#F1F3F5] cursor-pointer"
            >
              <RefreshCw size={13} /> Generate / Rotate Webhook URL
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#0A192F] px-3.5 py-2.5 text-white">
            <code className="min-w-0 flex-1 break-all font-mono text-[12.5px] text-[#f5dfb4]">
              {generatedUrl || cfgQ.data?.webhook_url_preview || 'Generate a webhook URL above'}
            </code>
            {generatedUrl && (
              <button
                type="button"
                onClick={() => { void navigator.clipboard?.writeText(generatedUrl); toast.ok('Webhook URL copied') }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border-0 bg-[#C8A870] px-2.5 text-[12px] font-semibold text-[#0A192F] cursor-pointer"
              >
                <Copy size={12} /> Copy Full URL
              </button>
            )}
          </div>
          {generatedUrl && (
            <p className="m-0 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">
              Copy this full URL now and configure it in your Cloud PBX provider&apos;s API Notifications settings. Every POST is verified with HMAC-SHA1 signature validation.
            </p>
          )}
          <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-[#4B5563] dark:text-slate-300">
            {['NOTIFY_START', 'NOTIFY_INTERNAL', 'NOTIFY_ANSWER', 'NOTIFY_END', 'NOTIFY_OUT_START', 'NOTIFY_OUT_END', 'NOTIFY_RECORD', 'SMS'].map(ev => (
              <span key={ev} className="rounded-md bg-[#F5F4F0] dark:bg-[#1C222D] px-2 py-0.5">{ev}</span>
            ))}
          </div>
        </section>

        {/* 3. Staff Extension Assignments */}
        <section className="rounded-2xl border border-[#E2E4E8] dark:border-[#242B38] bg-white dark:bg-[#151921] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck size={18} className="text-[#9A7B4F]" />
              <h2 className="m-0 text-[16px] font-semibold text-[#111824] dark:text-[#F1F3F5]">3. Staff → Cloud PBX Extension Mapping</h2>
            </div>
            {pbxNumbers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 text-[11.5px] text-[#6B7280]">
                <span>Synced PBX Extensions:</span>
                {pbxNumbers.map(n => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setExtForm(f => ({ ...f, extension_no: n }))}
                    className="rounded-md border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#1C222D] px-2 py-0.5 font-mono text-[11.5px] text-[#111824] dark:text-[#F1F3F5] cursor-pointer hover:border-[#C8A870]"
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={e => void saveExtension(e)} className="grid grid-cols-1 gap-3 rounded-xl bg-[#FAFAF8] dark:bg-[#1C222D] p-3.5 md:grid-cols-4">
            <select
              value={extForm.user_id}
              onChange={e => setExtForm(f => ({ ...f, user_id: e.target.value }))}
              className="h-10 rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-white dark:bg-[#151921] px-3 text-[13px] text-[#111824] dark:text-[#F1F3F5]"
            >
              <option value="">Select SWK staff member…</option>
              {(extQ.data?.staff ?? []).map(s => (
                <option key={s.id} value={s.id}>{s.name} ({s.email})</option>
              ))}
            </select>

            <input
              value={extForm.extension_no}
              onChange={e => setExtForm(f => ({ ...f, extension_no: e.target.value }))}
              placeholder="Extension # (e.g. 100)"
              className="h-10 rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-white dark:bg-[#151921] px-3 font-mono text-[13px] text-[#111824] dark:text-[#F1F3F5]"
            />

            <input
              list="pbx-did-list"
              value={extForm.caller_id}
              onChange={e => setExtForm(f => ({ ...f, caller_id: e.target.value }))}
              placeholder="CallerID / DID (opt.)"
              className="h-10 rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-white dark:bg-[#151921] px-3 font-mono text-[13px] text-[#111824] dark:text-[#F1F3F5]"
            />
            <datalist id="pbx-did-list">
              {directNumbers.map(d => <option key={d.number} value={d.number} />)}
            </datalist>

            <button
              type="submit"
              disabled={busy !== null}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border-0 bg-[#0A192F] px-4 text-[13px] font-semibold text-white hover:bg-[#12284a] cursor-pointer"
            >
              <Plus size={14} /> Assign Extension
            </button>

            <div className="md:col-span-4 flex flex-wrap gap-4 text-[12.5px] text-[#4B5563] dark:text-slate-300">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={extForm.recording_enabled} onChange={e => setExtForm(f => ({ ...f, recording_enabled: e.target.checked }))} />
                Cloud recording enabled
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={extForm.apply_recording_to_pbx} onChange={e => setExtForm(f => ({ ...f, apply_recording_to_pbx: e.target.checked }))} />
                Push recording setting to Cloud PBX
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={extForm.is_default_responsible} onChange={e => setExtForm(f => ({ ...f, is_default_responsible: e.target.checked }))} />
                Default responsible extension for unassigned incoming calls
              </label>
            </div>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E2E4E8] dark:border-[#242B38] text-[11px] uppercase tracking-wider text-[#6B7280]">
                  <th className="py-2 pr-3">Staff Member</th>
                  <th className="py-2 pr-3">Extension</th>
                  <th className="py-2 pr-3">WebRTC SIP Login</th>
                  <th className="py-2 pr-3">CallerID</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {(extQ.data?.rows ?? []).length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[#6B7280]">No staff extensions assigned yet.</td>
                  </tr>
                )}
                {(extQ.data?.rows ?? []).map(r => (
                  <tr key={r.id} className="border-b border-[#F0F1F4] dark:border-[#242B38]/60">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-[#111824] dark:text-[#F1F3F5]">{r.user_name}</div>
                      <div className="text-[11.5px] text-[#6B7280]">{r.user_email}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#1E3A5F] dark:text-[#C8A870]">
                      Ext {r.extension_no}
                      {r.is_default_responsible && (
                        <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">Default</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[12px] text-[#4B5563] dark:text-slate-300">{r.sip_login}</td>
                    <td className="py-2.5 pr-3 font-mono text-[12px] text-[#4B5563] dark:text-slate-300">{r.caller_id || 'Default'}</td>
                    <td className="py-2.5 pr-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${r.is_online ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                        <PhoneCall size={10} /> {r.is_online ? 'Online' : 'Standby'} · {r.recording_enabled ? 'Rec ON' : 'Rec OFF'}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void deleteExtension(r.user_id, r.user_name || `User ${r.user_id}`)}
                        className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900 bg-transparent text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Remove assignment"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. Blacklist */}
        <section className="rounded-2xl border border-[#E2E4E8] dark:border-[#242B38] bg-white dark:bg-[#151921] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Ban size={18} className="text-rose-600" />
            <h2 className="m-0 text-[16px] font-semibold text-[#111824] dark:text-[#F1F3F5]">4. Inbound Spam / Caller Blacklist</h2>
          </div>
          <form onSubmit={e => void addBlacklist(e)} className="flex flex-wrap gap-2">
            <input
              value={blkPhone}
              onChange={e => setBlkPhone(e.target.value)}
              placeholder="+971 50 000 0000"
              className="h-9 min-w-[180px] flex-1 rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#1C222D] px-3 font-mono text-[13px] text-[#111824] dark:text-[#F1F3F5]"
            />
            <input
              value={blkReason}
              onChange={e => setBlkReason(e.target.value)}
              placeholder="Reason (e.g. Spam robocaller)"
              className="h-9 min-w-[200px] flex-[2] rounded-xl border border-[#E2E4E8] dark:border-[#2B3342] bg-[#FAFAF8] dark:bg-[#1C222D] px-3 text-[13px] text-[#111824] dark:text-[#F1F3F5]"
            />
            <button
              type="submit"
              disabled={busy !== null || !blkPhone.trim()}
              className="inline-flex h-9 items-center gap-1 rounded-xl border-0 bg-rose-700 px-3.5 text-[12.5px] font-semibold text-white cursor-pointer disabled:opacity-45"
            >
              <Ban size={13} /> Block Number
            </button>
          </form>
          {(blkQ.data?.rows ?? []).length > 0 && (
            <div className="divide-y divide-[#F0F1F4] dark:divide-[#242B38]">
              {(blkQ.data?.rows ?? []).map(b => (
                <div key={b.id} className="flex items-center justify-between gap-2 py-2 text-[13px]">
                  <div>
                    <span className="font-mono font-semibold text-[#111824] dark:text-[#F1F3F5]">+{b.phone}</span>
                    {b.reason && <span className="ml-2 text-[#6B7280]">— {b.reason}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await del(`/api/pbx/admin/blacklist/${b.id}`)
                      void qc.invalidateQueries({ queryKey: ['pbx-admin-blacklist'] })
                      toast.ok('Removed from blacklist')
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#E2E4E8] dark:border-[#2B3342] bg-transparent px-2 text-[11.5px] text-rose-600 cursor-pointer"
                  >
                    <Trash2 size={12} /> Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
