import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, RotateCcw } from 'lucide-react'
import { get } from '../lib/api'
import { ensureNativeCameraPermission } from '../lib/mobileBridge'

export interface Shot { photo: string; photo_token: string }

/** The check-in photo: front camera only, no file from the gallery, with the hand sign the server just picked. */
export function CheckInPhoto({ shot, onShot }: { shot: Shot | null; onShot: (s: Shot | null) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [task, setTask] = useState<{ photo_token: string; pose: string } | null>(null)
  const [ready, setReady] = useState(false), [err, setErr] = useState(''), [round, setRound] = useState(0)
  const taken = !!shot
  const again = useCallback(() => { onShot(null); setRound(n => n + 1) }, [onShot])

  useEffect(() => {
    if (taken) { const t = setTimeout(again, 4.5 * 60_000); return () => clearTimeout(t) } // the server takes photos up to 5 minutes old
    let stream: MediaStream | null = null, stopped = false
    const stop = () => { stopped = true; stream?.getTracks().forEach(t => t.stop()) }
    setErr(''); setReady(false); setTask(null)
    void (async () => {
      try {
        if (!(await ensureNativeCameraPermission()) || !navigator.mediaDevices?.getUserMedia) throw new Error('camera')
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 } }, audio: false })
        const t = await get<{ photo_token: string; pose: string }>('/api/public/reception-qr/photo-task')
        const v = video.current
        if (stopped || !v) return stream.getTracks().forEach(x => x.stop())
        v.srcObject = stream
        await v.play()
        if (!stopped) { setTask(t); setReady(true) }
      } catch (e: any) { if (!stopped) setErr(e?.status ? e.message : 'The camera is off. Allow the camera for this page in Chrome or Safari, then try again.') }
    })()
    return stop
  }, [taken, round, again])

  const snap = () => {
    const v = video.current
    if (!v?.videoWidth || !task) return
    const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas')
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k)
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    onShot({ photo: c.toDataURL('image/jpeg', 0.82), photo_token: task.photo_token })
  }

  if (shot) return (
    <div className="flex items-center gap-3 rounded-[12px] border border-[#bbf7d0] bg-[#ecfdf5] p-3">
      <img src={shot.photo} alt="Your check-in photo" className="size-20 rounded-[10px] object-cover" />
      <div className="grid gap-1.5 text-[13.5px]"><b className="text-[#14532d]">Photo ready</b><button type="button" onClick={again} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#35658f] bg-white px-3 font-semibold text-[#35658f]"><RotateCcw size={14} /> Take it again</button></div>
    </div>
  )
  return (
    <div className="grid gap-3 rounded-[12px] border border-[#d3e4f0] bg-[#f4f9fd] p-3">
      <p className="m-0 text-[15px] leading-snug">{task ? <>Show your face and <b className="text-[#35658f]">{task.pose}</b>.</> : err ? 'Check-in needs a photo of you, taken now.' : 'Starting the camera…'}</p>
      {err ? <><p role="alert" className="m-0 text-[13.5px] text-[#9f1239]">{err}</p><button type="button" onClick={() => setRound(n => n + 1)} className="min-h-11 cursor-pointer rounded-[9px] border border-[#35658f] bg-white font-semibold text-[#35658f]">Try again</button></> : <>
        <video ref={video} muted playsInline aria-label="Front camera" className="aspect-[4/5] w-full -scale-x-100 rounded-[10px] bg-[#d3e4f0] object-cover" />
        <button type="button" data-testid="take-photo" disabled={!ready} onClick={snap} className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-[9px] border-0 bg-[#35658f] text-[15px] font-semibold text-white hover:bg-[#2f5f8f] disabled:opacity-60"><Camera size={17} /> Take the photo</button>
      </>}
    </div>
  )
}
