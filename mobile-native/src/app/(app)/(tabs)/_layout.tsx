import { router, Tabs, type Href } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { SirenFloatingDock, type SirenDockItem } from '@/components/siren-ui';
import { press, Txt } from '@/components/ui';
import { isSupervisor, useAuth } from '@/lib/auth';
import { useLive } from '@/lib/live';
import { useOwnerConfig } from '@/lib/owner-config';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import type { DashboardOverview } from '@/lib/types';

const ACTIONS: readonly { label: string; hint: string; icon: IconName; href: Href }[] = [
  { label: 'Check in at the office', hint: 'Scan the QR code at reception', icon: 'qr', href: '/check-in' },
  { label: 'Add a new lead', hint: 'A buyer, seller, landlord or tenant', icon: 'personAdd', href: '/new-lead' },
  { label: 'Add today’s work', hint: 'Calls, viewings, meetings, visits', icon: 'note', href: '/day-log' },
  { label: 'Scan a document', hint: 'Emirates ID, passport, title deed or a form, saved as PDF', icon: 'doc', href: '/scan' },
  { label: 'Work out the cost', hint: 'Price, DLD fee, down payment and mortgage', icon: 'calculator', href: '/calculator' },
];

/** Bottom bar. The Owner sees Approvals and Team, a leader Tasks and Team, an advisor Tasks and Me. Chat lives in SWK Inside. */
export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { user, capabilities } = useAuth();
  const { isNavHidden } = useOwnerConfig();
  const [orbOpen, setOrbOpen] = useState(false);

  const owner = !!user?.isOwner;
  const supervisor = isSupervisor(user);
  const hasPipeline =
    capabilities?.pipelineScope !== 'NONE' &&
    !isNavHidden(['/pipeline', 'app:pipeline', '/os/pipeline']);
  const showTeam =
    supervisor &&
    !isNavHidden(['/e/employees', 'app:employees', 'app:team', '/os/employees', '/os/team']);

  // Team chat, WhatsApp and calls live in standalone SWK Inside (`mobile-inside/`).
  const showInbox = false;
  const { data } = useApi<DashboardOverview>('/dashboard/overview', { pollMs: 120_000 });
  const pending = data?.kpis.pendingApprovalsCount ?? 0;
  const chatSummary = useApi<{ totalUnread?: number }>(showInbox ? '/chat?summary=1' : null, { pollMs: 60_000 });
  const chatUnread = chatSummary.data?.totalUnread ?? 0;
  useLive((e) => {
    if (showInbox && (e.event === 'chat' || e.event === 'receipt')) chatSummary.reload();
  });
  const myOpen = data?.myTasks.filter((x) => x.status !== 'Done' && x.due_date <= data.todayDubai).length ?? 0;

  const homeItem: SirenDockItem = {
    key: 'index',
    label: 'Home',
    icon: 'home',
  };
  const pipelineItem: SirenDockItem = {
    key: 'pipeline',
    label: 'Enquiries',
    icon: 'inbox',
  };
  const workItem: SirenDockItem = owner
    ? { key: 'approvals', label: 'Approvals', icon: 'approvals', badge: pending }
    : { key: 'tasks', label: 'Tasks', icon: 'tasks', badge: myOpen };
  const teamItem: SirenDockItem = { key: 'team', label: 'Team', icon: 'team' };
  const meItem: SirenDockItem = { key: 'me', label: 'Me', icon: 'me' };
  const inboxItem: SirenDockItem = { key: 'inbox', label: 'Inbox', icon: 'inbox', badge: chatUnread };

  let leftTabs: readonly SirenDockItem[];
  let rightTabs: readonly SirenDockItem[];

  if (hasPipeline) {
    leftTabs = [homeItem, pipelineItem];
    rightTabs = [workItem, showInbox ? inboxItem : showTeam ? teamItem : meItem];
  } else if (showTeam) {
    leftTabs = [homeItem, workItem];
    rightTabs = [teamItem, meItem];
  } else {
    leftTabs = [homeItem];
    rightTabs = [workItem, meItem];
  }

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: t.bg },
        }}
        tabBar={(props) => {
          const activeRoute = props.state.routes[props.state.index]?.name ?? 'index';
          return (
            <SirenFloatingDock
              leftTabs={leftTabs}
              rightTabs={rightTabs}
              activeKey={activeRoute}
              orbIcon="plus"
              orbLabel="Add or scan"
              onPressOrb={() => setOrbOpen(true)}
              onSelectTab={(key) => {
                if (activeRoute === key) return;
                const href =
                  key === 'pipeline'
                    ? '/pipeline'
                    : key === 'approvals'
                      ? '/approvals'
                      : key === 'tasks'
                        ? '/tasks'
                        : key === 'team'
                          ? '/team'
                          : key === 'inbox'
                            ? '/inbox'
                            : key === 'me'
                              ? '/me'
                              : '/';
                router.navigate(href);
              }}
            />
          );
        }}>
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="pipeline" options={{ title: 'Enquiries' }} />
        <Tabs.Screen name="approvals" options={{ title: 'Approvals' }} />
        <Tabs.Screen name="tasks" options={{ title: 'Tasks' }} />
        <Tabs.Screen name="team" options={{ title: 'Team' }} />
        <Tabs.Screen name="inbox" options={{ title: 'Inbox', href: showInbox ? undefined : null }} />
        <Tabs.Screen name="me" options={{ title: 'Me' }} />
      </Tabs>

      <Modal
        visible={orbOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOrbOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOrbOpen(false)}>
          <Pressable
            onPress={() => {}}
            style={[
              styles.sheet,
              { backgroundColor: t.bg, paddingBottom: Math.max(insets.bottom, 18) + 8 },
            ]}>
            <View style={[styles.grabber, { backgroundColor: t.border }]} />
            <Txt variant="h2">What do you want to do?</Txt>
            <View style={{ gap: 10, marginTop: 14 }}>
              {ACTIONS.map((x) => (
                <Pressable
                  key={x.label}
                  accessibilityRole="button"
                  onPress={() => {
                    setOrbOpen(false);
                    // a phone shows one sheet at a time, so this one closes before the next page or explanation opens
                    setTimeout(press(x.label, () => router.push(x.href)), 250);
                  }}
                  style={({ pressed }) => [styles.actionCard, { backgroundColor: t.surface }, pressed && { opacity: 0.85 }]}>
                  <View style={[styles.actionIconBox, { backgroundColor: t.primary }]}>
                    <Icon name={x.icon} size={21} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt variant="bodyStrong">{x.label}</Txt>
                    <Txt variant="caption" tone="muted">
                      {x.hint}
                    </Txt>
                  </View>
                  <Icon name="chevron" size={16} color={t.textMuted} />
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 37, 53, 0.46)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: space.xl,
    paddingTop: 12,
    shadowColor: '#122535',
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 14,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderRadius: 22,
    padding: 15,
    shadowColor: '#122535',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  actionIconBox: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
