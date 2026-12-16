import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SwkLive } from '../../../../modules/swk-live';
import { Icon, type IconName } from '@/components/icon';
import { VideoView } from '@/components/rtc-view';
import { Avatar, tap, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { callsSupported, createCallMedia } from '@/lib/calls/media';
import { isTerminalCall, type CallMedia, type CallPeer, type CallRecord, type LiveKitJoin, type MediaState } from '@/lib/calls/types';
import { clearShownCall } from '@/lib/incoming-calls';
import { useLive } from '@/lib/live';
import { useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const RING_MS = 45_000;
const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const ENDED_LABEL: Record<string, string> = { declined: 'Declined', missed: 'No answer', cancelled: 'Call cancelled', ended: 'Call ended' };
// Ringing while the app is open: the phone's ringtone plus vibration, until answered, declined or over.
let ringtonePlaying = false;
const ringtone = {
  start: () => {
    ringtonePlaying = true;
    SwkLive.startRingtone();
    Vibration.vibrate([0, 800, 600], true);
  },
  stop: (): boolean => {
    const wasPlaying = ringtonePlaying;
    ringtonePlaying = false;
    SwkLive.stopRingtone();
    Vibration.cancel();
    return wasPlaying;
  },
};

/** Full-screen team voice/video call (1:1 or group): incoming ring, outgoing ring, and the connected call. */
export default function CallScreen() {
  useKeepAwake();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id, answer } = useLocalSearchParams<{ id: string; answer?: string }>();
  const { boot } = useAuth();
  const meId = boot ? String(boot.user.id) : '';
  const { data, error, reload, setData } = useApi<{ call: CallRecord | null; livekit: LiveKitJoin | null }>(`/api/v1/calls?id=${encodeURIComponent(id)}`, { pollMs: 2_500 });
  const call = data?.call ?? null;
  const livekit = data?.livekit;
  const [media, setMedia] = useState<MediaState>('idle');
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [peers, setPeers] = useState<CallPeer[]>([]);
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [speakerOverride, setSpeaker] = useState<boolean | null>(null);
  const speaker = speakerOverride ?? !!call?.video; // video calls start on the loudspeaker
  const [now, setNow] = useState(() => Date.now());
  const [reconnecting, setReconnecting] = useState(false);
  const engine = useRef<CallMedia | null>(null);
  const startingMedia = useRef(false);
  const closing = useRef(false);
  const backTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rang = useRef(false); // status polls re-run effects; ring and auto-answer only once
  const livekitRef = useRef<LiveKitJoin | null | undefined>(livekit);
  const callAcceptedRef = useRef(false);

  useEffect(() => {
    if (livekit !== undefined) livekitRef.current = livekit;
  }, [livekit]);

  useEffect(() => {
    callAcceptedRef.current = call?.status === 'accepted';
  }, [call?.status]);

  const isCaller = !!call && call.callerId === meId;
  const group = call?.group;
  const inCall = !!call && (group ? group.joined.includes(meId) : isCaller || call.status === 'accepted');
  // A group invitee who has not joined (or declined) can still join while the call runs.
  const incoming = !!call && !isTerminalCall(call.status) && (group ? !inCall && !group.declined.includes(meId) : call.status === 'ringing' && !isCaller);
  const peerName = !call ? '' : group ? group.title : isCaller ? call.calleeName : call.callerName;

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, []);

  const act = useCallback(
    async (action: 'accept' | 'decline' | 'end' | 'timeout') => {
      ringtone.stop();
      SwkLive.cancelCallAlert(id);
      const res = await api<{ call?: CallRecord | null; livekit?: LiveKitJoin | null }>('/api/v1/calls', { body: { action, callId: id } }).catch(() => null);
      // Declining a group call only takes you out; the call goes on for the others.
      if (action === 'decline' && group) {
        closing.current = true;
        leave();
        return;
      }
      // Apply the updated call + fresh LiveKit token immediately (no extra GET round-trip delay on Answer).
      if (res?.call) {
        const nextLk = res.livekit !== undefined ? res.livekit : (livekitRef.current ?? null);
        livekitRef.current = nextLk;
        setData({ call: res.call, livekit: nextLk });
        return;
      }
      void reload();
    },
    [id, reload, group, leave, setData],
  );

  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(clock);
  }, []);
  // Status: the live stream when connected, plus the poll above as the safety net.
  useLive((e) => {
    if (e.event === 'chat' && e.data?.type === 'call' && e.data?.callId === id) void reload();
  });
  useEffect(() => {
    if (error && !data) {
      Alert.alert('Call unavailable', error);
      leave();
    }
  }, [error, data, leave]);
  useEffect(() => {
    if (data && !data.call && !closing.current) {
      closing.current = true;
      Alert.alert('Call unavailable', 'This call has ended.');
      leave();
    }
  }, [data, leave]);

  const startMedia = useCallback(
    async (c: CallRecord, forceRestart = false) => {
      const lk = livekitRef.current;
      if (!meId || lk === undefined) return;
      if (startingMedia.current) return;
      if (engine.current) {
        if (!forceRestart) return;
        const prev = engine.current;
        engine.current = null;
        await prev.stop().catch(() => {});
      }
      if (!lk) {
        if (closing.current) return;
        closing.current = true;
        Alert.alert('Calling is not set up yet', 'Ask an Owner, Manager or Office Admin to connect LiveKit in SWK OS → Integrations → LiveKit.');
        void act('end');
        leave();
        return;
      }
      startingMedia.current = true;
      // Ensure ringtone has released audio focus cleanly before Android switches to MODE_IN_COMMUNICATION.
      const hadRingtone = ringtone.stop();
      SwkLive.cancelCallAlert(c.id);
      if (hadRingtone) {
        await new Promise((r) => setTimeout(r, 120));
      }
      if (closing.current) {
        startingMedia.current = false;
        return;
      }
      const ongoingTitle = c.group ? c.group.title : c.callerId === meId ? c.calleeName : c.callerName;
      const m = createCallMedia(c, lk, meId, {
        onState: setMedia,
        onLocalStream: setLocalUrl,
        onPeers: setPeers,
        isAccepted: () => callAcceptedRef.current,
        // Start Android foreground microphone service AFTER runtime RECORD_AUDIO permission is granted.
        onPermissionsGranted: () => SwkLive.setOngoingCall(c.id, ongoingTitle, c.video),
      });
      engine.current = m;
      try {
        await m.start();
      } catch (err) {
        if (engine.current === m) engine.current = null;
        SwkLive.setOngoingCall(null);
        void m.stop().catch(() => {});
        const code = (err as { code?: string } | null)?.code;
        const msg = err instanceof Error && err.message ? err.message : String(err ?? '');
        const isPerm = code === 'PERMISSION_DENIED' || /permission|denied|notallowed|notfound|microphone|camera|device/i.test(msg);
        if (isPerm) {
          Alert.alert(c.video ? 'Camera or microphone needed' : 'Microphone needed', msg || 'Allow access in Settings to make calls.');
          void act('end');
        } else {
          setMedia('failed');
          Alert.alert('Could not connect the call', msg || 'Check your internet connection and tap Reconnect.');
        }
      } finally {
        startingMedia.current = false;
      }
    },
    [meId, act, leave],
  );

  const reconnect = useCallback(async () => {
    if (!call || isTerminalCall(call.status) || reconnecting) return;
    setReconnecting(true);
    setMedia('reconnecting');
    try {
      const fresh = await api<{ call: CallRecord | null; livekit: LiveKitJoin | null }>(`/api/v1/calls?id=${encodeURIComponent(id)}`).catch(() => null);
      if (fresh?.livekit) livekitRef.current = fresh.livekit;
      if (fresh?.call && !isTerminalCall(fresh.call.status)) {
        setData(fresh);
        await startMedia(fresh.call, true);
      } else if (!fresh?.call) {
        await startMedia(call, true);
      }
    } finally {
      setReconnecting(false);
    }
  }, [call, id, reconnecting, setData, startMedia]);

  // React to the call's lifecycle.
  const hasLiveKit = livekit !== undefined;
  useEffect(() => {
    if (!call || !meId) return;
    if (isTerminalCall(call.status)) {
      ringtone.stop();
      SwkLive.setOngoingCall(null);
      void engine.current?.stop();
      engine.current = null;
      if (!closing.current) {
        closing.current = true;
        backTimer.current = setTimeout(leave, 1_400);
      }
      return;
    }
    if (incoming && !rang.current) {
      rang.current = true;
      if (answer === '1') void act('accept'); // tapped Answer on the notification or lock screen
      else if (call.status === 'ringing' || group) ringtone.start();
    }
    if (!incoming) ringtone.stop();
    // The caller connects right away so audio starts the moment the other side answers.
    if (inCall && hasLiveKit) void Promise.resolve().then(() => startMedia(call));
  }, [call, meId, incoming, inCall, hasLiveKit, answer, act, startMedia, group, leave]);

  // Caller gives up after the ring window.
  const ringingFor = call ? now - Date.parse(call.createdAt) : 0;
  useEffect(() => {
    if (call?.status === 'ringing' && isCaller && ringingFor > RING_MS) void act('timeout');
  }, [call?.status, isCaller, ringingFor, act]);

  // Leaving the screen any other way hangs up.
  useEffect(
    () => () => {
      if (backTimer.current) clearTimeout(backTimer.current);
      clearShownCall(id);
      ringtone.stop();
      SwkLive.setOngoingCall(null);
      if (engine.current) {
        void engine.current.stop();
        engine.current = null;
      }
      if (!closing.current) void api('/api/v1/calls', { body: { action: 'end', callId: id } }).catch(() => {});
    },
    [id],
  );

  const toggle = (what: 'mute' | 'video' | 'speaker' | 'flip') => {
    tap();
    if (what === 'mute') {
      engine.current?.setMuted(!muted);
      setMuted(!muted);
    } else if (what === 'video') {
      engine.current?.setVideoOff(!videoOff);
      setVideoOff(!videoOff);
    } else if (what === 'speaker') {
      engine.current?.setSpeaker(!speaker);
      setSpeaker(!speaker);
    } else {
      engine.current?.flipCamera();
    }
  };

  const status = (() => {
    if (!call) return 'Connecting…';
    if (isTerminalCall(call.status)) return ENDED_LABEL[call.status] ?? 'Call ended';
    if (!callsSupported) return 'Calls work in the SWK Inside phone app';
    const kind = `${group ? 'group ' : ''}${call.video ? 'video' : 'voice'} call`;
    if (incoming) return call.status === 'ringing' ? `Incoming ${kind}` : `${kind[0]!.toUpperCase()}${kind.slice(1)} in progress`;
    if (call.status === 'ringing') return 'Ringing…';
    if (media === 'connected' && call.answeredAt) return fmt((now - Date.parse(call.answeredAt)) / 1000);
    if (media === 'reconnecting') return 'Reconnecting…';
    if (media === 'failed') return 'Connection lost — tap Reconnect';
    return 'Connecting…';
  })();

  const live = peers.filter((p) => p.streamUrl);
  const showVideo = !!call?.video && inCall && live.length > 0;
  // Light screen for voice calls; video calls show the picture full screen with light text on a soft scrim.
  const dark = showVideo;
  const fg = dark ? '#ffffff' : t.text;
  const fgMuted = dark ? 'rgba(255,255,255,0.82)' : t.textMuted;
  // 1 full screen, up to 4 in a 2×2, then 2 or 3 columns; beyond 12 the first 12 are shown.
  const shown = live.slice(0, 12);
  const cols = shown.length <= 1 ? 1 : shown.length <= 6 ? 2 : 3;
  const rows = Math.ceil(shown.length / cols) || 1;
  const tile = { width: `${100 / cols}%` as const, height: `${100 / rows}%` as const, borderWidth: shown.length > 1 ? 1 : 0, borderColor: '#0a0d0c' };
  // People already in the call can't be added again; someone who declined or left can be rung again.
  const members = !call ? [] : group ? group.joined : [call.callerId, call.calleeId];

  return (
    <View style={[styles.root, { backgroundColor: dark ? '#0a0d0c' : t.bg, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24 }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {showVideo ? (
        <View style={styles.grid}>
          {shown.map((p) => (
            <View key={p.peerId} style={tile}>
              <VideoView streamURL={p.streamUrl!} style={StyleSheet.absoluteFill} zOrder={0} />
              {shown.length > 1 ? <Txt style={styles.tileName}>{p.name}</Txt> : null}
            </View>
          ))}
        </View>
      ) : null}
      {showVideo ? (
        <LinearGradient colors={['rgba(0,0,0,0.72)', 'rgba(0,0,0,0)']} pointerEvents="none" style={[styles.topScrim, { height: insets.top + 116 }]} />
      ) : null}
      {call?.video && localUrl && !videoOff ? (
        <View style={[styles.pip, { top: insets.top + 12 }]}>
          <VideoView streamURL={localUrl} style={StyleSheet.absoluteFill} mirror zOrder={1} />
        </View>
      ) : null}

      <View style={[styles.head, call?.video && localUrl && !videoOff && !showVideo && { marginTop: 156 }]} accessibilityLiveRegion="polite">
        {showVideo ? null : <Avatar name={peerName || 'SWK'} size={112} />}
        <Txt variant="title" style={[styles.name, { color: fg }]} numberOfLines={2}>
          {peerName}
        </Txt>
        <Txt style={[styles.status, { color: fgMuted }]}>{status}</Txt>
        {media === 'failed' && inCall && call && !isTerminalCall(call.status) ? (
          <Pressable
            onPress={() => {
              tap();
              void reconnect();
            }}
            disabled={reconnecting}
            style={({ pressed }) => ({
              marginTop: 8,
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 999,
              backgroundColor: t.brand,
              opacity: pressed || reconnecting ? 0.75 : 1,
            })}
          >
            <Txt style={{ color: t.onBrand, fontWeight: '700', fontSize: 14 }}>
              {reconnecting ? 'Reconnecting…' : 'Reconnect call'}
            </Txt>
          </Pressable>
        ) : null}
        {group && inCall && !showVideo ? (
          <ScrollView style={styles.peopleScroll} contentContainerStyle={styles.people} showsVerticalScrollIndicator={false}>
            {peers.map((p) => (
              <View key={p.peerId} style={{ alignItems: 'center', gap: 4, opacity: p.connected ? 1 : 0.5, width: 64 }}>
                <Avatar name={p.name} size={52} />
                <Txt variant="small" style={{ color: fgMuted }} numberOfLines={1}>
                  {p.name.split(' ')[0]}
                </Txt>
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>

      {incoming ? (
        <View style={styles.answerRow}>
          <RoundButton icon="hangup" label="Decline" color={t.danger} onPress={() => void act('decline')} big dark={dark} />
          <RoundButton icon={call?.video ? 'video' : 'call'} label={call?.status === 'ringing' ? 'Answer' : 'Join'} color={t.success} onPress={() => void act('accept')} big dark={dark} />
        </View>
      ) : (
        <View style={styles.controls}>
          <View style={styles.controlRow}>
            <RoundButton icon={muted ? 'micOff' : 'mic'} label={muted ? 'Unmute' : 'Mute'} active={muted} onPress={() => toggle('mute')} dark={dark} />
            {call?.video ? (
              <>
                <RoundButton icon={videoOff ? 'videoOff' : 'video'} label={videoOff ? 'Camera on' : 'Camera off'} active={videoOff} onPress={() => toggle('video')} dark={dark} />
                <RoundButton icon="flip" label="Flip" onPress={() => toggle('flip')} dark={dark} />
              </>
            ) : (
              <RoundButton icon="speaker" label="Speaker" active={speaker} onPress={() => toggle('speaker')} dark={dark} />
            )}
            {inCall && callsSupported ? (
              <RoundButton
                icon="personAdd"
                label="Add"
                onPress={() => router.push({ pathname: '/call-people', params: { callId: id, video: call?.video ? '1' : '0', exclude: members.join(',') } })}
                dark={dark}
              />
            ) : null}
          </View>
          <RoundButton icon="hangup" label={group ? 'Leave' : 'End call'} color={t.danger} onPress={() => void act('end')} big dark={dark} />
        </View>
      )}
    </View>
  );
}

function RoundButton({ icon, label, onPress, color, active, big, dark }: { icon: IconName; label: string; onPress: () => void; color?: string; active?: boolean; big?: boolean; dark?: boolean }) {
  const t = useTheme();
  const size = big ? 72 : 60;
  const idleBg = dark ? 'rgba(255,255,255,0.16)' : t.surface;
  const activeBg = dark ? '#ffffff' : t.brand;
  const iconColor = color ? '#fff' : active ? (dark ? '#0a0d0c' : t.onBrand) : dark ? '#fff' : t.text;
  return (
    <View style={{ alignItems: 'center', gap: 6, minWidth: 68 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: !!active }}
        style={({ pressed }) => ({
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: color ?? (active ? activeBg : idleBg),
          borderWidth: color || dark || active ? 0 : 1,
          borderColor: t.border,
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <Icon name={icon} size={big ? 30 : 24} color={iconColor} />
      </Pressable>
      <Txt variant="small" numberOfLines={1} style={{ color: dark ? 'rgba(255,255,255,0.85)' : t.textMuted }}>
        {label}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'space-between', alignItems: 'center' },
  topScrim: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 },
  head: { alignItems: 'center', gap: 8, paddingHorizontal: 24, zIndex: 2, width: '100%', marginTop: 24 },
  name: { marginTop: 12, textAlign: 'center' },
  status: { fontSize: 16, textAlign: 'center' },
  grid: { ...StyleSheet.absoluteFill, flexDirection: 'row', flexWrap: 'wrap' },
  tileName: { position: 'absolute', left: 8, top: 8, color: '#fff', fontSize: 12, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  peopleScroll: { maxHeight: 190, width: '100%', marginTop: 14 },
  people: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, paddingBottom: 8 },
  pip: { position: 'absolute', right: 16, width: 104, height: 148, borderRadius: 14, overflow: 'hidden', backgroundColor: '#222', zIndex: 3 },
  answerRow: { flexDirection: 'row', justifyContent: 'space-around', alignSelf: 'stretch', paddingHorizontal: 32, zIndex: 2 },
  controls: { alignItems: 'center', gap: 22, width: '100%', paddingHorizontal: 12, zIndex: 2 },
  controlRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
});
