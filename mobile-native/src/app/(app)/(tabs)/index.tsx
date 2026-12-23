import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { AppUpdateBanner } from '@/components/app-update-banner';
import { Icon, type IconName } from '@/components/icon';
import { LogFollowUpSheet } from '@/components/log-follow-up-sheet';
import { OsOptions } from '@/components/os-options';
import { SirenTopBar } from '@/components/siren-ui';
import { StaffWorkflowTable } from '@/components/staff-workflow-table';
import { TaskRow } from '@/components/task-row';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  ErrorBanner,
  KpiTile,
  ListRow,
  ProgressBar,
  Row,
  SectionHeader,
  Segmented,
  Skeleton,
  tap,
  Txt,
  type Tone,
} from '@/components/ui';
import { isSupervisor, useAuth } from '@/lib/auth';
import { aed } from '@/lib/format';
import { useLive } from '@/lib/live';
import { Brand, radius, space, useTheme } from '@/lib/theme';
import type { DashboardOverview, DetailedFollowUpItem, Task } from '@/lib/types';
import { useApi } from '@/lib/use-api';

interface Shortcut {
  key: string;
  label: string;
  icon: IconName;
  badge?: number;
  onPress: () => void;
}

type TaskFilter = 'open' | 'overdue' | 'today' | 'byMe';
type FollowUpFilter = 'overdue' | 'today' | 'upcoming';

/**
 * Home — "Options" shows every OS option this person has as icon shortcuts. "Today" has one card per area
 * (tasks, cases, daily work, next-day plan, team, follow-ups, live deals), or the command sections for the Owner,
 * then the staff workflow table.
 */
