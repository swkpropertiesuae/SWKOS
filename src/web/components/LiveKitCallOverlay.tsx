import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import type { RemoteParticipant, Room, Track } from 'livekit-client'
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  Phone,
  PhoneOff,
  Settings,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react'
import { canPrintReceptionQr, isOfficeAdminUser } from '@shared/access'
import { get, patch, post } from '../lib/api'
import { subscribeChat } from '../lib/chatLive'
import {
  isTerminalCall,
  subscribeCallCommands,
  type CallActionResponse,
  type CallRecord,
  type LiveKitJoin,
} from '../lib/livekitCalls'
import { useMeta } from '../lib/meta'
import { useToast } from '../lib/toast'

type MediaState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed'

interface ParticipantTile {
  sid: string
  identity: string
  name: string
  videoTrack: Track | null
  screenTrack: Track | null
  audioMuted: boolean
  speaking: boolean
}

const RING_TIMEOUT_MS = 45_000
const ENDED_LABELS: Record<string, string> = {
  declined: 'Call declined',
  missed: 'No answer',
  cancelled: 'Call cancelled',
  ended: 'Call ended',
}

function initialsOf(name: string): string {
  const parts = String(name || 'SWK')
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!parts.length) return 'SW'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase()
}

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

function startRingtone(): () => void {
  if (typeof window === 'undefined') return () => {}
  const AC = window.AudioContext || (window as any).webkitAudioContext
  if (!AC) return () => {}
  let ctx: AudioContext | null = null
  let timer: number | null = null
  const burst = () => {
    try {
      if (!ctx) ctx = new AC()
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
      const now = ctx.currentTime
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.04)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55)
      gain.connect(ctx.destination)
      for (const freq of [440, 480]) {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now)
        osc.connect(gain)
        osc.start(now)
        osc.stop(now + 0.58)
      }
    } catch {
      /* browser blocked autoplay before gesture */
    }
  }
  burst()
  timer = window.setInterval(burst, 2200)
  return () => {
    if (timer !== null) window.clearInterval(timer)
    if (ctx) {
      void ctx.close().catch(() => {})
      ctx = null
    }
  }
}

function LiveVideoElement({
  track,
  mirror = false,
  className = '',
}: {
  track: Track
  mirror?: boolean
  className?: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    track.attach(el)
    return () => {
      track.detach(el)
    }
  }, [track])
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={className}
      style={mirror ? { transform: 'scaleX(-1)' } : undefined}
    />
  )
}

/**
 * Global Web LiveKit Voice & Video Call Overlay mounted once in Shell.
 * Handles outgoing calls from Inside Chat / ChatDock, instant incoming calls via SSE + fallback poll,
 * multi-participant video/screen grid, audio autoplay unlock, and minimized floating call pill.
 */
