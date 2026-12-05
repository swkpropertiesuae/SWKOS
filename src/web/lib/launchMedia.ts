/**
 * Free, in-browser launch media for new projects and exclusive units.
 * Canvas + MediaRecorder only: no paid service, nothing leaves the device until staff save it.
 *   - renderLaunchVideo: cinematic video (Ken Burns on renders, a 3D tilt fly-over on floor plans,
 *     title and closing cards) as MP4 where the browser can record it, otherwise WebM.
 *   - renderFloorPlan3D: a floor plan laid in perspective on a studio floor (PNG).
 *   - renderSocialPost: branded square post or 9:16 story (PNG).
 */

export type LaunchSource = { img: CanvasImageSource & { width: number; height: number }; floorPlan: boolean; name: string }
export type LaunchText = { title: string; subtitle?: string; price?: string; cta?: string; contact?: string }
export type LaunchFormat = 'story' | 'square' | 'wide'

export const FORMAT_SIZE: Record<LaunchFormat, [number, number]> = {
  story: [1080, 1920],
  square: [1080, 1080],
  wide: [1920, 1080],
}

const GOLD = '#c8a870'
const FONT = "'Geist Variable', 'Geist', -apple-system, 'Segoe UI', sans-serif"

let logoPromise: Promise<HTMLImageElement | null> | null = null
function loadLogo(): Promise<HTMLImageElement | null> {
  logoPromise ??= new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = '/swk-logo.png'
  })
  return logoPromise
}

/** Image or PDF (first pages) into drawable sources. */
export async function blobToSources(blob: Blob, name: string, floorPlan: boolean, maxPdfPages = 2): Promise<LaunchSource[]> {
  const isPdf = blob.type === 'application/pdf' || /\.pdf$/i.test(name)
  if (!isPdf) {
    const img = await createImageBitmap(blob)
    return [{ img, floorPlan, name }]
  }
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise
  const out: LaunchSource[] = []
  for (let n = 1; n <= Math.min(doc.numPages, maxPdfPages); n++) {
    const page = await doc.getPage(n)
    const vp = page.getViewport({ scale: 1 })
    const scale = Math.min(3, 1800 / Math.max(vp.width, vp.height))
    const view = page.getViewport({ scale })
    const c = document.createElement('canvas')
    c.width = Math.round(view.width)
    c.height = Math.round(view.height)
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, c.width, c.height)
    await page.render({ canvas: c, canvasContext: ctx, viewport: view }).promise
    out.push({ img: c, floorPlan, name: `${name} p${n}` })
  }
  await doc.destroy()
  return out
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const clamp01 = (t: number) => Math.max(0, Math.min(1, t))

function drawCover(ctx: CanvasRenderingContext2D, img: LaunchSource['img'], W: number, H: number, zoom: number, px: number, py: number) {
  const s = Math.max(W / img.width, H / img.height) * zoom
  const w = img.width * s
  const h = img.height * s
  ctx.drawImage(img, (W - w) / 2 + px * (w - W) / 2, (H - h) / 2 + py * (h - H) / 2, w, h)
}