export default function Home() {
  const t = useTheme();
  const { user } = useAuth();
  const { data, error, loading, refreshing, refresh, reload, mutate } = useApi<DashboardOverview>(
    '/dashboard/overview',
    { pollMs: 15_000 },
  );
  useLive(() => {
    reload();
  });

  const [view, setView] = useState<'options' | 'today'>('options');
  const owner = !!user?.isOwner;
  const supervisor = isSupervisor(user);
  const today = data?.todayDubai ?? '';
  const unread = data?.criticalAlerts.filter((n) => !n.is_read).length ?? 0;
  const myDay = data?.teamTaskSummary.find((m) => m.userId === user?.id);
  const checkedIn = !!myDay?.checkedInToday;
  const checkedOut = !!myDay?.checkedOutToday;
  const pendingApprovals = data?.kpis.pendingApprovalsCount ?? 0;

  const updateTask = (next: Task) =>
    mutate(
      (prev) =>
        prev && {
          ...prev,
          myTasks: prev.myTasks.map((x) => (x.id === next.id ? next : x)),
          teamTasks: prev.teamTasks.map((x) => (x.id === next.id ? next : x)),
        },
    );

  /* ── Desk shortcuts: same set and order as Betterway (staff vs owner) ── */
  const shortcuts: Shortcut[] = useMemo(() => {
    const attendance: Shortcut = checkedOut
      ? { key: 'att', label: 'Day closed', icon: 'checkCircle', onPress: () => router.push('/day-close') }
      : checkedIn
        ? { key: 'att', label: 'Close day', icon: 'clock', onPress: () => router.push('/day-close') }
        : { key: 'att', label: 'Check in', icon: 'qr', onPress: () => router.push('/check-in') };
    const daily: Shortcut[] = [
      { key: 'work', label: 'Daily work', icon: 'note', onPress: () => router.push('/day-log') },
      { key: 'plan', label: 'Next-day plan', icon: 'calendar', onPress: () => router.push('/day-plan') },
      { key: 'followups', label: 'Follow-ups', icon: 'call', onPress: () => router.push('/follow-ups') },
    ];
    const common: Shortcut[] = [
      { key: 'expenses', label: 'Expenses', icon: 'money', onPress: () => router.push('/expenses' as never) },
      { key: 'sheets', label: 'Sheets', icon: 'doc', onPress: () => router.push('/sheets' as never) },
      { key: 'desk', label: 'Sales desk', icon: 'pipeline', onPress: () => router.push('/sales-desk') },
      { key: 'calc', label: 'Calculator', icon: 'calculator', onPress: () => router.push('/calculator') },
      { key: 'academy', label: 'Academy', icon: 'book', onPress: () => router.push('/academy') },
    ];
    const tail: Shortcut[] = [
      { key: 'utilities', label: 'Utilities', icon: 'bolt', onPress: () => router.push('/utilities') },
      { key: 'search', label: 'Search', icon: 'search', onPress: () => router.push('/search') },
    ];
    if (owner) {
      return [
        { key: 'approvals', label: 'Approvals', icon: 'approvals', badge: pendingApprovals, onPress: () => router.navigate('/approvals') },
        { key: 'team', label: 'Team', icon: 'team', onPress: () => router.navigate('/team') },
        { key: 'report', label: 'Staff report', icon: 'trend', onPress: () => router.push('/staff-report' as never) },
        { key: 'teamday', label: 'Team day', icon: 'clock', onPress: () => router.push('/team-day') },
        { key: 'calllists', label: 'Calling lists', icon: 'dialpad', onPress: () => router.push('/call-lists' as never) },
        ...common,
        ...tail,
      ];
    }
    return [
      attendance,
      ...daily,
      { key: 'mycalls', label: 'Numbers to call', icon: 'dialpad', onPress: () => router.push('/my-calls' as never) },
      { key: 'inside', label: 'Inside', icon: 'inbox', onPress: () => router.navigate('/inbox') },
      ...common,
      { key: 'field', label: 'Field duty', icon: 'pin', onPress: () => router.push('/field-duty') },
      ...(supervisor
        ? [{ key: 'approvals', label: 'Approvals', icon: 'approvals' as IconName, badge: pendingApprovals, onPress: () => router.navigate('/approvals') }]
        : []),
      ...tail,
    ];
  }, [checkedIn, checkedOut, owner, pendingApprovals, supervisor]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
        <SirenTopBar
          avatarName={user?.name}
          avatarInitials={user?.initials}
          avatarUrl={user?.avatarUrl}
          online={checkedIn}
          onPressAvatar={() => router.push('/profile')}
          eyebrow={user?.designation || 'SWK Properties OS'}
          locationLabel={`Al Saqr HQ · ${today || 'Dubai'}`}
          onPressLocation={() => router.push('/search')}
          unreadCount={unread}
          onPressBell={() => router.push('/notifications')}
        />

        <View style={{ paddingHorizontal: space.xl, paddingBottom: 130, gap: space.lg }}>
          <AppUpdateBanner />
          {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}

          <Pressable
            onPress={() => {
              tap();
              router.push('/search');
            }}
            accessibilityRole="search"
            accessibilityLabel="Search UAE property, mortgage, deals and clients"
            style={({ pressed }) => [
              { flexDirection: 'row', alignItems: 'center', gap: space.md, height: 52, borderRadius: radius.pill, paddingHorizontal: space.lg },
              { backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Icon name="search" size={20} color={t.primary} />
            <Txt variant="body" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
              Search any UAE area or property
            </Txt>
          </Pressable>

          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: 'options', label: 'Options' },
              { value: 'today', label: 'Today' },
            ]}
          />

          {view === 'options' ? (
            <>
              <DeskShortcuts items={shortcuts} />
              <OsOptions />
            </>
          ) : loading && !data ? (
            <View style={{ gap: space.md, marginTop: space.sm }}>
              <Skeleton height={124} />
              <Skeleton height={160} />
            </View>
          ) : data ? (
            owner ? (
              <OwnerSections data={data} />
            ) : (
              <StaffDayHome data={data} userId={user?.id ?? ''} supervisor={supervisor} onTask={updateTask} reload={reload} />
            )
          ) : null}

          {view === 'today' ? <StaffWorkflowTable /> : null}
        </View>
      </KeyboardScroll>
    </View>
  );
}

/* ─────────────────────────────── Shared bits ─────────────────────────────── */

function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <View>
      <SectionHeader title={title} action={action} onAction={onAction} />
      {children}
    </View>
  );
}

