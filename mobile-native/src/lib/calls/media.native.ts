import { AndroidAudioTypePresets, AudioSession } from '@livekit/react-native';
import type { MediaStreamTrack as RNMediaStreamTrack } from '@livekit/react-native-webrtc';
import { MediaStream } from '@livekit/react-native-webrtc';
import { AudioPresets, ConnectionState, Room, RoomEvent, Track, VideoPresets, type Participant, type RoomConnectOptions } from 'livekit-client';
import { PermissionsAndroid, Platform, type Permission } from 'react-native';

import { setNativeSpeaker } from './native-ring';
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

const CONNECT_BASE_OPTS: RoomConnectOptions = {
  autoSubscribe: true,
  maxRetries: 3,
  peerConnectionTimeout: 18_000,
};

async function connectRoomWithRelayFallback(room: Room, url: string, token: string): Promise<void> {
  try {
    await room.connect(url, token, CONNECT_BASE_OPTS);
  } catch (firstErr) {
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
 * subscribes to remote streams, with Opus RED/DTX packet-loss recovery and TURN relay fallback.
 */
export function createCallMedia(call: CallRecord, lk: LiveKitJoin, meId: string, h: CallMediaHandlers): CallMedia {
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
      red: true,
      dtx: true,
      videoCodec: 'vp8',
      videoEncoding: VideoPresets.h540.encoding,
      simulcast: false,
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
    if (room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting) h.onState('reconnecting');
    else if (room.state === ConnectionState.Connected && (peers.length > 0 || call.status === 'accepted')) h.onState('connected');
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
    .on(RoomEvent.Disconnected, () => !stopped && h.onState('failed'));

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
      await ensureAndroidCallPermissions(call.video);
      if (stopped) return;

      if (Platform.OS === 'android') {
        await configureAndroidCallAudio(call.video);
        await AudioSession.startAudioSession().catch(() => {});
        audioSessionStarted = true;
      }
      if (stopped) {
        await cleanupAudioSession();
        return;
      }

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
      if (Platform.OS !== 'android') setNativeSpeaker(call.video);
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
      if (Platform.OS === 'android') {
        void (async () => {
          if (on) {
            await AudioSession.selectAudioOutput('speaker').catch(() => {});
            return;
          }
          const outputs = await AudioSession.getAudioOutputs().catch(() => [] as string[]);
          const preferred =
            outputs.find((d) => d === 'bluetooth') ??
            outputs.find((d) => d === 'headset') ??
            outputs.find((d) => d === 'earpiece') ??
            'earpiece';
          await AudioSession.selectAudioOutput(preferred).catch(() => {});
        })();
      } else {
        setNativeSpeaker(on);
      }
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