/** Draw an image as a plane tilted back around its bottom edge (true perspective, strip by strip). */
function drawTiltedPlane(ctx: CanvasRenderingContext2D, img: LaunchSource['img'], cx: number, bottomY: number, width: number, angle: number) {
  const H = width * (img.height / img.width)
  const D = H * 2.4
  const strips = 140
  const proj = (v: number) => {
    const Y = (v - 1) * H * Math.cos(angle)
    const Z = (1 - v) * H * Math.sin(angle)
    const s = D / (D + Z)
    return { y: bottomY + Y * s, s }
  }
  // soft contact shadow
  const top = proj(0)
  const g = ctx.createRadialGradient(cx, bottomY, 10, cx, bottomY, width * 0.7)
  g.addColorStop(0, 'rgba(0,0,0,0.35)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.save()
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.ellipse(cx, bottomY + 12, width * 0.62, (bottomY - top.y) * 0.32 + 24, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  for (let i = 0; i < strips; i++) {
    const v0 = i / strips
    const v1 = (i + 1) / strips
    const a = proj(v0)
    const b = proj(v1)
    const w = width * ((a.s + b.s) / 2)
    const sy = v0 * img.height
    const sh = Math.max(1, img.height / strips)
    ctx.drawImage(img, 0, sy, img.width, sh, cx - w / 2, a.y, w, Math.max(1, b.y - a.y + 0.6))
  }
}

function brandBar(ctx: CanvasRenderingContext2D, W: number, H: number, logo: HTMLImageElement | null) {
  const u = Math.min(W, H) / 1080
  if (logo) {
    const lh = 54 * u
    const lw = logo.width * (lh / logo.height)
    ctx.globalAlpha = 0.95
    ctx.drawImage(logo, 54 * u, 54 * u, lw, lh)
    ctx.globalAlpha = 1
  } else {
    ctx.fillStyle = '#ffffff'
    ctx.font = `700 ${30 * u}px ${FONT}`
    ctx.fillText('SWK PROPERTIES', 54 * u, 90 * u)
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = w } else line = next
  }
  if (line) lines.push(line)
  return lines.slice(0, 3)
}

function captionBlock(ctx: CanvasRenderingContext2D, W: number, H: number, text: LaunchText, alpha: number, big = false) {
  const u = Math.min(W, H) / 1080
  const shade = ctx.createLinearGradient(0, H * 0.45, 0, H)
  shade.addColorStop(0, 'rgba(0,0,0,0)')
  shade.addColorStop(1, 'rgba(0,0,0,0.78)')
  ctx.fillStyle = shade
  ctx.fillRect(0, H * 0.45, W, H * 0.55)
  ctx.save()
  ctx.globalAlpha = alpha
  const x = 64 * u
  let y = H - (big ? 300 : 210) * u
  ctx.fillStyle = GOLD
  ctx.fillRect(x, y - 34 * u, 64 * u, 5 * u)
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 ${(big ? 78 : 60) * u}px ${FONT}`
  const lines = wrap(ctx, text.title, W - 128 * u)
  for (const l of lines) { y += (big ? 82 : 64) * u; ctx.fillText(l, x, y - (big ? 40 : 30) * u) }
  ctx.font = `500 ${32 * u}px ${FONT}`
  ctx.fillStyle = 'rgba(255,255,255,0.86)'
  if (text.subtitle) { y += 44 * u; ctx.fillText(text.subtitle, x, y - 20 * u) }
  if (text.price) { ctx.fillStyle = GOLD; ctx.font = `650 ${36 * u}px ${FONT}`; y += 50 * u; ctx.fillText(text.price, x, y - 20 * u) }
  ctx.restore()
}

function endCard(ctx: CanvasRenderingContext2D, W: number, H: number, text: LaunchText, alpha: number, logo: HTMLImageElement | null) {
  const u = Math.min(W, H) / 1080
  ctx.save()
  ctx.globalAlpha = alpha
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#111824')
  g.addColorStop(1, '#05070b')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.textAlign = 'center'
  if (logo) {
    const lh = 110 * u
    const lw = logo.width * (lh / logo.height)
    ctx.drawImage(logo, W / 2 - lw / 2, H / 2 - 300 * u, lw, lh)
  }
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 ${64 * u}px ${FONT}`
  wrap(ctx, text.title, W - 160 * u).forEach((l, i) => ctx.fillText(l, W / 2, H / 2 - 60 * u + i * 72 * u))
  ctx.fillStyle = GOLD
  ctx.font = `600 ${40 * u}px ${FONT}`
  ctx.fillText(text.cta || 'Book your private viewing', W / 2, H / 2 + 110 * u)
  if (text.contact) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)'
    ctx.font = `500 ${32 * u}px ${FONT}`
    ctx.fillText(text.contact, W / 2, H / 2 + 170 * u)
  }
  ctx.restore()
  ctx.textAlign = 'left'
}

type Scene = { dur: number; draw: (ctx: CanvasRenderingContext2D, t: number) => void }

