import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { TaskRow } from '@/components/task-row';
import {
  Avatar,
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
  Txt,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { aed, eventTime, firstName, greeting, humanize, timeAgo } from '@/lib/format';
import { Brand, radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { syncAlarmNotifications } from '@/lib/office';
import { ADMIN_ROLES, type OfficeNote } from '@/lib/shared/office';
import type { DashboardOverview, Task } from '@/lib/types';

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

  const unread = data?.criticalAlerts.filter((n) => !n.is_read).length ?? 0;
  const checkedIn = !!data?.teamTaskSummary.find((m) => m.userId === user?.id)?.checkedInToday;
  const pending = data?.kpis.pendingApprovalsCount ?? 0;
  const suggestions: Suggestion[] = owner
    ? [
        { icon: 'approvals', label: 'Approvals', badge: pending, onPress: () => router.navigate('/approvals') },
        { icon: 'pipeline', label: 'Pipeline', onPress: () => router.navigate('/pipeline') },
        { icon: 'team', label: 'Team', onPress: () => router.navigate('/team') },
        { icon: 'calculator', label: 'Calculator', onPress: () => router.push('/calculator') },
        { icon: 'personAdd', label: 'Enquiry', onPress: () => router.push('/new-lead') },
        { icon: 'plus', label: 'Task', onPress: () => router.push('/new-task') },
        { icon: 'card', label: 'My card', onPress: () => router.push('/digital-card') },
        { icon: 'bolt', label: 'Utilities', onPress: () => router.push('/utilities') },
      ]
    : [
        checkedIn
          ? { icon: 'clock', label: 'Close day', onPress: () => router.push('/day-close') }
          : { icon: 'qr', label: 'Check in', onPress: () => router.push('/check-in') },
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
      contentInsetAdjustmentBehavior="never"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
      <ScreenHeader
        subtitle={`${greeting()} · ${new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short' })}`}
        title={firstName(user?.name) || 'SWK OS'}
        right={
          <Row style={{ gap: space.md }}>
            <Pressable
              onPress={() => router.push('/notifications')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Notifications, ${unread} unread`}
              style={[styles.roundBtn, { backgroundColor: t.surfaceAlt }]}>
              <Icon name="bell" size={20} color={t.text} />
              {unread > 0 ? <View style={[styles.dot, { backgroundColor: t.danger, borderColor: t.bg }]} /> : null}
            </Pressable>
            <Pressable onPress={() => router.push('/profile')} accessibilityLabel="Profile">
              <Avatar name={user?.name} initials={user?.initials} url={user?.avatarUrl} size={36} />
            </Pressable>
          </Row>
        }
      />
      <View style={{ paddingHorizontal: space.xl, paddingBottom: 120 }}>
        {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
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
            {owner ? <OwnerHome data={data} onTask={updateTask} /> : <StaffHome data={data} onTask={updateTask} />}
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
      <Txt style={styles.heroValue}>{value}</Txt>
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

function OwnerHome({ data, onTask }: { data: DashboardOverview; onTask: (t: Task) => void }) {
  const t = useTheme();
  const k = data.kpis;
  const critical = data.teamTasks.filter((x) => x.status !== 'Done' && (x.priority === 'Critical' || x.due_date < data.todayDubai));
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
                <Divider inset={64} />
                <ListRow
                  left={<IconBubble name="pin" color={t.info} />}
                  title={`${k.activeFieldVisitsCount} team member${k.activeFieldVisitsCount > 1 ? 's' : ''} in the field`}
                  subtitle="Property viewings, developer & DLD trustee visits live"
                  chevron={false}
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
            <Txt variant="caption" tone="muted" style={{ width: 92 }} numberOfLines={1}>
              {s.shortLabel.replace(/^\d+\s/, '')}
            </Txt>
            <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: t.surfaceAlt, overflow: 'hidden' }}>
              <View style={{ width: `${(s.count / maxStage) * 100}%`, minWidth: s.count ? 6 : 0, height: 10, borderRadius: 5, backgroundColor: s.accentHex }} />
            </View>
            <Txt variant="bodyStrong" style={{ width: 28, textAlign: 'right' }}>
              {s.count}
            </Txt>
            <Txt variant="caption" tone="faint" style={{ width: 64, textAlign: 'right' }}>
              {s.loanVolumeAed ? aed(s.loanVolumeAed).replace('AED ', '') : '—'}
            </Txt>
          </Pressable>
        ))}
      </Card>

      <SectionHeader title="Team pulse" action="All" onAction={() => router.navigate('/team')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingRight: space.xl }} style={{ marginHorizontal: -space.xl, paddingLeft: space.xl }}>
        {data.teamTaskSummary.map((m) => (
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
      <Alerts data={data} />
      <MyTasks data={data} onTask={onTask} />
    </View>
  );
}

function StaffHome({ data, onTask }: { data: DashboardOverview; onTask: (t: Task) => void }) {
  const t = useTheme();
  const { user } = useAuth();
  const me = data.teamTaskSummary.find((m) => m.userId === user?.id);
  const todays = data.myTasks.filter((x) => x.due_date <= data.todayDubai);
  const done = todays.filter((x) => x.status === 'Done').length;

  return (
    <View>
      <Hero
        eyebrow="Today"
        value={`${done}/${todays.length || 0} done`}
        caption={todays.length ? `${todays.length - done} task${todays.length - done === 1 ? '' : 's'} left for today` : 'No tasks due today'}
        chips={[
          ['My cases', String(data.kpis.activeCasesCount)],
          ['My leads', String(data.kpis.totalLeadsCount)],
          ['3M EIBOR', `${Number(data.kpis.eibor3m).toFixed(2)}%`],
        ]}
      />
      {todays.length ? (
        <View style={{ marginTop: space.md }}>
          <ProgressBar value={done / todays.length} color={t.brand} />
        </View>
      ) : null}

      <Card style={{ marginTop: space.lg }}>
        <Row>
          <IconBubble name={me?.checkedInToday ? 'checkCircle' : 'qr'} color={me?.checkedInToday ? t.success : t.accent} />
          <View style={{ flex: 1 }}>
            <Txt variant="bodyStrong">{me?.checkedInToday ? 'Checked in at the office' : 'Not checked in yet'}</Txt>
            <Txt variant="caption" tone="muted">
              {me?.checkedInToday ? 'Submit your daily close before you leave.' : 'Scan the reception QR to start your day.'}
            </Txt>
          </View>
          <Button small title={me?.checkedInToday ? 'Close day' : 'Check in'} kind={me?.checkedInToday ? 'secondary' : 'primary'} onPress={() => router.push(me?.checkedInToday ? '/day-close' : '/check-in')} />
        </Row>
      </Card>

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
      <Alerts data={data} />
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

function Alerts({ data }: { data: DashboardOverview }) {
  const t = useTheme();
  const items = data.criticalAlerts.filter((n) => !n.is_read).slice(0, 3);
  if (!items.length) return null;
  return (
    <>
      <SectionHeader title="Alerts" action="All" onAction={() => router.push('/notifications')} />
      <Card padded={false}>
        {items.map((n, i) => (
          <View key={n.id}>
            {i ? <Divider inset={64} /> : null}
            <ListRow
              left={<IconBubble name={n.severity === 'info' ? 'bell' : 'warning'} color={n.severity === 'critical' ? t.danger : n.severity === 'warning' ? t.warning : t.info} />}
              title={n.title}
              subtitle={`${n.body} · ${timeAgo(n.created_at)}`}
              chevron={false}
            />
          </View>
        ))}
      </Card>
    </>
  );
}

type Suggestion = { icon: IconName; label: string; badge?: number; onPress: () => void };

/** Full-width search entry, the first thing on the home screen. */
function SearchBar() {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => router.push('/search')}
      accessibilityRole="search"
      accessibilityLabel="Search clients, cases and people"
      style={({ pressed }) => [styles.search, { backgroundColor: t.surfaceAlt, opacity: pressed ? 0.85 : 1 }]}>
      <Icon name="search" size={20} color={t.text} />
      <Txt style={{ flex: 1, fontSize: 17, fontWeight: '600' }} numberOfLines={1}>
        Search clients, cases
      </Txt>
      <Pressable
        onPress={() => router.push('/utilities')}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Utilities"
        style={[styles.searchChip, { backgroundColor: t.surface }]}>
        <Icon name="bolt" size={14} color={t.text} />
        <Txt variant="caption" style={{ fontWeight: '700' }}>
          Tools
        </Txt>
      </Pressable>
    </Pressable>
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
            <View style={[styles.tile, { backgroundColor: t.surfaceAlt, borderRadius: t.cardRadius }]}>
              <Icon name={it.icon} size={26} color={t.text} />
              {it.badge ? (
                <View style={[styles.tileBadge, { backgroundColor: t.brand }]}>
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
  roundBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.md, height: 58, borderRadius: radius.pill, paddingLeft: space.xl, paddingRight: 8 },
  searchChip: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 42, paddingHorizontal: 14, borderRadius: radius.pill },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg, justifyContent: 'space-between' },
  tileWrap: { width: '23%', alignItems: 'center' },
  tile: { width: '100%', aspectRatio: 1.1, alignItems: 'center', justifyContent: 'center' },
  tileBadge: { position: 'absolute', top: 6, right: 6, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  heroValue: { color: '#fff', fontSize: 38, lineHeight: 46, fontWeight: '800', letterSpacing: -1, marginTop: space.xs, fontVariant: ['tabular-nums'] },
  heroChip: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.08)' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.lg },
  funnelRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 7 },
  dot: { position: 'absolute', top: 6, right: 6, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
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
          title={user?.role === 'OWNER' ? 'Warning register' : 'My warnings'}
          subtitle={user?.role === 'OWNER' ? 'Issue warnings and track acknowledgement' : 'Read and acknowledge warnings issued to you'}
          left={<IconBubble name="flag" color={t.danger} />}
          onPress={() => router.push('/office/warnings')}
        />
      </Card>
    </View>
  );
}
