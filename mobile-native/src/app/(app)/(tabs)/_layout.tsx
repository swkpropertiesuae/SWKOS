import { NativeTabs } from 'expo-router/native-tabs';

import { iconPair, type IconName } from '@/components/icon';
import { isSupervisor, useAuth } from '@/lib/auth';
import { useOwnerConfig } from '@/lib/owner-config';
import { useTheme } from '@/lib/theme';
import { useLive } from '@/lib/live';
import { useApi } from '@/lib/use-api';
import type { DashboardOverview } from '@/lib/types';

// Role-aware + Owner-governed tab bar: enforces Owner hiddenNav locks across all non-Owner devices.
export default function TabsLayout() {
  const t = useTheme();
  const { user, capabilities } = useAuth();
  const { isNavHidden } = useOwnerConfig();
  const owner = !!user?.isOwner;
  const supervisor = isSupervisor(user);
  const hasPipeline = capabilities?.pipelineScope !== 'NONE' && !isNavHidden(['/pipeline', 'app:pipeline', '/os/pipeline']);
  const showTeam = supervisor && !isNavHidden(['/e/employees', 'app:employees', '/os/employees']);
  // Messaging and calling moved to the separate SWK Inside app; the OS app links to it from Utilities.
  const showInbox = false && !isNavHidden(['/chat', 'app:inside', '/os/inside']);
  const { data } = useApi<DashboardOverview>('/dashboard/overview', { pollMs: 60_000 });
  const pending = data?.kpis.pendingApprovalsCount ?? 0;
  const chatSummary = useApi<{ totalUnread?: number }>('/chat?summary=1', { pollMs: 5_000 });
  const chatUnread = chatSummary.data?.totalUnread ?? 0;
  useLive((e) => {
    if (e.event === 'chat' || e.event === 'receipt') chatSummary.reload();
  });
  const myOpen = data?.myTasks.filter((x) => x.status !== 'Done' && x.due_date <= data.todayDubai).length ?? 0;

  const icon = (name: IconName) => {
    const { sf, md } = iconPair(name);
    return <NativeTabs.Trigger.Icon sf={sf} md={md} />;
  };

  return (
    <NativeTabs
      backgroundColor={t.surface}
      iconColor={{ default: t.textFaint, selected: t.primary }}
      indicatorColor={`${t.primary}22`}
      labelStyle={{ default: { color: t.textFaint }, selected: { color: t.primary } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{owner ? 'Command' : 'Today'}</NativeTabs.Trigger.Label>
        {icon('home')}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="approvals" hidden={!owner}>
        <NativeTabs.Trigger.Label>Approvals</NativeTabs.Trigger.Label>
        {icon('approvals')}
        {pending > 0 ? <NativeTabs.Trigger.Badge>{String(pending)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tasks" hidden={owner}>
        <NativeTabs.Trigger.Label>Tasks</NativeTabs.Trigger.Label>
        {icon('tasks')}
        {myOpen > 0 ? <NativeTabs.Trigger.Badge>{String(myOpen)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="pipeline" hidden={!hasPipeline}>
        <NativeTabs.Trigger.Label>Pipeline</NativeTabs.Trigger.Label>
        {icon('pipeline')}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="team" hidden={!showTeam}>
        <NativeTabs.Trigger.Label>Team</NativeTabs.Trigger.Label>
        {icon('team')}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inbox" hidden={!showInbox}>
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
        {icon('inbox')}
        {chatUnread > 0 ? <NativeTabs.Trigger.Badge>{chatUnread > 99 ? '99+' : String(chatUnread)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="me" hidden={supervisor}>
        <NativeTabs.Trigger.Label>Me</NativeTabs.Trigger.Label>
        {icon('me')}
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
