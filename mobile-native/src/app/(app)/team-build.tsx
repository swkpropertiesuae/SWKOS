import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, Card, Row, SectionHeader, Skeleton, tap, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import type { TeamPeople } from '@/lib/team';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

/** Choose the leader, tick the people, save once. */
export default function TeamBuild() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { data } = useApi<TeamPeople>('/team/people');
  const [leader, setLeader] = useState(0);
  const [members, setMembers] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const people = data?.people ?? [];
  const nameOf = (id: number | null) => people.find((p) => p.id === id)?.name;
  const save = async () => {
    setBusy(true);
    try {
      await api('/team/build', { body: { leaderId: leader, memberIds: members } });
      router.back();
    } catch (e) {
      Alert.alert('Not saved', (e as Error).message);
      setBusy(false);
    }
  };
  const row = (id: number, name: string, hint: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={id}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={() => {
        tap();
        onPress();
      }}>
      <Row style={{ paddingVertical: 11 }}>
        <Icon name={on ? 'checkCircle' : 'circle'} size={23} color={on ? t.primary : t.textMuted} />
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong">{name}</Txt>
          {hint ? (
            <Txt variant="caption" tone="muted">
              {hint}
            </Txt>
          ) : null}
        </View>
      </Row>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, paddingBottom: 40 }}>
        {!data ? <Skeleton height={260} /> : null}
        {data ? (
          <>
            <SectionHeader title={leader ? 'Team leader' : '1. Who leads the team?'} action={leader ? 'Change' : undefined} onAction={() => setLeader(0)} />
            <Card>
              {people
                .filter((p) => p.canLead && (!leader || p.id === leader))
                .map((p) =>
                  row(p.id, p.name, p.designation, p.id === leader, () => {
                    setLeader(p.id);
                    setMembers(people.filter((x) => x.leaderId === p.id).map((x) => x.id));
                  }),
                )}
            </Card>
          </>
        ) : null}
        {leader ? (
          <>
            <SectionHeader title="2. Who is in the team?" />
            <Card>
              {people
                .filter((p) => !p.fixed && p.id !== leader)
                .map((p) =>
                  row(
                    p.id,
                    p.name,
                    [p.designation, p.leaderId && p.leaderId !== leader ? `now with ${nameOf(p.leaderId) ?? p.leaderName}` : ''].filter(Boolean).join(', '),
                    members.includes(p.id),
                    () => setMembers(members.includes(p.id) ? members.filter((x) => x !== p.id) : [...members, p.id]),
                  ),
                )}
            </Card>
            <Txt variant="caption" tone="muted" style={{ marginTop: space.md }}>
              Anyone you take out goes back to the Operations Manager. Each person is told about the change.
            </Txt>
          </>
        ) : null}
      </ScrollView>
      <View style={{ padding: space.lg, paddingBottom: Math.max(insets.bottom, space.lg), backgroundColor: t.surface }}>
        <Button title={leader ? `Save team (${members.length} ${members.length === 1 ? 'person' : 'people'})` : 'Choose the leader first'} disabled={!leader} loading={busy} onPress={() => void save()} />
      </View>
    </View>
  );
}
