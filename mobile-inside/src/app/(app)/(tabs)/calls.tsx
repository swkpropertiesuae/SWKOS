import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Avatar, Button, Divider, Empty, ErrorNote, Header, ListRow, Loading, Screen, Segmented, Sheet, tap, Txt } from '@/components/ui';
import { apiPost, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { duration, timeShort } from '@/lib/format';
import { useLive } from '@/lib/live';
import { font, space, useTheme } from '@/lib/theme';
import type { PbxCall } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Filter = 'all' | 'missed';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '0', '⌫'] as const;

function callIcon(c: PbxCall): { icon: IconName; missed: boolean } {
  const missed = c.direction === 'in' && !/answer/i.test(c.disposition);
  if (missed) return { icon: 'callMissed', missed };
  return { icon: c.direction === 'out' ? 'callOut' : 'callIn', missed };
}

export default function Calls() {
  const t = useTheme();
  const { boot } = useAuth();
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

  const nameOf = (c: PbxCall) => c.contact_name || (c.is_vault_masked ? `Protected lead ${c.vault_ref ?? ''}` : c.direction === 'out' ? c.destination : c.caller_id) || 'Unknown';

  return (
    <Screen>
      <Header title="Calls" subtitle={ext ? `Extension ${ext.number}` : boot?.line.pbx_configured ? 'No extension assigned' : 'Cloud PBX not connected'} />
      <View style={{ padding: space.lg }}>
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'missed', label: 'Missed' },
          ]}
        />
      </View>
      {calls.loading ? (
        <Loading />
      ) : calls.error && !calls.data ? (
        <ErrorNote text={calls.error} onRetry={() => void calls.reload()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(c) => String(c.id)}
          ItemSeparatorComponent={() => <Divider />}
          refreshControl={<RefreshControl refreshing={calls.refreshing} onRefresh={calls.refresh} />}
          contentContainerStyle={{ paddingBottom: 120 }}
          ListEmptyComponent={<Empty icon="call" title={filter === 'missed' ? 'No missed calls' : 'No calls yet'} body="Calls you make and receive on SWK Cloud PBX appear here." />}
          renderItem={({ item }) => {
            const ci = callIcon(item);
            const name = nameOf(item);
            const target = item.is_vault_masked ? null : item.direction === 'out' ? item.destination : item.caller_id;
            return (
              <ListRow
                title={name}
                subtitle={`${item.direction === 'out' ? 'Outgoing' : item.direction === 'internal' ? 'Internal' : ci.missed ? 'Missed' : 'Incoming'}${item.duration ? ` · ${duration(item.duration)}` : ''}`}
                meta={timeShort(item.started_at)}
                left={<Avatar name={name} tone={item.is_vault_masked ? t.textMuted : undefined} />}
                right={<Icon name={ci.icon} size={16} color={ci.missed ? t.danger : t.textFaint} />}
                onPress={() => {
                  if (item.is_vault_masked) router.push('/leads');
                  else if (target) Alert.alert(name, target, [{ text: 'Cancel', style: 'cancel' }, { text: 'Call back', onPress: () => void dial(target) }]);
                }}
              />
            );
          }}
        />
      )}
      <Pressable
        accessibilityLabel="Open dial pad"
        onPress={() => {
          tap();
          setPad(true);
        }}
        style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: 24, width: 60, height: 60, borderRadius: 20, backgroundColor: t.brand, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, elevation: 4 })}
      >
        <Icon name="dialpad" size={26} color={t.onBrand} />
      </Pressable>

      <Sheet visible={pad} onClose={() => setPad(false)} title="Dial">
        <Text style={{ fontFamily: font.semibold, fontSize: 32, textAlign: 'center', color: t.text, minHeight: 44, letterSpacing: 1 }}>{num || ' '}</Text>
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
              style={({ pressed }) => ({ width: '28%', height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.brandSoft : t.surfaceAlt })}
            >
              <Text style={{ fontFamily: font.semibold, fontSize: 26, color: t.text }}>{k}</Text>
            </Pressable>
          ))}
        </View>
        <Button label={dialing ? 'Calling…' : 'Call'} icon="call" tone="success" disabled={!num || dialing} onPress={() => void dial(num)} style={{ marginTop: space.lg }} />
      </Sheet>
    </Screen>
  );
}
