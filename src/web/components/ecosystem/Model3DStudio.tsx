/**
 * Interactive 3D Architectural Studio — powers @google/model-viewer with Dubai lighting presets,
 * auto-rotate, exposure/shadow controls, AR mode, fullscreen inspection, and snapshot capture.
 */
import { useEffect, useRef, useState } from 'react'
import { Camera, Maximize2, RotateCw, Sun, Loader2 } from 'lucide-react'
import type { EcoAsset } from './CinemaTrailerStudio'

const ENVIRONMENTS = {
  golden: { label: 'Dubai Golden Hour', bg: 'radial-gradient(circle at 50% 25%, #3a2d1d 0%, #111827 55%, #05070d 100%)', exposure: 1.25, shadow: 1.2 },
  night: { label: 'Night Skyline', bg: 'radial-gradient(circle at 50% 20%, #182848 0%, #0a1020 55%, #03050a 100%)', exposure: 0.9, shadow: 1.5 },
  studio: { label: 'Architectural Studio', bg: 'radial-gradient(circle at 50% 30%, #2a3342 0%, #121722 65%, #080b12 100%)', exposure: 1.1, shadow: 1.0 },
  daylight: { label: 'Crisp Daylight', bg: 'radial-gradient(circle at 50% 20%, #e7eef7 0%, #cbd5e1 60%, #94a3b8 100%)', exposure: 1.15, shadow: 0.8 },
} as const

export function Model3DStudio({ models, title }: { models: EcoAsset[]; title: string }) {
  const [ready, setReady] = useState(false)
  const [activeId, setActiveId] = useState<number | null>(models[0]?.id ?? null)
  const [env, setEnv] = useState<keyof typeof ENVIRONMENTS>('golden')
  const [rotate, setRotate] = useState(true)
  const [exposure, setExposure] = useState(1.18)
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
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${title.replace(/[^\w\-]+/g, '_')}-3d-view.png`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    } catch { /* ignore */ }
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/20 bg-[#0A1324] px-3 py-2 text-xs text-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          {models.length > 1 && (
            <select value={active.id} onChange={e => setActiveId(Number(e.target.value))} className="rounded border border-white/15 bg-black/40 px-2 py-1 text-white">
              {models.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
          )}
          <div className="inline-flex items-center gap-1">
            <Sun size={13} className="text-amber-300" />
            {(Object.keys(ENVIRONMENTS) as (keyof typeof ENVIRONMENTS)[]).map(k => (
              <button
                key={k}
                onClick={() => { setEnv(k); setExposure(ENVIRONMENTS[k].exposure) }}
                className={`rounded px-2 py-1 ${env === k ? 'bg-amber-400/90 text-black font-semibold' : 'bg-black/30 text-slate-300 hover:text-white'}`}
              >
                {ENVIRONMENTS[k].label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5">
            <span className="text-slate-400">Light</span>
            <input type="range" min="0.5" max="2" step="0.05" value={exposure} onChange={e => setExposure(Number(e.target.value))} className="w-20 accent-amber-400" />
          </label>
          <button onClick={() => setRotate(r => !r)} className={`rounded border px-2 py-1 ${rotate ? 'border-amber-400/60 bg-amber-400/15 text-amber-200' : 'border-white/15 text-slate-400'}`}>
            <RotateCw size={12} className="mr-1 inline" />Orbit
          </button>
          <button onClick={() => void snapshot()} className="rounded border border-white/15 px-2 py-1 text-slate-200 hover:bg-white/10">
            <Camera size={12} className="mr-1 inline" />Snapshot
          </button>
          <button onClick={() => void wrapRef.current?.requestFullscreen?.().catch(() => {})} className="rounded border border-white/15 p-1 text-slate-300 hover:text-white" title="Fullscreen 3D">
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* 3D Canvas */}
      <div ref={wrapRef} className="relative overflow-hidden rounded-2xl ring-1 ring-amber-200/20 shadow-2xl" style={{ background: preset.bg }}>
        {!ready ? (
          <div className="grid h-[480px] place-items-center text-amber-200"><Loader2 className="animate-spin" /></div>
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
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/55 px-3 py-1 text-[11px] text-amber-200/90 backdrop-blur">
          Drag to orbit · Scroll to zoom · {active.provider === 'meshy-ai' ? 'AI Photoreal 3D' : active.provider === 'swk-3d-engine' ? 'SWK Architectural PBR 3D' : 'Custom 3D Model'}
        </div>
      </div>
    </div>
  )
}
