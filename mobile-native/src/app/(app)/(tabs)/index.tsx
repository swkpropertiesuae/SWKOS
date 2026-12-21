import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AppUpdateBanner } from '@/components/app-update-banner';
import { Icon, type IconName } from '@/components/icon';
import { SirenTopBar } from '@/components/siren-ui';
import { TaskRow } from '@/components/task-row';
import {
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorBanner,
  ProgressBar,
  Row,
  SectionHeader,
  Skeleton,
  success,
  tap,
  Txt,
  warn,
} from '@/components/ui';
import { api } from '@/lib/api';
import { isSupervisor, useAuth } from '@/lib/auth';
import { aed } from '@/lib/format';
import { useLive } from '@/lib/live';
import { Brand, fontFor, radius, space, useTheme } from '@/lib/theme';
import type {
  DashboardOverview,
  DetailedFollowUpItem,
  PrivatePipelineItem,
  Task,
} from '@/lib/types';
import { useApi } from '@/lib/use-api';

interface DeskTile {
  key: string;
  label: string;
  sub: string;
  icon: IconName;
  accent: string;
  badge?: number;
  dotGreen?: boolean;
  onPress: () => void;
}

const LEAD_STAGES = [
  'New',
  'Contacted',
  'Follow-Up',
  'Viewing Scheduled',
  'Offer',
  'Won',
  'Lost',
] as const;

