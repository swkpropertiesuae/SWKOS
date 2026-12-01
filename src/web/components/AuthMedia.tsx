import type { AudioHTMLAttributes, ImgHTMLAttributes, VideoHTMLAttributes } from 'react'
import { Box, ExternalLink, Film } from 'lucide-react'
import { classifyEmbedUrl } from '@shared/media'
import { openAuthFile, resolveApiUrl, useAuthObjectUrl } from '../lib/api'
import { safeExternalUrl } from '../lib/format'

function safeMediaSrc(raw: string): string | undefined {
  const s = raw.trim()
  if (!s) return undefined
  if (/^data:image\/(png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s
  if (s.startsWith('blob:')) return s
  const safe = safeExternalUrl(s)
  if (!safe) return undefined
  if (safe.startsWith('mailto:') || safe.startsWith('tel:')) return undefined
  return resolveApiUrl(safe)
}

/** Renders an image seamlessly across Web, Public Share links, and Android Capacitor APK (including authenticated /api/ uploads). */
export function AuthImg({
  src,
  fallback,
  alt = '',
  onError,
  ...rest
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src?: string | null
  fallback?: string
}) {
  const raw = (src || fallback || '').trim()
  const isAuthApi = raw.startsWith('/api/') && !raw.startsWith('/api/public/')
  const objUrl = useAuthObjectUrl(isAuthApi ? raw : null, onError ? () => onError({} as any) : undefined)
  const resolved = isAuthApi ? objUrl : raw ? safeMediaSrc(raw) : undefined
  if (!resolved) {
    return (
      <div
        className={`grid place-items-center bg-[#eaf2f8] text-[11px] text-[#5b6778] ${rest.className || ''}`}
        style={rest.style}
        aria-label={alt}
      >
        Loading…
      </div>
    )
  }
  return <img src={resolved} alt={alt} onError={onError} {...rest} />
}

/** Renders authenticated audio streams seamlessly on Web and Capacitor mobile builds. */
export function AuthAudio({ src, ...props }: Omit<AudioHTMLAttributes<HTMLAudioElement>, 'src'> & { src?: string | null }) {
  const raw = (src || '').trim()
  const isAuthApi = raw.startsWith('/api/') && !raw.startsWith('/api/public/')
  const objUrl = useAuthObjectUrl(isAuthApi ? raw : null)
  const resolved = isAuthApi ? objUrl : raw ? safeMediaSrc(raw) : undefined
  return <audio src={resolved} {...props} />
}

/** Renders authenticated video streams seamlessly on Web and Capacitor mobile builds. */
export function AuthVideo({ src, ...props }: Omit<VideoHTMLAttributes<HTMLVideoElement>, 'src'> & { src?: string | null }) {
  const raw = (src || '').trim()
  const isAuthApi = raw.startsWith('/api/') && !raw.startsWith('/api/public/')
  const objUrl = useAuthObjectUrl(isAuthApi ? raw : null)
  const resolved = isAuthApi ? objUrl : raw ? safeMediaSrc(raw) : undefined
  return <video src={resolved} {...props} />
}

/** Plays uploaded MP4/WebM videos (with auth support) OR embeds YouTube/Vimeo cleanly. */
export function MediaVideoPlayer({
  url,
  mime,
  poster,
  title = 'Project Video',
  className = '',
}: {
  url: string
  mime?: string
  poster?: string
  title?: string
  className?: string
}) {
  const isAuthApi = url.startsWith('/api/files/')
  const objUrl = useAuthObjectUrl(isAuthApi ? url : null)
  const classified = classifyEmbedUrl(url, mime)
  const safeUrl = safeExternalUrl(url)

  if (classified?.mode === 'youtube' || classified?.mode === 'vimeo') {
    const safeEmbed = safeExternalUrl(classified.embedUrl)
    if (!safeEmbed) return null
    return (
      <div className={`relative aspect-video w-full overflow-hidden rounded-2xl bg-black ${className}`}>
        <iframe
          src={safeEmbed}
          title={title}
          className="h-full w-full border-0"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      </div>
    )
  }

  const videoSrc = isAuthApi ? objUrl : safeUrl ? resolveApiUrl(safeUrl) : undefined
  if (!videoSrc) {
    return (
      <div className={`grid aspect-video w-full place-items-center rounded-2xl bg-[#071324] text-xs text-white/75 ${className}`}>
        {isAuthApi ? 'Loading video stream…' : 'Unsupported video URL'}
      </div>
    )
  }

  if (classified?.mode === 'external') {
    return (
      <div className={`flex flex-col items-center justify-center gap-3 rounded-2xl border border-line bg-[#071324] p-6 text-center text-white ${className}`}>
        <Film size={28} className="text-[#b3dcf4]" />
        <div className="text-sm font-semibold">{title}</div>
        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#72bfe8] px-4 py-2 text-xs font-bold text-[#071324] no-underline"
          >
            <ExternalLink size={13} /> Watch on {classified.provider}
          </a>
        )}
      </div>
    )
  }

  return (
    <div className={`relative aspect-video w-full overflow-hidden rounded-2xl bg-black ${className}`}>
      <video src={videoSrc} poster={poster ? safeMediaSrc(poster) : undefined} controls playsInline preload="metadata" className="h-full w-full object-contain" />
    </div>
  )
}

