import {
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  HelpCircle,
  MessageSquare,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Wifi,
  XCircle,
  Briefcase,
} from 'lucide-react'
import { BRAND } from '@/lib/brand'
import {
  SWK_COMPANY_ADDRESS_LINE1,
  SWK_COMPANY_ADDRESS_LINE2,
  SWK_COMPANY_EMAIL,
  SWK_COMPANY_NAME,
  SWK_COMPANY_PHONE,
  SWK_RERA_ORN,
  SWK_TRADE_LICENSE,
} from '@shared/corporate-footer'

export interface ReceptionDuplexPosterProps {
  attendanceQrDataUrl: string
  mobileAppQrDataUrl: string
  mobileAppDisplayUrl: string
  osDisplayUrl: string
  wifiSsid: string
  qrMode: 'fixed' | 'rotating'
  sideFilter?: 'both' | 'front' | 'back'
  officeLabel?: string
}

const DO_ITEMS = [
  {
    bold: 'Check in before 10:05 AM GST',
    text: 'every working morning via Reception QR or 1-Tap Office Wi-Fi Check-In inside the SWK Mobile App.',
  },
  {
    bold: 'Stay on locked Office Wi-Fi',
    text: 'until the green "Attendance Confirmed" screen appears (bypasses indoor GPS drift).',
  },
  {
    bold: 'Use Field Duty GPS inside SWK OS',
    text: 'when going directly to a client viewing, handover, or developer visit.',
  },
  {
    bold: 'Stay signed in on SWK Mobile App',
    text: 'so daily check-in, Inside chats, and incoming HD voice/video calls work instantaneously.',
  },
  {
    bold: 'Use your own personal phone',
    text: '— new phones register automatically on first check-in with no manager approval required.',
  },
]

const DONT_ITEMS = [
  {
    bold: 'Do not use Mobile Data (4G/5G), VPN, or Hotspot',
    text: '— off-office connections are automatically blocked by the server.',
  },
  {
    bold: 'Do not photograph, screenshot, or forward this QR',
    text: '— any leaked fixed code is immediately revoked and regenerated.',
  },
  {
    bold: 'Do not scan or check in for a colleague',
    text: '— hardware device keys strictly enforce one phone, one person per day.',
  },
  {
    bold: 'Do not share your password or 2FA code',
    text: '— every check-in is cryptographically tied to your personal account.',
  },
  {
    bold: 'Do not walk away before seeing the green tick',
    text: '— unconfirmed check-ins appear as absent on the 10:30 AM management report.',
  },
]

const OS_MODULES = [
  { icon: QrCode, title: 'Wi-Fi & QR Check-In', desc: '1-tap Office Wi-Fi & reception QR' },
  { icon: Briefcase, title: 'Leads & Deals', desc: 'Enquiries, viewings & 12-stage board' },
  { icon: MessageSquare, title: 'SWK Inside & Calls', desc: 'Live chat, push alerts, HD voice & video' },
  { icon: FileText, title: 'Client Documents', desc: 'KYC, contracts, vault & e-sign' },
  { icon: TrendingUp, title: 'Market Pulse', desc: 'Dubai DLD comps & calculators' },
  { icon: HelpCircle, title: 'Visual Guide (?)', desc: 'Plain-English help on every box' },
]

