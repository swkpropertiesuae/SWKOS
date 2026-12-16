import { AndroidAudioTypePresets, AudioSession } from '@livekit/react-native';
import type { MediaStreamTrack as RNMediaStreamTrack } from '@livekit/react-native-webrtc';
import { MediaStream } from '@livekit/react-native-webrtc';
import { AudioPresets, ConnectionState, Room, RoomEvent, Track, VideoPresets, type Participant, type RoomConnectOptions } from 'livekit-client';
import { PermissionsAndroid, Platform, type Permission } from 'react-native';

import type { CallMedia, CallMediaHandlers, CallPeer, CallRecord, LiveKitJoin } from './types';

export const callsSupported = true;

export class CallMediaError extends Error {
  code: 'PERMISSION_DENIED' | 'LIVEKIT_CONNECT_FAILED';
  constructor(code: 'PERMISSION_DENIED' | 'LIVEKIT_CONNECT_FAILED', message: string) {
    super(message);
    this.name = 'CallMediaError';
    this.code = code;
  }
}

async function ensureAndroidCallPermissions(video: boolean): Promise<void> {
  if (Platform.OS !== 'android') return;
  const req: Permission[] = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
  if (video) req.push(PermissionsAndroid.PERMISSIONS.CAMERA);
  const results = await PermissionsAndroid.requestMultiple(req);
  const micOk = results[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
  const camOk = !video || results[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED;
  if (!micOk || !camOk) {
    throw new CallMediaError(
      'PERMISSION_DENIED',
      video
        ? 'Allow Camera and Microphone access in Android Settings to join video calls.'
        : 'Allow Microphone access in Android Settings to join voice calls.',
    );
  }
}

/**
 * Configure Android AudioManager into communication mode BEFORE starting the audio session or connecting WebRTC.
 * This engages hardware acoustic echo cancellation (AEC), noise suppression, and proper call routing so voice
 * does not glitch, echo, or switch outputs mid-stream.
 */
async function configureAndroidCallAudio(video: boolean): Promise<void> {
  if (Platform.OS !== 'android') return;
  await AudioSession.configureAudio({
    android: {
      preferredOutputList: video
        ? ['bluetooth', 'headset', 'speaker', 'earpiece']
        : ['bluetooth', 'headset', 'earpiece', 'speaker'],
      audioTypeOptions: {
        ...AndroidAudioTypePresets.communication,
        manageAudioFocus: true,
        audioMode: 'inCommunication',
        audioFocusMode: 'gainTransient',
        audioAttributesUsageType: 'voiceCommunication',
        audioAttributesContentType: 'speech',
        audioStreamType: 'voiceCall',
        forceHandleAudioRouting: true,
      },
    },
  }).catch(() => {});
}

/**
 * Loudspeaker when `on` is true; otherwise prefer connected Bluetooth/wired headset before falling back to earpiece
 * so turning off speaker never hijacks a connected headset.
 */
async function selectCallSpeaker(on: boolean): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    if (on) {
      await AudioSession.selectAudioOutput('speaker');
      return;
    }
    const outputs = await AudioSession.getAudioOutputs().catch(() => [] as string[]);
    const preferred =
      outputs.find((d) => d === 'bluetooth') ??
      outputs.find((d) => d === 'headset') ??
      outputs.find((d) => d === 'earpiece') ??
      'earpiece';
    await AudioSession.selectAudioOutput(preferred);
  } catch {
    /* ignore audio route errors on unsupported OEMs */
  }
}

const CONNECT_BASE_OPTS: RoomConnectOptions = {
  autoSubscribe: true,
  maxRetries: 3,
  peerConnectionTimeout: 18_000,
};

/**
 * Connect to LiveKit SFU with automatic TURN/TLS relay fallback.
 * On strict corporate Wi-Fi or UAE mobile networks where direct UDP ICE candidates are blocked or stalled,
 * forcing `iceTransportPolicy: 'relay'` routes media cleanly over TURN/TLS (TCP 443).
 */
