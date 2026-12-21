import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { SirenActivityCard, SirenFilterPills, SirenTopBar } from '@/components/siren-ui';
import { Avatar, Button, Card, Empty, ErrorNote, Loading, Screen, SearchBar, Sheet, tap, Txt } from '@/components/ui';
import { apiPost, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { startTeamCall } from '@/lib/calls/actions';
import { duration, timeShort } from '@/lib/format';
import { useLive, useLiveConnected } from '@/lib/live';
import { Brand, font, space, useTheme } from '@/lib/theme';
import type { PbxCall, Person } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Filter = 'all' | 'missed';
type Mode = 'team' | 'line';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '0', '⌫'] as const;

function callIcon(c: PbxCall): { icon: IconName; missed: boolean } {
  const missed = c.direction === 'in' && !/answer/i.test(c.disposition);
  if (missed) return { icon: 'callMissed', missed };
  return { icon: c.direction === 'out' ? 'callOut' : 'callIn', missed };
}

function RoundIcon({ icon, label, tone, onPress }: { icon: IconName; label: string; tone?: string; onPress: () => void }) {
  const t = useTheme();
  const c = tone ?? t.brand;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? '#D0E4F7' : `${c}16`,
      })}
    >
      <Icon name={icon} size={19} color={c} />
    </Pressable>
  );
}

/** Free voice and video calls to colleagues over the internet (SWK team calls). */
function TeamCalls() {
  const t = useTheme();
  const { boot } = useAuth();
  const myId = boot?.user.id;
  const people = useApi<Person[]>('/api/chat/people', { pollMs: 60_000 });
  const [q, setQ] = useState('');
  const s = q.trim().toLowerCase();
  const rows = (people.data ?? [])
    .filter((p) => p.id !== myId && (!s || `${p.name} ${p.designation ?? ''}`.toLowerCase().includes(s)))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));

  return (
    <>
      <View style={{ paddingHorizontal: 18, paddingBottom: space.md, gap: space.md }}>
        <SearchBar value={q} onChangeText={setQ} placeholder="Search SWK team colleagues…" />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button
            label="Group voice"
            icon="call"
            tone="primary"
            onPress={() => router.push({ pathname: '/call-people', params: { video: '0' } })}
            style={{ flex: 1, borderRadius: 18 }}
          />
          <Button
            label="Group video"
            icon="video"
            tone="secondary"
            onPress={() => router.push({ pathname: '/call-people', params: { video: '1' } })}
            style={{ flex: 1, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DCE5F0' }}
          />
        </View>
      </View>
      {people.loading ? (
        <Loading />
      ) : people.error && !people.data ? (
        <ErrorNote text={people.error} onRetry={() => void people.reload()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(p) => String(p.id)}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          refreshControl={<RefreshControl refreshing={people.refreshing} onRefresh={people.refresh} tintColor={t.brand} />}
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 112 }}
          ListEmptyComponent={
            <Empty
              icon="team"
              title={q ? 'Nobody found' : 'No colleagues yet'}
              body="Team calls are free and work over Wi-Fi or mobile data."
            />
          }
          renderItem={({ item }) => (
            <Card style={{ borderRadius: 24, padding: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar name={item.name} size={46} online={item.online} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 16, color: t.text }}>
                    {item.name}
                  </Text>
                  <Text numberOfLines={1} style={{ fontFamily: font.medium, fontSize: 13, color: t.textMuted }}>
                    {item.designation || (item.online ? 'Online · SWK Team' : 'SWK Properties')}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <RoundIcon
                    icon="call"
                    label={`Voice call ${item.name}`}
                    onPress={() => void startTeamCall({ calleeId: item.id }, false)}
                  />
                  <RoundIcon
                    icon="video"
                    tone={Brand.midnight}
                    label={`Video call ${item.name}`}
                    onPress={() => void startTeamCall({ calleeId: item.id }, true)}
                  />
                </View>
              </View>
            </Card>
          )}
        />
      )}
    </>
  );
}

