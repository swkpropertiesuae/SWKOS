import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Avatar, Button, Card, Chip, EmptyState, ErrorBanner, Field, Row, Segmented, Skeleton, tap, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { isoDay } from '@/lib/segments';
import { PERIODS, periodRange, type Period, type TeamActivity, type TeamPeople } from '@/lib/team';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const ICON: Record<string, IconName> = { login: 'lock', attendance: 'clock', call: 'call', followup: 'call', work: 'note', lead: 'personAdd', field: 'pin', change: 'doc' };

/** Everything one person did: sign-ins, attendance, calls, follow-ups, daily work, leads given, site visits and changes. */
export default function PersonRecord() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: team } = useApi<TeamPeople>('/team/people');
  const [period, setPeriod] = useState<Period>('today');
  const [kind, setKind] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [report, setReport] = useState<{ category: string; details: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [from, to] = periodRange(period, team?.today ?? isoDay(0));
  const { data, error, loading, refreshing, refresh, reload } = useApi<TeamActivity>(`/team/activity/${id}?from=${from}&to=${to}&kind=${kind}`, { pollMs: 60_000 });
  const p = team?.people.find((x) => x.id === Number(id));
  const days = [...new Set((data?.events ?? []).map((e) => e.day))];

  const send = async () => {
    if (!report || !data) return;
    setBusy(true);
    try {
      await api('/team/reports', { body: { userId: Number(id), ...report, eventIds: picked, from: data.from, to: data.to } });
      setReport(null);
      setPicked([]);
      Alert.alert('Sent to the Owner', `${data.name} does not see the report unless the Owner asks for an explanation.`);
    } catch (e) {
      Alert.alert('Not sent', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (report && data)
    return (
      <KeyboardScroll style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.md }}>
        <Stack.Screen options={{ title: 'Report to the Owner' }} />
        <Txt variant="h2">{data.name}</Txt>
        <Txt variant="field">Reason</Txt>
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          {(team?.categories ?? []).map((c) => (
            <Chip key={c} label={c} selected={report.category === c} onPress={() => setReport({ ...report, category: c })} />
          ))}
        </Row>
        <Field label="What happened" multiline maxLength={4000} value={report.details} onChangeText={(details) => setReport({ ...report, details })} />
        <Txt variant="caption" tone="muted">
          {picked.length ? `${picked.length} recorded ${picked.length === 1 ? 'action goes' : 'actions go'} with this report.` : 'To attach proof, tick actions in the list before you report.'}
        </Txt>
        <Button title="Send to the Owner" loading={busy} disabled={!report.category || report.details.trim().length < 5} onPress={() => void send()} />
        <Button title="Cancel" kind="secondary" onPress={() => setReport(null)} />
      </KeyboardScroll>
    );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: data?.name ?? p?.name ?? '' }} />
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: 60 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
        {p ? (
          <Card style={{ gap: space.md }}>
            <Row>
              <Avatar name={p.name} size={52} online={!!p.checkIn && !p.checkOut} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{p.designation || p.name}</Txt>
                <Txt variant="caption" tone="muted">
                  {[p.leaderId ? `Reports to ${team!.people.find((x) => x.id === p.leaderId)?.name ?? p.leaderName}` : '', p.lastSeen ? `active ${timeAgo(p.lastSeen)}` : ''].filter(Boolean).join(', ')}
                </Txt>
              </View>
            </Row>
            <Button small title="Daily work and plan for tomorrow" kind="secondary" icon="note" onPress={() => router.push({ pathname: '/day-log', params: { userId: id, name: p.name } } as never)} />
          </Card>
        ) : null}
        <Segmented
          value={period}
          options={PERIODS}
          onChange={(v) => {
            setPeriod(v);
            setPicked([]);
          }}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Chip label="Everything" selected={!kind} onPress={() => setKind('')} />
          {data?.kinds.map((k) => (
            <Chip key={k.key} label={`${k.label} ${k.count}`} selected={kind === k.key} onPress={() => setKind(k.key)} />
          ))}
        </ScrollView>
        {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
        {loading && !data ? <Skeleton height={240} /> : null}
        {data?.clientsHidden ? (
          <Txt variant="caption" tone="muted">
            Client names and phone numbers are hidden for HR.
          </Txt>
        ) : null}
        {data && !data.events.length ? <EmptyState icon="note" title="Nothing recorded" body="Choose a longer period." /> : null}
        {days.map((d) => (
          <View key={d} style={{ gap: space.sm }}>
            <Txt variant="field">{d}</Txt>
            <Card style={{ paddingVertical: 4 }}>
              {data!.events
                .filter((e) => e.day === d)
                .map((e, i) => {
                  const on = picked.includes(e.id);
                  return (
                    <Pressable
                      key={e.id}
                      disabled={!data!.canReport}
                      accessibilityRole={data!.canReport ? 'checkbox' : undefined}
                      accessibilityState={{ checked: on }}
                      onPress={() => {
                        tap();
                        setPicked(on ? picked.filter((x) => x !== e.id) : [...picked, e.id]);
                      }}
                      style={{ flexDirection: 'row', gap: 12, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: t.border }}>
                      <View style={{ width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.primary : t.active }}>
                        <Icon name={on ? 'check' : (ICON[e.kind] ?? 'doc')} size={17} color={on ? '#FFFFFF' : t.text} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Txt variant="field">{e.title}</Txt>
                        <Txt variant="caption" tone="muted">
                          {[e.time, e.detail].filter(Boolean).join(' · ')}
                        </Txt>
                      </View>
                    </Pressable>
                  );
                })}
            </Card>
          </View>
        ))}
        {data && data.total > data.events.length ? (
          <Txt variant="caption" tone="muted">
            Showing the latest {data.events.length} of {data.total}. Choose one kind or a shorter period to see the rest.
          </Txt>
        ) : null}
      </ScrollView>
      {data?.canReport ? (
        <View style={{ padding: space.lg, paddingBottom: Math.max(insets.bottom, space.lg), backgroundColor: t.surface }}>
          <Button title={picked.length ? `Report to the Owner (${picked.length})` : 'Report to the Owner'} icon="warning" onPress={() => setReport({ category: '', details: '' })} />
        </View>
      ) : null}
    </View>
  );
}