async function connectRoomWithRelayFallback(room: Room, url: string, token: string): Promise<void> {
  try {
    await room.connect(url, token, CONNECT_BASE_OPTS);
  } catch (firstErr) {
    // Clean up any half-open state before retrying via forced TURN relay.
    await room.disconnect(true).catch(() => {});
    try {
      await room.connect(url, token, {
        ...CONNECT_BASE_OPTS,
        rtcConfig: { iceTransportPolicy: 'relay' },
      });
    } catch (relayErr) {
      throw relayErr instanceof Error ? relayErr : firstErr;
    }
  }
}

/**
 * One member's side of a real-time LiveKit call (SFU): each phone publishes one stream and
 * subscribes to remote streams, with Opus RED/DTX packet-loss recovery and TURN relay fallback
 * for strict UAE office/mobile networks.
 */
export function createCallMedia(call: CallRecord, lk: LiveKitJoin, meId: string, h: CallMediaHandlers): CallMedia {
  // Instance-scoped stream URL map (never leaks across back-to-back calls).
  const urlByTrack = new Map<string, string>();
  const streamUrlOf = (p: Participant): string | null => {
    const pub = p.getTrackPublication(Track.Source.Camera);
    const track = pub?.track;
    if (!track || pub.isMuted) return null;
    const key = track.mediaStreamTrack.id;
    let url = urlByTrack.get(key);
    if (!url) {
      url = new MediaStream([track.mediaStreamTrack as unknown as RNMediaStreamTrack]).toURL();
      urlByTrack.set(key, url);
    }
    return url;
  };

  // NOTE: `adaptiveStream` MUST be `false` when rendering via raw `<RTCView>` (without LiveKit's HTMLVideoElement
  // attach/ResizeObserver), otherwise LiveKit SFU pauses remote video layers thinking no view is visible.
  const room = new Room({
    adaptiveStream: false,
    dynacast: true,
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
    videoCaptureDefaults: {
      resolution: VideoPresets.h540.resolution,
      facingMode: 'user',
    },
    publishDefaults: {
      audioPreset: AudioPresets.speech,
      red: true, // RFC 2198 Opus redundant audio: masks packet loss & jitter so voice doesn't break up
      dtx: true, // Discontinuous transmission: reduces upstream bandwidth & glitching during silence
      videoCodec: 'vp8',
      videoEncoding: VideoPresets.h540.encoding,
      simulcast: false, // Single clean mobile stream prevents Android encoder CPU contention with audio
    },
  });

  let stopped = false;
  let audioSessionStarted = false;

  const dropTrackUrl = (track?: { mediaStreamTrack?: { id?: string } }) => {
    const id = track?.mediaStreamTrack?.id;
    if (id) urlByTrack.delete(id);
  };

  const report = () => {
    if (stopped) return;
    const peers: CallPeer[] = [...room.remoteParticipants.values()]
      .filter((p) => p.identity !== meId)
      .map((p) => ({ peerId: p.sid, userId: p.identity, name: p.name || 'Teammate', streamUrl: streamUrlOf(p), connected: true }));
    h.onPeers(peers);
    const accepted = h.isAccepted ? h.isAccepted() : call.status === 'accepted';
    if (room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting) h.onState('reconnecting');
    else if (room.state === ConnectionState.Connected && (peers.length > 0 || accepted)) h.onState('connected');
    else h.onState('connecting');
  };
  const reportLocal = () => {
    if (stopped) return;
    const url = call.video ? streamUrlOf(room.localParticipant) : null;
    h.onLocalStream(url);
  };

  room
    .on(RoomEvent.Connected, report)
    .on(RoomEvent.ConnectionStateChanged, report)
    .on(RoomEvent.ParticipantConnected, report)
    .on(RoomEvent.ParticipantDisconnected, report)
    .on(RoomEvent.TrackSubscribed, report)
    .on(RoomEvent.TrackUnsubscribed, (track) => {
      dropTrackUrl(track);
      report();
    })
    .on(RoomEvent.TrackMuted, () => {
      report();
      reportLocal();
    })
    .on(RoomEvent.TrackUnmuted, () => {
      report();
      reportLocal();
    })
    .on(RoomEvent.LocalTrackPublished, reportLocal)
    .on(RoomEvent.LocalTrackUnpublished, (pub) => {
      dropTrackUrl(pub.track);
      reportLocal();
    })
    .on(RoomEvent.Reconnecting, report)
    .on(RoomEvent.SignalReconnecting, report)
    .on(RoomEvent.Reconnected, report)
    .on(RoomEvent.Disconnected, () => {
      if (!stopped) h.onState('failed');
    });

  const cleanupAudioSession = async () => {
    if (audioSessionStarted) {
      audioSessionStarted = false;
      await AudioSession.stopAudioSession().catch(() => {});
    }
  };

  return {
    async start() {
      if (stopped) return;
      h.onState('connecting');
      // 1. Request Android runtime mic/camera permissions BEFORE starting foreground mic service or connecting.
      await ensureAndroidCallPermissions(call.video);
      if (stopped) return;
      h.onPermissionsGranted?.();

      // 2. Configure & start LiveKit's communication audio session BEFORE connecting WebRTC.
      if (Platform.OS === 'android') {
        await configureAndroidCallAudio(call.video);
        await AudioSession.startAudioSession().catch(() => {});
        audioSessionStarted = true;
      }
      if (stopped) {
        await cleanupAudioSession();
        return;
      }

      // 3. Connect to the LiveKit room (automatic TURN/TLS relay fallback if direct UDP is blocked).
      try {
        await connectRoomWithRelayFallback(room, lk.url, lk.token);
      } catch (err) {
        await cleanupAudioSession();
        throw new CallMediaError(
          'LIVEKIT_CONNECT_FAILED',
          err instanceof Error && err.message ? err.message : 'Could not reach the LiveKit calling server.',
        );
      }
      if (stopped) {
        await room.disconnect(true).catch(() => {});
        await cleanupAudioSession();
        return;
      }

      // 4. Publish local audio (and video if video call) with speech-optimized echo cancellation & RED.
      try {
        await room.localParticipant.setMicrophoneEnabled(true, {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        });
        if (stopped) {
          await room.disconnect(true).catch(() => {});
          await cleanupAudioSession();
          return;
        }
        if (call.video) {
          await room.localParticipant.setCameraEnabled(true, {
            resolution: VideoPresets.h540.resolution,
            facingMode: 'user',
          });
        }
      } catch (err) {
        await room.disconnect(true).catch(() => {});
        await cleanupAudioSession();
        const msg = err instanceof Error ? err.message : '';
        const isPerm = /permission|denied|notallowed|blocked/i.test(msg);
        throw new CallMediaError(
          isPerm ? 'PERMISSION_DENIED' : 'LIVEKIT_CONNECT_FAILED',
          isPerm
            ? call.video
              ? 'Allow Camera and Microphone access in Settings to join video calls.'
              : 'Allow Microphone access in Settings to join voice calls.'
            : msg || 'Could not start call audio.',
        );
      }
      if (stopped) {
        await room.disconnect(true).catch(() => {});
        await cleanupAudioSession();
        return;
      }
      reportLocal();
      report();
    },
    setMuted(muted) {
      void room.localParticipant.setMicrophoneEnabled(!muted).catch(() => {});
    },
    setVideoOff(off) {
      void room.localParticipant
        .setCameraEnabled(!off, !off ? { resolution: VideoPresets.h540.resolution, facingMode: 'user' } : undefined)
        .then(reportLocal)
        .catch(() => {});
    },
    setSpeaker(on) {
      void selectCallSpeaker(on);
    },
    flipCamera() {
      const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      (track?.mediaStreamTrack as unknown as { _switchCamera?: () => void } | undefined)?._switchCamera?.();
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      room.removeAllListeners();
      h.onPeers([]);
      h.onLocalStream(null);
      urlByTrack.clear();
      await room.disconnect(true).catch(() => {});
      await cleanupAudioSession();
    },
  };
}