function PosterHeader({
  sideBadge,
  sectionLabel,
  title,
  subtitle,
}: {
  sideBadge: string
  sectionLabel: string
  title: string
  subtitle: string
}) {
  return (
    <div style={{ flexShrink: 0 }}>
      <div
        style={{
          height: '4.5mm',
          width: '100%',
          background:
            'linear-gradient(135deg, #071726 0%, #071726 63%, #FFFFFF 63%, #FFFFFF 63.7%, #134A6E 63.7%, #134A6E 86%, #2B85BE 100%)',
        }}
      />
      <div style={{ padding: '4.8mm 10.5mm 0 10.5mm' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4mm' }}>
          <img
            src={BRAND.logoLight}
            alt={SWK_COMPANY_NAME}
            style={{ height: '10.8mm', width: 'auto', objectFit: 'contain', display: 'block' }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '1.2mm' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '1.5mm',
                padding: '1mm 2.8mm',
                borderRadius: '1.5mm',
                background: '#071726',
                color: '#F3DFB8',
                fontSize: '6.6pt',
                fontWeight: 700,
                letterSpacing: '0.11em',
                textTransform: 'uppercase',
              }}
            >
              {sectionLabel}
            </span>
            <span
              style={{
                fontSize: '6.5pt',
                fontWeight: 700,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: '#5A6B7C',
              }}
            >
              {sideBadge}
            </span>
          </div>
        </div>

        {/* Official letterhead diamond hairline */}
        <div style={{ display: 'flex', alignItems: 'center', margin: '2.6mm 0 2.4mm 0' }}>
          <div style={{ flex: 1, height: '0.35mm', background: '#D5E3EE' }} />
          <div
            style={{
              width: '2.1mm',
              height: '2.1mm',
              border: '0.4mm solid #134A6E',
              transform: 'rotate(45deg)',
              margin: '0 2.5mm',
              background: '#FFFFFF',
            }}
          />
          <div style={{ flex: 1, height: '0.35mm', background: '#D5E3EE' }} />
        </div>

        <div style={{ textAlign: 'left' }}>
          <h1
            style={{
              margin: 0,
              fontSize: '18.5pt',
              lineHeight: 1.12,
              fontWeight: 800,
              letterSpacing: '-0.025em',
              color: '#071726',
            }}
          >
            {title}
          </h1>
          <p
            style={{
              margin: '1.2mm 0 0 0',
              fontSize: '8.7pt',
              lineHeight: 1.35,
              fontWeight: 500,
              color: '#475569',
            }}
          >
            {subtitle}
          </p>
        </div>
      </div>
    </div>
  )
}

function PosterFooter({ osDisplayUrl }: { osDisplayUrl: string }) {
  return (
    <div style={{ flexShrink: 0, marginTop: 'auto' }}>
      <div style={{ padding: '0 10.5mm 2.4mm 10.5mm' }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: '2mm' }}>
          <div style={{ flex: 1, height: '0.3mm', background: '#D5E3EE' }} />
          <div
            style={{
              width: '1.8mm',
              height: '1.8mm',
              border: '0.35mm solid #134A6E',
              transform: 'rotate(45deg)',
              margin: '0 2.2mm',
              background: '#FFFFFF',
            }}
          />
          <div style={{ flex: 1, height: '0.3mm', background: '#D5E3EE' }} />
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.35fr 1.15fr 1.1fr',
            gap: '3mm',
            fontSize: '6.3pt',
            lineHeight: 1.38,
            color: '#4A5568',
          }}
        >
          <div>
            <div style={{ fontWeight: 800, letterSpacing: '0.09em', color: '#071726', textTransform: 'uppercase' }}>
              Headquarters
            </div>
            <div>{SWK_COMPANY_ADDRESS_LINE1}</div>
            <div>{SWK_COMPANY_ADDRESS_LINE2}</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 800, letterSpacing: '0.09em', color: '#071726', textTransform: 'uppercase' }}>
              Direct Contact &amp; OS
            </div>
            <div>
              {SWK_COMPANY_PHONE} · {SWK_COMPANY_EMAIL}
            </div>
            <div style={{ fontWeight: 700, color: '#134A6E' }}>{osDisplayUrl}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontWeight: 800, letterSpacing: '0.09em', color: '#071726', textTransform: 'uppercase' }}>
              Regulatory
            </div>
            <div>
              {SWK_COMPANY_NAME} · DED {SWK_TRADE_LICENSE}
            </div>
            <div>RERA ORN: {SWK_RERA_ORN} · Dubai, UAE</div>
          </div>
        </div>
      </div>
      <div
        style={{
          height: '3.8mm',
          width: '100%',
          background:
            'linear-gradient(135deg, #134A6E 0%, #134A6E 33%, #FFFFFF 33%, #FFFFFF 33.7%, #071726 33.7%, #071726 100%)',
        }}
      />
    </div>
  )
}

/**
 * Exact 2-sided A4 (210mm x 297mm) printable reception poster for SWK Properties LLC.
 * Side 1 (Front): Fixed Attendance QR Code, Sign-In Steps, Shift/Wi-Fi Rules & Do's/Don'ts.
 * Side 2 (Back): How to Use SWK OS, Daily Workflow, Core Modules & Clean Mobile App Download QR (/get-app).
 */