function buildScenes(sources: LaunchSource[], text: LaunchText, W: number, H: number, logo: HTMLImageElement | null): Scene[] {
  const scenes: Scene[] = []
  const first = sources[0]
  scenes.push({
    dur: 2.6,
    draw: (ctx, t) => {
      if (first) {
        ctx.filter = 'blur(6px) brightness(0.55)'
        drawCover(ctx, first.img, W, H, 1.15 - 0.05 * t, 0, 0)
        ctx.filter = 'none'
      } else { ctx.fillStyle = '#111824'; ctx.fillRect(0, 0, W, H) }
      brandBar(ctx, W, H, logo)
      captionBlock(ctx, W, H, text, ease(clamp01(t * 2)), true)
    },
  })
  sources.forEach((src, i) => {
    if (src.floorPlan) {
      scenes.push({
        dur: 4,
        draw: (ctx, t) => {
          const bg = ctx.createRadialGradient(W / 2, H * 0.4, 50, W / 2, H * 0.5, Math.max(W, H))
          bg.addColorStop(0, '#f4f4f7')
          bg.addColorStop(1, '#c9ccd3')
          ctx.fillStyle = bg
          ctx.fillRect(0, 0, W, H)
          const e = ease(clamp01(t))
          const width = Math.min(W * 0.86, H * 0.8 * (src.img.width / src.img.height))
          ctx.save()
          ctx.translate(W / 2, H * 0.72)
          ctx.rotate((-6 + 10 * e) * Math.PI / 180)
          drawTiltedPlane(ctx, src.img, 0, 0, width * (0.92 + 0.08 * e), (8 + 48 * e) * Math.PI / 180)
          ctx.restore()
          ctx.fillStyle = '#1c1c1e'
          ctx.font = `650 ${Math.min(W, H) / 1080 * 40}px ${FONT}`
          ctx.fillText('Floor plan', Math.min(W, H) / 1080 * 64, H - Math.min(W, H) / 1080 * 80)
        },
      })
    } else {
      const dir = i % 2 ? -1 : 1
      scenes.push({
        dur: 3.4,
        draw: (ctx, t) => {
          drawCover(ctx, src.img, W, H, 1.04 + 0.12 * t, dir * (0.6 - 1.2 * t), 0.2 * dir)
          brandBar(ctx, W, H, logo)
          const shade = ctx.createLinearGradient(0, H * 0.7, 0, H)
          shade.addColorStop(0, 'rgba(0,0,0,0)')
          shade.addColorStop(1, 'rgba(0,0,0,0.55)')
          ctx.fillStyle = shade
          ctx.fillRect(0, H * 0.7, W, H * 0.3)
          ctx.fillStyle = '#ffffff'
          ctx.font = `600 ${Math.min(W, H) / 1080 * 36}px ${FONT}`
          ctx.fillText(text.title, Math.min(W, H) / 1080 * 64, H - Math.min(W, H) / 1080 * 80)
        },
      })
    }
  })
  scenes.push({ dur: 3.2, draw: (ctx, t) => endCard(ctx, W, H, text, ease(clamp01(t * 2.5)), logo) })
  return scenes
}

export function launchVideoSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function'
}

function pickMime(): { mime: string; ext: 'mp4' | 'webm' } {
  const tries: [string, 'mp4' | 'webm'][] = [
    ['video/mp4;codecs=avc1', 'mp4'],
    ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9', 'webm'],
    ['video/webm;codecs=vp8', 'webm'],
    ['video/webm', 'webm'],
  ]
  for (const [m, ext] of tries) if (MediaRecorder.isTypeSupported?.(m)) return { mime: m, ext }
  return { mime: 'video/webm', ext: 'webm' }
}

