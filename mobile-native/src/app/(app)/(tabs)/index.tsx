import { router } from 'expo-router';
import { useState } from 'react';
import {
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { AppUpdateBanner } from '@/components/app-update-banner';
import { Fold, NextUpCard, QuickTiles, SkyHeader, StatTiles, type NextUp, type Stat } from '@/components/home-parts';
import { Icon, type IconName } from '@/components/icon';
import { LogFollowUpSheet } from '@/components/log-follow-up-sheet';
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
  Skeleton,
  tap,
  Txt,
  type Tone,
} from '@/components/ui';
import { isSupervisor, useAuth } from '@/lib/auth';
import { dubaiTime, showDates } from '@/lib/dates';
import { aed } from '@/lib/format';
import type { EnquiryList } from '@/lib/enquiries';
import { useLive } from '@/lib/live';
import { openOsOption } from '@/lib/os-nav';
import { useShortcuts } from '@/lib/shortcuts';
import { Brand, radius, space, useTheme } from '@/lib/theme';
import type { DashboardOverview, DetailedFollowUpItem, Task } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type TaskFilter = 'open' | 'overdue' | 'today' | 'byMe';
type FollowUpFilter = 'overdue' | 'today' | 'upcoming';

/** What to do next: answer an enquiry, check in, then the nearest meeting, a follow-up, a task, or the plan for tomorrow. */
function nextUp(data: DashboardOverview, owner: boolean, waiting: number): NextUp {
  if (waiting) return { kind: 'Answer within one hour', title: waiting === 1 ? '1 enquiry is waiting' : `${waiting} enquiries are waiting`, icon: 'inbox', go: () => router.navigate('/pipeline') };
  const mine = data.teamTaskSummary.find((m) => m.userId === data.user.id);
  if (owner && data.kpis.pendingApprovalsCount)
    return { kind: 'Waiting for you', title: `${data.kpis.pendingApprovalsCount} approval${data.kpis.pendingApprovalsCount === 1 ? '' : 's'} to decide`, icon: 'approvals', go: () => router.navigate('/approvals') };
  if (!owner && mine && !mine.checkedInToday) return { kind: 'Start your day', title: 'Check in at the office', icon: 'qr', go: () => router.push('/check-in') };
  const event = [...data.upcomingDeadlines].filter((e) => dubaiTime(String(e.starts_at)) >= data.todayDubai).sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))[0];
  if (event) {
    const at = dubaiTime(String(event.starts_at));
    return { kind: 'Next in your calendar', title: event.title, day: at.slice(0, 10), time: String(event.starts_at).length > 10 ? at.slice(11) : undefined, icon: 'calendar', go: () => openOsOption('/calendar') };
  }
  const fu = (data.detailedFollowUps ?? []).find((f) => f.urgency !== 'upcoming');
  if (fu) return { kind: 'Follow up today', title: fu.clientName, day: fu.dueDate || undefined, icon: 'call', go: () => router.push('/follow-ups') };
  const task = data.myTasks.filter((x) => x.status !== 'Done').sort((a, b) => String(a.due_date || '9').localeCompare(String(b.due_date || '9')))[0];
  if (task) return { kind: 'Next task', title: task.title, day: task.due_date || undefined, icon: 'tasks', go: () => router.navigate('/tasks') };
  return owner ? { kind: 'All clear', title: 'See what the team did today', icon: 'team', go: () => router.push('/my-team') } : { kind: 'All clear', title: 'Plan your work for tomorrow', icon: 'calendar', go: () => router.push('/day-plan') };
}

/**
 * Home: greeting and search, the next thing to do, three numbers of today, eight shortcuts, then one line per area
 * that opens in place. Everything else is one tap away in "All options".
 */