export function LiveKitCallOverlay() {
  const { me, can } = useMeta()
  const toast = useToast()
  const nav = useNavigate()

  const isStaff = Boolean(me?.id && !me?.party_id)
  const myId = me?.id ? String(me.id) : ''

  const [call, setCall] = useState<CallRecord | null>(null)
  const [livekit, setLivekit] = useState<LiveKitJoin | null>(null)
  const [unconfiguredNotice, setUnconfiguredNotice] = useState<{ video: boolean } | null>(null)
  const [media, setMedia] = useState<MediaState>('idle')
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false)
  const [muted, setMuted] = useState(false)
  const [videoOff, setVideoOff] = useState(false)
  const [screenOn, setScreenOn] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [localVideoTrack, setLocalVideoTrack] = useState<Track | null>(null)
  const [peers, setPeers] = useState<ParticipantTile[]>([])
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [lkQuickOpen, setLkQuickOpen] = useState(false)
  const [lkUrl, setLkUrl] = useState('')
  const [lkKey, setLkKey] = useState('')
  const [lkSecret, setLkSecret] = useState('')
  const [lkBusy, setLkBusy] = useState(false)
  const [lkFeedback, setLkFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const roomRef = useRef<Room | null>(null)
  const audioHostRef = useRef<HTMLDivElement | null>(null)
  const ringStopRef = useRef<(() => void) | null>(null)
  const callRef = useRef<CallRecord | null>(null)
  const connectedRoomIdRef = useRef<string | null>(null)
  const dismissTimerRef = useRef<number | null>(null)
  const ignoredCallIdsRef = useRef<Set<string>>(new Set())
  /** Calls started or answered in this tab: only those are joined here. */
  const heldCallIdsRef = useRef<Set<string>>(new Set())

  callRef.current = call

  const isCaller = Boolean(call && call.callerId === myId)
  const group = call?.group
  const joined = Boolean(
    call && (group ? group.joined.includes(myId) : isCaller || call.status === 'accepted'),
  )
  const inCall = Boolean(call && joined && heldCallIdsRef.current.has(call.id))
  const elsewhere = Boolean(call && joined && !inCall && !isTerminalCall(call.status))
  const incoming = Boolean(
    call &&
      !isTerminalCall(call.status) &&
      (group ? !joined && !group.declined.includes(myId) : call.status === 'ringing' && !isCaller),
  )
  const peerTitle = !call
    ? ''
    : group
      ? group.title
      : isCaller
        ? call.calleeName
        : call.callerName

  const stopRing = useCallback(() => {
    if (ringStopRef.current) {
      ringStopRef.current()
      ringStopRef.current = null
    }
  }, [])

  const disconnectRoom = useCallback(async () => {
    connectedRoomIdRef.current = null
    const room = roomRef.current
    roomRef.current = null
    setLocalVideoTrack(null)
    setPeers([])
    setScreenOn(false)
    setNeedsAudioUnlock(false)
    if (audioHostRef.current) audioHostRef.current.innerHTML = ''
    if (room) {
      try {
        await room.localParticipant.setMicrophoneEnabled(false)
        await room.localParticipant.setCameraEnabled(false)
        await room.localParticipant.setScreenShareEnabled(false)
      } catch {
        /* ignore */
      }
      try {
        await room.disconnect()
      } catch {
        /* ignore */
      }
    }
    setMedia('idle')
  }, [])

  const resetOverlay = useCallback(() => {
    stopRing()
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current)
      dismissTimerRef.current = null
    }
    void disconnectRoom()
    setCall(null)
    setLivekit(null)
    setMediaError(null)
    setMuted(false)
    setVideoOff(false)
    setMinimized(false)
  }, [disconnectRoom, stopRing])

  const fetchCallState = useCallback(async (callId: string) => {
    try {
      const res = await get<{
        call: CallRecord | null
        livekit: LiveKitJoin | null
        livekitConfigured?: boolean
      }>('/api/v1/calls', { id: callId })
      if (!res.call) return null
      setCall(res.call)
      if (res.livekit) setLivekit(res.livekit)
      return res
    } catch {
      return null
    }
  }, [])

  const sendAction = useCallback(
    async (action: 'accept' | 'decline' | 'end' | 'timeout' | 'cancel', explicitCallId?: string) => {
      const cid = explicitCallId || callRef.current?.id
      if (!cid) return null
      // Before the request: the live signal of our own answer can arrive ahead of its reply.
      if (action === 'accept') heldCallIdsRef.current.add(cid)
      try {
        const res = await post<CallActionResponse>('/api/v1/calls', { action, callId: cid })
        if (action === 'decline') {
          ignoredCallIdsRef.current.add(cid)
          resetOverlay()
          return res
        }
        if (action === 'end' || action === 'cancel' || action === 'timeout') {
          ignoredCallIdsRef.current.add(cid)
          if (res.call) setCall(res.call)
          await disconnectRoom()
          stopRing()
          if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current)
          dismissTimerRef.current = window.setTimeout(() => resetOverlay(), 1200)
          return res
        }
        if (action === 'accept') {
          stopRing()
          if (res.livekitConfigured === false || !res.livekit) {
            setUnconfiguredNotice({ video: Boolean(callRef.current?.video) })
            resetOverlay()
            return res
          }
          if (res.call) setCall(res.call)
          if (res.livekit) setLivekit(res.livekit)
        }
        return res
      } catch (err: any) {
        if (action === 'accept') heldCallIdsRef.current.delete(cid)
        toast.error(err?.message || 'Call action failed')
        return null
      }
    },
    [disconnectRoom, resetOverlay, stopRing, toast],
  )

  // Connect to LiveKit SFU room once we are in the call and have join credentials
  const connectToLiveKit = useCallback(
    async (activeCall: CallRecord, lk: LiveKitJoin) => {
      if (connectedRoomIdRef.current === activeCall.id || roomRef.current) return
      connectedRoomIdRef.current = activeCall.id
      setMedia('connecting')
      setMediaError(null)
      try {
        const { AudioPresets, ConnectionState, Room, RoomEvent, Track, VideoPresets } = await import('livekit-client')
        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
          audioCaptureDefaults: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
          publishDefaults: {
            audioPreset: AudioPresets.speech,
            red: true,
            dtx: true,
            videoCodec: 'vp8',
            videoEncoding: VideoPresets.h540.encoding,
          },
        })
        roomRef.current = room

        const syncParticipants = () => {
          const activeSpeakerSids = new Set(room.activeSpeakers.map(s => s.sid))
          const list: ParticipantTile[] = [...room.remoteParticipants.values()]
            .filter(p => p.identity !== myId)
            .map((p: RemoteParticipant) => {
              const camPub = p.getTrackPublication(Track.Source.Camera)
              const screenPub = p.getTrackPublication(Track.Source.ScreenShare)
              const micPub = p.getTrackPublication(Track.Source.Microphone)
              return {
                sid: p.sid,
                identity: p.identity,
                name: p.name || `Staff #${p.identity}`,
                videoTrack: camPub && !camPub.isMuted && camPub.track ? camPub.track : null,
                screenTrack: screenPub && !screenPub.isMuted && screenPub.track ? screenPub.track : null,
                audioMuted: Boolean(!micPub || micPub.isMuted),
                speaking: activeSpeakerSids.has(p.sid),
              }
            })
          setPeers(list)

          const localCam = room.localParticipant.getTrackPublication(Track.Source.Camera)
          setLocalVideoTrack(localCam && !localCam.isMuted && localCam.track ? localCam.track : null)

          if (
            room.state === ConnectionState.Reconnecting ||
            room.state === ConnectionState.SignalReconnecting
          ) {
            setMedia('reconnecting')
          } else if (room.state === ConnectionState.Connected) {
            setMedia('connected')
          }
        }

        const attachAudio = (track: Track) => {
          if (track.kind !== Track.Kind.Audio || !audioHostRef.current) return
          const el = track.attach() as HTMLAudioElement
          el.autoplay = true
          el.setAttribute('playsinline', 'true')
          audioHostRef.current.appendChild(el)
        }

        const detachAudio = (track: Track) => {
          if (track.kind !== Track.Kind.Audio) return
          for (const el of track.detach()) el.remove()
        }

        room
          .on(RoomEvent.Connected, syncParticipants)
          .on(RoomEvent.ParticipantConnected, syncParticipants)
          .on(RoomEvent.ParticipantDisconnected, syncParticipants)
          .on(RoomEvent.TrackSubscribed, track => {
            attachAudio(track)
            syncParticipants()
          })
          .on(RoomEvent.TrackUnsubscribed, track => {
            detachAudio(track)
            syncParticipants()
          })
          .on(RoomEvent.TrackMuted, syncParticipants)
          .on(RoomEvent.TrackUnmuted, syncParticipants)
          .on(RoomEvent.LocalTrackPublished, syncParticipants)
          .on(RoomEvent.LocalTrackUnpublished, syncParticipants)
          .on(RoomEvent.ActiveSpeakersChanged, syncParticipants)
          .on(RoomEvent.AudioPlaybackStatusChanged, () => {
            setNeedsAudioUnlock(!room.canPlaybackAudio)
          })
          .on(RoomEvent.Reconnecting, () => setMedia('reconnecting'))
          .on(RoomEvent.Reconnected, syncParticipants)
          .on(RoomEvent.Disconnected, () => {
            if (roomRef.current === room) {
              setMedia('failed')
            }
          })

        const connectOpts = { autoSubscribe: true, maxRetries: 3, peerConnectionTimeout: 18_000 }
        try {
          await room.connect(lk.url, lk.token, connectOpts)
        } catch {
          await room.disconnect(true).catch(() => {})
          await room.connect(lk.url, lk.token, {
            ...connectOpts,
            rtcConfig: { iceTransportPolicy: 'relay' },
          })
        }
        // Attach any audio tracks already subscribed upon join
        for (const rp of room.remoteParticipants.values()) {
          for (const pub of rp.audioTrackPublications.values()) {
            if (pub.track) attachAudio(pub.track)
          }
        }
        setNeedsAudioUnlock(!room.canPlaybackAudio)

        try {
          await room.localParticipant.setMicrophoneEnabled(true, {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          })
          setMuted(false)
        } catch (micErr: any) {
          setMuted(true)
          toast.error(micErr?.message || 'Microphone access blocked — joined muted')
        }

        if (activeCall.video) {
          try {
            await room.localParticipant.setCameraEnabled(true)
            setVideoOff(false)
          } catch {
            setVideoOff(true)
            toast.error('Camera access blocked — continuing with audio only')
          }
        } else {
          setVideoOff(true)
        }

        syncParticipants()
      } catch (err: any) {
        connectedRoomIdRef.current = null
        roomRef.current = null
        setMedia('failed')
        setMediaError(String(err?.message || err || 'Could not connect to the call server'))
      }
    },
    [myId, toast],
  )

  // Handle commands dispatched from ChatPage / ChatDock
  useEffect(() => {
    if (!isStaff) return
    return subscribeCallCommands(cmd => {
      if (cmd.type === 'unconfigured') {
        setUnconfiguredNotice({ video: cmd.video })
        return
      }
      if (cmd.type === 'open') {
        ignoredCallIdsRef.current.delete(cmd.call.id)
        heldCallIdsRef.current.add(cmd.call.id)
        setUnconfiguredNotice(null)
        setMinimized(false)
        setCall(cmd.call)
        setLivekit(cmd.livekit)
        if (cmd.autoAnswer) void sendAction('accept', cmd.call.id)
        return
      }
      if (cmd.type === 'open-by-id') {
        ignoredCallIdsRef.current.delete(cmd.callId)
        setUnconfiguredNotice(null)
        setMinimized(false)
        void fetchCallState(cmd.callId).then(res => {
          if (res?.call && cmd.autoAnswer) void sendAction('accept', res.call.id)
        })
      }
    })
  }, [fetchCallState, isStaff, sendAction])

  // Instant real-time call signals via Inside SSE stream
  useEffect(() => {
    if (!isStaff) return
    return subscribeChat(e => {
      if (e.type !== 'call' || !e.call) return
      const incomingCall = e.call as CallRecord
      const cur = callRef.current

      // Update current call if it matches
      if (cur && cur.id === incomingCall.id) {
        setCall(incomingCall)
        if (isTerminalCall(incomingCall.status)) {
          stopRing()
          void disconnectRoom()
          if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current)
          dismissTimerRef.current = window.setTimeout(() => resetOverlay(), 1400)
        }
        return
      }

      // Surface a new incoming call if idle and not previously declined/ended
      if (cur || ignoredCallIdsRef.current.has(incomingCall.id)) return
      if (isTerminalCall(incomingCall.status) || incomingCall.callerId === myId) return
      const isTarget = incomingCall.group
        ? incomingCall.group.invitees.some(i => i.id === myId) &&
          !incomingCall.group.joined.includes(myId) &&
          !incomingCall.group.declined.includes(myId)
        : incomingCall.status === 'ringing' && incomingCall.calleeId === myId
      if (isTarget) {
        setMinimized(false)
        setCall(incomingCall)
      }
    })
  }, [disconnectRoom, isStaff, myId, resetOverlay, stopRing])

  // Lightweight fallback poll for incoming calls when idle + active call status sync
  useEffect(() => {
    if (!isStaff) return
    const pollMs = call ? 2500 : 6000
    const tick = () => {
      if (document.visibilityState !== 'visible') return
      const cur = callRef.current
      if (cur) {
        if (!isTerminalCall(cur.status)) void fetchCallState(cur.id)
        return
      }
      void get<{ call: CallRecord | null; livekitConfigured?: boolean }>('/api/v1/calls')
        .then(res => {
          if (
            res?.call &&
            !callRef.current &&
            !ignoredCallIdsRef.current.has(res.call.id) &&
            !isTerminalCall(res.call.status)
          ) {
            setMinimized(false)
            setCall(res.call)
          }
        })
        .catch(() => {})
    }
    const id = window.setInterval(tick, pollMs)
    return () => window.clearInterval(id)
  }, [call, fetchCallState, isStaff])

  // Clock tick while call overlay is open + 45s ring timeout for caller
  useEffect(() => {
    if (!call) return
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [call])

  useEffect(() => {
    if (!call) return
    if (call.status === 'ringing' && isCaller && nowMs - Date.parse(call.createdAt) > RING_TIMEOUT_MS) {
      void sendAction('timeout', call.id)
    }
  }, [call, isCaller, nowMs, sendAction])

  // Answered on my phone or in another tab: stop ringing here. Joining as well would throw that device out of the call.
  useEffect(() => {
    if (elsewhere) resetOverlay()
  }, [elsewhere, resetOverlay])

  // Ringtone while incoming ring is shown
  useEffect(() => {
    if (incoming) {
      if (!ringStopRef.current) ringStopRef.current = startRingtone()
    } else {
      stopRing()
    }
  }, [incoming, stopRing])

  // Trigger LiveKit connect when user is in the call and has credentials
  useEffect(() => {
    if (!call || isTerminalCall(call.status) || !inCall) return
    if (!livekit) {
      void fetchCallState(call.id)
      return
    }
    void connectToLiveKit(call, livekit)
  }, [call, connectToLiveKit, fetchCallState, inCall, livekit])

  // Auto-close overlay shortly after terminal status
  useEffect(() => {
    if (!call || !isTerminalCall(call.status)) return
    stopRing()
    void disconnectRoom()
    if (dismissTimerRef.current === null) {
      dismissTimerRef.current = window.setTimeout(() => resetOverlay(), 1500)
    }
  }, [call, disconnectRoom, resetOverlay, stopRing])

  // Cleanup on unmount / page unload
  useEffect(() => {
    const onUnload = () => {
      const cur = callRef.current
      if (cur && heldCallIdsRef.current.has(cur.id) && !isTerminalCall(cur.status)) {
        try {
          navigator.sendBeacon?.(
            '/api/v1/calls',
            new Blob([JSON.stringify({ action: 'end', callId: cur.id })], { type: 'application/json' }),
          )
        } catch {
          /* ignore */
        }
      }
    }
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      stopRing()
      void disconnectRoom()
    }
  }, [disconnectRoom, stopRing])

  const toggleMute = async () => {
    const room = roomRef.current
    const next = !muted
    setMuted(next)
    if (room) {
      try {
        await room.localParticipant.setMicrophoneEnabled(!next)
      } catch (err: any) {
        setMuted(!next)
        toast.error(err?.message || 'Could not toggle microphone')
      }
    }
  }

  const toggleVideo = async () => {
    const room = roomRef.current
    const nextOff = !videoOff
    setVideoOff(nextOff)
    if (room) {
      try {
        await room.localParticipant.setCameraEnabled(!nextOff)
      } catch (err: any) {
        setVideoOff(!nextOff)
        toast.error(err?.message || 'Camera access blocked')
      }
    }
  }

  const toggleScreenShare = async () => {
    const room = roomRef.current
    if (!room) return
    const next = !screenOn
    try {
      await room.localParticipant.setScreenShareEnabled(next)
      setScreenOn(next)
    } catch (err: any) {
      setScreenOn(false)
      if (next) toast.error(err?.message || 'Screen share cancelled')
    }
  }

  const unlockAudio = async () => {
    const room = roomRef.current
    if (!room) return
    try {
      await room.startAudio()
      setNeedsAudioUnlock(false)
    } catch {
      /* ignore */
    }
  }

  if (!isStaff || typeof document === 'undefined') return null

  const statusText = (() => {
    if (!call) return ''
    if (isTerminalCall(call.status)) return ENDED_LABELS[call.status] || 'Call ended'
    if (incoming) {
      return `Incoming ${group ? 'group ' : ''}${call.video ? 'video' : 'voice'} call`
    }
    if (media === 'failed') return mediaError || 'Connection failed'
    if (media === 'reconnecting') return 'Reconnecting…'
    if (call.status === 'ringing') return 'Ringing…'
    if (call.answeredAt) return fmtClock((nowMs - Date.parse(call.answeredAt)) / 1000)
    return media === 'connected' ? 'Connected' : 'Connecting…'
  })()

  const canManageIntegrations = can('admin', 'edit')
  const canConfigureLiveKit = canManageIntegrations || canPrintReceptionQr(me) || isOfficeAdminUser(me)

  const saveAndTestLiveKit = async () => {
    setLkBusy(true)
    setLkFeedback(null)
    try {
      await patch('/api/v1/settings/livekit', {
        url: lkUrl.trim(),
        apiKey: lkKey.trim(),
        apiSecret: lkSecret.trim(),
      })
      const testRes = await post<{ ok?: boolean; error?: string; latencyMs?: number }>('/api/v1/settings/livekit', {})
      if (testRes?.ok) {
        setLkFeedback({
          ok: true,
          text: `Call server connected${typeof testRes.latencyMs === 'number' ? ` (${testRes.latencyMs}ms)` : ''}. Calls are now live across Web, iOS & Android.`,
        })
        toast.ok('Calling connected: voice & video calls are live')
      } else {
        setLkFeedback({ ok: false, text: testRes?.error || 'Saved, but connection handshake failed.' })
      }
    } catch (err: any) {
      setLkFeedback({ ok: false, text: err?.message || 'Could not save the call server settings' })
    } finally {
      setLkBusy(false)
    }
  }

  return createPortal(
    <>
      <div ref={audioHostRef} className="hidden" aria-hidden="true" />

      {/* LiveKit not configured modal */}
      {unconfiguredNotice && (
        <div
          className="fixed inset-0 z-[230] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px] no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Calling is not set up yet"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-5 text-[var(--bw-ink)] shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#2f5f8f] text-white">
                {unconfiguredNotice.video ? <Video size={20} /> : <Phone size={20} />}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="m-0 text-base font-bold">Calling is not set up yet</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--bw-muted)]">
                  {canConfigureLiveKit ? 'Enter the call server address, key and secret to turn on voice and video calls on web and phones.' : 'Ask the Owner, Manager or Office Admin to turn on voice and video calls.'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => {
                  setUnconfiguredNotice(null)
                  setLkQuickOpen(false)
                  setLkFeedback(null)
                }}
                className="flex size-8 shrink-0 items-center justify-center rounded-full border-0 bg-[var(--bw-soft)] text-[var(--bw-ink)] cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {canConfigureLiveKit && lkQuickOpen && (
              <div className="mt-3.5 space-y-2.5 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3">
                <input
                  type="text"
                  value={lkUrl}
                  onChange={e => setLkUrl(e.target.value)}
                  placeholder="Call server address (wss://…)"
                  className="input w-full text-xs"
                />
                <input
                  type="text"
                  value={lkKey}
                  onChange={e => setLkKey(e.target.value)}
                  placeholder="Key"
                  className="input w-full text-xs"
                />
                <input
                  type="password"
                  value={lkSecret}
                  onChange={e => setLkSecret(e.target.value)}
                  placeholder="Secret"
                  className="input w-full text-xs"
                />
                {lkFeedback && (
                  <div
                    className={`rounded-lg px-2.5 py-2 text-xs font-medium ${
                      lkFeedback.ok
                        ? 'bg-[#ecfdf5] text-[#166534] border border-[#bbf7d0]'
                        : 'bg-[#fff1f2] text-[#9f1239] border border-[#fecdd3]'
                    }`}
                  >
                    {lkFeedback.text}
                  </div>
                )}
                <button
                  type="button"
                  disabled={lkBusy || !lkUrl.trim() || !lkKey.trim() || !lkSecret.trim()}
                  onClick={() => void saveAndTestLiveKit()}
                  className="btn green sm w-full"
                >
                  {lkBusy ? 'Connecting & testing…' : 'Save and test'}
                </button>
              </div>
            )}

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="btn outline sm"
                onClick={() => {
                  setUnconfiguredNotice(null)
                  setLkQuickOpen(false)
                  setLkFeedback(null)
                }}
              >
                Close
              </button>
              {canConfigureLiveKit && !lkQuickOpen && (
                <button
                  type="button"
                  className="btn outline sm"
                  onClick={() => setLkQuickOpen(true)}
                >
                  <Settings size={14} /> Quick Connect Here
                </button>
              )}
              {canManageIntegrations && (
                <button
                  type="button"
                  className="btn green sm"
                  onClick={() => {
                    setUnconfiguredNotice(null)
                    setLkQuickOpen(false)
                    nav('/admin/integrations?open=livekit')
                  }}
                >
                  <Settings size={14} /> Open Integrations
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Incoming Ring Card */}
      {call && incoming && (
        <div
          className="fixed left-3 right-3 sm:left-auto sm:right-5 z-[225] sm:w-[360px] rounded-2xl border-2 border-[#58bbf0]/60 bg-[#2f5f8f] p-4 text-white shadow-[0_24px_60px_rgba(12,26,37,0.55)] no-print"
          style={{ top: 'calc(72px + env(safe-area-inset-top, 0px))' }}
          role="alertdialog"
          aria-label={`Incoming call from ${peerTitle}`}
        >
          <div className="flex items-center gap-3.5">
            <div className="relative flex size-13 shrink-0 items-center justify-center rounded-full bg-[#35658f] text-base font-bold text-white ring-4 ring-[#58bbf0]/25 animate-pulse">
              {initialsOf(peerTitle)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#c9e9fb]">
                {statusText}
              </div>
              <div className="truncate text-[16px] font-bold text-white">{peerTitle}</div>
              {group && (
                <div className="truncate text-xs text-white/70">Started by {call.callerName}</div>
              )}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void sendAction('decline', call.id)}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border-0 bg-[#dc2626] px-4 text-[13.5px] font-semibold text-white hover:bg-[#b91c1c] cursor-pointer"
            >
              <PhoneOff size={16} /> Decline
            </button>
            <button
              type="button"
              onClick={() => void sendAction('accept', call.id)}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border-0 bg-[#16a34a] px-4 text-[13.5px] font-semibold text-white hover:bg-[#15803d] cursor-pointer"
            >
              {call.video ? <Video size={16} /> : <Phone size={16} />} Answer
            </button>
          </div>
        </div>
      )}

      {/* Minimized Floating Call Pill */}
      {call && !incoming && minimized && (
        <div
          className="fixed left-3 right-3 sm:left-auto sm:right-5 z-[220] flex sm:w-auto max-w-[calc(100vw-24px)] items-center gap-2.5 rounded-full border border-[#58bbf0]/45 bg-[#2f5f8f] py-2 pl-3 pr-2 text-white shadow-[0_18px_44px_rgba(12,26,37,0.45)] no-print"
          style={{ top: 'calc(70px + env(safe-area-inset-top, 0px))' }}
          role="region"
          aria-label="Active call bar"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#16a34a] text-white">
            {call.video ? <Video size={15} /> : <Phone size={15} />}
          </span>
          <div className="min-w-0 flex-1 pr-1">
            <div className="truncate text-[13px] font-semibold leading-tight">{peerTitle}</div>
            <div className="text-[11px] font-medium text-[#c9e9fb]">{statusText}</div>
          </div>
          <button
            type="button"
            aria-label={muted ? 'Unmute' : 'Mute'}
            onClick={() => void toggleMute()}
            className={`flex size-9 shrink-0 items-center justify-center rounded-full border-0 cursor-pointer ${
              muted ? 'bg-white text-[#162b3d]' : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            {muted ? <MicOff size={15} /> : <Mic size={15} />}
          </button>
          <button
            type="button"
            aria-label="Expand call"
            onClick={() => setMinimized(false)}
            className="flex size-9 shrink-0 items-center justify-center rounded-full border-0 bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <Maximize2 size={15} />
          </button>
          <button
            type="button"
            aria-label="End call"
            onClick={() => void sendAction('end', call.id)}
            className="flex size-9 shrink-0 items-center justify-center rounded-full border-0 bg-[#dc2626] text-white hover:bg-[#b91c1c] cursor-pointer"
          >
            <PhoneOff size={15} />
          </button>
        </div>
      )}

      {/* Full-Screen Active Call Stage */}
      {call && !incoming && !minimized && (
        <div
          className="fixed inset-0 z-[220] flex flex-col bg-[#2f5f8f] text-white no-print"
          style={{
            paddingTop: 'max(16px, env(safe-area-inset-top, 0px))',
            paddingBottom: 'max(20px, env(safe-area-inset-bottom, 0px))',
          }}
          role="dialog"
          aria-modal="true"
          aria-label={`Call with ${peerTitle}`}
        >
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-3 px-4 sm:px-6 pb-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-block size-2 rounded-full bg-[#22c55e] animate-pulse" />
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#c9e9fb]">
                  SWK LiveKit {call.video ? 'HD Video' : 'Voice'}
                </span>
              </div>
              <h2 className="m-0 mt-0.5 truncate text-lg font-bold text-white">{peerTitle}</h2>
              <div className="text-xs text-white/70">
                {statusText}
                {peers.length > 0 && ` · ${peers.length + 1} in call`}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {needsAudioUnlock && (
                <button
                  type="button"
                  onClick={() => void unlockAudio()}
                  className="flex items-center gap-1.5 rounded-full border-0 bg-[#f59e0b] px-3 py-1.5 text-xs font-bold text-[#162b3d] cursor-pointer"
                >
                  <Volume2 size={14} /> Enable audio
                </button>
              )}
              <button
                type="button"
                aria-label="Minimize call"
                onClick={() => setMinimized(true)}
                className="flex size-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <Minimize2 size={17} />
              </button>
            </div>
          </header>

          {/* Main Video / Participant Stage */}
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 sm:px-6 py-2">
            {peers.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-4 text-center">
                <div className="flex size-28 items-center justify-center rounded-full bg-[#35658f] text-3xl font-bold text-white ring-8 ring-[#58bbf0]/15">
                  {initialsOf(peerTitle)}
                </div>
                <div>
                  <div className="text-xl font-bold">{peerTitle}</div>
                  <div className="mt-1 text-sm text-white/70">{statusText}</div>
                  {mediaError && (
                    <div className="mt-2 max-w-md rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                      {mediaError}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div
                className={`grid h-full w-full max-w-6xl gap-3 ${
                  peers.length === 1
                    ? 'grid-cols-1'
                    : peers.length <= 4
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {peers.map(p => {
                  const activeVideo = p.screenTrack || p.videoTrack
                  return (
                    <div
                      key={p.sid}
                      className={`relative flex min-h-[200px] items-center justify-center overflow-hidden rounded-2xl border bg-[#35658f] ${
                        p.speaking ? 'border-[#58bbf0] ring-2 ring-[#58bbf0]/45' : 'border-white/10'
                      }`}
                    >
                      {activeVideo ? (
                        <LiveVideoElement
                          track={activeVideo}
                          className={`h-full w-full ${p.screenTrack ? 'object-contain bg-black' : 'object-cover'}`}
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-3">
                          <div className="flex size-20 items-center justify-center rounded-full bg-[#35658f] text-2xl font-bold text-white">
                            {initialsOf(p.name)}
                          </div>
                          <div className="text-sm font-semibold text-white">{p.name}</div>
                        </div>
                      )}
                      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
                        <span>{p.name}</span>
                        {p.screenTrack && <span className="text-[#c9e9fb]">· Screen</span>}
                        {p.audioMuted && <MicOff size={12} className="text-red-400" />}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Local Self-View PiP */}
            {localVideoTrack && !videoOff && (
              <div className="absolute bottom-4 right-5 h-36 w-28 sm:h-44 sm:w-32 overflow-hidden rounded-2xl border-2 border-white/25 bg-black shadow-2xl">
                <LiveVideoElement
                  track={localVideoTrack}
                  mirror
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-1.5 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  You
                </span>
              </div>
            )}
          </div>

          {/* Bottom Controls Bar */}
          <footer className="flex items-center justify-center gap-3 sm:gap-4 px-4 pt-3">
            <button
              type="button"
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
              onClick={() => void toggleMute()}
              className={`flex size-13 items-center justify-center rounded-full border-0 transition cursor-pointer ${
                muted ? 'bg-white text-[#162b3d]' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? <MicOff size={21} /> : <Mic size={21} />}
            </button>

            <button
              type="button"
              aria-label={videoOff ? 'Turn camera on' : 'Turn camera off'}
              onClick={() => void toggleVideo()}
              className={`flex size-13 items-center justify-center rounded-full border-0 transition cursor-pointer ${
                !videoOff ? 'bg-white text-[#162b3d]' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
              title={videoOff ? 'Turn camera on' : 'Turn camera off'}
            >
              {videoOff ? <VideoOff size={21} /> : <Video size={21} />}
            </button>

            <button
              type="button"
              aria-label={screenOn ? 'Stop screen share' : 'Share screen'}
              onClick={() => void toggleScreenShare()}
              className={`hidden sm:flex size-13 items-center justify-center rounded-full border-0 transition cursor-pointer ${
                screenOn ? 'bg-[#58bbf0] text-[#162b3d]' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
              title={screenOn ? 'Stop sharing screen' : 'Share screen'}
            >
              {screenOn ? <MonitorOff size={21} /> : <MonitorUp size={21} />}
            </button>

            <button
              type="button"
              aria-label="End call"
              onClick={() => void sendAction('end', call.id)}
              className="flex h-13 items-center justify-center gap-2 rounded-full border-0 bg-[#dc2626] px-6 text-sm font-bold text-white shadow-lg hover:bg-[#b91c1c] cursor-pointer"
              title="End call"
            >
              <PhoneOff size={20} />
              <span>End</span>
            </button>
          </footer>
        </div>
      )}
    </>,
    document.body,
  )
}
