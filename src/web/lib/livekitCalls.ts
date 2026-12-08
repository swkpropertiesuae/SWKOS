import { post } from './api'

export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'missed' | 'cancelled' | 'ended'

export interface CallRecord {
  id: string
  roomId: string
  video: boolean
  callerId: string
  callerName: string
  calleeId: string
  calleeName: string
  status: CallStatus
  createdAt: string
  answeredAt?: string
  endedAt?: string
  threadId?: number
  group?: {
    channel: string
    title: string
    invitees: { id: string; name: string; invitedAt?: string }[]
    joined: string[]
    declined: string[]
  }
}

export interface LiveKitJoin {
  url: string
  token: string
  room: string
}

export interface CallActionResponse {
  ok: boolean
  call: CallRecord | null
  livekit?: LiveKitJoin | null
  livekitConfigured?: boolean
  joinedExisting?: boolean
}

export type CallCommand =
  | { type: 'open'; call: CallRecord; livekit: LiveKitJoin | null; livekitConfigured: boolean; autoAnswer?: boolean }
  | { type: 'open-by-id'; callId: string; autoAnswer?: boolean }
  | { type: 'unconfigured'; video: boolean }

type Listener = (cmd: CallCommand) => void
const listeners = new Set<Listener>()

export function subscribeCallCommands(fn: Listener): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

function dispatch(cmd: CallCommand) {
  for (const fn of listeners) fn(cmd)
}

export const isTerminalCall = (s: string) => s !== 'ringing' && s !== 'accepted'

/**
 * Starts (or joins an active) LiveKit voice/video call from Web Inside Chat, ChatDock, or staff directory.
 */
export async function startLiveKitCall(opts: {
  threadId?: number
  calleeId?: string
  channel?: string
  title?: string
  video: boolean
}): Promise<CallActionResponse> {
  const res = await post<CallActionResponse>('/api/v1/calls', {
    action: 'start',
    video: opts.video,
    ...(opts.threadId ? { threadId: opts.threadId } : {}),
    ...(opts.calleeId ? { calleeId: opts.calleeId } : {}),
    ...(opts.channel ? { channel: opts.channel } : {}),
    ...(opts.title ? { title: opts.title } : {}),
  })
  if (res.livekitConfigured === false || !res.livekit) {
    // Cancel the just-created ringing call immediately so the callee does not get a dead ring.
    if (res.call?.id && !res.joinedExisting) {
      void post('/api/v1/calls', { action: 'cancel', callId: res.call.id }).catch(() => {})
    }
    dispatch({ type: 'unconfigured', video: opts.video })
    return res
  }
  if (res.call) {
    dispatch({
      type: 'open',
      call: res.call,
      livekit: res.livekit,
      livekitConfigured: true,
    })
  }
  return res
}

export function openLiveKitCall(callId: string, autoAnswer = false) {
  dispatch({ type: 'open-by-id', callId, autoAnswer })
}