export default function Home() {
  const t = useTheme();
  const { user } = useAuth();
  const { data, error, loading, refreshing, refresh, reload, mutate } = useApi<DashboardOverview>('/dashboard/overview', { pollMs: 15_000 });
  useLive(() => {
    reload();
  });
  const inbox = useApi<EnquiryList>('/enquiries?view=waiting', { pollMs: 30_000 });
  const shortcuts = useShortcuts();
  const owner = !!user?.isOwner;
  const supervisor = isSupervisor(user);
  const unread = data?.criticalAlerts.filter((n) => !n.is_read).length ?? 0;
  const checkedIn = !!data?.teamTaskSummary.find((m) => m.userId === user?.id)?.checkedInToday;

  const updateTask = (next: Task) =>
    mutate(
      (prev) =>
        prev && {
          ...prev,
          myTasks: prev.myTasks.map((x) => (x.id === next.id ? next : x)),
          teamTasks: prev.teamTasks.map((x) => (x.id === next.id ? next : x)),
        },
    );

  const stats: Stat[] = !data
    ? []
    : owner
      ? [
          { label: 'New enquiries', value: data.kpis.todayEnquiriesCount, icon: 'inbox', go: () => router.navigate('/pipeline') },
          { label: 'In office', value: `${data.kpis.checkedInCount}/${data.kpis.totalStaffCount}`, icon: 'team', go: () => router.navigate('/team') },
          { label: 'Open deals', value: data.kpis.activeCasesCount, icon: 'pipeline', go: () => router.push('/sales-desk') },
        ]
      : [
          { label: 'Open tasks', value: data.myTasks.filter((x) => x.status !== 'Done').length, icon: 'tasks', go: () => router.navigate('/tasks') },
          { label: 'Calls made', value: data.todayDailyWork?.metrics.callsMade ?? 0, icon: 'call', go: () => router.push('/day-log') },
          { label: 'Follow-ups', value: (data.detailedFollowUps ?? []).filter((f) => f.urgency !== 'upcoming').length, icon: 'clock', go: () => router.push('/follow-ups') },
        ];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
        <SkyHeader user={user} online={checkedIn} unread={unread} />
        <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 130, gap: space.md }}>
          <AppUpdateBanner />
          {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
          {loading && !data ? (
            <>
              <Skeleton height={96} />
              <Skeleton height={104} />
            </>
          ) : null}
          {data ? (
            <>
              <NextUpCard next={nextUp(data, owner, inbox.data?.counts.waiting ?? 0)} />
              <View>
                <SectionHeader title="Today" />
                <StatTiles stats={stats} />
              </View>
            </>
          ) : null}
          <View>
            <SectionHeader title="Quick access" action="All options" onAction={() => router.push('/options')} />
            <QuickTiles items={shortcuts.slice(0, 8)} />
          </View>
          {data ? (
            <View style={{ gap: 10 }}>
              <SectionHeader title={owner ? 'The company today' : 'My day'} />
              {owner ? <OwnerSections data={data} /> : <StaffDayHome data={data} userId={user?.id ?? ''} supervisor={supervisor} onTask={updateTask} reload={reload} />}
              <Fold title="Staff table" summary="Calls, viewings, offers and closings per person" icon="doc">
                <StaffWorkflowTable />
              </Fold>
            </View>
          ) : null}
        </View>
      </KeyboardScroll>
    </View>
  );
}

