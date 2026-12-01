import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import CorbelDashboard, { type CorbelPalette } from '@/components/ui/corbel-sales-dashboard'
import { useMeta } from '../../lib/meta'

/** Opens light (Corbel's default look), then follows the page's dark theme only when it changes. */
function usePageDark() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const html = document.documentElement
    const isDark = () => html.classList.contains('dark') || html.dataset.theme === 'dark'
    let last = isDark()
    const mo = new MutationObserver(() => { const now = isDark(); if (now !== last) { last = now; setDark(now) } })
    mo.observe(html, { attributes: true, attributeFilter: ['class', 'data-theme'] })
    return () => mo.disconnect()
  }, [])
  return dark
}

const PALETTES: CorbelPalette[] = ['mono', 'pastel', 'ocean', 'sage']

/** The Corbel reference component that the SWK OS look is built from, shown full screen. */
export default function CorbelPreviewPage() {
  const { me, meta } = useMeta()
  const dark = usePageDark()
  const [palette, setPalette] = useState<CorbelPalette>('mono')
  return (
    <div className="relative -mx-[clamp(16px,2vw,28px)] -mt-[18px] min-h-screen w-auto">
      <div className="absolute right-4 top-3 z-50 flex items-center gap-2">
        <select className="select h-9 w-[120px]" value={palette} onChange={e => setPalette(PALETTES.find(p => p === e.target.value) ?? 'mono')} aria-label="Palette">{PALETTES.map(p => <option key={p}>{p}</option>)}</select>
        <Link to="/home" className="btn outline sm no-underline"><ArrowLeft size={14} /> Back to SWK OS</Link>
      </div>
      <CorbelDashboard storeName={meta?.settings?.company_name ?? 'SWK Properties'} ownerName={me?.name ?? 'Owner'} palette={palette} theme={dark ? 'dark' : 'light'} />
    </div>
  )
}
