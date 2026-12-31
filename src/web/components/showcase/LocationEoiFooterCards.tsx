import { useMemo, useState, type FormEvent } from 'react'
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { BRAND } from '@/lib/brand'
import { post } from '@/lib/api'
import type { PromoShowcasePayload } from '@shared/offplan-showcase'
import { ShowcaseDialog } from './ShowcaseDialog'

export function LocationCard({ data }: { data: PromoShowcasePayload }) {
  const { location } = data.showcase
  const [sortMode, setSortMode] = useState<'nearest' | 'az'>('nearest')

  const sorted = useMemo(() => {
    const arr = [...location.destinations]
    if (sortMode === 'az') return arr.sort((a, b) => a.name.localeCompare(b.name))
    return arr.sort((a, b) => a.mins - b.mins)
  }, [location.destinations, sortMode])

  const maxMins = Math.max(...sorted.map(d => d.mins), 30)

  return (
    <section id="location" className="swk-sc-card">
      <div className="swk-sc-pad space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="swk-sc-eyebrow">
              <MapPin className="w-3.5 h-3.5" />
              CONNECTIVITY &amp; DESTINATIONS
            </div>
            <h2 className="swk-sc-serif text-[27px] font-semibold text-[#0C2645] leading-tight mt-0.5">
              {location.area}
            </h2>
          </div>
          {location.googleMapsUrl ? (
            <a
              href={location.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#0E1925] hover:bg-[#1273C5] text-white text-[11px] font-semibold px-3 py-1.5 transition-colors"
            >
              <span>Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          ) : null}
        </div>

        <p className="text-xs text-[#334155] leading-relaxed">{location.summary}</p>

        {location.highlights.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {location.highlights.map((h, i) => (
              <span
                key={i}
                className="rounded-full bg-[#F6F4EF] border border-[#0C2645]/10 px-2.5 py-1 text-[11px] font-medium text-[#0C2645]"
              >
                {h}
              </span>
            ))}
          </div>
        ) : null}

        {sorted.length > 0 ? (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C2645]">
                <Clock className="w-3.5 h-3.5 text-[#1273C5]" />
                Drive Times ({sorted.length} Landmarks)
              </span>
              <div className="inline-flex rounded-full bg-[#F6F4EF] p-0.5 border border-[#0C2645]/10">
                <button
                  type="button"
                  onClick={() => setSortMode('nearest')}
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                    sortMode === 'nearest' ? 'bg-[#0E1925] text-white' : 'text-[#5A6B7C]'
                  }`}
                >
                  Nearest first
                </button>
                <button
                  type="button"
                  onClick={() => setSortMode('az')}
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                    sortMode === 'az' ? 'bg-[#0E1925] text-white' : 'text-[#5A6B7C]'
                  }`}
                >
                  A to Z
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {sorted.map((d, i) => {
                const pct = Math.max(10, Math.min(100, Math.round((d.mins / maxMins) * 100)))
                return (
                  <div key={d.name + i} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-[#0C2645] truncate">
                        {d.name}
                        {d.note ? <span className="text-[#8997A4] font-normal"> · {d.note}</span> : null}
                      </span>
                      <span className="swk-sc-mono shrink-0 font-bold text-[#1273C5]">{d.mins} min</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#0C2645]/8 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#1273C5] to-[#60C6F4]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}

interface EoiCardProps {
  data: PromoShowcasePayload
  refToken: string | null
  favorites: string[]
  selectedUnitLabel: string
  onChangeUnitLabel: (v: string) => void
}

export function EoiCard({ data, refToken, favorites, selectedUnitLabel, onChangeUnitLabel }: EoiCardProps) {
  const { eoi, unitCatalog } = data.showcase
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault()
    setError(null)
    if (name.trim().length < 2 || phone.trim().length < 6) {
      setError('Please enter your name and mobile / WhatsApp number.')
      return
    }
    setSubmitting(true)
    try {
      await post(`/api/public/promo/${encodeURIComponent(data.slug)}/enquiry`, {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        unit_type: selectedUnitLabel || undefined,
        message: message.trim() || undefined,
        ref: refToken || undefined,
        favorites: favorites.length ? favorites : undefined,
        consent: true,
      })
      setSubmitted(true)
    } catch (e: any) {
      setError(e?.message || 'Could not submit right now. Please message us on WhatsApp below.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section id="enquire" className="swk-sc-card-dark">
      <div className="swk-sc-pad space-y-4">
        <div>
          <div className="swk-sc-eyebrow">
            <Sparkles className="w-3.5 h-3.5" />
            EXPRESSION OF INTEREST (EOI)
          </div>
          <h2 className="swk-sc-serif text-[28px] font-semibold text-white leading-tight mt-0.5">
            {eoi.headline}
          </h2>
          <p className="text-xs text-white/75 mt-1 leading-relaxed">{eoi.subtitle}</p>
        </div>

        {eoi.tiers.length > 0 ? (
          <div className="grid grid-cols-2 gap-2">
            {eoi.tiers.map((t, i) => (
              <div key={i} className="rounded-2xl bg-white/[0.06] border border-[#B5A180]/30 p-3">
                <div className="text-[10.5px] text-white/70">{t.label}</div>
                <div className="swk-sc-mono text-sm font-bold text-[#60C6F4] mt-0.5">{t.amount}</div>
              </div>
            ))}
          </div>
        ) : null}

        <p className="text-[11.5px] text-[#B5A180] leading-relaxed">{eoi.priorityNote}</p>

        {submitted ? (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/40 p-4 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
            <h3 className="font-semibold text-white text-base">Priority Request Registered</h3>
            <p className="text-xs text-white/80">
              Our SWK Properties Private Client Advisory Desk ({data.promoter.phone}) will reach out shortly with live availability and direct escrow instructions.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2.5">
            <input
              type="text"
              required
              autoComplete="name"
              aria-label="Your Full Name"
              placeholder="Your Full Name *"
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full rounded-xl bg-white/[0.08] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-white/45 focus:outline-none focus:border-[#60C6F4]"
            />
            <input
              type="tel"
              required
              autoComplete="tel"
              aria-label="WhatsApp or Mobile Number"
              placeholder="WhatsApp / Mobile Number (e.g. +971 50 ...) *"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              className="w-full rounded-xl bg-white/[0.08] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-white/45 focus:outline-none focus:border-[#60C6F4]"
            />
            <input
              type="email"
              autoComplete="email"
              aria-label="Email Address"
              placeholder="Email Address (for Brochure & Floor Plans)"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full rounded-xl bg-white/[0.08] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-white/45 focus:outline-none focus:border-[#60C6F4]"
            />
            {unitCatalog.length > 0 ? (
              <select
                value={selectedUnitLabel}
                onChange={e => onChangeUnitLabel(e.target.value)}
                aria-label="Preferred unit type"
                className="w-full rounded-xl bg-[#0E1925] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#60C6F4]"
              >
                <option value="">Select Preferred Unit Type (Optional)</option>
                {unitCatalog.map(u => (
                  <option key={u.id} value={u.title}>
                    {u.title}
                  </option>
                ))}
              </select>
            ) : null}
            <textarea
              rows={2}
              aria-label="Preferred floor, view, or payment plan question"
              placeholder="Preferred floor, view, or payment plan question..."
              value={message}
              onChange={e => setMessage(e.target.value)}
              className="w-full rounded-xl bg-white/[0.08] border border-white/15 px-3.5 py-2 text-sm text-white placeholder:text-white/45 focus:outline-none focus:border-[#60C6F4]"
            />
            {favorites.length > 0 ? (
              <div className="text-[11px] text-[#60C6F4]">
                ✓ Including {favorites.length} shortlisted amenities with your request
              </div>
            ) : null}
            {error ? <p role="alert" className="text-xs text-rose-300 font-medium">{error}</p> : null}
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1273C5] hover:bg-[#2A92CE] disabled:opacity-60 text-white text-sm font-semibold px-4 py-3 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Submitting Priority Request...' : 'Request Priority Allocation & Callback'}</span>
            </button>
          </form>
        )}
      </div>
    </section>
  )
}

export function AdvisoryFooterCard({ data }: { data: PromoShowcasePayload }) {
  const { promoter } = data
  return (
    <footer className="swk-sc-card">
      <div className="swk-sc-pad space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#0C2645]/10">
          <img
            src={BRAND.logoLight}
            alt="SWK Properties LLC"
            className="h-8 w-auto object-contain"
            loading="lazy"
          />
          <span className="swk-sc-mono text-[10.5px] font-semibold text-[#1273C5] bg-[#1273C5]/10 rounded-full px-2.5 py-1">
            0% BUYER FEE
          </span>
        </div>

        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#8997A4]">
            Direct Advisory Desk
          </div>
          <div className="swk-sc-serif text-2xl font-semibold text-[#0C2645]">{promoter.name}</div>
          <div className="text-xs text-[#5A6B7C]">{promoter.title}</div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <a
            href={`tel:${promoter.phone.replace(/\s+/g, '')}`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F6F4EF] hover:bg-[#0C2645]/10 text-[#0C2645] text-xs font-semibold px-3 py-2.5 transition-colors"
          >
            <Phone className="w-3.5 h-3.5 text-[#1273C5]" />
            <span className="swk-sc-mono">{promoter.phone}</span>
          </a>
          <a
            href={`mailto:${promoter.email}`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F6F4EF] hover:bg-[#0C2645]/10 text-[#0C2645] text-xs font-semibold px-3 py-2.5 transition-colors truncate"
          >
            <Mail className="w-3.5 h-3.5 text-[#1273C5] shrink-0" />
            <span className="truncate">{promoter.email}</span>
          </a>
        </div>

        <div className="rounded-2xl bg-[#F6F4EF] border border-[#0C2645]/8 p-3 text-[11px] text-[#5A6B7C] space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-[#0C2645]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1273C5]" />
            SWK Properties LLC · RERA ORN {promoter.reraOrn} · DET LIC {promoter.detLicense}
          </div>
          <div>{promoter.address}</div>
          <div className="text-[10px] text-[#8997A4] pt-1">
            All off-plan payments are remitted directly to the DLD-regulated developer escrow account. Prices, floor plans &amp; handover dates remain subject to live developer availability.
          </div>
        </div>
      </div>
    </footer>
  )
}

export function FloatingDock({
  whatsappHref,
  phone,
  onOpenShare,
  onJumpEnquire,
}: {
  whatsappHref: string
  phone: string
  onOpenShare: () => void
  onJumpEnquire: () => void
}) {
  return (
    <div className="swk-sc-dock-wrap" role="region" aria-label="Quick contact actions">
      <div className="swk-sc-dock">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold py-2.5 px-3 transition-colors"
        >
          <MessageCircle className="w-4 h-4" />
          <span>WhatsApp</span>
        </a>
        <a
          href={`tel:${phone.replace(/\s+/g, '')}`}
          aria-label="Call SWK Properties"
          className="inline-flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white p-2.5 transition-colors"
        >
          <Phone className="w-4 h-4" />
        </a>
        <button
          type="button"
          onClick={onOpenShare}
          aria-label="Share WhatsApp broadcast"
          className="inline-flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white p-2.5 transition-colors cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onJumpEnquire}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1273C5] hover:bg-[#2A92CE] text-white text-xs font-semibold py-2.5 px-3 transition-colors cursor-pointer"
        >
          <span>Submit EOI</span>
        </button>
      </div>
    </div>
  )
}

export function ShareBroadcastModal({
  open,
  onClose,
  data,
}: {
  open: boolean
  onClose: () => void
  data: PromoShowcasePayload
}) {
  const [copiedMsg, setCopiedMsg] = useState(false)
  const [copiedUrl, setCopiedUrl] = useState(false)

  const liveUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.search}`
      : `https://os.swk.properties/p/${data.slug}`
  const liveMessage = useMemo(() => {
    const raw = data.showcase.whatsappMessage
    if (typeof window === 'undefined') return raw
    return raw.replace(/🔗\s+https?:\/\/\S+/, () => `🔗 ${liveUrl}`)
  }, [data.showcase.whatsappMessage, liveUrl])

  const copyText = async (text: string, which: 'msg' | 'url') => {
    try {
      await navigator.clipboard.writeText(text)
      if (which === 'msg') {
        setCopiedMsg(true)
        setTimeout(() => setCopiedMsg(false), 2000)
      } else {
        setCopiedUrl(true)
        setTimeout(() => setCopiedUrl(false), 2000)
      }
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <ShowcaseDialog
      open={open}
      onClose={onClose}
      title="WhatsApp Broadcast Message"
      subtitle={`Dedicated client-ready broadcast for ${data.project.title}`}
    >
      <div className="p-5 space-y-4">
        <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-[#F6F4EF] bg-[#162436] border border-[#B5A180]/30 rounded-2xl p-4 max-h-[44dvh] overflow-y-auto">
          {liveMessage}
        </pre>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => copyText(liveMessage, 'msg')}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#1273C5] hover:bg-[#2A92CE] text-white text-xs font-semibold px-4 py-3 cursor-pointer"
          >
            {copiedMsg ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedMsg ? 'Broadcast Copied!' : 'Copy Broadcast'}</span>
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(liveMessage)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-3"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Send on WhatsApp</span>
          </a>
        </div>
        <button
          type="button"
          onClick={() => copyText(liveUrl, 'url')}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white/90 text-xs font-medium px-3 py-2.5 cursor-pointer"
        >
          {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedUrl ? 'Showcase Link Copied!' : `Copy Direct Link (${liveUrl.replace(/^https?:\/\//, '').slice(0, 42)})`}</span>
        </button>
      </div>
    </ShowcaseDialog>
  )
}