/** Renders an interactive Matterport / Kuula / Sketchfab 3D tour iframe, or a launch/download card for .glb / external 3D tours. */
export function MediaTour3DEmbed({
  url,
  mime,
  title = '3D / 360° Virtual Tour',
  className = '',
}: {
  url: string
  mime?: string
  title?: string
  className?: string
}) {
  const classified = classifyEmbedUrl(url, mime)
  const isAuthApi = url.startsWith('/api/files/')
  const safeUrl = safeExternalUrl(url)

  if (classified?.mode === 'iframe') {
    const safeEmbed = safeExternalUrl(classified.embedUrl)
    const safeOrig = safeExternalUrl(classified.originalUrl)
    if (safeEmbed) {
      return (
        <div className={`relative aspect-[16/10] min-h-[320px] w-full overflow-hidden rounded-2xl bg-[#071324] ${className}`}>
          <iframe
            src={safeEmbed}
            title={title}
            className="h-full w-full border-0"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            allow="xr-spatial-tracking; gyroscope; accelerometer; fullscreen; vr"
            allowFullScreen
            loading="lazy"
            referrerPolicy="no-referrer"
          />
          {safeOrig && (
            <a
              href={safeOrig}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-[#071324]/85 px-3 py-1.5 text-[11px] font-bold text-[#b3dcf4] no-underline backdrop-blur-md hover:bg-[#071324]"
            >
              <ExternalLink size={12} /> Fullscreen ({classified.provider})
            </a>
          )}
        </div>
      )
    }
  }

  return (
    <div className={`flex flex-col items-center justify-center gap-3 rounded-2xl border border-[#72bfe8]/35 bg-[#071324] p-7 text-center text-white ${className}`}>
      <span className="grid size-12 place-items-center rounded-2xl bg-[#72bfe8]/20 text-[#b3dcf4] border border-[#72bfe8]/40">
        <Box size={22} />
      </span>
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#b3dcf4]">
          {classified?.mode === 'model3d' ? '3D ARCHITECTURAL MODEL FILE' : 'INTERACTIVE 360° / 3D TOUR'}
        </div>
        <div className="mt-1 text-base font-bold">{title}</div>
      </div>
      {isAuthApi ? (
        <button
          type="button"
          onClick={() => void openAuthFile(url, `${title}.glb`)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#72bfe8] px-4 py-2 text-xs font-extrabold text-[#071324] border-0 cursor-pointer"
        >
          <ExternalLink size={13} /> Open / Download 3D Asset
        </button>
      ) : safeUrl ? (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#72bfe8] px-4 py-2 text-xs font-extrabold text-[#071324] no-underline"
        >
          <ExternalLink size={13} /> Launch 3D Experience ({classified?.provider || 'External'})
        </a>
      ) : (
        <span className="text-xs text-white/60">Invalid or unsupported 3D tour URL</span>
      )}
    </div>
  )
}
