import type { MediaStreamTrack as RNMediaStreamTrack } from '@livekit/react-native-webrtc';
import { MediaStream } from '@livekit/react-native-webrtc';
import { ConnectionState, Room, RoomEvent, Track, type Participant } from 'livekit-client';

import { setNativeSpeaker } from './native-ring';
import type { CallMedia, CallMediaHandlers, CallPeer, CallRecord, LiveKitJoin } from './types';

export const callsSupported = true;

// One stream URL per camera track, so re-renders don't recreate the video surface.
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

/**
 * One member's side of a call through the self-hosted LiveKit server (SFU): each phone sends one
 * stream up and receives the others, so group size is not limited by the phone, and LiveKit's TURN
 * relay gets through strict Wi-Fi. The system call UI (native-ring) owns the audio session.
 */
export function createCallMedia(call: CallRecord, lk: LiveKitJoin, meId: string, h: CallMediaHandlers): CallMedia {
  const room = new Room({ adaptiveStream: { pixelDensity: 'screen' }, dynacast: true });
  let stopped = false;

  const report = () => {
    if (stopped) return;
    const peers: CallPeer[] = [...room.remoteParticipants.values()]
      .filter((p) => p.identity !== meId)
      .map((p) => ({ peerId: p.sid, userId: p.identity, name: p.name || 'Guest', streamUrl: streamUrlOf(p), connected: true }));
    h.onPeers(peers);
    if (room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting) h.onState('reconnecting');
    else if (room.state === ConnectionState.Connected && peers.length) h.onState('connected');
    else h.onState('connecting');
  };
  const reportLocal = () => {
    const url = call.video ? streamUrlOf(room.localParticipant) : null;
    h.onLocalStream(url);
  };

  room
    .on(RoomEvent.Connected, report)
    .on(RoomEvent.ParticipantConnected, report)
    .on(RoomEvent.ParticipantDisconnected, report)
    .on(RoomEvent.TrackSubscribed, report)
    .on(RoomEvent.TrackUnsubscribed, report)
    .on(RoomEvent.TrackMuted, () => {
      report();
      reportLocal();
    })
    .on(RoomEvent.TrackUnmuted, () => {
      report();
      reportLocal();
    })
    .on(RoomEvent.LocalTrackPublished, reportLocal)
    .on(RoomEvent.Reconnecting, report)
    .on(RoomEvent.Reconnected, report)
    .on(RoomEvent.Disconnected, () => !stopped && h.onState('failed'));

  return {
    async start() {
      h.onState('connecting');
      await room.connect(lk.url, lk.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      if (call.video) await room.localParticipant.setCameraEnabled(true, { facingMode: 'user' });
      setNativeSpeaker(call.video); // video calls start on the loudspeaker, voice on the earpiece
      reportLocal();
      report();
    },
    setMuted(muted) {
      void room.localParticipant.setMicrophoneEnabled(!muted);
    },
    setVideoOff(off) {
      void room.localParticipant.setCameraEnabled(!off).then(reportLocal);
    },
    setSpeaker(on) {
      setNativeSpeaker(on);
    },
    flipCamera() {
      const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      (track?.mediaStreamTrack as unknown as { _switchCamera?: () => void } | undefined)?._switchCamera?.();
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      h.onPeers([]);
      h.onLocalStream(null);
      urlByTrack.clear();
      try {
        await room.localParticipant.setMicrophoneEnabled(false);
        await room.localParticipant.setCameraEnabled(false);
      } catch {
        // Ignore if never connected
      }
      await room.disconnect();
    },
  };
}