export default function Home() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const { user } = useAuth();
  const { data, error, loading, refreshing, refresh, reload, mutate } = useApi<DashboardOverview>(
    '/dashboard/overview',
    { pollMs: 15_000 },
  );

  // Instant live refresh when server pushes realtime events
  useLive(() => {
    reload();
  });

  const [taskTab, setTaskTab] = useState<'mine' | 'assigned'>('mine');
  const [pipelineStage, setPipelineStage] = useState<string>('All');
  const [fuFilter, setFuFilter] = useState<'all' | 'overdue' | 'today' | 'upcoming'>('all');

  // Inline 1-tap Follow-Up & Pipeline Outcome Modal
  const [activeFollowUp, setActiveFollowUp] = useState<DetailedFollowUpItem | null>(null);
  const [fuNote, setFuNote] = useState('');
  const [fuNextDate, setFuNextDate] = useState('');
  const [fuNextStatus, setFuNextStatus] = useState('');
  const [savingFu, setSavingFu] = useState(false);

  const [activeLead, setActiveLead] = useState<PrivatePipelineItem | null>(null);
  const [leadStatus, setLeadStatus] = useState('');
  const [leadOutcome, setLeadOutcome] = useState('');
  const [leadNextDate, setLeadNextDate] = useState('');
  const [savingLead, setSavingLead] = useState(false);

  const owner = !!user?.isOwner;
  const supervisor = isSupervisor(user);
  const unread = data?.criticalAlerts.filter((n) => !n.is_read).length ?? 0;
  const myDay = data?.teamTaskSummary.find((m) => m.userId === user?.id);
  const checkedIn = !!myDay?.checkedInToday;
  const pendingApprovals = data?.kpis.pendingApprovalsCount ?? 0;

  const updateTask = (next: Task) =>
    mutate((prev) =>
      prev && {
        ...prev,
        myTasks: prev.myTasks.map((x) => (x.id === next.id ? next : x)),
        teamTasks: prev.teamTasks.map((x) => (x.id === next.id ? next : x)),
      },
    );

  // ── 1. DESK SHORTCUTS (TOP #1 — Attendance & SWK Inside cleanly integrated here!) ──
  const deskShortcuts: DeskTile[] = useMemo(() => {
    const tiles: DeskTile[] = [
      {
        key: 'attendance',
        label: 'Attendance',
        sub: checkedIn ? 'Checked In' : 'Check In',
        icon: 'qr',
        accent: checkedIn ? Brand.emerald : Brand.teal,
        dotGreen: checkedIn,
        onPress: () => router.push('/check-in'),
      },
      {
        key: 'inside',
        label: 'SWK Inside',
        sub: 'Team & Calls',
        icon: 'inbox',
        accent: Brand.navy,
        onPress: () => router.navigate('/inbox'),
      },
      {
        key: 'documents',
        label: 'Documents',
        sub: 'OS Docs & Upload',
        icon: 'doc',
        accent: Brand.teal,
        onPress: () => router.push('/documents'),
      },
      {
        key: 'inventory',
        label: 'Add Inventory',
        sub: 'Off-Plan / Resale',
        icon: 'building',
        accent: Brand.teal,
        onPress: () => router.push('/quick-inventory'),
      },
      {
        key: 'daily',
        label: 'Daily & Plan',
        sub: data?.todayDailyWork?.submitted ? 'Submitted' : 'Log Today',
        icon: 'note',
        accent: Brand.teal,
        onPress: () => router.push('/daily-report'),
      },
    ];
    if (owner || supervisor) {
      tiles.push({
        key: 'approvals',
        label: 'Approvals',
        sub: pendingApprovals ? `${pendingApprovals} waiting` : 'All clear',
        icon: 'approvals',
        accent: Brand.navy,
        badge: pendingApprovals,
        onPress: () => router.navigate('/approvals'),
      });
    } else {
      tiles.push({
        key: 'enquiry',
        label: 'New Enquiry',
        sub: 'Add Client',
        icon: 'personAdd',
        accent: Brand.navy,
        onPress: () => router.push('/new-lead'),
      });
    }
    return tiles;
  }, [checkedIn, data?.todayDailyWork?.submitted, owner, pendingApprovals, supervisor]);

  // ── 2. TASKS (Assigned to Me / Assigned by Me) ──
  const myOpenTasks = useMemo(
    () => (data?.myTasks ?? []).filter((x) => x.status !== 'Done'),
    [data?.myTasks],
  );
  const assignedByMeTasks = useMemo(
    () =>
      (data?.teamTasks ?? []).filter(
        (x) => x.created_by === user?.id && x.assigned_to !== user?.id && x.status !== 'Done',
      ),
    [data?.teamTasks, user?.id],
  );
  const shownTasks = taskTab === 'mine' ? myOpenTasks : assignedByMeTasks;

  // ── 3. PRIVATE PIPELINE & CLIENT CASES ──
  const allPipelineItems = useMemo(() => data?.myPipelineItems ?? [], [data?.myPipelineItems]);
  const filteredPipeline = useMemo(() => {
    if (pipelineStage === 'All') return allPipelineItems;
    return allPipelineItems.filter((item) => item.stage === pipelineStage);
  }, [allPipelineItems, pipelineStage]);

  // ── 6. DETAILED FOLLOW-UPS ──
  const allFollowUps = useMemo(() => data?.detailedFollowUps ?? [], [data?.detailedFollowUps]);
  const filteredFollowUps = useMemo(() => {
    if (fuFilter === 'all') return allFollowUps;
    return allFollowUps.filter((f) => f.urgency === fuFilter);
  }, [allFollowUps, fuFilter]);

  const overdueCount = allFollowUps.filter((f) => f.urgency === 'overdue').length;
  const todayFuCount = allFollowUps.filter((f) => f.urgency === 'today').length;

  const openCall = (phone: string) => {
    const clean = phone.replace(/[^\d+]/g, '');
    if (!clean) return;
    void Linking.openURL(`tel:${clean}`);
  };

  const openWhatsApp = (phone: string, clientName: string) => {
    const clean = phone.replace(/[^\d]/g, '');
    if (!clean) return;
    const msg = encodeURIComponent(`Hello ${clientName}, following up from SWK Properties Dubai.`);
    void Linking.openURL(`https://wa.me/${clean}?text=${msg}`);
  };

  const submitFollowUpLog = async () => {
    if (!activeFollowUp || !fuNote.trim()) return;
    if (activeFollowUp.entity === 'viewing') {
      setActiveFollowUp(null);
      return;
    }
    setSavingFu(true);
    try {
      await api('/followups/log', {
        body: {
          entity: activeFollowUp.entity,
          recordId: Number(activeFollowUp.recordId),
          outcomeNote: fuNote.trim(),
          nextFollowUpDate: fuNextDate.trim() || undefined,
          nextStatus: fuNextStatus.trim() || undefined,
        },
      });
      success();
      setActiveFollowUp(null);
      setFuNote('');
      setFuNextDate('');
      setFuNextStatus('');
      reload();
    } catch (err) {
      warn();
      Alert.alert('Could not log follow-up', (err as Error).message);
    } finally {
      setSavingFu(false);
    }
  };

  const submitLeadUpdate = async () => {
    if (!activeLead || activeLead.kind !== 'lead') return;
    setSavingLead(true);
    try {
      await api(`/crm/leads/${activeLead.recordId}`, {
        method: 'PATCH',
        body: {
          status: leadStatus || activeLead.rawStatus,
          remarks: leadOutcome.trim() || undefined,
          notes: leadOutcome.trim() || undefined,
          nextFollowUp: leadNextDate.trim() || undefined,
        },
      });
      success();
      setActiveLead(null);
      reload();
    } catch (err) {
      warn();
      Alert.alert('Could not update enquiry', (err as Error).message);
    } finally {
      setSavingLead(false);
    }
  };

  const dailyWork = data?.todayDailyWork;
  const tomorrowPlan = data?.tomorrowPlan;
  const pva = data?.planVsActual;
  const bossAudit = data?.teamPlanAudit ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
        {/* Calm Corporate Top Bar */}
        <SirenTopBar
          avatarName={user?.name}
          avatarInitials={user?.initials}
          avatarUrl={user?.avatarUrl}
          online={checkedIn}
          onPressAvatar={() => router.push('/profile')}
          eyebrow={user?.designation || 'SWK Properties OS'}
          locationLabel={`Al Saqr HQ · ${data?.todayDubai ?? 'Dubai'}`}
          onPressLocation={() => router.push('/search')}
          unreadCount={unread}
          onPressBell={() => router.push('/notifications')}
        />

        <View style={{ paddingHorizontal: space.xl, paddingBottom: 132, gap: space.lg }}>
          <AppUpdateBanner />
          {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}

          {loading && !data ? (
            <View style={{ gap: space.md, marginTop: space.sm }}>
              <Skeleton height={160} />
              <Skeleton height={140} />
              <Skeleton height={180} />
            </View>
          ) : (
            <>
              {/* ══════════════════ 1. DESK SHORTCUTS (TOP #1) ══════════════════ */}
              <View>
                <SectionHeader
                  title="Desk Shortcuts"
                  action="All tools »"
                  onAction={() => router.push('/utilities')}
                />
                <View style={st.shortcutGrid}>
                  {deskShortcuts.map((tile) => (
                    <Pressable
                      key={tile.key}
                      onPress={() => {
                        tap();
                        tile.onPress();
                      }}
                      style={({ pressed }) => [
                        st.shortcutCard,
                        {
                          backgroundColor: t.surface,
                          borderColor: t.border,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}>
                      <View style={[st.shortcutIconBox, { backgroundColor: dark ? 'rgba(94,158,210,0.16)' : '#EEF2F7' }]}>
                        <Icon name={tile.icon} size={20} color={dark ? '#B8D8F4' : tile.accent} />
                        {tile.dotGreen ? <View style={st.greenDot} /> : null}
                        {tile.badge && tile.badge > 0 ? (
                          <View style={st.countBadge}>
                            <Txt variant="label" style={{ color: '#FFFFFF', fontSize: 10 }}>
                              {tile.badge > 99 ? '99+' : tile.badge}
                            </Txt>
                          </View>
                        ) : null}
                      </View>
                      <Txt variant="field" numberOfLines={1} style={{ fontSize: 12.5, marginTop: 8 }}>
                        {tile.label}
                      </Txt>
                      <Txt variant="caption" tone="muted" numberOfLines={1} style={{ fontSize: 10.5, marginTop: 1 }}>
                        {tile.sub}
                      </Txt>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* ══════════════════ 2. TASKS (ASSIGNED TO ME / ASSIGN TASK) ══════════════════ */}
              <View>
                <SectionHeader
                  title="Tasks"
                  action="+ Assign Task"
                  onAction={() => router.push('/new-task')}
                />
                <Card>
                  <Row style={{ justifyContent: 'space-between', marginBottom: space.md, gap: space.sm }}>
                    <View style={[st.miniSeg, { backgroundColor: t.surfaceAlt }]}>
                      <Pressable
                        onPress={() => setTaskTab('mine')}
                        style={[st.miniSegBtn, taskTab === 'mine' && { backgroundColor: Brand.navy }]}>
                        <Txt variant="caption" style={{ color: taskTab === 'mine' ? '#FFFFFF' : t.textMuted, fontWeight: '700' }}>
                          Assigned to Me ({myOpenTasks.length})
                        </Txt>
                      </Pressable>
                      <Pressable
                        onPress={() => setTaskTab('assigned')}
                        style={[st.miniSegBtn, taskTab === 'assigned' && { backgroundColor: Brand.navy }]}>
                        <Txt variant="caption" style={{ color: taskTab === 'assigned' ? '#FFFFFF' : t.textMuted, fontWeight: '700' }}>
                          Assigned by Me ({assignedByMeTasks.length})
                        </Txt>
                      </Pressable>
                    </View>
                  </Row>

                  {shownTasks.length === 0 ? (
                    <View style={{ paddingVertical: space.md, alignItems: 'center', gap: 6 }}>
                      <Txt variant="body" tone="muted">
                        {taskTab === 'mine' ? 'No open tasks right now.' : 'You have no open delegated tasks.'}
                      </Txt>
                      <Button
                        title="Assign a Task"
                        icon="plus"
                        kind="secondary"
                        small
                        onPress={() => router.push('/new-task')}
                      />
                    </View>
                  ) : (
                    <View style={{ gap: 2 }}>
                      {shownTasks.slice(0, 5).map((task, idx) => (
                        <View key={task.id}>
                          {idx > 0 ? <View style={{ marginVertical: 4 }}><Divider /></View> : null}
                          <TaskRow
                            task={task}
                            onChange={updateTask}
                            assignee={taskTab === 'assigned' ? task.toName : undefined}
                          />
                        </View>
                      ))}
                      {shownTasks.length > 5 ? (
                        <Pressable
                          onPress={() => router.navigate('/tasks')}
                          style={{ paddingTop: space.sm, alignItems: 'center' }}>
                          <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
                            View all {shownTasks.length} tasks »
                          </Txt>
                        </Pressable>
                      ) : null}
                    </View>
                  )}
                </Card>
              </View>

              {/* ══════════════════ 3. MY PRIVATE PIPELINE & CLIENT CASES ══════════════════ */}
              <View>
                <SectionHeader
                  title={data?.pipelinePrivacyScope === 'brokerage' ? 'Pipeline & Client Cases' : 'My Pipeline & Clients'}
                  action="Full Pipeline »"
                  onAction={() => router.navigate('/pipeline')}
                />
                <Card>
                  <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
                    <Row style={{ gap: 6 }}>
                      <Icon name="lock" size={13} color={t.primary} />
                      <Txt variant="caption" tone="muted" style={{ fontWeight: '600' }}>
                        {data?.pipelinePrivacyScope === 'brokerage'
                          ? 'Brokerage-wide visibility (Leadership)'
                          : 'Private · Only your own leads, enquiries & cases'}
                      </Txt>
                    </Row>
                    <Badge label={`${allPipelineItems.length}`} tone="info" />
                  </Row>

                  {/* Stage pills across full lead-to-close lifecycle */}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6, paddingVertical: 6 }}>
                    <Pressable
                      onPress={() => setPipelineStage('All')}
                      style={[
                        st.stagePill,
                        {
                          backgroundColor: pipelineStage === 'All' ? Brand.navy : t.surfaceAlt,
                          borderColor: pipelineStage === 'All' ? Brand.navy : t.border,
                        },
                      ]}>
                      <Txt variant="caption" style={{ color: pipelineStage === 'All' ? '#FFFFFF' : t.text, fontWeight: '700', fontSize: 11.5 }}>
                        All ({allPipelineItems.length})
                      </Txt>
                    </Pressable>
                    {(data?.myPipelineStages ?? []).map((stItem) => (
                      <Pressable
                        key={stItem.stage}
                        onPress={() => setPipelineStage(stItem.stage)}
                        style={[
                          st.stagePill,
                          {
                            backgroundColor: pipelineStage === stItem.stage ? Brand.navy : t.surfaceAlt,
                            borderColor: pipelineStage === stItem.stage ? Brand.navy : t.border,
                          },
                        ]}>
                        <Txt
                          variant="caption"
                          style={{
                            color: pipelineStage === stItem.stage ? '#FFFFFF' : t.text,
                            fontWeight: '600',
                            fontSize: 11.5,
                          }}>
                          {stItem.stage} ({stItem.count})
                        </Txt>
                      </Pressable>
                    ))}
                  </ScrollView>

                  {filteredPipeline.length === 0 ? (
                    <View style={{ paddingVertical: space.md, alignItems: 'center', gap: 6 }}>
                      <Txt variant="body" tone="muted">No clients in this stage yet.</Txt>
                      <Button title="Log New Enquiry" icon="personAdd" kind="secondary" small onPress={() => router.push('/new-lead')} />
                    </View>
                  ) : (
                    <View style={{ gap: space.sm, marginTop: space.sm }}>
                      {filteredPipeline.slice(0, 6).map((item) => (
                        <Pressable
                          key={item.id}
                          onPress={() => {
                            tap();
                            if (item.kind === 'deal') {
                              router.push(`/case/${item.recordId}`);
                            } else {
                              setActiveLead(item);
                              setLeadStatus(item.rawStatus);
                              setLeadOutcome('');
                              setLeadNextDate(item.nextFollowUpDate || '');
                            }
                          }}
                          style={[st.innerCard, { borderColor: t.border, backgroundColor: t.surfaceAlt }]}>
                          <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                            <View style={{ flex: 1 }}>
                              <Txt variant="field" numberOfLines={1}>{item.clientName}</Txt>
                              <Txt variant="caption" tone="muted" numberOfLines={1}>
                                {item.refCode} · {item.community} · {item.department}
                              </Txt>
                            </View>
                            <Badge
                              label={item.stage}
                              tone={
                                item.stage === 'Deal Closed'
                                  ? 'success'
                                  : item.stage === 'Lost / Closed'
                                    ? 'danger'
                                    : item.stage === 'Viewing' || item.stage === 'Offer / Negotiation'
                                      ? 'warning'
                                      : 'info'
                              }
                            />
                          </Row>

                          {/* Exact "What happened to the lead / client outcome" */}
                          <Txt variant="caption" style={{ color: t.text, marginTop: 6, lineHeight: 17 }} numberOfLines={2}>
                            {item.outcomeSummary}
                          </Txt>

                          <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
                            <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
                              {item.budgetAed > 0 ? aed(item.budgetAed) : item.sourceChannel}
                            </Txt>
                            <Txt variant="caption" tone="muted">
                              {item.nextFollowUpDate ? `Next follow-up: ${item.nextFollowUpDate}` : item.kind === 'lead' ? 'Tap to update stage' : 'Tap to open case'}
                            </Txt>
                          </Row>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </Card>
              </View>

              {/* ══════════════════ 4. TODAY'S DAILY WORK (BY SECTION) ══════════════════ */}
              <View>
                <SectionHeader
                  title="Today’s Daily Work"
                  action="Log / Edit »"
                  onAction={() => router.push('/daily-report')}
                />
                <Card>
                  <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
                    <Txt variant="caption" tone="muted">
                      Work completed across sections on {dailyWork?.date ?? data?.todayDubai}
                    </Txt>
                    <Badge
                      label={dailyWork?.submitted ? 'Submitted' : dailyWork?.status || 'In Progress'}
                      tone={dailyWork?.submitted ? 'success' : 'info'}
                    />
                  </Row>

                  <View style={st.metricGrid}>
                    {[
                      { label: 'Calls', val: dailyWork?.metrics.callsMade ?? 0, planned: pva?.hasPlan ? pva.plannedMetrics.callsMade : 0 },
                      { label: 'WhatsApp', val: dailyWork?.metrics.whatsappChats ?? 0, planned: pva?.hasPlan ? pva.plannedMetrics.whatsappChats : 0 },
                      { label: 'Leads', val: dailyWork?.metrics.newLeadsLogged ?? 0, planned: pva?.hasPlan ? pva.plannedMetrics.newLeadsLogged : 0 },
                      { label: 'Follow-Ups', val: dailyWork?.metrics.followUpsDone ?? 0, planned: pva?.hasPlan ? pva.plannedMetrics.followUpsDone : 0 },
                      { label: 'Visits', val: dailyWork?.metrics.viewingsConducted ?? 0, planned: pva?.hasPlan ? pva.plannedMetrics.viewingsConducted : 0 },
                      { label: 'Meetings', val: dailyWork?.metrics.clientMeetings ?? 0, planned: pva?.hasPlan ? pva.plannedMetrics.clientMeetings : 0 },
                      { label: 'Inventory', val: dailyWork?.metrics.listingsAdded ?? 0, planned: pva?.hasPlan ? pva.plannedMetrics.listingsAdded : 0 },
                      { label: 'Deals', val: dailyWork?.metrics.dealsProgressed ?? 0, planned: pva?.hasPlan ? pva.plannedMetrics.dealsProgressed : 0 },
                    ].map((m) => (
                      <View key={m.label} style={[st.metricBox, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                        <Txt variant="bodyStrong" style={{ color: t.primary }}>
                          {m.val}
                          {m.planned > 0 ? (
                            <Txt variant="caption" tone="muted">/{m.planned}</Txt>
                          ) : null}
                        </Txt>
                        <Txt variant="caption" tone="muted" style={{ fontSize: 11 }}>{m.label}</Txt>
                      </View>
                    ))}
                  </View>

                  <Button
                    title="Update Today’s Work by Section"
                    icon="note"
                    kind="secondary"
                    small
                    onPress={() => router.push('/daily-report')}
                    style={{ marginTop: space.md }}
                  />
                </Card>
              </View>

              {/* ══════════════════ 5. TOMORROW'S PLAN & PLAN-VS-EXECUTION BOSS MATCH ══════════════════ */}
              <View>
                <SectionHeader
                  title="Next-Day Plan & Execution Match"
                  action="Set Tomorrow »"
                  onAction={() => router.push('/daily-report?tab=plan')}
                />
                <View style={{ gap: space.md }}>
                  {/* My Plan-vs-Actual Verification for Today */}
                  <Card>
                    <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
                      <View style={{ flex: 1 }}>
                        <Txt variant="field">Today vs. Prior Next-Day Plan</Txt>
                        <Txt variant="caption" tone="muted">
                          {pva?.hasPlan
                            ? `Planned on ${pva.plannedFromDate} for ${pva.forDate}`
                            : 'No prior Next-Day Plan logged for today yet'}
                        </Txt>
                      </View>
                      {pva?.hasPlan ? (
                        <Badge
                          label={`${pva.completionPct}% Matched`}
                          tone={pva.completionPct >= 80 ? 'success' : pva.completionPct >= 50 ? 'warning' : 'danger'}
                        />
                      ) : null}
                    </Row>

                    {pva?.hasPlan ? (
                      <View style={{ gap: space.sm, marginTop: space.xs }}>
                        <ProgressBar
                          value={pva.completionPct / 100}
                          color={pva.completionPct >= 80 ? t.success : pva.completionPct >= 50 ? t.warning : t.danger}
                        />
                        {pva.missedItems.length > 0 ? (
                          <View style={[st.alertBox, { backgroundColor: dark ? 'rgba(239,68,68,0.14)' : '#FEF2F2', borderColor: dark ? 'rgba(239,68,68,0.3)' : '#FECACA' }]}>
                            <Txt variant="caption" style={{ color: t.danger, fontWeight: '700', marginBottom: 4 }}>
                              Not Yet Completed from Plan ({pva.forDate}):
                            </Txt>
                            {pva.missedItems.map((mi) => (
                              <Txt key={mi.key} variant="caption" style={{ color: t.text, fontSize: 12 }}>
                                • {mi.label}: {mi.actual} / {mi.planned} planned ({mi.shortfall} short)
                              </Txt>
                            ))}
                          </View>
                        ) : (
                          <Txt variant="caption" style={{ color: t.success, fontWeight: '600' }}>
                            All planned targets for {pva.forDate} are completed!
                          </Txt>
                        )}
                      </View>
                    ) : null}

                    <View style={{ marginVertical: space.md }}><Divider /></View>

                    {/* Tomorrow's Plan Preview */}
                    <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flex: 1, paddingRight: space.sm }}>
                        <Txt variant="field">Plan for Tomorrow ({tomorrowPlan?.targetDate ?? 'Next Day'})</Txt>
                        <Txt variant="caption" tone="muted" numberOfLines={2}>
                          {tomorrowPlan?.summary || 'Tap “Set Tomorrow” to schedule Calls, Visits, Leads, Inventory & Deals in the exact same structure.'}
                        </Txt>
                      </View>
                      <Button
                        title="Plan"
                        kind="primary"
                        small
                        onPress={() => router.push('/daily-report?tab=plan')}
                      />
                    </Row>
                  </Card>

                  {/* Boss Audit Card (Owner & Manager Haseeb see exact uncompleted items across team!) */}
                  {(owner || supervisor) && bossAudit.length > 0 ? (
                    <Card style={{ borderColor: Brand.teal }}>
                      <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
                        <View style={{ flex: 1 }}>
                          <Txt variant="label" tone="primary" style={{ letterSpacing: 0.8 }}>
                            BOSS PLAN-VS-EXECUTION AUDIT · {data?.todayDubai}
                          </Txt>
                          <Txt variant="bodyStrong" style={{ marginTop: 2 }}>
                            Uncompleted Planned Work by Staff
                          </Txt>
                        </View>
                        <Badge
                          label={`${bossAudit.filter((b) => b.missedItems.length > 0).length} Gaps`}
                          tone={bossAudit.some((b) => b.missedItems.length > 0) ? 'warning' : 'success'}
                        />
                      </Row>

                      <View style={{ gap: space.sm }}>
                        {bossAudit.slice(0, 6).map((member) => (
                          <View
                            key={member.userId}
                            style={[st.innerCard, { borderColor: t.border, backgroundColor: t.surfaceAlt }]}>
                            <Row style={{ justifyContent: 'space-between' }}>
                              <View style={{ flex: 1 }}>
                                <Txt variant="field">{member.name}</Txt>
                                <Txt variant="caption" tone="muted">
                                  {member.hasPlan
                                    ? `Planned ${member.plannedFromDate} → ${member.completionPct}% done`
                                    : 'No next-day plan submitted yet'}
                                </Txt>
                              </View>
                              <Badge
                                label={
                                  !member.hasPlan
                                    ? 'No Plan'
                                    : member.missedItems.length === 0
                                      ? '100% Met'
                                      : `${member.missedItems.length} Unfinished`
                                }
                                tone={
                                  !member.hasPlan
                                    ? 'neutral'
                                    : member.missedItems.length === 0
                                      ? 'success'
                                      : 'danger'
                                }
                              />
                            </Row>
                            {member.missedItems.length > 0 ? (
                              <View style={{ marginTop: 6, gap: 2 }}>
                                {member.missedItems.slice(0, 4).map((mi) => (
                                  <Txt key={mi.key} variant="caption" style={{ color: t.danger, fontSize: 11.5 }}>
                                    • {mi.label}: {mi.actual}/{mi.planned} ({mi.shortfall} missed)
                                  </Txt>
                                ))}
                              </View>
                            ) : null}
                          </View>
                        ))}
                      </View>
                    </Card>
                  ) : null}
                </View>
              </View>

              {/* ══════════════════ 6. DETAILED FOLLOW-UPS ══════════════════ */}
              <View>
                <SectionHeader
                  title="Detailed Follow-Ups"
                  action={overdueCount > 0 ? `${overdueCount} overdue` : `${allFollowUps.length} total`}
                />
                <Card>
                  <Row style={{ gap: 6, flexWrap: 'wrap', marginBottom: space.md }}>
                    {(
                      [
                        ['all', `All (${allFollowUps.length})`],
                        ['overdue', `Overdue (${overdueCount})`],
                        ['today', `Today (${todayFuCount})`],
                        ['upcoming', 'Upcoming'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <Pressable
                        key={k}
                        onPress={() => setFuFilter(k)}
                        style={[
                          st.stagePill,
                          {
                            backgroundColor: fuFilter === k ? Brand.navy : t.surfaceAlt,
                            borderColor: fuFilter === k ? Brand.navy : t.border,
                          },
                        ]}>
                        <Txt variant="caption" style={{ color: fuFilter === k ? '#FFFFFF' : t.text, fontWeight: '700', fontSize: 11.5 }}>
                          {lbl}
                        </Txt>
                      </Pressable>
                    ))}
                  </Row>

                  {filteredFollowUps.length === 0 ? (
                    <EmptyState
                      icon="checkCircle"
                      title="All follow-ups up to date"
                      body="Your pending client enquiries, scheduled viewings, and task follow-ups appear here in detail."
                    />
                  ) : (
                    <View style={{ gap: space.sm }}>
                      {filteredFollowUps.slice(0, 8).map((fu) => (
                        <View
                          key={fu.id}
                          style={[st.innerCard, { borderColor: t.border, backgroundColor: t.surfaceAlt }]}>
                          <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                            <View style={{ flex: 1 }}>
                              <Txt variant="field" numberOfLines={1}>{fu.clientName}</Txt>
                              <Txt variant="caption" tone="muted">
                                {fu.refCode} · {fu.stage} · Due {fu.dueDate}
                              </Txt>
                            </View>
                            <Badge
                              label={fu.urgency === 'overdue' ? 'Overdue' : fu.urgency === 'today' ? 'Today' : 'Upcoming'}
                              tone={fu.urgency === 'overdue' ? 'danger' : fu.urgency === 'today' ? 'warning' : 'info'}
                            />
                          </Row>

                          <Txt variant="caption" style={{ color: t.text, marginTop: 6, lineHeight: 17 }} numberOfLines={2}>
                            {fu.lastNote}
                          </Txt>

                          <Row style={{ gap: space.xs, marginTop: space.sm, flexWrap: 'wrap' }}>
                            {fu.phone ? (
                              <>
                                <Pressable
                                  onPress={() => openCall(fu.phone)}
                                  style={[st.fuBtn, { borderColor: t.border, backgroundColor: t.surface }]}>
                                  <Icon name="call" size={13} color={Brand.teal} />
                                  <Txt variant="caption" style={{ fontWeight: '700', fontSize: 11.5 }}>Call</Txt>
                                </Pressable>
                                <Pressable
                                  onPress={() => openWhatsApp(fu.phone, fu.clientName)}
                                  style={[st.fuBtn, { borderColor: t.border, backgroundColor: t.surface }]}>
                                  <Icon name="chat" size={13} color={Brand.emerald} />
                                  <Txt variant="caption" style={{ fontWeight: '700', fontSize: 11.5 }}>WhatsApp</Txt>
                                </Pressable>
                              </>
                            ) : null}
                            {fu.entity !== 'viewing' ? (
                              <Pressable
                                onPress={() => {
                                  tap();
                                  setActiveFollowUp(fu);
                                  setFuNote('');
                                  setFuNextDate('');
                                  setFuNextStatus(fu.entity === 'task' ? 'Done' : 'Contacted');
                                }}
                                style={[st.fuBtn, { borderColor: Brand.navy, backgroundColor: Brand.navy }]}>
                                <Icon name="check" size={13} color="#FFFFFF" />
                                <Txt variant="caption" style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 11.5 }}>
                                  Log Update
                                </Txt>
                              </Pressable>
                            ) : null}
                          </Row>
                        </View>
                      ))}
                    </View>
                  )}
                </Card>
              </View>
            </>
          )}
        </View>
      </ScrollView>

      {/* Quick Follow-Up Log Modal */}
      <Modal visible={!!activeFollowUp} transparent animationType="slide" onRequestClose={() => setActiveFollowUp(null)}>
        <Pressable style={st.modalBackdrop} onPress={() => setActiveFollowUp(null)}>
          <Pressable style={[st.modalSheet, { backgroundColor: t.surface }]} onPress={() => {}}>
            <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
              <Txt variant="bodyStrong">Log Follow-Up</Txt>
              <Pressable onPress={() => setActiveFollowUp(null)}>
                <Icon name="close" size={18} color={t.textMuted} />
              </Pressable>
            </Row>
            {activeFollowUp ? (
              <Txt variant="caption" tone="muted" style={{ marginBottom: space.md }}>
                {activeFollowUp.clientName} · {activeFollowUp.refCode}
              </Txt>
            ) : null}
            <TextInput
              value={fuNote}
              onChangeText={setFuNote}
              placeholder="What happened on this call / follow-up?"
              placeholderTextColor={t.textFaint}
              multiline
              style={[st.modalInput, { borderColor: t.border, color: t.text, backgroundColor: t.surfaceAlt }]}
            />
            <TextInput
              value={fuNextDate}
              onChangeText={setFuNextDate}
              placeholder="Next follow-up date (YYYY-MM-DD, optional)"
              placeholderTextColor={t.textFaint}
              style={[st.modalInput, { minHeight: 42, borderColor: t.border, color: t.text, backgroundColor: t.surfaceAlt }]}
            />
            <Button
              title="Save Follow-Up (Live Sync)"
              icon="checkCircle"
              loading={savingFu}
              disabled={!fuNote.trim()}
              onPress={() => void submitFollowUpLog()}
              style={{ marginTop: space.sm }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Quick Private Pipeline Lead Update Modal */}
      <Modal visible={!!activeLead} transparent animationType="slide" onRequestClose={() => setActiveLead(null)}>
        <Pressable style={st.modalBackdrop} onPress={() => setActiveLead(null)}>
          <Pressable style={[st.modalSheet, { backgroundColor: t.surface }]} onPress={() => {}}>
            <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
              <Txt variant="bodyStrong">Update Client Stage &amp; Outcome</Txt>
              <Pressable onPress={() => setActiveLead(null)}>
                <Icon name="close" size={18} color={t.textMuted} />
              </Pressable>
            </Row>
            {activeLead ? (
              <Txt variant="caption" tone="muted" style={{ marginBottom: space.md }}>
                {activeLead.clientName} · {activeLead.refCode} · {activeLead.community}
              </Txt>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: space.md }}>
              {LEAD_STAGES.map((stg) => (
                <Pressable
                  key={stg}
                  onPress={() => setLeadStatus(stg)}
                  style={[
                    st.stagePill,
                    {
                      backgroundColor: leadStatus === stg ? Brand.navy : t.surfaceAlt,
                      borderColor: leadStatus === stg ? Brand.navy : t.border,
                    },
                  ]}>
                  <Txt variant="caption" style={{ color: leadStatus === stg ? '#FFFFFF' : t.text, fontWeight: '700', fontSize: 11.5 }}>
                    {stg}
                  </Txt>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput
              value={leadOutcome}
              onChangeText={setLeadOutcome}
              placeholder="What happened? (client feedback, viewing notes, reason if lost)"
              placeholderTextColor={t.textFaint}
              multiline
              style={[st.modalInput, { borderColor: t.border, color: t.text, backgroundColor: t.surfaceAlt }]}
            />
            <TextInput
              value={leadNextDate}
              onChangeText={setLeadNextDate}
              placeholder="Next follow-up date (YYYY-MM-DD, optional)"
              placeholderTextColor={t.textFaint}
              style={[st.modalInput, { minHeight: 42, borderColor: t.border, color: t.text, backgroundColor: t.surfaceAlt }]}
            />
            <Button
              title="Update Pipeline (Live Sync)"
              icon="checkCircle"
              loading={savingLead}
              onPress={() => void submitLeadUpdate()}
              style={{ marginTop: space.sm }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  shortcutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  shortcutCard: {
    width: '31.2%',
    flexGrow: 1,
    minWidth: 100,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: 12,
    alignItems: 'flex-start',
  },
  shortcutIconBox: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  greenDot: {
    position: 'absolute',
    right: -2,
    top: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  countBadge: {
    position: 'absolute',
    right: -5,
    top: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniSeg: {
    flexDirection: 'row',
    borderRadius: radius.sm,
    padding: 3,
    gap: 4,
    flex: 1,
  },
  miniSegBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  stagePill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  innerCard: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: 12,
  },
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricBox: {
    width: '23%',
    flexGrow: 1,
    minWidth: 72,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  alertBox: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: 10,
  },
  fuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6,20,40,0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.xl,
    paddingBottom: 34,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 74,
    fontSize: 13.5,
    fontFamily: fontFor(400),
    marginBottom: space.sm,
  },
});