/* ─────────────────────────────── Shared bits ─────────────────────────────── */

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
        { borderColor: selected ? t.primary : t.border, backgroundColor: selected ? t.active : t.surfaceAlt },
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
      <Fold open title="Tasks" icon="tasks" summary={`${open.length} open, ${overdue.length} overdue`} action="Give a task" onAction={() => router.push('/new-task')}>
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
      </Fold>

      <Fold title="My clients and deals" icon="pipeline" summary={`${deals.length} deals, ${enquiries.length} enquiries`} action="Open" onAction={() => router.push('/my-cases')}>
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
      </Fold>

      <Fold title="Today’s work" icon="note" summary={loggedToday ? `${loggedToday} logged` : 'Nothing logged yet'} action="Add work" onAction={() => router.push('/day-log')}>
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
      </Fold>

      <Fold title="Tomorrow’s plan" icon="calendar" summary={plannedItems ? `${plannedItems} planned` : 'Nothing planned yet'} action="Plan" onAction={() => router.push('/day-plan')}>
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
      </Fold>

      <Fold title="My team" icon="team" summary={`${inOffice} of ${team.length} in office`} action="Open" onAction={() => router.push('/my-team')}>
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
      </Fold>

      <Fold title="Follow-ups" icon="call" summary={`${fuBy('overdue').length} overdue, ${fuBy('today').length} today`} action="Open" onAction={() => router.push('/follow-ups')}>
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
      </Fold>

      <Fold title="Open deals" icon="trend" summary={`${data.kpis.activeCasesCount} open, ${aed(data.kpis.expectedDsaAed)} expected`} action="Open" onAction={() => router.push('/sales-desk')}>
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
      </Fold>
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
      style={[st.pill, { borderColor: strong ? t.primary : t.border, backgroundColor: strong ? t.primary : t.surface }]}>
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
    { key: 'board', title: 'Company board', subtitle: 'Today’s tasks and closings by department', icon: 'desk', href: '/office/board' },
    { key: 'notes', title: 'Notes & alarms', subtitle: 'Sticky notes and reminders', icon: 'note', href: '/office/notes' },
    { key: 'invoices', title: 'Invoices', subtitle: 'VAT invoices, shared as PDF', icon: 'doc', href: '/office/invoices' },
    { key: 'commissions', title: 'Commissions', subtitle: 'Per deal, VAT, payments and balance', icon: 'money', href: '/office/commissions' },
    { key: 'warnings', title: 'Warnings', subtitle: 'Issue warnings and track replies', icon: 'flag', href: '/office/warnings' },
  ];

  return (
    <>
      <Fold open title="Needs you now" icon="warning" summary={needs.length ? `${needs.length} waiting` : 'Nothing waiting'}>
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
      </Fold>

      <Fold title="Business today" icon="trend" summary={`${aed(k.expectedDsaAed)} commission expected`}>
        <View style={st.kpis}>
          <KpiTile label="Enquiries today" value={String(k.todayEnquiriesCount)} icon="bolt" onPress={() => router.navigate('/pipeline')} />
          <KpiTile label="Expected commission" value={aed(k.expectedDsaAed)} icon="money" />
          <KpiTile label="Active deals" value={String(k.activeCasesCount)} icon="pipeline" onPress={() => router.push('/sales-desk')} />
          <KpiTile label="Team in office" value={`${k.checkedInCount}/${k.totalStaffCount}`} icon="team" onPress={() => router.navigate('/team')} />
        </View>
      </Fold>

      <Fold title="Team" icon="team" summary={`${k.checkedInCount} of ${k.totalStaffCount} in office`} action="All" onAction={() => router.navigate('/team')}>
        <Card padded={false}>
          {team.slice(0, 6).map((m, i) => (
            <View key={m.userId}>
              {i > 0 ? <Divider /> : null}
              <View style={{ paddingHorizontal: space.md }}>
                <ListRow
                  title={m.name}
                  subtitle={`${m.checkedInToday ? 'In office' : 'Not in office'} · ${m.openCount} Open · ${m.doneCount} Done`}
                  left={<Avatar name={m.name} initials={m.initials} url={m.avatarUrl} size={34} online={m.checkedInToday} />}
                  right={m.criticalCount ? <Badge label={`${m.criticalCount} urgent`} tone="danger" /> : undefined}
                  onPress={() => router.push(`/staff/${m.userId}`)}
                />
              </View>
            </View>
          ))}
        </Card>
      </Fold>

      {data.upcomingDeadlines.length ? (
        <Fold title="Coming up" icon="calendar" summary={`${data.upcomingDeadlines.length} in the calendar`}>
          <Card padded={false}>
            {data.upcomingDeadlines.slice(0, 5).map((e, i) => (
              <View key={e.id}>
                {i > 0 ? <Divider /> : null}
                <View style={{ paddingHorizontal: space.md }}>
                  <ListRow
                    title={e.title}
                    subtitle={[showDates(String(e.starts_at).length > 10 ? dubaiTime(String(e.starts_at)) : String(e.starts_at)), e.location].filter(Boolean).join(' · ')}
                    left={<Icon name="calendar" size={18} color={t.primary} />}
                  />
                </View>
              </View>
            ))}
          </Card>
        </Fold>
      ) : null}

      <Fold title="Notifications" icon="bell" summary={`${data.criticalAlerts.filter((n) => !n.is_read).length} new`} action="View all" onAction={() => router.push('/notifications')}>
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
      </Fold>

      <Fold title="Office" icon="desk" summary="Notes, invoices, commissions, warnings">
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
      </Fold>
    </>
  );
}

const st = StyleSheet.create({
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
