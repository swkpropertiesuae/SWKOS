/**
 * Interactive 3D Architectural Studio — powers @google/model-viewer with Dubai lighting presets,
 * auto-rotate, exposure/shadow controls, AR mode, fullscreen inspection, and snapshot capture.
 */
import { useEffect, useRef, useState } from 'react'
import { Camera, Maximize2, RotateCw, ShieldCheck, Sun, Loader2 } from 'lucide-react'
import { BRAND } from '../../lib/brand'
import type { EcoAsset } from './CinemaTrailerStudio'

const ENVIRONMENTS = {
  golden: { label: 'Dubai Golden Hour', bg: 'radial-gradient(circle at 50% 25%, #0a7cbc 0%, #0a7cbc 55%, #0a74b0 100%)', exposure: 1.25, shadow: 1.2 },
  night: { label: 'Midnight Navy', bg: 'radial-gradient(circle at 50% 20%, #0a7cbc 0%, #0a7cbc 55%, #0a74b0 100%)', exposure: 0.95, shadow: 1.45 },
  studio: { label: 'Architectural Studio', bg: 'radial-gradient(circle at 50% 30%, #0a7cbc 0%, #0a7cbc 65%, #0a74b0 100%)', exposure: 1.12, shadow: 1.0 },
  daylight: { label: 'Crisp Daylight', bg: 'radial-gradient(circle at 50% 20%, #eef3f7 0%, #cfe3f1 60%, #80cbf4 100%)', exposure: 1.15, shadow: 0.8 },
} as const