/** Records the scenes in real time. Resolves with the video file. */
export async function renderLaunchVideo(
  sources: LaunchSource[],
  text: LaunchText,
  format: LaunchFormat,
  onProgress?: (p: number) => void,
  preview?: HTMLCanvasElement | null,
): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  if (!launchVideoSupported()) throw new Error('This browser cannot record video. Use Chrome, Edge or Safari 17+.')
  const [W, H] = FORMAT_SIZE[format]
  const canvas = preview ?? document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const logo = await loadLogo()
  const scenes = buildScenes(sources, text, W, H, logo)
  const total = scenes.reduce((a, s) => a + s.dur, 0)
  const fade = 0.45
  const { mime, ext } = pickMime()
  const stream = canvas.captureStream(30)
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 })
  const chunks: Blob[] = []
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
  const done = new Promise<void>(resolve => { rec.onstop = () => resolve() })

  const frame = (time: number) => {
    let acc = 0
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i]!
      if (time < acc + s.dur || i === scenes.length - 1) {
        const local = clamp01((time - acc) / s.dur)
        ctx.globalAlpha = 1
        s.draw(ctx, local)
        const next = scenes[i + 1]
        const left = acc + s.dur - time
        if (next && left < fade) {
          ctx.globalAlpha = 1 - left / fade
          next.draw(ctx, 0)
          ctx.globalAlpha = 1
        }
        return
      }
      acc += s.dur
    }
  }

  frame(0)
  rec.start(250)
  const start = performance.now()
  await new Promise<void>(resolve => {
    const tick = () => {
      const t = (performance.now() - start) / 1000
      frame(Math.min(t, total))
      onProgress?.(Math.min(1, t / total))
      if (t >= total) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  rec.stop()
  stream.getTracks().forEach(tr => tr.stop())
  await done
  return { blob: new Blob(chunks, { type: mime.split(';')[0] }), ext }
}

const toPng = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Could not create image'))), 'image/png'))

/** Floor plan laid in perspective on a studio floor, with project caption. */
export async function renderFloorPlan3D(src: LaunchSource, text: LaunchText): Promise<Blob> {
  const W = 1600, H = 1200
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const bg = ctx.createRadialGradient(W / 2, H * 0.35, 60, W / 2, H * 0.5, W)
  bg.addColorStop(0, '#fafafc')
  bg.addColorStop(1, '#c6c9d1')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.translate(W / 2, H * 0.8)
  ctx.rotate(4 * Math.PI / 180)
  drawTiltedPlane(ctx, src.img, 0, 0, Math.min(W * 0.82, H * 0.9 * (src.img.width / src.img.height)), 52 * Math.PI / 180)
  ctx.restore()
  ctx.fillStyle = '#1c1c1e'
  ctx.font = `700 52px ${FONT}`
  ctx.fillText(text.title, 72, 110)
  ctx.font = `500 30px ${FONT}`
  ctx.fillStyle = '#48484a'
  if (text.subtitle) ctx.fillText(text.subtitle, 72, 158)
  const logo = await loadLogo()
  if (logo) { const lh = 46; ctx.drawImage(logo, W - 72 - logo.width * (lh / logo.height), 72, logo.width * (lh / logo.height), lh) }
  return toPng(c)
}

/** Branded social post (square) or story (9:16). */
export async function renderSocialPost(src: LaunchSource, text: LaunchText, format: 'square' | 'story'): Promise<Blob> {
  const [W, H] = FORMAT_SIZE[format]
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  if (src.floorPlan) {
    ctx.fillStyle = '#f4f4f7'
    ctx.fillRect(0, 0, W, H)
    ctx.save()
    ctx.translate(W / 2, H * 0.62)
    drawTiltedPlane(ctx, src.img, 0, 0, W * 0.8, 46 * Math.PI / 180)
    ctx.restore()
  } else drawCover(ctx, src.img, W, H, 1, 0, 0)
  const logo = await loadLogo()
  brandBar(ctx, W, H, logo)
  captionBlock(ctx, W, H, text, 1, format === 'story')
  if (text.cta) {
    const u = Math.min(W, H) / 1080
    ctx.font = `650 ${30 * u}px ${FONT}`
    const tw = ctx.measureText(text.cta).width
    const bx = W - 64 * u - tw - 56 * u, by = 54 * u
    ctx.fillStyle = GOLD
    ctx.beginPath()
    ctx.roundRect(bx, by, tw + 56 * u, 64 * u, 32 * u)
    ctx.fill()
    ctx.fillStyle = '#111824'
    ctx.fillText(text.cta, bx + 28 * u, by + 43 * u)
  }
  return toPng(c)
}
