import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { AppUpdateBanner } from '@/components/app-update-banner';
import { Icon, type IconName } from '@/components/icon';
import { QuickInsideHome } from '@/components/quick-inside-home';
import { TaskRow } from '@/components/task-row';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorBanner,
  IconBubble,
  KpiTile,
  ListRow,
  ProgressBar,
  Row,
  ScreenHeader,
  SectionHeader,
  Skeleton,
  success,
  Txt,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { aed, eventTime, firstName, greeting, humanize, timeAgo } from '@/lib/format';
import { mapWebHrefToNativeRoute } from '@/lib/notifications-engine';
import { stageOf } from '@/lib/stages';
import { Brand, radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { syncAlarmNotifications } from '@/lib/office';
import { ADMIN_ROLES, type OfficeNote } from '@/lib/shared/office';
import type { DashboardOverview, NotificationItem, Task } from '@/lib/types';

export default function Home() {
  const t = useTheme();
  const { user } = useAuth();
  const { data, error, loading, refreshing, refresh, reload, mutate } = useApi<DashboardOverview>('/dashboard/overview', { pollMs: 60_000 });
  const owner = !!user?.isOwner;

  const updateTask = (next: Task) =>
    mutate((prev) =>
      prev && {
        ...prev,
        myTasks: prev.myTasks.map((x) => (x.id === next.id ? next : x)),
        teamTasks: prev.teamTasks.map((x) => (x.id === next.id ? next : x)),
      },
    );

  const markAlertRead = (id?: string) => {
    mutate((prev) =>
      prev && {
        ...prev,
        criticalAlerts: prev.criticalAlerts.map((n) => (!id || n.id === id ? { ...n, is_read: true } : n)),
      },
    );
    void api('/notifications', { body: id ? { id } : {} }).catch(() => reload());
    if (!id) success();
  };

  const unread = data?.criticalAlerts.filter((n) => !n.is_read).length ?? 0;
  const myDay = data?.teamTaskSummary.find((m) => m.userId === user?.id);
  const checkedIn = !!myDay?.checkedInToday;
  const checkedOut = checkedIn && !!myDay?.checkedOutToday;
  const reportSubmitted = !!myDay?.dailyReportSubmittedToday;
  const independent = user?.role === 'INDEPENDENT' || !!user?.isIndependent;
  const pending = data?.kpis.pendingApprovalsCount ?? 0;
  const suggestions: Suggestion[] = owner
    ? [
        { icon: 'approvals', label: 'Approvals', badge: pending, onPress: () => router.navigate('/approvals') },
        { icon: 'pipeline', label: 'Pipeline', onPress: () => router.navigate('/pipeline') },
        { icon: 'team', label: 'Team', onPress: () => router.navigate('/team') },
        { icon: 'video', label: 'Social media', onPress: () => router.push('/social-media') },
        { icon: 'calculator', label: 'Calculator', onPress: () => router.push('/calculator') },
        { icon: 'personAdd', label: 'Enquiry', onPress: () => router.push('/new-lead') },
        { icon: 'plus', label: 'Task', onPress: () => router.push('/new-task') },
        { icon: 'card', label: 'My card', onPress: () => router.push('/digital-card') },
        { icon: 'bolt', label: 'Utilities', onPress: () => router.push('/utilities') },
      ]
    : independent
      ? [
          { icon: 'pipeline', label: 'Pipeline', onPress: () => router.navigate('/pipeline') },
          { icon: 'video', label: 'Social media', onPress: () => router.push('/social-media') },
          { icon: 'personAdd', label: 'Enquiry', onPress: () => router.push('/new-lead') },
          { icon: 'plus', label: 'Task', onPress: () => router.push('/new-task') },
          { icon: 'calculator', label: 'Calculator', onPress: () => router.push('/calculator') },
          { icon: 'card', label: 'My card', onPress: () => router.push('/digital-card') },
          { icon: 'bolt', label: 'Utilities', onPress: () => router.push('/utilities') },
        ]
      : [
          checkedIn && !checkedOut
            ? { icon: reportSubmitted ? 'logout' : 'note', label: reportSubmitted ? 'Check out' : 'Daily report', onPress: () => router.push('/daily-report') }
            : { icon: 'qr', label: checkedOut ? 'Back in office' : 'Check in', onPress: () => router.push('/check-in') },
          ...(checkedIn && !checkedOut ? [] : [{ icon: 'note' as IconName, label: 'Daily report', onPress: () => router.push('/daily-report') }]),
          { icon: 'video', label: 'Social media', onPress: () => router.push('/social-media') },
          { icon: 'personAdd', label: 'Enquiry', onPress: () => router.push('/new-lead') },
          { icon: 'plus', label: 'Task', onPress: () => router.push('/new-task') },
          { icon: 'pin', label: 'Field duty', onPress: () => router.push('/field-duty') },
          { icon: 'calculator', label: 'Calculator', onPress: () => router.push('/calculator') },
          { icon: 'doc', label: 'Letters', onPress: () => router.push('/letters') },
          { icon: 'card', label: 'My card', onPress: () => router.push('/digital-card') },
          { icon: 'bolt', label: 'Utilities', onPress: () => router.push('/utilities') },
        ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
      <ScreenHeader
        subtitle={`${greeting()} · ${new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short' })}`}
        title={firstName(user?.name) || 'SWK OS'}
        right={
          <Row style={{ gap: space.sm }}>
            <Pressable
              onPress={() => router.push('/notifications')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Notifications, ${unread} unread`}
              style={[
                styles.roundBtn,
                unread > 0
                  ? { backgroundColor: t.alertAccent, borderColor: t.alertAccent }
                  : { backgroundColor: t.surface, borderColor: t.border },
              ]}>
              <Icon name="bell" size={19} color={unread > 0 ? '#ffffff' : t.text} />
              {unread > 0 ? (
                <View style={[styles.countPill, { backgroundColor: Brand.navy, borderColor: t.bg }]}>
                  <Txt style={styles.countPillText}>{unread > 99 ? '99+' : String(unread)}</Txt>
                </View>
              ) : null}
            </Pressable>
            <Pressable onPress={() => router.push('/profile')} accessibilityLabel="Profile">
              <Avatar name={user?.name} initials={user?.initials} url={user?.avatarUrl} size={38} />
            </Pressable>
          </Row>
        }
      />
      <View style={{ paddingHorizontal: space.xl, paddingBottom: space.xxl + space.lg }}>
        {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
        <AppUpdateBanner />
        <SearchBar />
        <Suggestions items={suggestions} />
        {loading && !data ? (
          <View style={{ gap: space.md }}>
            <Skeleton height={170} />
            <Skeleton height={110} />
            <Skeleton height={220} />
          </View>
        ) : data ? (
          <>
            {owner ? (
              <OwnerHome data={data} onTask={updateTask} onMarkRead={markAlertRead} />
            ) : (
              <StaffHome data={data} onTask={updateTask} onMarkRead={markAlertRead} />
            )}
            <View style={{ marginTop: space.lg }}>
              <OfficeDesk />
            </View>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

function Hero({ eyebrow, value, caption, chips }: { eyebrow: string; value: string; caption: string; chips: [string, string][] }) {
  const t = useTheme();
  return (
    <View style={[styles.hero, { backgroundColor: t.hero, borderRadius: t.cardRadius + 4 }]}>
      <Image source={require('@/../assets/brand/mark.png')} style={styles.heroMark} contentFit="contain" />
      <View style={[styles.heroBar, { backgroundColor: t.brand }]} />
      <Txt variant="label" style={{ color: Brand.goldGleam }}>
        {eyebrow}
      </Txt>
      <Txt style={styles.heroValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
      <Txt variant="caption" tone="heroMuted">
        {caption}
      </Txt>
      <Row style={{ marginTop: space.lg, gap: space.sm, flexWrap: 'wrap' }}>
        {chips.map(([k, v]) => (
          <View key={k} style={styles.heroChip}>
            <Txt variant="caption" tone="heroMuted">
              {k}
            </Txt>
            <Txt variant="bodyStrong" tone="heroText">
              {v}
            </Txt>
          </View>
        ))}
      </Row>
    </View>
  );
}

function OwnerHome({ data, onTask, onMarkRead }: { data: DashboardOverview; onTask: (t: Task) => void; onMarkRead: (id?: string) => void }) {
  const t = useTheme();
  const k = data.kpis;
  const critical = data.teamTasks.filter((x) => x.status !== 'Done' && (x.priority === 'Critical' || (!!x.due_date && x.due_date < data.todayDubai)));
  const maxStage = Math.max(1, ...data.stageCounts.map((s) => s.count));
  const nameOf = (id: string) => data.teamTaskSummary.find((m) => m.userId === id)?.name.split(' ')[0];

  return (
    <View>
      <Hero
        eyebrow="Live brokerage book"
        value={aed(k.loanBookAed)}
        caption={`${k.activeCasesCount} active deals · est. commission ${aed(k.expectedDsaAed)}`}
        chips={[
          ['3M EIBOR', `${Number(k.eibor3m).toFixed(2)}%`],
          ['Leads', String(k.totalLeadsCount)],
          ['In office', `${k.checkedInCount}/${k.totalStaffCount}`],
        ]}
      />

      <Alerts data={data} onMarkRead={onMarkRead} />

      <QuickInsideHome team={data.teamTaskSummary} />

      {k.pendingApprovalsCount > 0 || critical.length > 0 || k.activeFieldVisitsCount > 0 ? (
        <>
          <SectionHeader title="Needs you now" />
          <Card padded={false}>
            {k.pendingApprovalsCount > 0 ? (
              <ListRow
                left={<IconBubble name="approvals" color={Brand.gold} />}
                title={`${k.pendingApprovalsCount} approval${k.pendingApprovalsCount > 1 ? 's' : ''} waiting`}
                subtitle={data.pendingApprovals.slice(0, 2).map((a) => a.title).join(' · ')}
                onPress={() => router.navigate('/approvals')}
              />
            ) : null}
            {critical.length > 0 ? (
              <>
                {k.pendingApprovalsCount > 0 ? <Divider inset={64} /> : null}
                <ListRow
                  left={<IconBubble name="warning" color={t.danger} />}
                  title={`${critical.length} critical or overdue task${critical.length > 1 ? 's' : ''}`}
                  subtitle={critical.slice(0, 2).map((x) => `${x.title}${nameOf(x.assigned_to) ? ` (${nameOf(x.assigned_to)})` : ''}`).join(' · ')}
                  onPress={() => router.push('/all-tasks')}
                />
              </>
            ) : null}
            {k.activeFieldVisitsCount > 0 ? (
              <>
                {k.pendingApprovalsCount > 0 || critical.length > 0 ? <Divider inset={64} /> : null}
                <ListRow
                  left={<IconBubble name="pin" color={t.info} />}
                  title={`${k.activeFieldVisitsCount} team member${k.activeFieldVisitsCount > 1 ? 's' : ''} in the field`}
                  subtitle="Property viewings, developer & DLD trustee visits live"
                  onPress={() => router.push('/field-duty')}
                />
              </>
            ) : null}
          </Card>
        </>
      ) : null}

      <View style={styles.grid}>
        <KpiTile icon="bolt" label="New enquiries today" value={String(k.todayEnquiriesCount)} onPress={() => router.navigate({ pathname: '/pipeline', params: { view: 'leads' } })} />
        <KpiTile icon="money" label="Est. commission" value={aed(k.expectedDsaAed)} tone={t.accent} />
        <KpiTile icon="pipeline" label="Active deals" value={String(k.activeCasesCount)} onPress={() => router.navigate('/pipeline')} />
        <KpiTile icon="team" label="Team in office" value={`${k.checkedInCount}/${k.totalStaffCount}`} tone={t.info} onPress={() => router.navigate('/team')} />
      </View>

      <SectionHeader title="Pipeline" action="Open" onAction={() => router.navigate('/pipeline')} />
      <Card>
        {data.stageCounts.map((s) => (
          <Pressable key={s.code} onPress={() => router.navigate({ pathname: '/pipeline', params: { stage: s.code } })} style={styles.funnelRow}>
            <Txt variant="caption" tone="muted" style={{ width: 82 }} numberOfLines={1}>
              {s.shortLabel.replace(/^\d+\s/, '')}
            </Txt>
            <View style={{ flex: 1, minWidth: 44, height: 10, borderRadius: 5, backgroundColor: t.surfaceAlt, overflow: 'hidden' }}>
              <View style={{ width: `${(s.count / maxStage) * 100}%`, minWidth: s.count ? 6 : 0, height: 10, borderRadius: 5, backgroundColor: stageOf(s.code).accentHex || s.accentHex }} />
            </View>
            <Txt variant="bodyStrong" style={{ width: 26, textAlign: 'right' }}>
              {s.count}
            </Txt>
            <Txt variant="caption" tone="faint" style={{ width: 58, textAlign: 'right' }} numberOfLines={1}>
              {s.loanVolumeAed ? aed(s.loanVolumeAed).replace('AED ', '') : '—'}
            </Txt>
          </Pressable>
        ))}
      </Card>

      <SectionHeader title="Team pulse" action="All" onAction={() => router.navigate('/team')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingRight: space.xl }} style={{ marginHorizontal: -space.xl, paddingLeft: space.xl }}>
        {data.teamTaskSummary.filter((m) => !m.isIndependent).map((m) => (
          <Card key={m.userId} style={{ width: 128, alignItems: 'center' }} onPress={() => router.push({ pathname: '/staff/[id]', params: { id: m.userId } })}>
            <Avatar name={m.name} initials={m.initials} url={m.avatarUrl} size={52} online={m.checkedInToday} />
            <Txt variant="bodyStrong" numberOfLines={1} style={{ marginTop: space.sm }}>
              {m.name.split(' ')[0]}
            </Txt>
            <Txt variant="caption" tone="faint" numberOfLines={1}>
              {m.designation}
            </Txt>
            <Row style={{ marginTop: space.sm, gap: 6 }}>
              <Txt variant="caption" tone="muted">
                {m.openCount} open
              </Txt>
              {m.criticalCount ? (
                <Txt variant="caption" tone="danger">
                  · {m.criticalCount}!
                </Txt>
              ) : null}
            </Row>
          </Card>
        ))}
      </ScrollView>

      <Deadlines data={data} />
      <MyTasks data={data} onTask={onTask} />
    </View>
  );
}

function StaffHome({ data, onTask, onMarkRead }: { data: DashboardOverview; onTask: (t: Task) => void; onMarkRead: (id?: string) => void }) {
  const t = useTheme();
  const { user } = useAuth();
  const independent = user?.role === 'INDEPENDENT' || !!user?.isIndependent;
  const me = data.teamTaskSummary.find((m) => m.userId === user?.id);
  const todays = data.myTasks.filter((x) => !!x.due_date && x.due_date <= data.todayDubai);
  const done = todays.filter((x) => x.status === 'Done').length;

  return (
    <View>
      <Hero
        eyebrow={independent ? 'Independent Advisory' : 'Today'}
        value={`${done}/${todays.length || 0} done`}
        caption={todays.length ? `${todays.length - done} task${todays.length - done === 1 ? '' : 's'} left for today` : 'No tasks due today'}
        chips={[
          [independent ? 'Active deals' : 'My deals', String(data.kpis.activeCasesCount)],
          [independent ? 'Leads' : 'My leads', String(data.kpis.totalLeadsCount)],
          ['3M EIBOR', `${Number(data.kpis.eibor3m).toFixed(2)}%`],
        ]}
      />
      {todays.length ? (
        <View style={{ marginTop: space.md }}>
          <ProgressBar value={done / todays.length} color={t.brand} />
        </View>
      ) : null}

      <Alerts data={data} onMarkRead={onMarkRead} />

      {!independent ? (
        <Card style={{ marginTop: space.lg }}>
          <Row style={{ flexWrap: 'wrap', rowGap: space.sm }}>
            <IconBubble
              name={me?.checkedOutToday ? 'checkCircle' : me?.checkedInToday ? (me?.dailyReportSubmittedToday ? 'logout' : 'note') : 'qr'}
              color={me?.checkedOutToday ? t.textMuted : me?.checkedInToday ? (me?.dailyReportSubmittedToday ? t.success : t.warning) : t.accent}
            />
            <View style={{ flex: 1, minWidth: 140 }}>
              <Txt variant="bodyStrong">
                {me?.checkedOutToday
                  ? 'Checked out for today'
                  : me?.checkedInToday
                    ? me?.dailyReportSubmittedToday
                      ? 'Daily Report submitted · Ready to check out'
                      : 'Checked in · Daily Report pending'
                    : 'Not checked in yet'}
              </Txt>
              <Txt variant="caption" tone="muted">
                {me?.checkedOutToday
                  ? 'Your daily report and check-out are complete. Back in the office? Check in again.'
                  : me?.checkedInToday
                    ? me?.dailyReportSubmittedToday
                      ? 'Your detailed daily activity report is verified. Tap to check out when leaving.'
                      : 'Complete & submit your Detailed Daily Activity Report to unlock check-out.'
                    : 'Tap to check in on Office Wi-Fi or scan Reception QR.'}
              </Txt>
            </View>
            {me?.checkedInToday && !me?.checkedOutToday ? (
              <Button
                small
                title={me?.dailyReportSubmittedToday ? 'Check out' : 'Daily report'}
                kind={me?.dailyReportSubmittedToday ? 'gold' : 'primary'}
                onPress={() => router.push('/daily-report')}
              />
            ) : (
              <Button small title={me?.checkedOutToday ? 'Back in office' : 'Check in'} kind={me?.checkedOutToday ? 'secondary' : 'primary'} onPress={() => router.push('/check-in')} />
            )}
          </Row>
        </Card>
      ) : null}

      <QuickInsideHome team={data.teamTaskSummary} />

      <MyTasks data={data} onTask={onTask} />

      {data.assignedClients.length ? (
        <>
          <SectionHeader title="My clients" action="All" onAction={() => router.navigate({ pathname: '/pipeline', params: { view: 'leads' } })} />
          <Card padded={false}>
            {data.assignedClients.slice(0, 5).map((c, i) => (
              <View key={c.id}>
                {i ? <Divider inset={16} /> : null}
                <ListRow title={c.contactName} subtitle={`${c.referenceCode} · ${c.sourceChannel} · ${aed(c.propertyPriceAed)}`} right={<Txt variant="caption" tone="muted">{humanize(c.status)}</Txt>} chevron={false} />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Deadlines data={data} />
    </View>
  );
}

function MyTasks({ data, onTask }: { data: DashboardOverview; onTask: (t: Task) => void }) {
  const open = data.myTasks.filter((x) => x.status !== 'Done').slice(0, 6);
  return (
    <>
      <SectionHeader title="My tasks" action="Add" onAction={() => router.push('/new-task')} />
      <Card padded={false}>
        {open.length ? (
          open.map((task, i) => (
            <View key={task.id}>
              {i ? <Divider inset={52} /> : null}
              <TaskRow task={task} onChange={onTask} />
            </View>
          ))
        ) : (
          <EmptyState icon="checkCircle" title="All clear" body="No open tasks. Nice work." />
        )}
      </Card>
    </>
  );
}

function Deadlines({ data }: { data: DashboardOverview }) {
  if (!data.upcomingDeadlines.length) return null;
  return (
    <>
      <SectionHeader title="Coming up" />
      <Card padded={false}>
        {data.upcomingDeadlines.slice(0, 4).map((e, i) => (
          <View key={e.id}>
            {i ? <Divider inset={64} /> : null}
            <ListRow left={<IconBubble name="clock" color={Brand.gold} />} title={e.title} subtitle={eventTime(e.starts_at)} chevron={false} />
          </View>
        ))}
      </Card>
    </>
  );
}

/** High-contrast Home Notifications & Briefings Card pinned right below the Hero for instant legibility. */
function Alerts({ data, onMarkRead }: { data: DashboardOverview; onMarkRead: (id?: string) => void }) {
  const t = useTheme();
  const { user } = useAuth();
  const unreadItems = data.criticalAlerts.filter((n) => !n.is_read);
  const visible = unreadItems.slice(0, 4);
  const hasUnread = unreadItems.length > 0;

  const openAlert = (n: NotificationItem) => {
    if (!n.is_read) onMarkRead(n.id);
    const target = mapWebHrefToNativeRoute(n.href, { isOwner: !!user?.isOwner });
    router.push((target || '/notifications') as never);
  };

  return (
    <View style={{ marginTop: space.lg }}>
      <View
        style={[
          styles.alertCard,
          {
            backgroundColor: hasUnread ? t.alertBg : t.surface,
            borderColor: hasUnread ? t.alertAccent : t.border,
            borderRadius: t.cardRadius,
          },
        ]}>
        <View
          style={[
            styles.alertHeader,
            {
              backgroundColor: hasUnread ? t.alertAccent : Brand.navy,
            },
          ]}>
          <Row style={{ gap: space.sm, flex: 1 }}>
            <Icon name="bell" size={16} color="#ffffff" />
            <Txt variant="bodyStrong" style={{ color: '#ffffff', flexShrink: 1 }} numberOfLines={1}>
              Notifications &amp; Alerts
            </Txt>
          </Row>
          <View style={styles.alertBadge}>
            <Txt style={styles.alertBadgeText}>{hasUnread ? `${unreadItems.length} UNREAD` : 'ALL CLEAR'}</Txt>
          </View>
        </View>

        {visible.length > 0 ? (
          <View style={{ paddingVertical: 4 }}>
            {visible.map((n, i) => {
              const toneColor = n.severity === 'critical' ? t.danger : n.severity === 'warning' ? t.warning : t.info;
              const subtitle = [n.body?.trim(), timeAgo(n.created_at)].filter(Boolean).join(' · ');
              return (
                <View key={n.id}>
                  {i > 0 ? <Divider inset={56} /> : null}
                  <ListRow
                    left={<IconBubble name={n.severity === 'info' ? 'bell' : 'warning'} color={toneColor} size={34} />}
                    title={n.title}
                    subtitle={subtitle}
                    emphasis
                    onPress={() => openAlert(n)}
                  />
                </View>
              );
            })}
            <View style={[styles.alertFooter, { borderTopColor: hasUnread ? t.alertBorder : t.border }]}>
              <Pressable hitSlop={8} onPress={() => onMarkRead()}>
                <Txt variant="caption" style={{ color: t.alertAccent, fontWeight: '700' }}>
                  Mark all read
                </Txt>
              </Pressable>
              <Pressable hitSlop={8} onPress={() => router.push('/notifications')}>
                <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
                  View all ({data.criticalAlerts.length}) →
                </Txt>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable onPress={() => router.push('/notifications')} style={styles.alertEmpty}>
            <Icon name="checkCircle" size={18} color={t.success} />
            <Txt variant="caption" style={{ flex: 1, fontWeight: '600' }}>
              All caught up — no unread alerts right now.
            </Txt>
            <Badge label="Inbox" tone="info" />
          </Pressable>
        )}
      </View>
    </View>
  );
}

type Suggestion = { icon: IconName; label: string; badge?: number; onPress: () => void };

/** Full-width search entry, the first thing on the home screen. */
function SearchBar() {
  const t = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: t.surface, borderColor: t.border }]}>
      <Pressable
        onPress={() => router.push('/search')}
        accessibilityRole="search"
        accessibilityLabel="Search clients, deals and people"
        style={({ pressed }) => [styles.searchTrigger, { opacity: pressed ? 0.72 : 1 }]}>
        <Icon name="search" size={20} color={t.text} />
        <Txt style={{ flex: 1, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>
          Search clients, deals
        </Txt>
      </Pressable>
      <Pressable
        onPress={() => router.push('/utilities')}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Utilities"
        style={({ pressed }) => [styles.searchChip, { backgroundColor: t.surfaceAlt, borderColor: t.border, opacity: pressed ? 0.75 : 1 }]}>
        <Icon name="bolt" size={14} color={t.primary} />
        <Txt variant="caption" style={{ fontWeight: '700' }}>
          Tools
        </Txt>
      </Pressable>
    </View>
  );
}

/** Grid of square shortcut tiles: the most-used actions one tap away. */
function Suggestions({ items }: { items: Suggestion[] }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: space.lg }}>
      <SectionHeader title="Suggestions" />
      <View style={styles.tiles}>
        {items.map((it) => (
          <Pressable
            key={it.label}
            onPress={it.onPress}
            accessibilityRole="button"
            accessibilityLabel={it.badge ? `${it.label}, ${it.badge} waiting` : it.label}
            style={({ pressed }) => [styles.tileWrap, pressed && { transform: [{ scale: 0.96 }] }]}>
            <View style={[styles.tile, { backgroundColor: t.surface, borderColor: t.border, borderRadius: t.cardRadius }]}>
              <Icon name={it.icon} size={24} color={t.text} />
              {it.badge ? (
                <View style={[styles.tileBadge, { backgroundColor: t.alertAccent }]}>
                  <Txt style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{it.badge > 99 ? '99+' : it.badge}</Txt>
                </View>
              ) : null}
            </View>
            <Txt variant="caption" style={{ fontWeight: '600', marginTop: 6, textAlign: 'center' }} numberOfLines={1}>
              {it.label}
            </Txt>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { padding: space.xl, overflow: 'hidden' },
  heroMark: { position: 'absolute', right: -16, top: -10, width: 176, height: 194, opacity: 0.11 },
  heroBar: { width: 28, height: 4, borderRadius: 2, marginBottom: space.md },
  roundBtn: { width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  countPill: {
    position: 'absolute',
    top: -5,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillText: { color: '#ffffff', fontSize: 10, fontWeight: '800', lineHeight: 12 },
  alertCard: { borderWidth: 1.5, overflow: 'hidden' },
  alertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: 11,
  },
  alertBadge: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  alertBadgeText: { color: '#ffffff', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  alertFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  alertEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 56, borderRadius: radius.pill, borderWidth: 1, paddingRight: 8 },
  searchTrigger: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, height: '100%', paddingLeft: space.xl },
  searchChip: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 40, paddingHorizontal: 13, borderRadius: radius.pill, borderWidth: 1 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg, justifyContent: 'space-between' },
  tileWrap: { width: '23%', alignItems: 'center' },
  tile: { width: '100%', aspectRatio: 1.1, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tileBadge: { position: 'absolute', top: 5, right: 5, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  heroValue: { color: '#fff', fontSize: 36, lineHeight: 44, fontWeight: '800', letterSpacing: -1, marginTop: space.xs, fontVariant: ['tabular-nums'] },
  heroChip: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.1)' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.lg },
  funnelRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 7 },
});

/** Home board, notes & alarms and invoices (same records as the web OS). Keeps phone alarms in sync. */
function OfficeDesk() {
  const t = useTheme();
  const { user } = useAuth();
  const { data } = useApi<{ rows: OfficeNote[] }>('/office/notes', { pollMs: 120_000 });
  useEffect(() => {
    if (data && user) void syncAlarmNotifications(data.rows, user.id).catch(() => {});
  }, [data, user]);
  const open = (data?.rows ?? []).filter((n) => !n.done);
  const alerts = open.filter((n) => n.kind === 'alert' && n.createdBy !== user?.id && !n.dismissedBy.includes(user?.id ?? '')).length;
  const alarms = open.filter((n) => n.kind === 'alarm').length;
  const admin = !!user && ADMIN_ROLES.has(user.role);
  return (
    <View style={{ marginBottom: space.lg }}>
      <SectionHeader title="Office desk" />
      <Card padded={false}>
        <ListRow title="Home board" subtitle="Daily tasks, completed & closings by department · tasks from → to" left={<IconBubble name="team" color={t.primary} />} onPress={() => router.push('/office/board')} />
        <Divider inset={64} />
        <ListRow
          title="Notes & alarms"
          subtitle={`${open.length} open${alerts ? ` · ${alerts} new alert${alerts > 1 ? 's' : ''}` : ''}${alarms ? ` · ${alarms} alarm${alarms > 1 ? 's' : ''}` : ''}`}
          left={<IconBubble name="bell" color={alerts ? t.danger : t.accent} />}
          onPress={() => router.push('/office/notes')}
        />
        {admin ? (
          <>
            <Divider inset={64} />
            <ListRow title="Invoices" subtitle="UAE VAT invoices with IBAN, SWIFT & IFSC · share as PDF" left={<IconBubble name="doc" color={t.info} />} onPress={() => router.push('/office/invoices')} />
          </>
        ) : null}
        <Divider inset={64} />
        <ListRow
          title={admin ? 'Agent commissions' : 'My commissions'}
          subtitle="Commission per deal, VAT, payment records and balance"
          left={<IconBubble name="money" color={t.success} />}
          onPress={() => router.push('/office/commissions')}
        />
        <Divider inset={64} />
        <ListRow
          title={user?.isOwner ? 'Warning register' : 'My warnings'}
          subtitle={user?.isOwner ? 'Issue warnings and track acknowledgement' : 'Read and acknowledge warnings issued to you'}
          left={<IconBubble name="flag" color={t.danger} />}
          onPress={() => router.push('/office/warnings')}
        />
      </Card>
    </View>
  );
}