/** Small count tile used across the cards (Open · Overdue · Today …). Tappable when it filters or opens. */
function Metric({ label, value, tone, selected, onPress }: { label: string; value: number | string; tone?: Tone; selected?: boolean; onPress?: () => void }) {
  const t = useTheme();
  const color =
    tone === 'danger' ? t.danger : tone === 'warning' ? t.warning : tone === 'success' ? t.success : tone === 'info' ? t.primary : t.text;
  const zero = value === 0 || value === '0';
  return (
    <Pressable
      disabled={!onPress}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={[
        st.metric,
        { borderColor: selected ? t.primary : t.border, backgroundColor: selected ? `${t.primary}14` : t.surfaceAlt },
      ]}>
      <Txt variant="numeral" style={{ fontSize: 20, color: zero ? t.textFaint : color }}>
        {value}
      </Txt>
      <Txt variant="caption" tone="muted" numberOfLines={1} style={{ fontSize: 11 }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Short labels for plan targets shown as chips when no named items are planned. */
const PLAN_LABEL: Record<string, string> = {
  callsMade: 'calls',
  newLeadsLogged: 'new leads',
  followUpsDone: 'follow-ups',
  viewingsConducted: 'visits',
  dealsProgressed: 'deals',
};

/** One logged or planned entry: time, what and who, then the note. */
function EntryRow({ time, title, note }: { time?: string; title: string; note?: string }) {
  return (
    <Row style={{ gap: space.sm, paddingVertical: 8, alignItems: 'flex-start' }}>
      {time ? (
        <Txt variant="caption" tone="muted" style={{ width: 44 }}>
          {time}
        </Txt>
      ) : null}
      <View style={{ flex: 1 }}>
        <Txt variant="field" numberOfLines={1}>
          {title}
        </Txt>
        {note ? (
          <Txt variant="caption" tone="muted" numberOfLines={2}>
            {note}
          </Txt>
        ) : null}
      </View>
    </Row>
  );
}

function FooterLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      hitSlop={8}
      onPress={() => {
        tap();
        onPress();
      }}
      style={{ paddingTop: space.md, alignItems: 'center' }}>
      <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
        {label} ›
      </Txt>
    </Pressable>
  );
}

function DeskShortcuts({ items }: { items: Shortcut[] }) {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  return (
    <Section title="Desk shortcuts">
      <View style={st.grid}>
        {items.map((s) => (
          <Pressable
            key={s.key}
            accessibilityLabel={s.badge ? `${s.label}, ${s.badge} new` : s.label}
            onPress={() => {
              tap();
              s.onPress();
            }}
            style={({ pressed }) => [st.tile, { opacity: pressed ? 0.7 : 1 }]}>
            <View style={[st.tileIcon, { backgroundColor: dark ? 'rgba(53, 173, 237,0.16)' : t.surface, borderColor: t.border }]}>
              <Icon name={s.icon} size={22} color={dark ? '#C9E9FB' : Brand.teal} />
              {s.badge ? (
                <View style={st.badge}>
                  <Txt variant="label" style={{ color: '#FFFFFF', fontSize: 10 }}>
                    {s.badge > 99 ? '99+' : s.badge}
                  </Txt>
                </View>
              ) : null}
            </View>
            <Txt variant="caption" tone="text" numberOfLines={1} style={{ marginTop: 6, fontSize: 11.5, fontWeight: '600' }}>
              {s.label}
            </Txt>
          </Pressable>
        ))}
      </View>
    </Section>
  );
}

/* ─────────────────────────────── Staff: My day ─────────────────────────────── */

function StaffDayHome({
  data,
  userId,
  supervisor,
  onTask,
  reload,
}: {
  data: DashboardOverview;
  userId: string;
  supervisor: boolean;
  onTask: (next: Task) => void;
  reload: () => void;
}) {
  const t = useTheme();
  const today = data.todayDubai;
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('open');
  const [fuFilter, setFuFilter] = useState<FollowUpFilter>('overdue');

  /* Tasks */
  const open = data.myTasks.filter((x) => x.status !== 'Done');
  const overdue = open.filter((x) => (x.due_date || '') < today);
  const dueToday = open.filter((x) => x.due_date === today);
  const byMe = data.teamTasks.filter((x) => x.created_by === userId && x.assigned_to !== userId && x.status !== 'Done');
  const shownTasks = { open, overdue, today: dueToday, byMe }[taskFilter];

  /* Cases & enquiries */
  const pipeline = data.myPipelineItems ?? [];
  const deals = pipeline.filter((p) => p.kind === 'deal');
  const enquiries = pipeline.filter((p) => p.kind === 'lead');
  const openEnquiries = enquiries.filter((p) => !/lost|closed|won|converted/i.test(p.stage));

  /* Follow-ups */
  const followUps = data.detailedFollowUps ?? [];
  const fuBy = (u: FollowUpFilter) => followUps.filter((f) => f.urgency === u);
  const shownFollowUps = fuBy(fuFilter);

  /* Daily work & plan */
  const work = data.todayDailyWork;
  const pva = data.planVsActual;
  const plan = data.tomorrowPlan;
  const loggedToday = work?.activitiesCount ?? 0;
  const plannedItems =
    (plan?.plannedActivities?.length ?? 0) || Object.values(plan?.metrics ?? {}).filter((v) => Number(v) > 0).length;
  const audit = data.teamPlanAudit ?? [];
  const recent = work?.recent ?? [];
  const planned = plan?.plannedActivities ?? [];
  const targets = Object.entries(plan?.metrics ?? {}).filter(([, v]) => Number(v) > 0);

  /* Team */
  const team = data.teamTaskSummary.filter((m) => !m.isIndependent);
  const inOffice = team.filter((m) => m.checkedInToday).length;
  const reports = team.filter((m) => m.dailyReportSubmittedToday).length;

  /* Live deals by stage (the real-estate side of Betterway's bank-logins card) */
  const liveStages = data.stageCounts.filter((s) => s.count > 0);

  return (
    <>
      <Section title="Tasks" action="Assign" onAction={() => router.push('/new-task')}>
        <Card>
          <Row style={{ gap: space.sm }}>
            <Metric label="Open" value={open.length} selected={taskFilter === 'open'} onPress={() => setTaskFilter('open')} />
            <Metric label="Overdue" value={overdue.length} tone="danger" selected={taskFilter === 'overdue'} onPress={() => setTaskFilter('overdue')} />
            <Metric label="Today" value={dueToday.length} tone="warning" selected={taskFilter === 'today'} onPress={() => setTaskFilter('today')} />
            <Metric label="By me" value={byMe.length} selected={taskFilter === 'byMe'} onPress={() => setTaskFilter('byMe')} />
          </Row>
          {shownTasks.length === 0 ? (
            <Txt variant="body" tone="muted" style={{ marginTop: space.md }}>
              Nothing open. You are all clear.
            </Txt>
          ) : (
            <View style={{ marginTop: space.sm }}>
              {shownTasks.slice(0, 3).map((task, i) => (
                <View key={task.id}>
                  {i > 0 ? <Divider /> : null}
                  <TaskRow task={task} onChange={onTask} assignee={taskFilter === 'byMe' ? task.toName : undefined} />
                </View>
              ))}
            </View>
          )}
          <FooterLink label="All my tasks" onPress={() => router.navigate('/tasks')} />
        </Card>
      </Section>

      <Section title="My cases" action="Open" onAction={() => router.push('/my-cases')}>
        <Card>
          <Row style={{ gap: space.sm }}>
            <Metric label="Deals" value={deals.length} tone="info" onPress={() => router.push('/sales-desk')} />
            <Metric label="Enquiries" value={enquiries.length} tone="info" onPress={() => router.push('/my-cases')} />
            <Metric label="Follow-up due" value={fuBy('overdue').length + fuBy('today').length} tone="warning" />
          </Row>
          <View style={{ marginTop: space.md }}>
            <ListRow
              title="File an enquiry"
              subtitle={`${openEnquiries.length} open · ${data.kpis.todayEnquiriesCount} filed today`}
              left={<Icon name="personAdd" size={20} color={t.primary} />}
              onPress={() => router.push('/new-lead')}
            />
          </View>
        </Card>
      </Section>

      <Section title="Today’s work" action="Log work" onAction={() => router.push('/day-log')}>
        <Card>
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt variant="bodyStrong">{loggedToday ? `${loggedToday} entr${loggedToday === 1 ? 'y' : 'ies'} logged` : 'Nothing logged yet'}</Txt>
            <Badge label={work?.submitted ? 'Day closed' : 'Open'} tone={work?.submitted ? 'success' : 'neutral'} />
          </Row>
          <Row style={{ gap: space.sm, marginTop: space.sm }}>
            <Metric label="Calls" value={work?.metrics.callsMade ?? 0} />
            <Metric label="Leads" value={work?.metrics.newLeadsLogged ?? 0} />
            <Metric label="Follow-ups" value={work?.metrics.followUpsDone ?? 0} />
            <Metric label="Visits" value={work?.metrics.viewingsConducted ?? 0} />
          </Row>
          {pva?.hasPlan ? (
            <View style={{ marginTop: space.md, gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="caption" tone="muted">
                  Today’s plan
                </Txt>
                <Txt variant="caption" style={{ color: pva.missedCount ? t.text : t.success, fontWeight: '700' }}>
                  {pva.completedCount} of {pva.items.length} done
                </Txt>
              </Row>
              <ProgressBar value={pva.completionPct / 100} color={pva.completionPct >= 80 ? t.success : t.warning} />
            </View>
          ) : null}
          {recent.length ? (
            <View style={{ marginTop: space.sm }}>
              {recent.map((a, i) => (
                <View key={a.id || i}>
                  <Divider />
                  <EntryRow time={a.time} title={`${a.category}${a.clientOrProject ? ` · ${a.clientOrProject}` : ''}`} note={a.outcome || a.details || a.nextAction} />
                </View>
              ))}
            </View>
          ) : (
            <Txt variant="caption" tone="faint" style={{ marginTop: space.md }}>
              Log each call, meeting or visit as you go. It fills your daily report.
            </Txt>
          )}
          <FooterLink label={loggedToday > recent.length ? `All ${loggedToday} entries` : 'Open day log'} onPress={() => router.push('/day-log')} />
        </Card>
      </Section>

      <Section title="Tomorrow’s plan" action="Plan" onAction={() => router.push('/day-plan')}>
        <Card>
          <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Txt variant="bodyStrong">
                {plannedItems ? `${plannedItems} item${plannedItems === 1 ? '' : 's'} planned` : 'Nothing planned yet'}
              </Txt>
              <Txt variant="caption" tone="muted" numberOfLines={2}>
                {plan?.summary || `For ${plan?.targetDate ?? 'the next work day'}`}
              </Txt>
            </View>
            {plannedItems ? (
              <Badge label="Planned" tone="success" />
            ) : (
              <Button title="Plan now" small onPress={() => router.push('/day-plan')} />
            )}
          </Row>

          {planned.length ? (
            <View style={{ marginTop: space.sm }}>
              {planned.slice(0, 5).map((a, i) => (
                <View key={a.id || i}>
                  <Divider />
                  <EntryRow time={a.time} title={`${a.category}${a.clientOrProject ? ` · ${a.clientOrProject}` : ''}`} note={a.nextAction || a.requirement || a.details} />
                </View>
              ))}
              {planned.length > 5 ? <FooterLink label={`All ${planned.length} planned`} onPress={() => router.push('/day-plan')} /> : null}
            </View>
          ) : targets.length ? (
            <Row style={{ gap: 6, flexWrap: 'wrap', marginTop: space.sm }}>
              {targets.map(([k, v]) => (
                <Badge key={k} label={`${v} ${PLAN_LABEL[k] ?? k}`} tone="info" />
              ))}
            </Row>
          ) : (
            <Txt variant="caption" tone="faint" style={{ marginTop: space.sm }}>
              List who you will call or meet tomorrow. Tomorrow it shows as done or missed.
            </Txt>
          )}

          {pva?.missedItems.length ? (
            <View style={{ marginTop: space.md }}>
              <Divider />
              <ListRow
                title={`${pva.missedItems.length} missed item${pva.missedItems.length === 1 ? '' : 's'}`}
                subtitle="Add the reason"
                right={<Badge label="Needs reason" tone="danger" />}
                onPress={() => router.push('/day-plan')}
              />
            </View>
          ) : null}

          {supervisor && audit.length ? (
            <View style={{ marginTop: space.sm }}>
              <Divider />
              <ListRow
                title="Team today"
                subtitle={`${audit.filter((a) => a.hasPlan && a.missedItems.length === 0).length} done of ${audit.length} · plan ${audit.filter((a) => a.hasPlan).length} in`}
                right={
                  audit.some((a) => a.missedItems.length) ? (
                    <Badge label={`${audit.filter((a) => a.missedItems.length).length} gaps`} tone="warning" />
                  ) : undefined
                }
                onPress={() => router.push('/team-day')}
              />
            </View>
          ) : null}
        </Card>
      </Section>

      <Section title="My team" action="Open" onAction={() => router.push('/my-team')}>
        <Card onPress={() => router.push('/my-team')}>
          <Txt variant="bodyStrong">
            {inOffice} of {team.length} in office today
          </Txt>
          <Txt variant="caption" tone="muted">
            {reports} daily report{reports === 1 ? '' : 's'} in{supervisor ? ' · You lead' : ''}
          </Txt>
          <Row style={{ marginTop: space.sm, gap: -8 }}>
            {team.slice(0, 8).map((m) => (
              <Avatar key={m.userId} name={m.name} initials={m.initials} url={m.avatarUrl} size={30} online={m.checkedInToday} />
            ))}
          </Row>
        </Card>
      </Section>

      <Section title="Follow-ups" action="Open" onAction={() => router.push('/follow-ups')}>
        <Card>
          <Row style={{ gap: space.sm }}>
            <Metric label="Overdue" value={fuBy('overdue').length} tone="danger" selected={fuFilter === 'overdue'} onPress={() => setFuFilter('overdue')} />
            <Metric label="Today" value={fuBy('today').length} tone="warning" selected={fuFilter === 'today'} onPress={() => setFuFilter('today')} />
            <Metric label="Later" value={fuBy('upcoming').length} selected={fuFilter === 'upcoming'} onPress={() => setFuFilter('upcoming')} />
          </Row>
          {shownFollowUps.length === 0 ? (
            <Txt variant="body" tone="muted" style={{ marginTop: space.md }}>
              {fuFilter === 'overdue' ? 'No overdue follow-ups.' : 'Nothing here.'}
            </Txt>
          ) : (
            <View style={{ gap: space.sm, marginTop: space.md }}>
              {shownFollowUps.slice(0, 5).map((fu) => (
                <FollowUpCard key={fu.id} fu={fu} onSaved={reload} />
              ))}
            </View>
          )}
          <FooterLink
            label={shownFollowUps.length > 5 ? `All ${shownFollowUps.length} follow-ups` : 'Open follow-ups'}
            onPress={() => router.push('/follow-ups')}
          />
        </Card>
      </Section>

      <Section title="Live deals" action="Open" onAction={() => router.push('/sales-desk')}>
        <Card onPress={() => router.push('/sales-desk')}>
          <Row style={{ gap: space.sm }}>
            <Metric label="Live deals" value={data.kpis.activeCasesCount} tone="info" />
            <Metric label="Expected" value={aed(data.kpis.expectedDsaAed)} />
          </Row>
          {liveStages.length === 0 ? (
            <Txt variant="caption" tone="faint" style={{ marginTop: space.sm }}>
              No live deal yet
            </Txt>
          ) : (
            <Row style={{ gap: space.sm, flexWrap: 'wrap', marginTop: space.md }}>
              {liveStages.map((s) => (
                <Badge key={s.code} label={`${s.count} · ${s.shortLabel || s.label}`} tone="info" />
              ))}
            </Row>
          )}
        </Card>
      </Section>
    </>
  );
}

/** One follow-up: client, due date, last note, Call / WhatsApp / Log follow-up (logs to the lead or task). */
function FollowUpCard({ fu, onSaved }: { fu: DetailedFollowUpItem; onSaved: () => void }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const phone = fu.phone.replace(/[^\d+]/g, '');

  return (
    <View style={[st.inner, { borderColor: t.border, backgroundColor: t.surfaceAlt }]}>
      <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {fu.clientName}
          </Txt>
          <Txt variant="caption" tone="faint" numberOfLines={1}>
            {fu.refCode} · {fu.stage}
          </Txt>
        </View>
        <Txt variant="caption" style={{ color: fu.urgency === 'overdue' ? t.danger : fu.urgency === 'today' ? t.warning : t.textMuted }}>
          {fu.dueDate ? `Next: ${fu.dueDate}` : 'No follow-up date set'}
        </Txt>
      </Row>
      {fu.lastNote ? (
        <Txt variant="caption" tone="muted" numberOfLines={2} style={{ marginTop: 6 }}>
          {fu.lastNote}
        </Txt>
      ) : null}
      <Row style={{ gap: space.xs, marginTop: space.sm, flexWrap: 'wrap' }}>
        {phone ? (
          <>
            <Pill icon="call" label="Call" onPress={() => void Linking.openURL(`tel:${phone}`)} />
            <Pill
              icon="chat"
              label="WhatsApp"
              onPress={() =>
                void Linking.openURL(
                  `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hello ${fu.clientName}, following up from SWK Properties Dubai.`)}`,
                )
              }
            />
          </>
        ) : null}
        {fu.entity !== 'viewing' ? <Pill icon="plus" label="Log follow-up" strong onPress={() => setOpen(true)} /> : null}
      </Row>

      {fu.entity !== 'viewing' ? (
        <LogFollowUpSheet
          visible={open}
          onClose={() => setOpen(false)}
          onSaved={onSaved}
          entity={fu.entity}
          recordId={String(fu.recordId)}
          title={fu.clientName}
          subtitle={fu.refCode}
        />
      ) : null}
    </View>
  );
}

function Pill({ icon, label, strong, onPress }: { icon: IconName; label: string; strong?: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      style={[st.pill, { borderColor: strong ? Brand.navy : t.border, backgroundColor: strong ? Brand.navy : t.surface }]}>
      <Icon name={icon} size={13} color={strong ? '#FFFFFF' : Brand.teal} />
      <Txt variant="caption" style={{ fontWeight: '700', fontSize: 11.5, color: strong ? '#FFFFFF' : t.text }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/* ─────────────────────────────── Owner: command ─────────────────────────────── */

function OwnerSections({ data }: { data: DashboardOverview }) {
  const t = useTheme();
  const k = data.kpis;
  const team = data.teamTaskSummary.filter((m) => !m.isIndependent);
  const critical = data.teamTaskSummary.reduce((a, m) => a + m.criticalCount, 0);
  const needs = [
    k.pendingApprovalsCount > 0 && {
      key: 'approvals',
      title: `${k.pendingApprovalsCount} approval${k.pendingApprovalsCount === 1 ? '' : 's'} waiting`,
      icon: 'approvals' as IconName,
      tone: 'warning' as Tone,
      go: () => router.navigate('/approvals'),
    },
    critical > 0 && {
      key: 'critical',
      title: `${critical} critical or overdue task${critical === 1 ? '' : 's'}`,
      icon: 'warning' as IconName,
      tone: 'danger' as Tone,
      go: () => router.push('/all-tasks'),
    },
    k.activeFieldVisitsCount > 0 && {
      key: 'field',
      title: `${k.activeFieldVisitsCount} in the field now`,
      subtitle: 'Viewings, handovers and site visits',
      icon: 'pin' as IconName,
      tone: 'info' as Tone,
      go: () => router.navigate('/team'),
    },
  ].filter(Boolean) as { key: string; title: string; subtitle?: string; icon: IconName; tone: Tone; go: () => void }[];

  const office: { key: string; title: string; subtitle: string; icon: IconName; href: string }[] = [
    { key: 'board', title: 'Home board', subtitle: 'Today’s tasks and closings by department', icon: 'desk', href: '/office/board' },
    { key: 'notes', title: 'Notes & alarms', subtitle: 'Sticky notes and reminders', icon: 'note', href: '/office/notes' },
    { key: 'invoices', title: 'Invoices', subtitle: 'VAT invoices, shared as PDF', icon: 'doc', href: '/office/invoices' },
    { key: 'commissions', title: 'Agent commissions', subtitle: 'Per deal, VAT, payments and balance', icon: 'money', href: '/office/commissions' },
    { key: 'warnings', title: 'Warning register', subtitle: 'Issue warnings and track replies', icon: 'flag', href: '/office/warnings' },
  ];

  return (
    <>
      <Section title="Needs you now">
        <Card padded={false}>
          {needs.length === 0 ? (
            <Txt variant="body" tone="muted" style={{ padding: space.lg }}>
              Nothing needs you right now.
            </Txt>
          ) : (
            needs.map((n, i) => (
              <View key={n.key}>
                {i > 0 ? <Divider /> : null}
                <View style={{ paddingHorizontal: space.md }}>
                  <ListRow
                    title={n.title}
                    subtitle={n.subtitle}
                    left={<Icon name={n.icon} size={20} color={n.tone === 'danger' ? t.danger : n.tone === 'warning' ? t.warning : t.primary} />}
                    onPress={n.go}
                  />
                </View>
              </View>
            ))
          )}
        </Card>
      </Section>

      <Section title="Business today">
        <View style={st.kpis}>
          <KpiTile label="Enquiries today" value={String(k.todayEnquiriesCount)} icon="bolt" onPress={() => router.navigate('/pipeline')} />
          <KpiTile label="Expected commission" value={aed(k.expectedDsaAed)} icon="money" />
          <KpiTile label="Active deals" value={String(k.activeCasesCount)} icon="pipeline" onPress={() => router.push('/sales-desk')} />
          <KpiTile label="Team in office" value={`${k.checkedInCount}/${k.totalStaffCount}`} icon="team" onPress={() => router.navigate('/team')} />
        </View>
      </Section>

      <Section title="Team" action="All" onAction={() => router.navigate('/team')}>
        <Card padded={false}>
          {team.slice(0, 6).map((m, i) => (
            <View key={m.userId}>
              {i > 0 ? <Divider /> : null}
              <View style={{ paddingHorizontal: space.md }}>
                <ListRow
                  title={m.name}
                  subtitle={`${m.checkedInToday ? 'Checked In · HQ' : 'Away / Field'} · ${m.openCount} Open · ${m.doneCount} Done`}
                  left={<Avatar name={m.name} initials={m.initials} url={m.avatarUrl} size={34} online={m.checkedInToday} />}
                  right={m.criticalCount ? <Badge label={`${m.criticalCount} urgent`} tone="danger" /> : undefined}
                  onPress={() => router.push(`/staff/${m.userId}`)}
                />
              </View>
            </View>
          ))}
        </Card>
      </Section>

      {data.upcomingDeadlines.length ? (
        <Section title="Coming up">
          <Card padded={false}>
            {data.upcomingDeadlines.slice(0, 5).map((e, i) => (
              <View key={e.id}>
                {i > 0 ? <Divider /> : null}
                <View style={{ paddingHorizontal: space.md }}>
                  <ListRow
                    title={e.title}
                    subtitle={[String(e.starts_at).slice(0, 16).replace('T', ' '), e.location].filter(Boolean).join(' · ')}
                    left={<Icon name="calendar" size={18} color={t.primary} />}
                  />
                </View>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      <Section title="Notifications" action="View all" onAction={() => router.push('/notifications')}>
        <Card padded={false}>
          {data.criticalAlerts.length === 0 ? (
            <Txt variant="body" tone="muted" style={{ padding: space.lg }}>
              No new notifications.
            </Txt>
          ) : (
            data.criticalAlerts.slice(0, 4).map((n, i) => (
              <View key={n.id}>
                {i > 0 ? <Divider /> : null}
                <View style={{ paddingHorizontal: space.md }}>
                  <ListRow
                    title={n.title}
                    subtitle={n.body}
                    emphasis={!n.is_read}
                    left={<Icon name={n.severity === 'info' ? 'bell' : 'warning'} size={18} color={n.severity === 'critical' ? t.danger : n.severity === 'warning' ? t.warning : t.primary} />}
                    onPress={() => router.push('/notifications')}
                  />
                </View>
              </View>
            ))
          )}
        </Card>
      </Section>

      <Section title="Office desk">
        <Card padded={false}>
          {office.map((o, i) => (
            <View key={o.key}>
              {i > 0 ? <Divider /> : null}
              <View style={{ paddingHorizontal: space.md }}>
                <ListRow title={o.title} subtitle={o.subtitle} left={<Icon name={o.icon} size={18} color={t.primary} />} onPress={() => router.push(o.href as never)} />
              </View>
            </View>
          ))}
        </Card>
      </Section>
    </>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  tile: { width: '25%', alignItems: 'center' },
  tileIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    right: -6,
    top: -6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metric: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  inner: { borderRadius: radius.md, borderWidth: 1, padding: 12 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
});
