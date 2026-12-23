import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Send, Wrench } from 'lucide-react'
import { get, post } from '../lib/api'
import { useToast } from '../lib/toast'
import { Badge, PageHeader, Loading, ErrorBox, Empty, useDialogs } from '../ui/kit'
import { Card } from '../swk/ui'
import { MessageThread } from '../components/MessageThread'
import { CustomSelect } from '../components/CustomSelect'
import { CorporateActionButton, SpotlightSurface } from '../components/ui/CorporatePrimitives21'

const CATS = ['Plumbing', 'Electrical', 'HVAC', 'Appliances', 'Carpentry', 'Painting', 'Cleaning', 'Pest Control', 'Structural', 'Security', 'Common Area', 'Other']
const QUICK_CATS = ['Plumbing', 'HVAC', 'Electrical', 'Appliances', 'Carpentry', 'Security']

// One page for tenants (request and rate), landlords (approve quotes) and vendors (update work orders). The server limits each to their own records.
export function PortalPage() {
  const toast = useToast()
  const client = useQueryClient()
  const dlg = useDialogs()
  const me = useQuery({ queryKey: ['portal-me'], queryFn: () => get<any>('/api/auth/me') })
  const list = useQuery({ queryKey: ['portal-wo'], queryFn: () => get<{ rows: any[] }>('/api/e/maintenance?pageSize=100'), refetchInterval: 15000 })
  const leases = useQuery({ queryKey: ['portal-leases'], queryFn: () => get<{ rows: any[] }>('/api/e/leases?pageSize=50') })
  const [form, setForm] = useState({ lease_id: 0, category: 'Plumbing', description: '' })
  const [submitting, setSubmitting] = useState(false)
  const [quote, setQuote] = useState<Record<number, string>>({})
  const pid = me.data?.party_id

  const run = async (fn: () => Promise<unknown>, okMsg: string): Promise<boolean> => {
    try {
      await fn()
      toast.ok(okMsg)
      void client.invalidateQueries({ queryKey: ['portal-wo'] })
      return true
    } catch (e: any) {
      toast.error(e.message)
      return false
    }
  }

  if (list.error) return <ErrorBox error={list.error} />
  if (!list.data) return <Loading />

  const descLen = form.description.trim().length

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<Wrench size={20} />}
        title="Service requests"
        subtitle="Report a property issue, approve a maintenance quote, or update an assigned work order."
      />

      <Card title="Messages with SWK Properties"><MessageThread id="portal" load={() => get('/api/portal/messages')} send={body => post('/api/portal/messages', { body })} /></Card>

      {!!leases.data?.rows.length && (
        <SpotlightSurface
          spotlightColor="rgba(16, 140, 206, 0.11)"
          className="swk-form-section"
        >
          <div className="swk-form-section-title">
            <span>New Maintenance Request</span>
            <span className="font-mono-num text-[10.5px] normal-case tracking-normal text-muted">
              {descLen >= 5 ? 'Ready to submit' : `${Math.max(0, 5 - descLen)} more chars needed`}
            </span>
          </div>

          <form
            className="space-y-3.5 pb-2"
            onSubmit={async e => {
              e.preventDefault()
              setSubmitting(true)
              const ok = await run(
                () => post('/api/portal/maintenance', { ...form, lease_id: form.lease_id || leases.data!.rows[0].id }),
                'Service request sent to property management',
              )
              if (ok) setForm(f => ({ ...f, description: '' }))
              setSubmitting(false)
            }}
          >
            {/* Interactive Quick Category Chips */}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick maintenance category">
              {QUICK_CATS.map(cat => {
                const active = form.category === cat
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setForm(f => ({ ...f, category: cat }))}
                    className={`px-3 py-1 rounded-[7px] text-[11.5px] font-semibold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#0a7cbc] text-white border-[#0a7cbc]'
                        : 'bg-soft text-body border-line hover:border-ink hover:text-ink'
                    }`}
                  >
                    {cat}
                  </button>
                )
              })}
            </div>

            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className="label" htmlFor="portal-lease">Unit / Lease</label>
                <select
                  id="portal-lease"
                  className="select"
                  value={form.lease_id || leases.data.rows[0].id}
                  onChange={e => setForm({ ...form, lease_id: Number(e.target.value) })}
                >
                  {leases.data.rows.map(l => (
                    <option key={l.id} value={l.id}>{l._title ?? l.lease_no ?? l.id}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="portal-cat">Category</label>
                <CustomSelect
                  id="portal-cat"
                  className="select"
                  value={form.category}
                  onChange={e => setForm({ ...form, category: e.target.value })}
                >
                  {CATS.map(c => <option key={c}>{c}</option>)}
                </CustomSelect>
              </div>
              <div className="md:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="label" htmlFor="portal-desc">Issue description <span className="req">*</span></label>
                  <span className="font-mono-num text-[10.5px] text-muted">{form.description.length} chars</span>
                </div>
                <input
                  id="portal-desc"
                  className="input"
                  required
                  minLength={5}
                  placeholder="Describe the issue and preferred access time…"
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <CorporateActionButton type="submit" disabled={submitting || descLen < 5} className="min-h-[40px] px-5">
                <Send size={14} /> {submitting ? 'Submitting…' : 'Send request'}
              </CorporateActionButton>
            </div>
          </form>
        </SpotlightSurface>
      )}

      {!list.data.rows.length ? (
        <Empty title="No requests yet" hint="Requests you send or are assigned appear here." />
      ) : (
        <div className="grid gap-3">
          {list.data.rows.map(m => (
            <article key={m.id} className="swk-card p-4 space-y-2.5">
              <div className="flex flex-wrap gap-2 items-center">
                <b className="text-ink font-mono-num">{m.request_no}</b>
                <span className="text-muted text-xs">{m.category} · {m.unit_title}</span>
                <span className="ml-auto">
                  <Badge value={m.status} />
                </span>
              </div>
              <p className="text-sm text-body m-0 leading-relaxed">{m.description}</p>
              {m.landlord_approval && m.landlord_approval !== 'Not needed' && (
                <p className="text-xs text-muted m-0">
                  Quote approval: <strong className="text-ink">{m.landlord_approval}</strong>
                  {m.estimated_cost ? ` · AED ${Math.round(m.estimated_cost).toLocaleString()}` : ''}
                </p>
              )}
              <div className="flex gap-2 flex-wrap pt-1">
                {m.landlord_id === pid && m.landlord_approval === 'Awaiting' && (
                  <>
                    <button
                      className="btn green sm"
                      onClick={() => void run(() => post(`/api/portal/maintenance/${m.id}/landlord-decision`, { approve: true }), 'Approved')}
                    >
                      Approve quote
                    </button>
                    <button
                      className="btn outline sm"
                      onClick={() => void run(() => post(`/api/portal/maintenance/${m.id}/landlord-decision`, { approve: false }), 'Declined')}
                    >
                      Decline
                    </button>
                  </>
                )}
                {m.vendor_id === pid && !['Completed', 'Cancelled'].includes(m.status) && (
                  <>
                    <input
                      className="input"
                      style={{ width: 130 }}
                      placeholder="Quote AED"
                      inputMode="decimal"
                      value={quote[m.id] ?? ''}
                      onChange={e => setQuote({ ...quote, [m.id]: e.target.value })}
                    />
                    <button
                      className="btn outline sm"
                      onClick={() => void run(() => post(`/api/portal/maintenance/${m.id}/vendor-update`, { quote: Number(quote[m.id]) }), 'Quote sent')}
                      disabled={!Number(quote[m.id])}
                    >
                      Send quote
                    </button>
                    <button
                      className="btn outline sm"
                      onClick={() => void run(() => post(`/api/portal/maintenance/${m.id}/vendor-update`, { status: 'In Progress' }), 'Updated')}
                    >
                      Start
                    </button>
                    <button
                      className="btn green sm"
                      onClick={() => void run(() => post(`/api/portal/maintenance/${m.id}/vendor-update`, { status: 'Completed' }), 'Completed')}
                    >
                      Complete
                    </button>
                  </>
                )}
                {m.tenant_id === pid && m.status === 'Completed' && !m.tenant_feedback && (
                  <button
                    className="btn outline sm"
                    onClick={async () => {
                      const f = await dlg.prompt({
                        title: 'Leave feedback',
                        label: 'How did it go?',
                        multiline: true,
                        required: true,
                        ok: 'Submit feedback',
                      })
                      if (f) void run(() => post(`/api/portal/maintenance/${m.id}/feedback`, { feedback: f }), 'Thanks for the feedback')
                    }}
                  >
                    Leave feedback
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