export default function Calls() {
  const t = useTheme();
  const { boot } = useAuth();
  const live = useLiveConnected();
  const [mode, setMode] = useState<Mode>('team');
  const [filter, setFilter] = useState<Filter>('all');
  const [pad, setPad] = useState(false);
  const [num, setNum] = useState('');
  const [dialing, setDialing] = useState(false);
  const calls = useApi<{ rows: PbxCall[] }>('/api/pbx/calls?limit=120', { pollMs: 30_000 });
  useLive((e) => {
    if (e.event === 'pbx') void calls.reload();
  });

  const rows = (calls.data?.rows ?? []).filter((c) => filter === 'all' || callIcon(c).missed);
  const ext = boot?.line.extension;

  const dial = async (to: string) => {
    if (!to.trim()) return;
    setDialing(true);
    tap();
    try {
      const r = await apiPost<{ message?: string }>('/api/pbx/callback', { to: to.trim() });
      setPad(false);
      setNum('');
      Alert.alert('Calling', r.message || 'SWK Cloud PBX is ringing your phone. Answer to connect.');
      void calls.reload();
    } catch (e) {
      Alert.alert('Could not call', errorText(e));
    } finally {
      setDialing(false);
    }
  };

  const nameOf = (c: PbxCall) =>
    c.contact_name ||
    (c.is_vault_masked ? `Protected lead ${c.vault_ref ?? ''}` : c.direction === 'out' ? c.destination : c.caller_id) ||
    'Unknown';

  const statusLine =
    mode === 'team'
      ? 'LiveKit HD Voice & Video'
      : ext
        ? `SWK Cloud PBX · Ext ${ext.number}`
        : boot?.line.pbx_configured
          ? 'SWK Cloud PBX · Ready'
          : 'Cloud PBX Dialer & History';

  return (
    <Screen>
      <SirenTopBar
        avatarName={boot?.user.name || 'SWK'}
        avatarTone={Brand.midnight}
        online={live}
        onPressAvatar={() => router.navigate('/me')}
        eyebrow="SWK Calling ▾"
        statusText={statusLine}
        statusIcon="call"
        statusOnline={live}
        rightIcon="dialpad"
        rightLabel="Open dial pad"
        onPressRight={() => {
          setMode('line');
          setPad(true);
        }}
      />

      <View style={{ paddingBottom: space.sm, gap: 8 }}>
        <SirenFilterPills<Mode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'team', label: 'Team LiveKit', icon: 'video' },
            { value: 'line', label: 'Cloud PBX Line', count: calls.data?.rows?.length || undefined, icon: 'call' },
          ]}
        />
        {mode === 'line' ? (
          <SirenFilterPills<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All Calls' },
              { value: 'missed', label: 'Missed Calls', icon: 'callMissed' },
            ]}
          />
        ) : null}
      </View>

      {mode === 'team' ? (
        <TeamCalls />
      ) : calls.loading ? (
        <Loading />
      ) : calls.error && !calls.data ? (
        <ErrorNote text={calls.error} onRetry={() => void calls.reload()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(c) => String(c.id)}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          refreshControl={<RefreshControl refreshing={calls.refreshing} onRefresh={calls.refresh} tintColor={t.brand} />}
          contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 112 }}
          ListEmptyComponent={
            <Empty
              icon="call"
              title={filter === 'missed' ? 'No missed calls' : 'No PBX calls yet'}
              body="Calls you make and receive on SWK Cloud PBX appear here."
            />
          }
          renderItem={({ item }) => {
            const ci = callIcon(item);
            const name = nameOf(item);
            const target = item.is_vault_masked ? null : item.direction === 'out' ? item.destination : item.caller_id;
            const dirLabel =
              item.direction === 'out'
                ? 'Outgoing'
                : item.direction === 'internal'
                  ? 'Internal'
                  : ci.missed
                    ? 'Missed'
                    : 'Incoming';
            return (
              <SirenActivityCard
                icon={ci.icon}
                tone={ci.missed ? t.danger : Brand.emerald}
                orgTitle="SWK Cloud PBX"
                verifiedText={item.is_vault_masked ? 'Protected Lead' : 'Office Call Log'}
                metaRight={timeShort(item.started_at)}
                badgeIcon={ci.icon}
                badgeTone={ci.missed ? t.danger : Brand.emerald}
                headline={name}
                subtitle={target && target !== name ? target : 'Tap to return call or view lead details'}
                pills={[
                  dirLabel,
                  ...(item.duration ? [duration(item.duration)] : []),
                  ...(item.disposition ? [item.disposition] : []),
                ]}
                onPress={() => {
                  if (item.is_vault_masked) router.push('/leads');
                  else if (target) {
                    Alert.alert(name, target, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Call back', onPress: () => void dial(target) },
                    ]);
                  }
                }}
              />
            );
          }}
        />
      )}

      <Sheet visible={pad} onClose={() => setPad(false)} title="Cloud PBX Dial Pad">
        <Text
          style={{
            fontFamily: font.bold,
            fontSize: 30,
            textAlign: 'center',
            color: t.text,
            minHeight: 42,
            letterSpacing: 1,
            fontVariant: ['tabular-nums'],
          }}
        >
          {num || ' '}
        </Text>
        <Txt variant="muted" style={{ textAlign: 'center', marginBottom: space.md }}>
          Your phone rings first, then SWK Cloud PBX connects the number.
        </Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.md }}>
          {KEYS.map((k) => (
            <Pressable
              key={k}
              accessibilityLabel={k === '⌫' ? 'Delete' : k}
              onPress={() => {
                tap();
                setNum((n) => (k === '⌫' ? n.slice(0, -1) : (n + k).slice(0, 20)));
              }}
              onLongPress={() => k === '⌫' && setNum('')}
              style={({ pressed }) => ({
                width: '28%',
                height: 60,
                borderRadius: 30,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? t.brandSoft : '#FFFFFF',
                borderWidth: 1,
                borderColor: '#DCE5F0',
              })}
            >
              <Text style={{ fontFamily: font.semibold, fontSize: 25, color: t.text }}>{k}</Text>
            </Pressable>
          ))}
        </View>
        <Button
          label={dialing ? 'Calling…' : 'Call'}
          icon="call"
          tone="success"
          disabled={!num || dialing}
          onPress={() => void dial(num)}
          style={{ marginTop: space.lg }}
        />
      </Sheet>
    </Screen>
  );
}
