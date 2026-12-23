/**
 * Hollywood Cinema Trailer Studio — plays Veo live-action clips (and seamlessly previews renders/photos with
 * Ken Burns cinema motion for scenes not yet rendered), layered with non-generic luxury display typography,
 * 2.39:1 anamorphic letterbox, color-grade LUTs, film grain, narration audio, and a built-in Web Audio cinematic score
 * (or uploaded soundtrack), plus one-click composited video export (.webm).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Film, Maximize2, Music, Pause, Play, Sparkles, Volume2, VolumeX } from 'lucide-react'

export type EcoAsset = {
  id: number; kind: string; title: string; scene_no: number | null; status: string; prompt: string; mime: string | null
  provider: string | null; error: string | null; external_url: string | null; url: string | null; shared: boolean
  share_token: string | null; progress: number | null; voice: string | null; aspect_ratio?: string | null; caption?: string | null
}
export type EcoScene = { n: number; title: string; caption: string; voiceover: string; seconds: number; visual_prompt: string }
export type EcoScript = {
  logline?: string; tone?: string; style?: string; music_direction?: string; narration?: string; brochure_highlights?: string[]
  typography?: { style_name?: string; headline_font?: string; body_font?: string; treatment?: string; animation?: string }
  scenes?: EcoScene[]; render_prompts?: string[]; plan_prompt?: string; model_prompt?: string
}

export const LUXURY_FONTS: Record<string, () => Promise<unknown>> = {
  'Cinzel': () => import('@fontsource/cinzel/600.css'),
  'Bodoni Moda': () => import('@fontsource/bodoni-moda/500.css'),
  'Playfair Display': () => import('@fontsource/playfair-display/600.css'),
  'Italiana': () => import('@fontsource/italiana/400.css'),
  'Marcellus': () => import('@fontsource/marcellus/400.css'),
  'Syncopate': () => import('@fontsource/syncopate/700.css'),
  'Unbounded': () => import('@fontsource/unbounded/600.css'),
  'Fraunces': () => import('@fontsource/fraunces/600.css'),
  'Cormorant Garamond': () => import('@fontsource/cormorant-garamond/600.css'),
  'Bebas Neue': () => import('@fontsource/bebas-neue/400.css'),
}

const LUTS: Record<string, { label: string; filter: string }> = {
  golden: { label: 'Dubai Golden Hour', filter: 'contrast(1.12) saturate(1.22) sepia(0.16) brightness(1.02)' },
  teal: { label: 'Hollywood Teal & Orange', filter: 'contrast(1.18) saturate(1.18) hue-rotate(-6deg)' },
  noir: { label: 'Architectural Noir', filter: 'grayscale(0.72) contrast(1.32) brightness(0.92)' },
  champagne: { label: 'Champagne Luxury', filter: 'contrast(1.08) sepia(0.24) saturate(1.1) brightness(1.04)' },
  natural: { label: 'Natural Cinema', filter: 'contrast(1.06) saturate(1.05)' },
}

const ANIMS: Record<string, { label: string; cls: string }> = {
  expand: { label: 'Tracking Expand', cls: 'eco-anim-expand' },
  fade: { label: 'Cinematic Fade', cls: 'eco-anim-fade' },
  shimmer: { label: 'Gold Shimmer', cls: 'eco-anim-shimmer' },
  noir: { label: 'Noir Reveal', cls: 'eco-anim-noir' },
}

export function useLuxuryFont(name?: string) {
  useEffect(() => {
    if (name && LUXURY_FONTS[name]) void LUXURY_FONTS[name]().catch(() => {})
  }, [name])
}

/** Synthesizes a subtle, deep Hollywood sub-bass drone + orchestral fifth swell via Web Audio API. */
function startCinemaScore(volume: number) {
  const AC = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext | undefined
  if (!AC) return null
  const ctx = new AC()
  const master = ctx.createGain()
  master.gain.setValueAtTime(0.001, ctx.currentTime)
  master.gain.exponentialRampToValueAtTime(Math.max(0.02, volume * 0.22), ctx.currentTime + 2.2)
  master.connect(ctx.destination)

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(260, ctx.currentTime)
  filter.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 12)
  filter.connect(master)

  const freqs = [55, 82.41, 110, 164.81] // A1, E2, A2, E3 cinematic fifth stack
  const oscs = freqs.map((f, i) => {
    const o = ctx.createOscillator()
    o.type = i === 0 ? 'sine' : 'sawtooth'
    o.frequency.setValueAtTime(f, ctx.currentTime)
    o.detune.setValueAtTime((i - 1.5) * 4, ctx.currentTime)
    const g = ctx.createGain()
    g.gain.value = i === 0 ? 0.55 : 0.14
    o.connect(g)
    g.connect(filter)
    o.start()
    return o
  })

  return {
    stop() {
      try {
        master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6)
        setTimeout(() => { oscs.forEach(o => { try { o.stop() } catch {} }); void ctx.close().catch(() => {}) }, 650)
      } catch { /* ignore */ }
    },
  }
}

