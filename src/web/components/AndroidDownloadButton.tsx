import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Download } from 'lucide-react'
import { resolveApiUrl } from '../lib/api'
import { saveBlobNow } from '../lib/previewGate'
import { useToast } from '../lib/toast'
import { BRAND } from '@/lib/brand'

/** Downloads the Android app from SWK OS itself, behind a full black screen while the file is prepared. */
export default function AndroidDownloadButton({ className = '' }: { className?: string }) {
  const toast = useToast()
  const [pct, setPct] = useState<number | null>(null)

  const download = async () => {
    setPct(0)
    try {
      const res = await fetch(resolveApiUrl('/api/public/app/android.apk'))
      if (!res.ok || !res.body) {
        const msg = await res.json().then((j: any) => j?.error || j?.message).catch(() => null)
        throw new Error(msg || 'The Android app is not ready yet. Try again shortly.')
      }
      const total = Number(res.headers.get('content-length')) || 0
      const reader = res.body.getReader()
      const parts: BlobPart[] = []
      let got = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        parts.push(value)
        got += value.length
        if (total) setPct(Math.round((got / total) * 100))
      }
      saveBlobNow(new Blob(parts, { type: 'application/vnd.android.package-archive' }), 'SWK-OS.apk')
      toast.ok('Downloaded. Open SWK-OS.apk to install.')
    } catch (e: any) {
      toast.error(e?.message || 'Download failed')
    } finally {
      setPct(null)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void download()}
        disabled={pct !== null}
        className={`inline-flex items-center gap-2 rounded-full bg-[#1e6b43] px-4 py-2 text-xs font-bold text-white border-0 cursor-pointer hover:bg-[#15803d] disabled:opacity-70 ${className}`}
      >
        <Download size={13} /> Download Android app
      </button>
      {pct !== null &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-5 bg-black text-white"
          >
            <img src={BRAND.appIcon} alt="" className="size-24 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.7)] animate-pulse" />
            <div className="text-[15px] font-semibold tracking-tight">Preparing SWK OS for Android…</div>
            <div className="h-1.5 w-56 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-white transition-[width] duration-200" style={{ width: `${Math.max(pct, 4)}%` }} />
            </div>
            <div className="text-xs text-white/55">{pct ? `${pct}%` : 'Getting the latest version'}</div>
          </div>,
          document.body,
        )}
    </>
  )
}