export function ReceptionDuplexPoster({
  attendanceQrDataUrl,
  mobileAppQrDataUrl,
  mobileAppDisplayUrl,
  osDisplayUrl,
  wifiSsid,
  qrMode,
  sideFilter = 'both',
  officeLabel = 'Al Saqr HQ · 25th Floor Reception',
}: ReceptionDuplexPosterProps) {
  const showFront = sideFilter === 'both' || sideFilter === 'front'
  const showBack = sideFilter === 'both' || sideFilter === 'back'

  return (
    <div className="swk-poster-root flex flex-col items-center gap-6">
      {/* ============================================================ SIDE 1 (FRONT) */}
      {showFront && (
        <section
          aria-label="Poster Side 1 — Fixed Reception Attendance QR"
          className="swk-poster-sheet swk-poster-front"
          data-poster-side="front"
          style={{
            width: '210mm',
            height: '297mm',
            background: '#FFFFFF',
            color: '#111824',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxSizing: 'border-box',
            position: 'relative',
            fontFamily: "'Switzer', 'IBM Plex Sans', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
          }}
        >
          <PosterHeader
            sectionLabel={officeLabel}
            sideBadge="Side 1 of 2 · Front — Reception Display"
            title="DAILY OFFICE ATTENDANCE CHECK-IN"
            subtitle="Official Fixed Reception QR Terminal · Scan Upon Arrival While Connected to Locked Office Wi-Fi"
          />

          <div
            style={{
              flex: 1,
              padding: '3.6mm 10.5mm 3mm 10.5mm',
              display: 'flex',
              flexDirection: 'column',
              gap: '3.6mm',
              overflow: 'hidden',
            }}
          >
            {/* HERO GRID: Fixed QR Pedestal + Key Shift & Network Info */}
            <div style={{ display: 'grid', gridTemplateColumns: '74mm 1fr', gap: '4.5mm', alignItems: 'stretch' }}>
              {/* Left: Architectural Midnight Navy QR Pedestal */}
              <div
                style={{
                  background: 'linear-gradient(155deg, #071726 0%, #0D2642 62%, #134A6E 100%)',
                  borderRadius: '3.8mm',
                  padding: '3.6mm',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  border: '0.4mm solid #0A192F',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '2mm',
                  }}
                >
                  <span
                    style={{
                      fontSize: '6.6pt',
                      fontWeight: 800,
                      letterSpacing: '0.13em',
                      textTransform: 'uppercase',
                      color: '#C8A870',
                    }}
                  >
                    {qrMode === 'fixed' ? 'Fixed Reception QR' : 'Reception QR Preview'}
                  </span>
                  <span
                    style={{
                      fontSize: '6.2pt',
                      fontWeight: 700,
                      color: '#A5D3F5',
                      padding: '0.5mm 1.8mm',
                      borderRadius: '1mm',
                      background: 'rgba(255,255,255,0.1)',
                    }}
                  >
                    SWK OS
                  </span>
                </div>

                {/* High-Contrast Quiet-Zone QR Box */}
                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '2.8mm',
                    padding: '3mm',
                    width: '62mm',
                    height: '62mm',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    boxSizing: 'border-box',
                  }}
                >
                  {/* Corner Viewfinder Accents */}
                  <span style={{ position: 'absolute', top: '1.5mm', left: '1.5mm', width: '4mm', height: '4mm', borderTop: '0.7mm solid #134A6E', borderLeft: '0.7mm solid #134A6E', borderTopLeftRadius: '1mm' }} />
                  <span style={{ position: 'absolute', top: '1.5mm', right: '1.5mm', width: '4mm', height: '4mm', borderTop: '0.7mm solid #134A6E', borderRight: '0.7mm solid #134A6E', borderTopRightRadius: '1mm' }} />
                  <span style={{ position: 'absolute', bottom: '1.5mm', left: '1.5mm', width: '4mm', height: '4mm', borderBottom: '0.7mm solid #C8A870', borderLeft: '0.7mm solid #C8A870', borderBottomLeftRadius: '1mm' }} />
                  <span style={{ position: 'absolute', bottom: '1.5mm', right: '1.5mm', width: '4mm', height: '4mm', borderBottom: '0.7mm solid #C8A870', borderRight: '0.7mm solid #C8A870', borderBottomRightRadius: '1mm' }} />

                  {attendanceQrDataUrl ? (
                    <img
                      src={attendanceQrDataUrl}
                      alt="Fixed Reception Attendance QR Code"
                      style={{ width: '54mm', height: '54mm', display: 'block', imageRendering: 'pixelated' }}
                    />
                  ) : (
                    <div style={{ fontSize: '8pt', color: '#64748B', textAlign: 'center' }}>Generating QR…</div>
                  )}
                </div>

                <div
                  style={{
                    marginTop: '2.2mm',
                    width: '100%',
                    textAlign: 'center',
                    padding: '1.4mm 2mm',
                    borderRadius: '1.8mm',
                    background: 'rgba(255,255,255,0.11)',
                    border: '0.25mm solid rgba(255,255,255,0.16)',
                  }}
                >
                  <div style={{ fontSize: '7.4pt', fontWeight: 800, letterSpacing: '0.09em', color: '#FFFFFF', textTransform: 'uppercase' }}>
                    Point Phone Camera Here
                  </div>
                  <div style={{ fontSize: '6.3pt', color: '#C7E2F7', marginTop: '0.4mm' }}>
                    Opens SWK OS Attendance Terminal Automatically
                  </div>
                </div>
              </div>

              {/* Right: 4 Key Attendance Specifications */}
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '2.4mm' }}>
                <div
                  style={{
                    background: '#F5F4F0',
                    border: '0.35mm solid #DFDCD3',
                    borderLeft: '1.3mm solid #134A6E',
                    borderRadius: '2.4mm',
                    padding: '2.8mm 3.4mm',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1.8mm', fontSize: '6.8pt', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#134A6E' }}>
                    <Wifi size={12} /> Required Office Wi-Fi Network
                  </div>
                  <div style={{ fontSize: '12.5pt', fontWeight: 800, color: '#071726', marginTop: '0.7mm', letterSpacing: '-0.01em' }}>
                    {wifiSsid}
                  </div>
                  <div style={{ fontSize: '7.4pt', color: '#475569', marginTop: '0.4mm', lineHeight: 1.32 }}>
                    Must be connected to office Wi-Fi before scanning. Mobile data (4G/5G), VPN &amp; hotspots are refused.
                  </div>
                </div>

                <div
                  style={{
                    background: '#F5F4F0',
                    border: '0.35mm solid #DFDCD3',
                    borderLeft: '1.3mm solid #071726',
                    borderRadius: '2.4mm',
                    padding: '2.8mm 3.4mm',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1.8mm', fontSize: '6.8pt', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#071726' }}>
                    <Clock size={12} /> Office Shift Hours (Dubai GST)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2mm', marginTop: '1mm', fontSize: '8pt' }}>
                    <div>
                      <span style={{ color: '#64748B', fontWeight: 600 }}>Mon – Fri:</span>{' '}
                      <strong style={{ color: '#071726' }}>10:00 AM – 7:00 PM</strong>
                    </div>
                    <div>
                      <span style={{ color: '#64748B', fontWeight: 600 }}>Saturday:</span>{' '}
                      <strong style={{ color: '#071726' }}>10:00 AM – 4:00 PM</strong>
                    </div>
                  </div>
                  <div style={{ fontSize: '7.2pt', color: '#475569', marginTop: '0.6mm' }}>
                    Sunday: Closed (Client Exception) · On-Time Cut-off: <strong style={{ color: '#9A7B4F' }}>10:05 AM GST</strong> (5-min grace)
                  </div>
                </div>

                <div
                  style={{
                    background: '#F5F4F0',
                    border: '0.35mm solid #DFDCD3',
                    borderLeft: '1.3mm solid #9A7B4F',
                    borderRadius: '2.4mm',
                    padding: '2.8mm 3.4mm',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1.8mm', fontSize: '6.8pt', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#8A6B3F' }}>
                    <ShieldCheck size={12} /> Instant Self-Service · No Manager Approval
                  </div>
                  <div style={{ fontSize: '7.6pt', color: '#1E293B', marginTop: '0.7mm', lineHeight: 1.38 }}>
                    <strong>1 Personal Phone = 1 Staff Member.</strong> Your phone registers automatically on first check-in with <strong>zero manager approval needed</strong> — scan here or tap <strong>Wi-Fi Check-In</strong> in the app.
                  </div>
                </div>

                <div
                  style={{
                    background: '#EEF5FC',
                    border: '0.35mm solid #C5DCF0',
                    borderRadius: '2.4mm',
                    padding: '2.2mm 3.4mm',
                    fontSize: '7.3pt',
                    color: '#0D2D52',
                    lineHeight: 1.35,
                  }}
                >
                  <strong>First Day / Temporary Password?</strong> Sign in once at <strong>{osDisplayUrl}</strong> and set your own password before your first QR or Wi-Fi check-in.
                </div>
              </div>
            </div>

            {/* HOW TO USE & SIGN IN — 4 NUMBERED STEPS */}
            <div>
              <div
                style={{
                  fontSize: '7.4pt',
                  fontWeight: 800,
                  letterSpacing: '0.13em',
                  textTransform: 'uppercase',
                  color: '#134A6E',
                  marginBottom: '2mm',
                }}
              >
                How to Scan &amp; Sign In — 4 Quick Steps
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '2.8mm' }}>
                {[
                  {
                    n: '01',
                    title: 'Connect Office Wi-Fi',
                    body: `Join "${wifiSsid}" on your personal phone. Disable VPN and avoid 4G/5G mobile data.`,
                  },
                  {
                    n: '02',
                    title: 'Scan QR or Tap Wi-Fi',
                    body: 'Point your phone Camera at the QR above, or tap 1-Tap Wi-Fi Check-In inside the SWK Mobile App.',
                  },
                  {
                    n: '03',
                    title: 'Sign In to SWK OS',
                    body: 'Enter your @swk.properties email & password (+ 6-digit 2FA if active). Signed-in phones check in instantly.',
                  },
                  {
                    n: '04',
                    title: 'Confirm Green Tick',
                    body: 'Wait for "Attendance Confirmed" with your Dubai GST time. Done — continue into SWK OS.',
                  },
                ].map((s) => (
                  <div
                    key={s.n}
                    style={{
                      background: '#FFFFFF',
                      border: '0.35mm solid #D5E3EE',
                      borderTop: '0.9mm solid #071726',
                      borderRadius: '2.4mm',
                      padding: '2.6mm 2.8mm',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '1mm',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1.6mm' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '5.5mm',
                          height: '5.5mm',
                          borderRadius: '1.3mm',
                          background: '#071726',
                          color: '#C8A870',
                          fontSize: '7.2pt',
                          fontWeight: 800,
                          fontFamily: "'JetBrains Mono Variable', 'IBM Plex Mono', monospace",
                          flexShrink: 0,
                        }}
                      >
                        {s.n}
                      </span>
                      <span style={{ fontSize: '8.3pt', fontWeight: 800, color: '#071726', lineHeight: 1.18 }}>
                        {s.title}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: '7.2pt', lineHeight: 1.38, color: '#374151' }}>{s.body}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* DO's & DON'Ts — 2 SIDE-BY-SIDE CARDS */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              <div
                style={{
                  fontSize: '7.4pt',
                  fontWeight: 800,
                  letterSpacing: '0.13em',
                  textTransform: 'uppercase',
                  color: '#071726',
                  marginBottom: '2mm',
                }}
              >
                Attendance Compliance · Do&apos;s &amp; Don&apos;ts
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3.8mm', flex: 1 }}>
                {/* DO's Card */}
                <div
                  style={{
                    borderRadius: '3mm',
                    border: '0.4mm solid #BBF7D0',
                    background: '#F4FCF7',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div
                    style={{
                      background: '#166534',
                      color: '#FFFFFF',
                      padding: '2.2mm 3.4mm',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '2mm',
                      fontSize: '8.5pt',
                      fontWeight: 800,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                    }}
                  >
                    <CheckCircle2 size={14} /> DO&apos;s — Always Follow
                  </div>
                  <ul
                    style={{
                      listStyle: 'none',
                      margin: 0,
                      padding: '2.8mm 3.4mm',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2.2mm',
                      flex: 1,
                      justifyContent: 'space-between',
                    }}
                  >
                    {DO_ITEMS.map((item) => (
                      <li key={item.bold} style={{ display: 'flex', alignItems: 'flex-start', gap: '2mm', fontSize: '7.4pt', lineHeight: 1.36, color: '#1E293B' }}>
                        <span
                          style={{
                            width: '3.6mm',
                            height: '3.6mm',
                            borderRadius: '999px',
                            background: '#166534',
                            color: '#FFFFFF',
                            fontSize: '6pt',
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            marginTop: '0.5mm',
                          }}
                        >
                          ✓
                        </span>
                        <span>
                          <strong style={{ color: '#14532D' }}>{item.bold}</strong> {item.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* DON'Ts Card */}
                <div
                  style={{
                    borderRadius: '3mm',
                    border: '0.4mm solid #FECDD3',
                    background: '#FFF6F7',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div
                    style={{
                      background: '#9F1239',
                      color: '#FFFFFF',
                      padding: '2.2mm 3.4mm',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '2mm',
                      fontSize: '8.5pt',
                      fontWeight: 800,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                    }}
                  >
                    <XCircle size={14} /> DON&apos;Ts — Strictly Prohibited
                  </div>
                  <ul
                    style={{
                      listStyle: 'none',
                      margin: 0,
                      padding: '2.8mm 3.4mm',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2.2mm',
                      flex: 1,
                      justifyContent: 'space-between',
                    }}
                  >
                    {DONT_ITEMS.map((item) => (
                      <li key={item.bold} style={{ display: 'flex', alignItems: 'flex-start', gap: '2mm', fontSize: '7.4pt', lineHeight: 1.36, color: '#1E293B' }}>
                        <span
                          style={{
                            width: '3.6mm',
                            height: '3.6mm',
                            borderRadius: '999px',
                            background: '#9F1239',
                            color: '#FFFFFF',
                            fontSize: '6pt',
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            marginTop: '0.5mm',
                          }}
                        >
                          ✕
                        </span>
                        <span>
                          <strong style={{ color: '#881337' }}>{item.bold}</strong> {item.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Bottom Bridge Strip pointing to Side 2 */}
            <div
              style={{
                background: '#071726',
                color: '#FFFFFF',
                borderRadius: '2.4mm',
                padding: '2.3mm 4mm',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '3mm',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '2mm', fontSize: '7.7pt', fontWeight: 700 }}>
                <Smartphone size={13} color="#C8A870" />
                <span>Need the SWK Mobile App Download QR or Quick OS Guide?</span>
              </div>
              <span style={{ fontSize: '7.5pt', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#C8A870' }}>
                Flip to Side 2 →
              </span>
            </div>
          </div>

          <PosterFooter osDisplayUrl={osDisplayUrl} />
        </section>
      )}

      {/* ============================================================ SIDE 2 (BACK) */}
      {showBack && (
        <section
          aria-label="Poster Side 2 — How to Use SWK OS & Mobile App Download"
          className="swk-poster-sheet swk-poster-back"
          data-poster-side="back"
          style={{
            width: '210mm',
            height: '297mm',
            background: '#FFFFFF',
            color: '#111824',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxSizing: 'border-box',
            position: 'relative',
            fontFamily: "'Switzer', 'IBM Plex Sans', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
          }}
        >
          <PosterHeader
            sectionLabel="SWK Properties OS · Staff Quick-Start"
            sideBadge="Side 2 of 2 · Back — OS Guide & Mobile App"
            title="HOW TO USE SWK OS & MOBILE APP"
            subtitle="All-in-One Brokerage Operating System · Direct Mobile App Install, Daily Workflow & Essential Modules"
          />

          <div
            style={{
              flex: 1,
              padding: '3.6mm 10.5mm 3mm 10.5mm',
              display: 'flex',
              flexDirection: 'column',
              gap: '3.6mm',
              overflow: 'hidden',
            }}
          >
            {/* HERO BAND: OFFICIAL MOBILE APP DOWNLOAD QR (ZERO GITHUB LINK!) */}
            <div
              style={{
                background: 'linear-gradient(142deg, #071726 0%, #0D2540 58%, #134A6E 100%)',
                borderRadius: '4mm',
                padding: '4.4mm 5mm',
                color: '#FFFFFF',
                display: 'grid',
                gridTemplateColumns: '1fr 52mm',
                gap: '5mm',
                alignItems: 'center',
                border: '0.4mm solid #0A192F',
              }}
            >
              {/* Left: Mobile App Info + Clean Direct Install Steps */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2.4mm' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '3mm' }}>
                  <img
                    src={BRAND.appIcon}
                    alt="SWK Properties OS Mobile App"
                    style={{ width: '13mm', height: '13mm', objectFit: 'contain', flexShrink: 0, display: 'block' }}
                  />
                  <div>
                    <div style={{ fontSize: '6.6pt', fontWeight: 800, letterSpacing: '0.13em', textTransform: 'uppercase', color: '#C8A870' }}>
                      Official Direct Install · Android &amp; iPhone
                    </div>
                    <h2 style={{ margin: '0.4mm 0 0 0', fontSize: '13.5pt', fontWeight: 800, letterSpacing: '-0.015em', color: '#FFFFFF' }}>
                      SWK Properties Mobile App
                    </h2>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.6mm', fontSize: '7.5pt', lineHeight: 1.4, color: '#E2EFFA' }}>
                  <div>
                    <strong style={{ color: '#8BE2AE' }}>Android:</strong> Scan QR → Wait briefly on the{' '}
                    <strong>SWK OS loading screen</strong> while the official installer downloads directly → Tap{' '}
                    <strong>Open</strong> → <strong>Install</strong> → Sign in with your <code>@swk.properties</code> email.
                  </div>
                  <div>
                    <strong style={{ color: '#F3DFB8' }}>iPhone / iPad:</strong> Scan QR → Open in{' '}
                    <strong>Safari</strong> → Tap <strong>Share (↑)</strong> → <strong>Add to Home Screen</strong> (or install iOS package when shown) → Sign in.
                  </div>
                  <div
                    style={{
                      padding: '1.6mm 2.4mm',
                      borderRadius: '1.8mm',
                      background: 'rgba(255,255,255,0.09)',
                      border: '0.25mm solid rgba(255,255,255,0.16)',
                      fontSize: '7.1pt',
                      color: '#C7E2F7',
                    }}
                  >
                    <strong>Clean Official Delivery:</strong> Opens straight to SWK OS with a simple loading bar — no external websites, store logins, or developer links required.
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.6mm', marginTop: '0.4mm' }}>
                  {['1-Tap Wi-Fi & QR Check-In', 'HD Voice & Video Calls', 'Home Quick Chat & Push', 'Field Duty GPS & Deals'].map((chip) => (
                    <span
                      key={chip}
                      style={{
                        fontSize: '6.5pt',
                        fontWeight: 700,
                        padding: '0.9mm 2.2mm',
                        borderRadius: '999px',
                        background: 'rgba(255,255,255,0.12)',
                        border: '0.25mm solid rgba(114,191,232,0.35)',
                        color: '#FFFFFF',
                      }}
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              </div>

              {/* Right: High-Contrast Mobile App QR Card */}
              <div
                style={{
                  background: '#FFFFFF',
                  borderRadius: '3.2mm',
                  padding: '3mm',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: '1.6mm',
                }}
              >
                {mobileAppQrDataUrl ? (
                  <img
                    src={mobileAppQrDataUrl}
                    alt="Scan to Download SWK Properties Mobile App"
                    style={{ width: '42mm', height: '42mm', display: 'block', imageRendering: 'pixelated' }}
                  />
                ) : (
                  <div style={{ width: '42mm', height: '42mm', display: 'grid', placeItems: 'center', fontSize: '7.5pt', color: '#64748B' }}>
                    Loading QR…
                  </div>
                )}
                <div style={{ fontSize: '7.4pt', fontWeight: 800, letterSpacing: '0.09em', textTransform: 'uppercase', color: '#071726' }}>
                  Scan to Download App
                </div>
                <div
                  style={{
                    fontSize: '6.6pt',
                    fontWeight: 700,
                    fontFamily: "'JetBrains Mono Variable', 'IBM Plex Mono', monospace",
                    color: '#134A6E',
                    background: '#EEF5FC',
                    padding: '0.8mm 2.2mm',
                    borderRadius: '1.2mm',
                    maxWidth: '100%',
                    wordBreak: 'break-all',
                  }}
                >
                  {mobileAppDisplayUrl}
                </div>
              </div>
            </div>

            {/* HOW TO USE THIS OS — DAILY WORKFLOW IN 4 STEPS */}
            <div>
              <div
                style={{
                  fontSize: '7.4pt',
                  fontWeight: 800,
                  letterSpacing: '0.13em',
                  textTransform: 'uppercase',
                  color: '#134A6E',
                  marginBottom: '2mm',
                }}
              >
                How to Use SWK Properties OS — Your Daily Workflow
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3mm' }}>
                {[
                  {
                    n: '01',
                    title: `Sign In & Start on Home (${osDisplayUrl})`,
                    body: 'Log in with your @swk.properties email and personal password. Home displays "Your 4 Main Buttons", Quick SWK Inside Chat with live call buttons, and universal Search.',
                  },
                  {
                    n: '02',
                    title: 'Morning Wi-Fi / QR Check-In & Field Duty',
                    body: 'Scan Side 1 QR or tap 1-Tap Office Wi-Fi Check-In inside the SWK Mobile App (no manager approval needed). Going straight to a viewing? Start Field Duty GPS in 1 tap.',
                  },
                  {
                    n: '03',
                    title: 'SWK Inside Chat, Push Alerts & HD Calls',
                    body: 'Message colleagues or groups right from Home or SWK Inside, and start instant HD Voice & Video Calls across Web, iOS & Android with real-time push notifications.',
                  },
                  {
                    n: '04',
                    title: 'Leads, Deals, Market Pulse & Guide (?)',
                    body: 'Add enquiries in Leads, move transactions across the Deals Board (Form A → Viewing → Offer → Form F → NOC → DLD / Ejari), check Dubai comps in Market Pulse, and toggle Guide (?) anytime.',
                  },
                ].map((step) => (
                  <div
                    key={step.n}
                    style={{
                      background: '#F5F4F0',
                      border: '0.35mm solid #DFDCD3',
                      borderLeft: '1.2mm solid #134A6E',
                      borderRadius: '2.6mm',
                      padding: '2.8mm 3.4mm',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '1.1mm',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '2mm' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '5.5mm',
                          height: '5.5mm',
                          borderRadius: '1.3mm',
                          background: '#071726',
                          color: '#C8A870',
                          fontSize: '7.2pt',
                          fontWeight: 800,
                          fontFamily: "'JetBrains Mono Variable', 'IBM Plex Mono', monospace",
                          flexShrink: 0,
                        }}
                      >
                        {step.n}
                      </span>
                      <span style={{ fontSize: '8.5pt', fontWeight: 800, color: '#071726' }}>{step.title}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: '7.3pt', lineHeight: 1.4, color: '#374151' }}>{step.body}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* BOTTOM SPLIT: CORE OS MODULES + OS & SECURITY BEST PRACTICES */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.04fr 0.96fr', gap: '3.8mm', flex: 1, minHeight: 0 }}>
              {/* Left: Core Modules at a Glance */}
              <div
                style={{
                  borderRadius: '3mm',
                  border: '0.35mm solid #D5E3EE',
                  background: '#FFFFFF',
                  padding: '3.2mm 3.4mm',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2.2mm',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.8mm', fontSize: '7.4pt', fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#071726' }}>
                  <Compass size={13} color="#134A6E" /> Core OS Modules at a Glance
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2.2mm', flex: 1 }}>
                  {OS_MODULES.map((m) => {
                    const Icon = m.icon
                    return (
                      <div
                        key={m.title}
                        style={{
                          background: '#F7F9FC',
                          border: '0.3mm solid #DCE6F0',
                          borderRadius: '2.2mm',
                          padding: '2.2mm 2.5mm',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'center',
                          gap: '0.7mm',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1.5mm', fontSize: '7.8pt', fontWeight: 800, color: '#071726' }}>
                          <Icon size={12} color="#134A6E" />
                          <span>{m.title}</span>
                        </div>
                        <div style={{ fontSize: '6.9pt', color: '#475569', lineHeight: 1.3 }}>{m.desc}</div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Right: OS Best Practices & Support */}
              <div
                style={{
                  borderRadius: '3mm',
                  border: '0.35mm solid #DFDCD3',
                  background: '#FAF9F6',
                  padding: '3.2mm 3.6mm',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2.2mm',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.8mm', fontSize: '7.4pt', fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#071726' }}>
                  <ShieldAlert size={13} color="#9A7B4F" /> OS &amp; Mobile Best Practices
                </div>

                <ul style={{ listStyle: 'none', margin: 0, padding: '0.5mm 0', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between', gap: '1.8mm' }}>
                  {[
                    { ok: true, bold: 'Allow Camera, Microphone & Notifications', text: 'in the SWK Mobile App so QR check-in, HD voice/video calls, and Inside alerts work instantly.' },
                    { ok: true, bold: 'Keep all client KYC & deal files in SWK OS', text: 'rather than personal WhatsApp chats for RERA audit readiness.' },
                    { ok: true, bold: 'Switch Guide ON (?) in the top bar', text: 'whenever you want quick explanations and 3-step tips on any page.' },
                    { ok: false, bold: 'Never export or share restricted client data', text: 'or CRM records outside authorized company workflows.' },
                  ].map((rule) => (
                    <li key={rule.bold} style={{ display: 'flex', alignItems: 'flex-start', gap: '2mm', fontSize: '7.3pt', lineHeight: 1.36, color: '#1E293B' }}>
                      <span
                        style={{
                          width: '3.6mm',
                          height: '3.6mm',
                          borderRadius: '999px',
                          background: rule.ok ? '#166534' : '#9F1239',
                          color: '#FFFFFF',
                          fontSize: '6pt',
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: '0.4mm',
                        }}
                      >
                        {rule.ok ? '✓' : '✕'}
                      </span>
                      <span>
                        <strong style={{ color: rule.ok ? '#14532D' : '#881337' }}>{rule.bold}</strong> {rule.text}
                      </span>
                    </li>
                  ))}
                </ul>

                <div
                  style={{
                    background: '#071726',
                    color: '#FFFFFF',
                    borderRadius: '2.2mm',
                    padding: '2.2mm 3mm',
                    fontSize: '7.1pt',
                    lineHeight: 1.38,
                  }}
                >
                  <div style={{ fontWeight: 800, color: '#C8A870', textTransform: 'uppercase', letterSpacing: '0.09em', fontSize: '6.5pt' }}>
                    Need Help, Wi-Fi Access or Password Reset?
                  </div>
                  <div style={{ marginTop: '0.5mm', color: '#E2EFFA' }}>
                    Contact <strong>Office Admin</strong> or <strong>Operations Management</strong> at Al Saqr HQ Reception ·{' '}
                    <strong>{SWK_COMPANY_PHONE}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Bridge Strip pointing back to Side 1 */}
            <div
              style={{
                background: '#EEF5FC',
                border: '0.35mm solid #C5DCF0',
                color: '#071726',
                borderRadius: '2.4mm',
                padding: '2.1mm 4mm',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '3mm',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '2mm', fontSize: '7.6pt', fontWeight: 700 }}>
                <QrCode size={13} color="#134A6E" />
                <span>Arriving at Al Saqr HQ? Flip to Side 1 to scan the Fixed Reception Attendance QR.</span>
              </div>
              <span style={{ fontSize: '7.3pt', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#134A6E' }}>
                ← Side 1 · Check-In
              </span>
            </div>
          </div>

          <PosterFooter osDisplayUrl={osDisplayUrl} />
        </section>
      )}
    </div>
  )
}