export function CinemaTrailerStudio({
  title,
  kind,
  script,
  clips,
  narration,
  soundtrack,
  fallbackImages,
  onFontChange,
}: {
  title: string
  kind: string
  script: EcoScript
  clips: EcoAsset[]
  narration?: EcoAsset
  soundtrack?: EcoAsset
  fallbackImages: string[]
  onFontChange?: (font: string, animation: string) => void
}) {
  const [font, setFont] = useState(script.typography?.headline_font || 'Cinzel')
  const [anim, setAnim] = useState(script.typography?.animation || 'expand')
  const [lut, setLut] = useState<keyof typeof LUTS>('golden')
  const [aspect, setAspect] = useState<'2.39' | '16:9' | '9:16'>('2.39')
  const [grain, setGrain] = useState(true)
  const [scoreOn, setScoreOn] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [idx, setIdx] = useState(-1) // -1 = title card, 0..N-1 = scenes, N = end card
  const [exporting, setExporting] = useState(false)

  useLuxuryFont(font)
  useLuxuryFont(script.typography?.body_font)

  useEffect(() => {
    if (script.typography?.headline_font && LUXURY_FONTS[script.typography.headline_font]) setFont(script.typography.headline_font)
    if (script.typography?.animation && ANIMS[script.typography.animation]) setAnim(script.typography.animation)
  }, [script.typography?.headline_font, script.typography?.animation])

  const stageRef = useRef<HTMLDivElement>(null)
  const vidRef = useRef<HTMLVideoElement>(null)
  const narRef = useRef<HTMLAudioElement>(null)
  const bgmRef = useRef<HTMLAudioElement>(null)
  const synthRef = useRef<{ stop: () => void } | null>(null)
  const timerRef = useRef<number | null>(null)

  const timeline = useMemo(() => {
    const scenes = script.scenes?.length
      ? script.scenes
      : clips.map((c, i) => ({ n: c.scene_no || i + 1, title: c.title, caption: c.caption || c.title, voiceover: '', seconds: 6, visual_prompt: c.prompt }))
    return scenes.map((s, i) => {
      const clip = clips.find(c => c.scene_no === s.n) || clips[i]
      const photo = fallbackImages[i % Math.max(1, fallbackImages.length)] || null
      return { scene: s, clip, photo }
    })
  }, [script.scenes, clips, fallbackImages])

  const stop = () => {
    setPlaying(false)
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null }
    vidRef.current?.pause()
    narRef.current?.pause()
    bgmRef.current?.pause()
    synthRef.current?.stop()
    synthRef.current = null
  }

  useEffect(() => () => stop(), [])

  const start = () => {
    if (!timeline.length && !fallbackImages.length) return
    stop()
    setPlaying(true)
    setIdx(-1)
    if (narRef.current) { narRef.current.currentTime = 0; void narRef.current.play().catch(() => {}) }
    if (scoreOn) {
      if (soundtrack?.url && bgmRef.current) {
        bgmRef.current.currentTime = 0
        bgmRef.current.volume = 0.35
        void bgmRef.current.play().catch(() => {})
      } else {
        synthRef.current = startCinemaScore(0.75)
      }
    }
    timerRef.current = window.setTimeout(() => setIdx(0), 2600)
  }

  useEffect(() => {
    if (!playing) return
    if (idx < 0) return
    if (idx >= timeline.length) {
      timerRef.current = window.setTimeout(() => stop(), 3200)
      return
    }
    const item = timeline[idx]!
    if (item.clip?.url && vidRef.current) {
      vidRef.current.currentTime = 0
      void vidRef.current.play().catch(() => {})
    } else {
      const ms = Math.max(3500, Math.min(9000, Number(item.scene.seconds || 6) * 1000))
      timerRef.current = window.setTimeout(() => setIdx(x => x + 1), ms)
    }
    return () => { if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null } }
  }, [idx, playing, timeline])

  /** Records a composited .webm master trailer right in the browser (works with Veo clips OR Ken Burns photos + typography). */
  const exportMaster = async () => {
    if (!timeline.length || exporting) return
    setExporting(true)
    try {
      const w = aspect === '9:16' ? 720 : 1280
      const h = aspect === '9:16' ? 1280 : 720
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d')!
      const stream = canvas.captureStream(30)
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm'
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 })
      const chunks: BlobPart[] = []
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      rec.start()

      const drawFrame = (img: HTMLImageElement | HTMLVideoElement | null, progress: number, heading: string, sub: string) => {
        ctx.fillStyle = '#0a74b0'
        ctx.fillRect(0, 0, w, h)
        if (img) {
          const iw = img instanceof HTMLVideoElement ? (img.videoWidth || w) : (img.naturalWidth || w)
          const ih = img instanceof HTMLVideoElement ? (img.videoHeight || h) : (img.naturalHeight || h)
          const zoom = 1 + progress * 0.08
          const scale = Math.max(w / iw, h / ih) * zoom
          const dw = iw * scale, dh = ih * scale
          ctx.save()
          ctx.filter = LUTS[lut]!.filter
          ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
          ctx.restore()
        }
        // Subtle vignette
        const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, w * 0.72)
        grad.addColorStop(0, 'rgba(0,0,0,0)')
        grad.addColorStop(1, 'rgba(0,0,0,0.62)')
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, w, h)

        // Letterbox bars for 2.39:1
        const barH = aspect === '2.39' ? Math.round(h * 0.11) : 0
        if (barH) {
          ctx.fillStyle = '#000'
          ctx.fillRect(0, 0, w, barH)
          ctx.fillRect(0, h - barH, w, barH)
        }

        // Typography
        const alpha = progress < 0.15 ? progress / 0.15 : progress > 0.85 ? (1 - progress) / 0.15 : 1
        ctx.save()
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha))
        ctx.fillStyle = '#f5e4bd'
        ctx.textAlign = 'center'
        ctx.shadowColor = 'rgba(0,0,0,0.85)'
        ctx.shadowBlur = 16
        ctx.font = `600 ${Math.round(w * 0.036)}px "${font}", serif`
        ctx.fillText(heading.toUpperCase(), w / 2, img ? h - barH - 42 : h / 2)
        if (sub) {
          ctx.fillStyle = 'rgba(255,255,255,0.82)'
          ctx.font = `400 ${Math.round(w * 0.016)}px "${script.typography?.body_font || font}", serif`
          ctx.fillText(sub.toUpperCase(), w / 2, img ? h - barH - 16 : h / 2 + 38)
        }
        ctx.restore()
      }

      const animateBeat = (ms: number, draw: (p: number) => void) =>
        new Promise<void>(resolve => {
          const t0 = performance.now()
          const tick = () => {
            const p = Math.min(1, (performance.now() - t0) / ms)
            draw(p)
            if (p < 1) requestAnimationFrame(tick)
            else resolve()
          }
          requestAnimationFrame(tick)
        })

      // Opening title card
      await animateBeat(2200, p => drawFrame(null, p, title, script.logline || `${kind} · SWK PROPERTIES DUBAI`))

      // Each scene
      for (const item of timeline) {
        if (item.clip?.url) {
          const v = document.createElement('video')
          v.src = item.clip.url; v.muted = true; v.playsInline = true; v.crossOrigin = 'anonymous'
          await new Promise<void>(r => { v.onloadeddata = () => r(); v.onerror = () => r() })
          await v.play().catch(() => {})
          await animateBeat(Math.min(5500, (v.duration || 5) * 1000), p => drawFrame(v, p, item.scene.caption || item.scene.title, ''))
          v.pause()
        } else if (item.photo) {
          const im = new Image(); im.crossOrigin = 'anonymous'; im.src = item.photo
          await new Promise<void>(r => { im.onload = () => r(); im.onerror = () => r() })
          await animateBeat(3600, p => drawFrame(im, p, item.scene.caption || item.scene.title, ''))
        }
      }

      // Closing card
      await animateBeat(2200, p => drawFrame(null, p, title, 'SWK PROPERTIES · DUBAI'))
      rec.stop()
      const blob = await new Promise<Blob>(res => { rec.onstop = () => res(new Blob(chunks, { type: 'video/webm' })) })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${title.replace(/[^\w\-]+/g, '_')}-trailer.webm`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    } finally {
      setExporting(false)
    }
  }

  const current = idx >= 0 && idx < timeline.length ? timeline[idx] : null
  const hasRealClips = clips.length > 0

  return (
    <div className="space-y-3">
      {/* Control strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/20 bg-[#0a74b0] px-3 py-2 text-xs text-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5">
            <span className="text-amber-300/80">Font</span>
            <select
              value={font}
              onChange={e => { setFont(e.target.value); onFontChange?.(e.target.value, anim) }}
              className="rounded border border-white/15 bg-black/40 px-2 py-1 text-white"
            >
              {Object.keys(LUXURY_FONTS).map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-amber-300/80">Motion</span>
            <select
              value={anim}
              onChange={e => { setAnim(e.target.value); onFontChange?.(font, e.target.value) }}
              className="rounded border border-white/15 bg-black/40 px-2 py-1 text-white"
            >
              {Object.entries(ANIMS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-amber-300/80">Grade</span>
            <select value={lut} onChange={e => setLut(e.target.value as any)} className="rounded border border-white/15 bg-black/40 px-2 py-1 text-white">
              {Object.entries(LUTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <div className="inline-flex overflow-hidden rounded border border-white/15">
            {(['2.39', '16:9', '9:16'] as const).map(ar => (
              <button key={ar} onClick={() => setAspect(ar)} className={`px-2 py-1 ${aspect === ar ? 'bg-amber-400/90 text-black font-semibold' : 'bg-black/30 text-slate-300'}`}>
                {ar === '2.39' ? '2.39:1' : ar}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setGrain(g => !g)} className={`rounded border px-2 py-1 ${grain ? 'border-amber-400/60 bg-amber-400/15 text-amber-200' : 'border-white/15 text-slate-400'}`}>
            <Sparkles size={12} className="mr-1 inline" />Grain
          </button>
          <button onClick={() => setScoreOn(s => !s)} className={`rounded border px-2 py-1 ${scoreOn ? 'border-amber-400/60 bg-amber-400/15 text-amber-200' : 'border-white/15 text-slate-400'}`}>
            {scoreOn ? <Volume2 size={12} className="mr-1 inline" /> : <VolumeX size={12} className="mr-1 inline" />}Score
          </button>
          <button onClick={() => void exportMaster()} disabled={exporting || !timeline.length} className="rounded border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-amber-200 hover:bg-amber-400/25 disabled:opacity-40">
            <Download size={12} className="mr-1 inline" />{exporting ? 'Recording…' : 'Export Trailer'}
          </button>
          <button onClick={() => void stageRef.current?.requestFullscreen?.().catch(() => {})} className="rounded border border-white/15 p-1 text-slate-300 hover:text-white" title="Fullscreen Theatre">
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* Cinema viewport */}
      <div
        ref={stageRef}
        className={`relative mx-auto overflow-hidden rounded-2xl bg-[#0a74b0] text-white shadow-[0_25px_70px_rgba(0,0,0,0.6)] ring-1 ring-amber-200/20 ${aspect === '9:16' ? 'aspect-[9/16] max-w-sm' : 'aspect-video w-full max-w-5xl'}`}
      >
        {/* Visual layer */}
        {current?.clip?.url ? (
          <video
            ref={vidRef}
            key={`clip-${current.clip.id}`}
            src={current.clip.url}
            muted
            playsInline
            style={{ filter: LUTS[lut]!.filter }}
            className="absolute inset-0 size-full object-cover"
            onEnded={() => setIdx(x => x + 1)}
          />
        ) : current?.photo ? (
          <img
            key={`photo-${idx}-${current.photo}`}
            src={current.photo}
            alt={current.scene.title}
            style={{ filter: LUTS[lut]!.filter }}
            className="eco-kenburns absolute inset-0 size-full object-cover"
          />
        ) : fallbackImages[0] && !playing ? (
          <img src={fallbackImages[0]} alt={title} style={{ filter: LUTS[lut]!.filter }} className="absolute inset-0 size-full object-cover opacity-55" />
        ) : null}

        {/* Subtle cinema vignette + optional 35mm film grain */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_38%,rgba(0,0,0,0.72)_100%)]" />
        {grain && <div className="eco-grain pointer-events-none absolute inset-0 opacity-[0.09]" />}

        {/* True 2.39:1 Anamorphic Letterbox Bars */}
        {aspect === '2.39' && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[11%] bg-black" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[11%] bg-black" />
          </>
        )}

        {/* Opening title card */}
        {playing && idx === -1 && (
          <div key="open" className={`absolute inset-0 grid place-items-center px-8 text-center ${ANIMS[anim]?.cls || 'eco-anim-expand'}`} style={{ fontFamily: font }}>
            <div>
              <div className="mb-3 text-[10px] tracking-[0.45em] text-amber-300/90 uppercase">SWK PROPERTIES · DUBAI</div>
              <div className="text-3xl font-semibold tracking-[0.22em] text-[#f7e7c2] drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)] sm:text-5xl">{title.toUpperCase()}</div>
              {script.logline && <div className="mt-4 text-xs tracking-[0.18em] text-white/80 sm:text-sm" style={{ fontFamily: script.typography?.body_font || font }}>{script.logline}</div>}
            </div>
          </div>
        )}

        {/* Scene kinetic typography */}
        {playing && current?.scene.caption && (
          <div
            key={`cap-${idx}`}
            className={`absolute inset-x-0 bottom-[16%] px-8 text-center ${ANIMS[anim]?.cls || 'eco-anim-expand'}`}
            style={{ fontFamily: font }}
          >
            <div className="text-xl font-semibold tracking-[0.28em] text-[#f7e7c2] drop-shadow-[0_3px_18px_rgba(0,0,0,0.95)] sm:text-3xl">
              {current.scene.caption.toUpperCase()}
            </div>
          </div>
        )}

        {/* End card */}
        {playing && idx >= timeline.length && (
          <div key="end" className="eco-anim-fade absolute inset-0 grid place-items-center bg-black/85 px-8 text-center" style={{ fontFamily: font }}>
            <div>
              <div className="text-2xl tracking-[0.28em] text-[#f7e7c2] sm:text-4xl">{title.toUpperCase()}</div>
              <div className="mt-3 text-xs tracking-[0.4em] text-amber-300/80 uppercase">PRIVATE VIEWINGS · SWK PROPERTIES DUBAI</div>
            </div>
          </div>
        )}

        {/* Play / Pause overlay */}
        {!playing ? (
          <button onClick={start} className="group absolute inset-0 flex flex-col items-center justify-center bg-black/45 transition hover:bg-black/30" aria-label="Play trailer">
            <span className="grid size-20 place-items-center rounded-full border border-amber-300/60 bg-black/60 text-amber-200 shadow-2xl transition group-hover:scale-105 group-hover:bg-amber-400 group-hover:text-black">
              <Play size={34} className="ml-1" />
            </span>
            <span className="mt-4 text-xs tracking-[0.35em] text-amber-200/90 uppercase" style={{ fontFamily: font }}>
              {hasRealClips ? 'Play Hollywood Trailer' : timeline.length ? 'Preview Storyboard Trailer' : 'Draft Storyboard to Preview'}
            </span>
          </button>
        ) : (
          <button onClick={stop} className="absolute right-4 top-[13%] rounded-full border border-white/20 bg-black/60 p-2 text-white hover:bg-black/80" aria-label="Pause">
            <Pause size={16} />
          </button>
        )}

        {/* Status badge */}
        <div className="pointer-events-none absolute left-4 top-[13%] flex items-center gap-2 text-[10px] tracking-[0.22em] text-amber-200/80 uppercase">
          <Film size={12} />
          {hasRealClips ? `${clips.length} Veo Live Clips` : 'Cinema Preview Mode'}
          {narration?.url && <span>· Voice Ready</span>}
          {soundtrack?.url && <span>· <Music size={10} className="inline" /> Custom Score</span>}
        </div>

        {narration?.url && <audio ref={narRef} src={narration.url} />}
        {soundtrack?.url && <audio ref={bgmRef} src={soundtrack.url} loop />}
      </div>

      {/* Chapter scrubber */}
      {timeline.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {timeline.map((t, i) => (
            <button
              key={t.scene.n}
              onClick={() => { if (!playing) setPlaying(true); setIdx(i) }}
              className={`rounded-lg border px-2.5 py-1 text-xs transition ${playing && idx === i ? 'border-amber-400 bg-amber-400/20 text-amber-900 font-semibold dark:text-amber-200' : 'border-black/15 hover:bg-black/5'}`}
            >
              {t.scene.n}. {t.scene.title} {t.clip ? '🎬' : '🖼️'}
            </button>
          ))}
        </div>
      )}

      <style>{`
        @keyframes ecoFade { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        @keyframes ecoExpand { from { opacity: 0; letter-spacing: 0.08em; transform: scale(0.97); } to { opacity: 1; transform: scale(1); } }
        @keyframes ecoShimmer { 0% { opacity: 0; filter: brightness(1.8) blur(4px); } 100% { opacity: 1; filter: none; } }
        @keyframes ecoNoir { from { opacity: 0; clip-path: inset(0 50% 0 50%); } to { opacity: 1; clip-path: inset(0 0 0 0); } }
        @keyframes ecoKenBurns { from { transform: scale(1.0) translate3d(0,0,0); } to { transform: scale(1.11) translate3d(-1.5%,-1%,0); } }
        .eco-anim-fade { animation: ecoFade 1.1s cubic-bezier(.16,1,.3,1) both; }
        .eco-anim-expand { animation: ecoExpand 1.4s cubic-bezier(.16,1,.3,1) both; }
        .eco-anim-shimmer { animation: ecoShimmer 1.3s ease-out both; }
        .eco-anim-noir { animation: ecoNoir 1s cubic-bezier(.22,1,.36,1) both; }
        .eco-kenburns { animation: ecoKenBurns 7.5s ease-out forwards; }
        .eco-grain { background-image: radial-gradient(rgba(255,255,255,.35) 1px, transparent 0); background-size: 3px 3px; }
      `}</style>
    </div>
  )
}
