import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Briefcase,
  Building2,
  Globe,
  Languages,
  Mail,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { get } from '../../lib/api'
import { ErrorBox, Spinner } from '../../ui/kit'
import { ProfileCard, ProfileAvatar } from '../../components/ui/profile-card'

const WEBSITE = 'https://www.swkpropertiesuae.com'

type TeamMember = {
  slug: string; name: string; title: string; photo: string; bio: string; deals: string; experience: string
  developers: string[]; projects: string[]; specialties: string[]; languages: string[]
  onWebsite: boolean; nationality?: string; brn?: string; bayutUrl?: string; phone?: string; whatsappUrl?: string
  role: string | null; designation: string | null
  /** Sent only to HR, management and the person themselves. */
  contact: { email: string; emp_no: string; phone: string | null } | null
}
const useTeam = () => useQuery({ queryKey: ['team-directory'], queryFn: () => get<TeamMember[]>('/api/team/directory'), staleTime: 5 * 60_000 })

/** What each OS role can open, in plain words (mirrors the role permissions in src/server/staff-access.ts). */
const ACCESS_SUMMARY: Record<string, string[]> = {
  Owner: ['Full access to every SWK OS module', 'Final approver for deletions, withdrawals and admin decisions', 'Website inventory, hot offers & deploy'],
  Admin: ['Full access to every SWK OS module', 'Website inventory, hot offers & deploy', 'Operates under Owner supervision'],
  Manager: ['Operations Manager: manages all staff actions and reports directly to Owner', 'CRM, sales, properties, leases, finance, HR, attendance & reports', 'Deletions need Owner approval; view-only administration'],
  Independent: ['All major brokerage & advisory modules: CRM, Deals Board, Properties, Mandates, Transactions, Leases, Documents, Compliance, Reports & AI', 'Independent profile outside company operations, HR, finance, and management supervision'],
  HR: ['HR & Payroll: employees, leave, attendance, payroll (with approvals)', 'Employee records', 'HR documents, tasks and HR reports'],
  'Office Admin': ['Reception & walk-in enquiries (create leads)', 'Company documents, calendar and tasks', 'Support tickets; own attendance & leave'],
  'Staff (Attendance & General)': ['Attendance check-in, own leave & daily reports', 'Company manual, Market Pulse and company calendar', 'Assigned deals only'],
}

const titleOf = (p: TeamMember) => p.title || p.designation || ''
const roleLabel = (role: string) => (role === 'Staff (Attendance & General)' ? 'Advisor' : role)
const websiteSlugOf = (p: TeamMember) => (p.slug === 'mohammed-islam-rex' ? 'mohammed-islam' : p.slug)

