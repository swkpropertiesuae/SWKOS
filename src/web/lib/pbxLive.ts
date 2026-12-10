import { buildStreamUrl } from './chatLive'

export interface PbxExtensionInfo {
  id: number
  user_id: number
  extension_no: string
  pbx_id: string
  sip_login: string
  display_name: string
  caller_id: string
  recording_enabled: boolean
  is_default_responsible: boolean
  is_online: boolean
  active: boolean
  has_webrtc_key: boolean
  webrtc_key_expires_at: string | null
  updated_at: string
  user_name?: string
  user_email?: string
  designation?: string
}

export interface PbxDirectoryEntry {
  user_id: number
  name: string
  email: string
  designation: string
  extension_no: string | null
  sip_login: string | null
  display_name: string
  caller_id: string
  is_online: boolean
  has_extension: boolean
}

export interface PbxCallRow {
  id: number
  pbx_call_id: string
  call_id_with_rec: string | null
  direction: 'in' | 'out' | 'internal'
  event_state: 'ringing' | 'answered' | 'ended'
  caller_id: string
  called_did: string
  destination: string
  internal_ext: string
  user_id: number | null
  user_name: string
  contact_name: string
  party_id: number | null
  lead_id: number | null
  is_vault_masked: boolean
  vault_lead_id: number | null
  vault_ref: string
  disposition: string
  duration_sec: number
  is_recorded: boolean
  has_recording: boolean
  started_at: string
  answered_at: string | null
  ended_at: string | null
  notes: string
}

export interface PbxSmsThread {
  phone: string
  display_phone?: string
  contact_name: string
  party_id: number | null
  lead_id: number | null
  is_vault_masked?: boolean
  vault_lead_id?: number | null
  vault_ref?: string
  last_body: string
  last_direction: 'in' | 'out'
  last_status: string
  last_at: string
  count: number
}

export interface PbxSmsMessage {
  id: number
  direction: 'in' | 'out'
  phone: string
  display_phone?: string
  sender_id: string
  body: string
  status: string
  cost: number | null
  parts: number | null
  error: string | null
  user_id: number | null
  user_name?: string | null
  contact_name: string | null
  party_id: number | null
  lead_id: number | null
  is_vault_masked?: boolean
  vault_lead_id?: number | null
  vault_ref?: string
  created_at: string
}

export interface PbxLiveEvent {
  type:
    | 'connected'
    | 'call_start'
    | 'call_ringing'
    | 'call_out_start'
    | 'call_answered'
    | 'call_ended'
    | 'call_record_ready'
    | 'sms_received'
    | 'sms_sent'
    | 'extension_status'
  call?: PbxCallRow
  sms?: PbxSmsMessage
  at: string
}

type Listener = (e: PbxLiveEvent) => void

const listeners = new Set<Listener>()
let es: EventSource | null = null
let reconnectTimer: number | null = null
let connecting = false
let backoffMs = 1500
let onlineBound = false

async function connect() {
  if (connecting || es || listeners.size === 0 || typeof window === 'undefined') return
  connecting = true
  try {
    const url = await buildStreamUrl('/api/pbx/stream')
    if (listeners.size === 0) return
    const src = new EventSource(url, { withCredentials: true })
    es = src
    src.addEventListener('pbx', (ev) => {
      backoffMs = 1500
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as PbxLiveEvent
        for (const fn of listeners) fn(parsed)
      } catch {
        /* ignore malformed frame */
      }
    })
    src.onerror = () => {
      try { src.close() } catch { /* ignore */ }
      if (es === src) es = null
      if (listeners.size > 0 && reconnectTimer === null) {
        const delay = backoffMs
        backoffMs = Math.min(30_000, backoffMs * 2)
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null
          void connect()
        }, delay)
      }
    }
  } finally {
    connecting = false
  }
}

export function subscribePbx(fn: Listener): () => void {
  listeners.add(fn)
  if (!onlineBound && typeof window !== 'undefined') {
    onlineBound = true
    window.addEventListener('online', () => {
      backoffMs = 1500
      void connect()
    })
  }
  void connect()
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0) {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      if (es) {
        try { es.close() } catch { /* ignore */ }
        es = null
      }
    }
  }
}