export function Model3DStudio({ models, title }: { models: EcoAsset[]; title: string }) {
  const [ready, setReady] = useState(false)
  const [activeId, setActiveId] = useState<number | null>(models[0]?.id ?? null)
  const [env, setEnv] = useState<keyof typeof ENVIRONMENTS>('night')
  const [rotate, setRotate] = useState(true)
  const [exposure, setExposure] = useState(1.12)
  const [brandedFrame, setBrandedFrame] = useState(true)
  const wrapRef = useRef<HTMLDivElement>(null)
  const mvRef = useRef<any>(null)

  useEffect(() => {
    import('@google/model-viewer').then(() => setReady(true)).catch(() => {})
  }, [])

  useEffect(() => {
    if (!models.some(m => m.id === activeId)) setActiveId(models[0]?.id ?? null)
  }, [models, activeId])

  const active = models.find(m => m.id === activeId) || models[0]
  if (!active?.url) return null

  const preset = ENVIRONMENTS[env]
  const MV = 'model-viewer' as any

  const snapshot = async () => {
    try {
      const blob: Blob = await mvRef.current?.toBlob?.({ idealAspect: true })
      if (!blob) return
      if (!brandedFrame) {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `${title.replace(/[^\w\-]+/g, '_')}-3d-view.png`
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 4000)
        return
      }
      // Composite corporate SWK Properties Midnight Navy brand header & footer onto the 3D PNG snapshot
      const bmp = await createImageBitmap(blob)
      const c = document.createElement('canvas')
      c.width = bmp.width
      c.height = bmp.height
      const ctx = c.getContext('2d')!
      const bgGrad = ctx.createLinearGradient(0, 0, c.width, c.height)
      bgGrad.addColorStop(0, '#0a74b0')
      bgGrad.addColorStop(1, '#0a7cbc')
      ctx.fillStyle = bgGrad
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(bmp, 0, 0)

      const pad = Math.round(Math.min(c.width, c.height) * 0.035)
      const barH = Math.round(Math.min(c.width, c.height) * 0.095)
      ctx.fillStyle = 'rgba(18, 37, 53, 0.88)'
      ctx.fillRect(0, 0, c.width, barH)
      ctx.fillStyle = '#35aded'
      ctx.fillRect(0, barH - 2, c.width, 2)
      ctx.fillStyle = '#FFFFFF'
      ctx.font = `700 ${Math.round(barH * 0.34)}px system-ui, sans-serif`
      ctx.textBaseline = 'middle'
      ctx.fillText('SWK PROPERTIES  ·  3D ARCHITECTURAL SHOWCASE', pad, barH * 0.5)
      ctx.fillStyle = '#b2ddfa'
      ctx.textAlign = 'right'
      ctx.font = `600 ${Math.round(barH * 0.25)}px system-ui, sans-serif`
      ctx.fillText('RERA ORN 51517 · DUBAI', c.width - pad, barH * 0.5)

      const footH = Math.round(barH * 0.72)
      ctx.fillStyle = 'rgba(18, 37, 53, 0.90)'
      ctx.fillRect(0, c.height - footH, c.width, footH)
      ctx.fillStyle = '#FFFFFF'
      ctx.textAlign = 'left'
      ctx.font = `700 ${Math.round(footH * 0.36)}px system-ui, sans-serif`
      ctx.fillText(title, pad, c.height - footH / 2)
      ctx.fillStyle = '#b2ddfa'
      ctx.textAlign = 'right'
      ctx.font = `600 ${Math.round(footH * 0.28)}px system-ui, sans-serif`
      ctx.fillText('SWK Properties LLC · DET #1511391 · swkpropertiesuae.com', c.width - pad, c.height - footH / 2)

      c.toBlob(out => {
        if (!out) return
        const a = document.createElement('a')
        a.href = URL.createObjectURL(out)
        a.download = `${title.replace(/[^\w\-]+/g, '_')}-SWK-3D-Branded.png`
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      }, 'image/png')
    } catch { /* ignore */ }
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#35aded]/25 bg-[#0a74b0] px-3 py-2 text-xs text-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          {models.length > 1 && (
            <select value={active.id} onChange={e => setActiveId(Number(e.target.value))} className="rounded border border-white/15 bg-black/40 px-2 py-1 text-white">
              {models.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
          )}
          <div className="inline-flex items-center gap-1">
            <Sun size={13} className="text-[#8cd0f5]" />
            {(Object.keys(ENVIRONMENTS) as (keyof typeof ENVIRONMENTS)[]).map(k => (
              <button
                key={k}
                onClick={() => { setEnv(k); setExposure(ENVIRONMENTS[k].exposure) }}
                className={`rounded px-2 py-1 ${env === k ? 'bg-[#108cce] text-white font-semibold' : 'bg-black/30 text-slate-300 hover:text-white'}`}
              >
                {ENVIRONMENTS[k].label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">Light</span>
            <input type="range" min="0.5" max="2" step="0.05" value={exposure} onChange={e => setExposure(Number(e.target.value))} className="w-20 accent-[#35aded]" />
          </label>
          <button onClick={() => setBrandedFrame(f => !f)} className={`rounded border px-2 py-1 ${brandedFrame ? 'border-[#35aded]/60 bg-[#0a7cbc]/50 text-[#e7f5fe]' : 'border-white/15 text-slate-400'}`}>
            <ShieldCheck size={12} className="mr-1 inline" />SWK Frame
          </button>
          <button onClick={() => setRotate(r => !r)} className={`rounded border px-2 py-1 ${rotate ? 'border-[#35aded]/60 bg-[#0a7cbc]/50 text-[#e7f5fe]' : 'border-white/15 text-slate-400'}`}>
            <RotateCw size={12} className="mr-1 inline" />Orbit
          </button>
          <button onClick={() => void snapshot()} className="rounded border border-white/15 px-2 py-1 text-slate-200 hover:bg-white/10">
            <Camera size={12} className="mr-1 inline" />Branded PNG
          </button>
          <button onClick={() => void wrapRef.current?.requestFullscreen?.().catch(() => {})} className="rounded border border-white/15 p-1 text-slate-300 hover:text-white" title="Fullscreen 3D">
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* 3D Canvas with Pixel-Perfect Corporate SWK Logo Safe Zone */}
      <div ref={wrapRef} className="relative overflow-hidden rounded-2xl ring-1 ring-[#35aded]/30 shadow-2xl" style={{ background: preset.bg }}>
        {brandedFrame && (
          <div className="pointer-events-none absolute inset-x-3.5 top-3.5 z-10 flex items-center justify-between gap-3 rounded-xl border border-[#35aded]/35 bg-[#0a74b0]/82 px-3.5 py-2 backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              <img src={BRAND.appIcon} alt="SWK Properties" className="h-8 w-8 rounded-lg object-cover ring-1 ring-white/25" />
              <div className="leading-tight">
                <div className="text-[12px] font-bold tracking-[0.08em] text-white">SWK PROPERTIES</div>
                <div className="text-[9.5px] font-semibold tracking-[0.12em] text-[#e7f5fe]">3D ARCHITECTURAL SHOWCASE</div>
              </div>
            </div>
            <div className="rounded-full border border-[#35aded]/40 bg-[#0a7cbc]/60 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[#e9f6fe]">
              RERA ORN 51517
            </div>
          </div>
        )}

        {!ready ? (
          <div className="grid h-[480px] place-items-center text-[#e7f5fe]"><Loader2 className="animate-spin" /></div>
        ) : (
          <MV
            ref={mvRef}
            src={active.url}
            alt={active.title}
            camera-controls
            auto-rotate={rotate ? '' : undefined}
            ar
            ar-modes="webxr scene-viewer quick-look"
            shadow-intensity={String(preset.shadow)}
            exposure={String(exposure)}
            camera-orbit="35deg 68deg 105%"
            style={{ width: '100%', height: 480, background: 'transparent' }}
          />
        )}

        <div className="pointer-events-none absolute inset-x-3.5 bottom-3 flex flex-wrap items-center justify-between gap-2">
          <div className="rounded-full bg-[#0a74b0]/78 px-3 py-1 text-[11px] font-medium text-[#e7f5fe] backdrop-blur">
            Drag to orbit · Scroll to zoom · {active.provider === 'meshy-ai' ? 'AI Photoreal 3D' : active.provider === 'swk-3d-engine' ? 'SWK Architectural PBR 3D (Free)' : 'Custom 3D Model'}
          </div>
          {brandedFrame && (
            <div className="rounded-full bg-[#0a74b0]/78 px-3 py-1 text-[10.5px] font-semibold text-white/90 backdrop-blur">
              {title} · swkpropertiesuae.com
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
