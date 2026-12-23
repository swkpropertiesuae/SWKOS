import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  SirenActionCapsule,
  SirenAttributeStrip,
  SirenBentoPair,
  SirenDetailHeader,
  SirenMedallionSheet,
} from '@/components/siren-ui';
import { TaskRow } from '@/components/task-row';
import { Avatar, Button, Card, Divider, EmptyState, ErrorBanner, SectionHeader } from '@/components/ui';
import { isSupervisor, useAuth } from '@/lib/auth';
import { dmChannel } from '@/lib/channels';
import { Brand, space, useTheme } from '@/lib/theme';
import type { DashboardOverview, Task } from '@/lib/types';
import { useApi } from '@/lib/use-api';

export default function StaffDetail() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { data, error, reload, mutate } = useApi<DashboardOverview>('/dashboard/overview');
  const m = data?.teamTaskSummary.find((x) => x.userId === id);

  if (!m || !data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <SirenDetailHeader title="Team Member" verified={false} />
        <View style={{ flex: 1, padding: space.xl, justifyContent: 'center' }}>
          {error && !data ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
          <EmptyState icon="team" title={data ? 'Team member not found' : 'Loading…'} />
        </View>
      </View>
    );
  }

  const tasks = data.teamTasks.filter((x) => x.assigned_to === id);
  const open = tasks.filter((x) => x.status !== 'Done');
  const totalCount = m.openCount + m.doneCount;
  const completionPct = totalCount > 0 ? Math.round((m.doneCount / totalCount) * 100) : 100;
  const onChange = (next: Task) =>
    mutate(
      (prev) =>
        prev && {
          ...prev,
          teamTasks: prev.teamTasks.map((x) => (x.id === next.id ? next : x)),
          myTasks: prev.myTasks.map((x) => (x.id === next.id ? next : x)),
        },
    );

  const openChat = () => {
    if (user && id !== user.id) {
      router.push({ pathname: '/thread/[channel]', params: { channel: dmChannel(user.id, id), title: m.name } });
    }
  };

  const canAssignToMember =
    !data.assignableStaff || data.assignableStaff.some((s) => s.userId === id);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 96 }}>
        <SirenDetailHeader
          title={m.designation || 'SWK Team'}
          verified={m.checkedInToday}
          rightIcon={id !== user?.id ? 'chat' : 'plus'}
          rightAccessibilityLabel={id !== user?.id ? 'Message colleague' : 'Assign task'}
          onPressRight={() => {
            if (id !== user?.id) openChat();
            else router.push({ pathname: '/new-task', params: { assignee: id } });
          }}
        />

        <View style={{ paddingHorizontal: space.md }}>
          <SirenMedallionSheet
            medallion={
              <Avatar name={m.name} initials={m.initials} url={m.avatarUrl} size={66} online={m.checkedInToday} />
            }
            title={m.name}
            subtitle={m.designation}
            tags={[
              m.checkedInToday ? 'In office' : 'Not checked in',
              `${m.openCount} open`,
              `${m.doneCount} done`,
            ]}>
            <SirenAttributeStrip
              items={[
                {
                  icon: 'tasks',
                  iconColor: Brand.teal,
                  value: String(m.openCount),
                  label: 'Open tasks',
                },
                {
                  icon: 'warning',
                  iconColor: m.criticalCount > 0 ? '#B92B27' : '#98A9B4',
                  value: String(m.criticalCount),
                  label: 'Urgent',
                  valueTone: m.criticalCount > 0 ? 'danger' : 'default',
                },
                {
                  icon: 'checkCircle',
                  iconColor: '#059669',
                  value: String(m.doneCount),
                  label: 'Done',
                  valueTone: 'success',
                },
              ]}
            />

            <SirenBentoPair
              left={{
                icon: 'pin',
                iconColor: Brand.teal,
                label: 'Office',
                value: m.checkedInToday ? 'Checked in' : 'Not checked in',
                hint: 'Al Saqr Business Tower',
              }}
              right={{
                icon: 'trend',
                iconColor: Brand.gold,
                label: 'Tasks done',
                value: `${completionPct}%`,
                hint: `${totalCount} in total`,
              }}
            />

            {id !== user?.id ? (
              <Button title={`Message ${m.name.split(' ')[0]}`} icon="chat" kind="secondary" onPress={openChat} />
            ) : null}
            {id !== user?.id && isSupervisor(user) ? <Button title="Everything this person did" icon="trend" onPress={() => router.push(`/team-person/${id}` as never)} /> : null}
            {id !== user?.id && isSupervisor(user) ? (
              <Button title="Plan for tomorrow" icon="calendar" kind="secondary" onPress={() => router.push({ pathname: '/day-plan', params: { userId: id } })} />
            ) : null}

            <View>
              <SectionHeader title="Open tasks" />
              <Card padded={false}>
                {open.length ? (
                  open.map((task, i) => (
                    <View key={task.id}>
                      {i ? <Divider inset={52} /> : null}
                      <TaskRow task={task} onChange={onChange} />
                    </View>
                  ))
                ) : (
                  <EmptyState icon="checkCircle" title="No open tasks" />
                )}
              </Card>
            </View>
          </SirenMedallionSheet>
        </View>
      </ScrollView>

      {canAssignToMember ? (
        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: dark ? 'rgba(18, 37, 53, 0.94)' : 'rgba(240, 247, 252, 0.94)',
              paddingBottom: Math.max(insets.bottom, 14),
            },
          ]}>
          <SirenActionCapsule
            label={`Give a task to ${m.name.split(' ')[0]}`}
            icon="plus"
            onPress={() => router.push({ pathname: '/new-task', params: { assignee: id } })}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.xl,
    paddingTop: 10,
  },
});