export function TeamDirectoryPage() {
  const [filter, setFilter] = useState<'all' | 'website' | 'office'>('all')
  const [term, setTerm] = useState('')
  const teamQ = useTeam()
  const team = teamQ.data ?? []
  const websiteCount = team.filter(p => p.onWebsite).length
  const officeCount = team.length - websiteCount
  const rows = useMemo(() => {
    const q = term.trim().toLowerCase()
    return (teamQ.data ?? []).filter(p => {
      if (filter === 'website' && !p.onWebsite) return false
      if (filter === 'office' && p.onWebsite) return false
      if (!q) return true
      return [p.name, titleOf(p), p.nationality, p.brn, ...p.specialties, ...p.languages, ...p.developers, ...p.projects]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q))
    })
  }, [filter, term, teamQ.data])

  return (
    <div className="mx-auto max-w-[1280px] pb-10">
      <header className="mb-7 rounded-[26px] border border-line bg-card p-6 shadow-[var(--surface-raised)] sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="web-eyebrow">SWK Properties · RERA ORN 51517</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-800">
                <Globe size={11} /> {websiteCount} Synced with swkpropertiesuae.com
              </span>
            </div>
            <h1 className="web-title mt-1.5">Our Dubai Advisory Team</h1>
            <p className="web-lead">
              Everyone at the 25th Floor, Al Saqr Business Tower desk on Sheikh Zayed Road. Advisory portraits, RERA BRNs, and portfolios sync directly with swkpropertiesuae.com.
            </p>
          </div>
          <Link to="/website" className="web-btn light no-underline shrink-0">
            <Globe size={14} /> Website Studio <ArrowUpRight size={13} />
          </Link>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label className="relative min-w-[220px] flex-1 max-w-md">
            <span className="sr-only">Search team members</span>
            <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={term}
              onChange={e => setTerm(e.target.value)}
              placeholder="Search name, language, developer, BRN…"
              className="input pl-10"
              style={{ borderRadius: 9999, paddingLeft: 40 }}
            />
          </label>
          <div className="inline-flex flex-wrap gap-1.5 rounded-full border border-line bg-soft p-1" role="tablist" aria-label="Filter team">
            {([
              ['all', `All (${team.length})`],
              ['website', `Website Team (${websiteCount})`],
              ['office', `Office & Management (${officeCount})`],
            ] as const).map(([k, l]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={filter === k}
                onClick={() => setFilter(k)}
                className={`h-8 rounded-full px-3.5 text-[12px] font-semibold transition-all cursor-pointer border-0 ${
                  filter === k
                    ? 'bg-[#0A192F] text-white shadow-sm'
                    : 'bg-transparent text-body hover:text-ink'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(p => (
          <Link key={p.slug} to={`/team/${p.slug}`} className="block no-underline" aria-label={`${p.name}, ${titleOf(p)}`}>
            <ProfileCard
              className="hoverable h-full"
              name={p.name}
              role={titleOf(p)}
              avatarSrc={p.photo || undefined}
              bio={p.bio ? (p.bio.length > 152 ? p.bio.slice(0, 149).trimEnd() + '…' : p.bio) : undefined}
              badge={
                <>
                  {p.brn && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                      <BadgeCheck size={11} className="text-[#72bfe8]" /> BRN {p.brn}
                    </span>
                  )}
                  {p.role ? (
                    <span className="rounded-full border border-white/25 bg-[#0A192F]/80 px-2.5 py-0.5 text-[10px] font-semibold text-[#72bfe8] backdrop-blur-md">
                      {roleLabel(p.role)}
                    </span>
                  ) : (
                    <span className="rounded-full border border-white/25 bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                      Website
                    </span>
                  )}
                </>
              }
              stats={
                p.deals
                  ? [
                      { label: 'Track record', value: p.deals.replace(/ (Verified )?Transactions.*$/i, '') },
                      { label: 'Experience', value: p.experience.split(' ')[0] },
                      ...(p.languages.length ? [{ label: 'Languages', value: `${p.languages.length}` }] : []),
                    ]
                  : undefined
              }
            />
          </Link>
        ))}
      </div>

      {teamQ.isLoading && <Spinner />}
      {teamQ.error && <ErrorBox error={teamQ.error} />}
      {teamQ.data && !rows.length && (
        <div className="web-card p-12 text-center text-sm text-muted">
          No team members match &ldquo;{term}&rdquo;.
        </div>
      )}
    </div>
  )
}

function Section({ icon: Icon, title, items }: { icon: typeof Star; title: string; items: string[] }) {
  if (!items.length) return null
  return (
    <section className="web-card p-6">
      <div className="mb-4 flex items-center gap-2">
        <span className="grid size-8 place-items-center rounded-xl bg-soft text-eyebrow">
          <Icon size={15} />
        </span>
        <h2 className="m-0 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-muted">{title}</h2>
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {items.map(i => (
          <li key={i} className="rounded-full border border-line bg-soft px-3.5 py-1.5 text-[13px] font-medium text-ink">
            {i}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function TeamProfilePage() {
  const { slug = '' } = useParams()
  const teamQ = useTeam()
  const p = teamQ.data?.find(m => m.slug === slug)
  if (teamQ.isLoading) return <Spinner />
  if (teamQ.error) return <ErrorBox error={teamQ.error} />
  if (!p) {
    return (
      <div className="web-card mx-auto max-w-xl p-10 text-center">
        <h1 className="web-title">Profile not found</h1>
        <Link to="/team" className="web-btn mt-6">Back to team</Link>
      </div>
    )
  }
  const access = p.role ? ACCESS_SUMMARY[p.role] ?? [] : []
  const whatsappHref = p.whatsappUrl || (p.phone ? `https://wa.me/${p.phone.replace(/\D/g, '')}` : undefined)
  const links = [
    ...(p.contact ? [{ label: 'Email', href: `mailto:${p.contact.email}`, icon: Mail }] : []),
    ...(p.contact?.phone ? [{ label: 'Phone', href: `tel:${p.contact.phone.replace(/\s/g, '')}`, icon: Phone }] : []),
    ...(p.onWebsite && whatsappHref ? [{ label: 'WhatsApp', href: whatsappHref, icon: MessageCircle }] : []),
    ...(p.onWebsite ? [{ label: 'Website profile', href: `${WEBSITE}/agents/${websiteSlugOf(p)}`, icon: Globe }] : []),
  ]
  return (
    <div className="mx-auto max-w-[1280px] pb-10">
      <Link to="/team" className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-[12px] font-semibold text-ink no-underline shadow-sm transition-colors hover:bg-hover">
        <ArrowLeft size={14} /> All team
      </Link>
      <div className="grid gap-6 lg:grid-cols-[390px_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-20 lg:self-start">
          <ProfileCard
            headingLevel="h1"
            name={p.name}
            role={titleOf(p)}
            avatarSrc={p.photo || undefined}
            bio={p.bio}
            badge={
              <>
                {p.brn && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                    <BadgeCheck size={11} className="text-[#72bfe8]" /> BRN {p.brn}
                  </span>
                )}
                {p.role && (
                  <span className="rounded-full border border-white/25 bg-[#0A192F]/80 px-2.5 py-0.5 text-[10px] font-semibold text-[#72bfe8] backdrop-blur-md">
                    {roleLabel(p.role)}
                  </span>
                )}
              </>
            }
            stats={
              p.deals
                ? [
                    { label: 'Track record', value: p.deals.replace(/ (Verified )?Transactions.*$/i, '') },
                    { label: 'Experience', value: p.experience.split(' ')[0] },
                    ...(p.languages.length ? [{ label: 'Languages', value: `${p.languages.length}` }] : []),
                  ]
                : undefined
            }
            links={links}
            primaryAction={
              p.onWebsite ? (
                <a href={`${WEBSITE}/agents/${websiteSlugOf(p)}`} target="_blank" rel="noopener noreferrer" className="web-btn">
                  Website profile <ArrowUpRight size={14} />
                </a>
              ) : undefined
            }
            secondaryAction={
              p.bayutUrl ? (
                <a href={p.bayutUrl} target="_blank" rel="noopener noreferrer" className="web-btn light">
                  Bayut <ArrowUpRight size={13} />
                </a>
              ) : undefined
            }
          />
        </div>
        <div className="flex flex-col gap-5">
          <section className="web-card flex flex-wrap items-center gap-5 p-6">
            <ProfileAvatar name={p.name} src={p.photo || undefined} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="web-eyebrow">SWK OS Account</span>
                {p.onWebsite && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    <Globe size={10} /> Live on swkpropertiesuae.com
                  </span>
                )}
                {p.nationality && (
                  <span className="rounded-full border border-line bg-soft px-2.5 py-0.5 text-[10.5px] font-semibold text-muted">
                    {p.nationality}
                  </span>
                )}
              </div>
              <div className="mt-1 text-[16px] font-semibold text-ink">
                {p.role ? `${p.designation}${p.contact ? ` · ${p.contact.emp_no}` : ''}` : 'Website profile only (no OS sign-in yet)'}
              </div>
              {p.contact && <div className="mt-1 text-[13px] text-muted">{[p.contact.email, p.contact.phone].filter(Boolean).join(' · ')}</div>}
            </div>
            {p.experience && (
              <div className="rounded-2xl border border-line bg-soft px-4 py-2.5 text-right">
                <div className="web-stat text-[22px]">{p.experience.split(' ')[0]}</div>
                <div className="mt-0.5 text-[11px] font-medium text-muted">{p.experience.split(' ').slice(1).join(' ')}</div>
              </div>
            )}
          </section>

          {access.length > 0 && (
            <section className="web-card p-6">
              <div className="mb-4 flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-xl bg-soft text-eyebrow">
                  <ShieldCheck size={15} />
                </span>
                <h2 className="m-0 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-muted">Role access · {p.role}</h2>
              </div>
              <ul className="m-0 grid list-none gap-2.5 p-0 sm:grid-cols-2">
                {access.map(a => (
                  <li key={a} className="rounded-2xl border border-line bg-soft/70 px-4 py-3 text-[13.5px] font-medium text-ink">
                    {a}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Section icon={Star} title="Specialties" items={p.specialties} />
          <Section icon={Building2} title="Top developers" items={p.developers} />
          <Section icon={Briefcase} title="Key projects" items={p.projects} />
          <Section icon={Languages} title="Languages" items={p.languages} />
        </div>
      </div>
    </div>
  )
}

export default TeamDirectoryPage
