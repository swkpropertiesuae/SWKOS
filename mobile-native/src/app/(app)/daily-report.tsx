import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Badge, Button, Card, Chip, Divider, ErrorBanner, Field, IconBubble, Row, SectionHeader, Skeleton, success, tap, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { Brand, fontFor, radius, space, useTheme } from '@/lib/theme';
import type { DailyActivityItem, DailyReportMetrics, DailyReportStatusResponse } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const WORK_MODES = ['Office Workday', 'Field Duty Day', 'Office & Field Split', 'Client Meetings & Viewings'] as const;

const ACTIVITY_CATEGORIES = [
  'Call',
  'Viewing',
  'Client Meeting',
  'Lead Follow-up',
  'Listing',
  'Offer / Deal',
  'Documentation',
  'Developer / DLD',
  'Admin / Other',
] as const;

const ACTIVITY_OUTCOMES = ['Completed', 'Follow-up Needed', 'In Progress', 'Closed / Won', 'No Answer'] as const;

const EMPTY_METRICS: DailyReportMetrics = {
  callsMade: 0,
  whatsappChats: 0,
  newLeadsLogged: 0,
  followUpsDone: 0,
  viewingsConducted: 0,
  clientMeetings: 0,
  listingsAdded: 0,
  offersSubmitted: 0,
  dealsProgressed: 0,
  tasksCompleted: 0,
};

const METRIC_FIELDS: { key: keyof DailyReportMetrics; label: string }[] = [
  { key: 'callsMade', label: 'Calls made' },
  { key: 'whatsappChats', label: 'WhatsApp / Inside' },
  { key: 'newLeadsLogged', label: 'New leads' },
  { key: 'followUpsDone', label: 'Follow-ups' },
  { key: 'viewingsConducted', label: 'Viewings' },
  { key: 'clientMeetings', label: 'Client meetings' },
  { key: 'listingsAdded', label: 'Listings added' },
  { key: 'offersSubmitted', label: 'Offers / bookings' },
  { key: 'dealsProgressed', label: 'Deals moved' },
  { key: 'tasksCompleted', label: 'Tasks done' },
];

function currentDubaiTimeLabel(): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(new Date())
      .toUpperCase();
  } catch {
    return '';
  }
}

export default function DailyReportScreen() {
  const { data, error, loading, refreshing, refresh, reload } = useApi<DailyReportStatusResponse>('/daily-report');

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const reportKey = data?.report
    ? `${data.report.id}:${data.report.status}:${data.report.submittedAt ?? ''}`
    : data
      ? `empty:${data.todayDubai}`
      : 'loading';

  return (
    <DailyReportContent
      key={reportKey}
      data={data}
      error={error}
      loading={loading}
      refreshing={refreshing}
      refresh={refresh}
      reload={reload}
    />
  );
}

function DailyReportContent({
  data,
  error,
  loading,
  refreshing,
  refresh,
  reload,
}: {
  data: DailyReportStatusResponse | null | undefined;
  error: Error | null;
  loading: boolean;
  refreshing: boolean;
  refresh: () => void;
  reload: () => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const initial = data?.report ?? null;

  const [workMode, setWorkMode] = useState<string>(initial?.workMode || WORK_MODES[0]);
  const [metrics, setMetrics] = useState<DailyReportMetrics>(() => ({ ...EMPTY_METRICS, ...(initial?.metrics ?? {}) }));
  const [activities, setActivities] = useState<DailyActivityItem[]>(() => (Array.isArray(initial?.activities) ? initial.activities : []));
  const [workSummary, setWorkSummary] = useState(initial?.workSummary || '');
  const [leadsAndDealsUpdate, setLeadsAndDealsUpdate] = useState(initial?.leadsAndDealsUpdate || '');
  const [fieldAndMeetingsNotes, setFieldAndMeetingsNotes] = useState(initial?.fieldAndMeetingsNotes || '');
  const [pendingAndFollowUps, setPendingAndFollowUps] = useState(initial?.pendingAndFollowUps || '');
  const [blockersAndSupport, setBlockersAndSupport] = useState(initial?.blockersAndSupport || '');
  const [evidenceReferences, setEvidenceReferences] = useState(initial?.evidenceReferences || '');
  const [planTomorrow, setPlanTomorrow] = useState(initial?.planTomorrow || '');
  const [confidentialEscalation, setConfidentialEscalation] = useState(Boolean(initial?.confidentialEscalation));

  // Activity composer state
  const [addingActivity, setAddingActivity] = useState(false);
  const [actTime, setActTime] = useState(currentDubaiTimeLabel);
  const [actCategory, setActCategory] = useState<string>(ACTIVITY_CATEGORIES[0]);
  const [actClient, setActClient] = useState('');
  const [actDetails, setActDetails] = useState('');
  const [actOutcome, setActOutcome] = useState<string>(ACTIVITY_OUTCOMES[0]);

  const [busy, setBusy] = useState<'draft' | 'submit' | 'checkout' | null>(null);

  const reportSubmitted = Boolean(data?.reportSubmitted || data?.report?.submitted);
  const checkedIn = Boolean(data?.checkedInToday);
  const checkedOut = Boolean(data?.checkedOutToday);
  const canCheckout = Boolean(data?.canCheckout || (checkedIn && !checkedOut && reportSubmitted));
  const locked = reportSubmitted;

  const setMetric = (key: keyof DailyReportMetrics, val: number) => {
    if (locked) return;
    setMetrics((prev) => ({ ...prev, [key]: Math.max(0, Math.min(9999, Math.floor(val) || 0)) }));
  };

  const addActivity = () => {
    const details = actDetails.trim();
    if (!details) {
      warn();
      return Alert.alert('Activity details needed', 'Describe what you did in this activity before adding it.');
    }
    const entry: DailyActivityItem = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: actTime.trim() || currentDubaiTimeLabel(),
      category: actCategory,
      clientOrProject: actClient.trim(),
      details,
      outcome: actOutcome,
    };
    tap();
    setActivities((prev) => [...prev, entry]);
    setActTime(currentDubaiTimeLabel());
    setActClient('');
    setActDetails('');
    setActOutcome(ACTIVITY_OUTCOMES[0]);
    setAddingActivity(false);
  };

  const removeActivity = (id: string) => {
    if (locked) return;
    tap();
    setActivities((prev) => prev.filter((x) => x.id !== id));
  };

  const validationIssues = (): string[] => {
    const issues: string[] = [];
    if (workSummary.trim().length < 20) issues.push('Everything accomplished today (at least 20 characters)');
    if (activities.length === 0 && leadsAndDealsUpdate.trim().length < 10) {
      issues.push('At least 1 Detailed Activity entry OR Leads, Clients & Deals update (10+ chars)');
    }
    if (planTomorrow.trim().length < 15) issues.push("Tomorrow's detailed plan & priorities (at least 15 characters)");
    return issues;
  };

  const saveReport = async (saveAsDraft: boolean) => {
    if (!saveAsDraft) {
      const issues = validationIssues();
      if (issues.length > 0) {
        warn();
        return Alert.alert('Complete your Daily Report', `Before submitting, please fill in:\n\n• ${issues.join('\n• ')}`);
      }
    }
    setBusy(saveAsDraft ? 'draft' : 'submit');
    try {
      const res = await api<{ ok: boolean; report?: { reportNo?: string }; canCheckout?: boolean }>('/daily-report', {
        body: {
          saveAsDraft,
          workMode,
          metrics,
          activities,
          workSummary: workSummary.trim(),
          leadsAndDealsUpdate: leadsAndDealsUpdate.trim(),
          fieldAndMeetingsNotes: fieldAndMeetingsNotes.trim(),
          pendingAndFollowUps: pendingAndFollowUps.trim(),
          blockersAndSupport: blockersAndSupport.trim(),
          evidenceReferences: evidenceReferences.trim(),
          planTomorrow: planTomorrow.trim(),
          confidentialEscalation,
        },
      });
      success();
      reload();
      if (saveAsDraft) {
        Alert.alert('Draft saved', 'Your daily activity draft is saved. Submit the full report when ready to unlock check-out.');
      } else {
        Alert.alert(
          'Daily Report submitted',
          `${res.report?.reportNo ? `${res.report.reportNo} is now submitted and shared with management.` : 'Your report is submitted.'}${
            res.canCheckout ? '\n\nOffice Check-Out is now unlocked below.' : ''
          }`,
        );
      }
    } catch (err) {
      warn();
      Alert.alert(saveAsDraft ? 'Could not save draft' : 'Could not submit report', (err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handleCheckout = () => {
    if (!reportSubmitted) {
      warn();
      return Alert.alert('Check-Out locked', 'Complete and submit your Detailed Daily Activity Report first. Only then can you check out.');
    }
    if (!checkedIn) {
      warn();
      return Alert.alert('Not checked in', 'Check in at the office before checking out.');
    }
    Alert.alert('Confirm Office Check-Out', 'Your Detailed Daily Activity Report is verified. Ready to check out for today?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Check Out Now',
        onPress: async () => {
          setBusy('checkout');
          try {
            const res = await api<{ dubaiTimeStr?: string }>('/attendance/checkin', { body: { action: 'checkout' } });
            success();
            reload();
            Alert.alert('Checked out', res?.dubaiTimeStr ? `You checked out at ${res.dubaiTimeStr} GST. See you tomorrow.` : 'You are checked out for today.');
          } catch (err) {
            warn();
            Alert.alert('Check-out blocked', (err as Error).message);
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  const totalCountedActivities = Object.values(metrics).reduce((acc, n) => acc + (Number(n) || 0), 0);
  const sys = data?.systemMetrics;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, paddingBottom: Math.max(space.xxl * 2, insets.bottom + 48), gap: space.lg }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
        {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}

        {loading && !data ? (
          <View style={{ gap: space.md }}>
            <Skeleton height={150} />
            <Skeleton height={180} />
            <Skeleton height={220} />
          </View>
        ) : (
          <>
            {/* 2-STEP PROGRESS & CHECK-OUT GATE BANNER */}
            <View style={[styles.hero, { backgroundColor: t.hero, borderRadius: t.cardRadius + 4 }]}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Txt variant="label" style={{ color: Brand.goldGleam }}>
                  DAILY ACCOUNTABILITY · {data?.todayDubai || ''}
                </Txt>
                <Badge
                  label={checkedOut ? 'Checked Out' : reportSubmitted ? 'Report Submitted' : data?.report ? 'Draft' : 'Pending'}
                  tone={checkedOut ? 'success' : reportSubmitted ? 'success' : 'warning'}
                />
              </Row>

              <Txt variant="title" tone="heroText" style={{ marginTop: space.xs }}>
                Detailed Daily Report
              </Txt>
              <Txt variant="caption" tone="heroMuted" style={{ marginTop: 2 }}>
                Enter every activity from your workday. Office Check-Out unlocks only after you submit today’s report.
              </Txt>

              <View style={styles.stepsWrap}>
                <View style={[styles.stepPill, { borderColor: reportSubmitted ? Brand.mint : Brand.gold }]}>
                  <Icon name={reportSubmitted ? 'checkCircle' : 'note'} size={16} color={reportSubmitted ? Brand.mint : Brand.goldGleam} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="caption" tone="heroText" style={{ fontWeight: '700' }}>
                      1. Detailed Report
                    </Txt>
                    <Txt variant="caption" tone="heroMuted" style={{ fontSize: 11 }}>
                      {reportSubmitted ? `${data?.report?.reportNo ?? 'Submitted'} · Verified` : 'Required before check-out'}
                    </Txt>
                  </View>
                </View>

                <View style={[styles.stepPill, { borderColor: checkedOut ? Brand.mint : canCheckout ? Brand.gold : 'rgba(255,255,255,0.18)' }]}>
                  <Icon
                    name={checkedOut ? 'checkCircle' : canCheckout ? 'logout' : 'lock'}
                    size={16}
                    color={checkedOut ? Brand.mint : canCheckout ? Brand.goldGleam : '#94a3b8'}
                  />
                  <View style={{ flex: 1 }}>
                    <Txt variant="caption" tone="heroText" style={{ fontWeight: '700' }}>
                      2. Office Check-Out
                    </Txt>
                    <Txt variant="caption" tone="heroMuted" style={{ fontSize: 11 }}>
                      {checkedOut
                        ? `Out ${data?.checkOutTime || ''}`
                        : canCheckout
                          ? 'Unlocked · Ready'
                          : checkedIn
                            ? `In ${data?.checkInTime || ''} · Locked`
                            : 'Check in first'}
                    </Txt>
                  </View>
                </View>
              </View>

              {sys ? (
                <Row style={{ marginTop: space.md, gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['OS Calls', sys.callsCount],
                      ['Tasks', sys.tasksCompleted],
                      ['Leads', sys.leadsContacted],
                      ['Viewings', sys.viewingsCompleted],
                      ['Offers', sys.offersLogged],
                    ] as const
                  ).map(([k, v]) => (
                    <View key={k} style={styles.sysChip}>
                      <Txt variant="caption" tone="heroMuted" style={{ fontSize: 11 }}>
                        {k}
                      </Txt>
                      <Txt variant="caption" tone="heroText" style={{ fontWeight: '800', fontSize: 12 }}>
                        {v}
                      </Txt>
                    </View>
                  ))}
                </Row>
              ) : null}
            </View>

            {/* NOT CHECKED IN NOTICE */}
            {!checkedIn && !checkedOut ? (
              <Card style={{ borderColor: t.warning, borderWidth: 1 }}>
                <Row>
                  <IconBubble name="qr" color={t.warning} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">Not checked in yet today</Txt>
                    <Txt variant="caption" tone="muted">
                      You can log your activities now, and check in via Office Wi-Fi or Reception QR.
                    </Txt>
                  </View>
                  <Button small title="Check in" onPress={() => router.push('/check-in')} />
                </Row>
              </Card>
            ) : null}

            {/* UNLOCKED CHECK-OUT PANEL (SHOWN AT TOP ONCE SUBMITTED) */}
            {reportSubmitted ? (
              <Card style={{ borderColor: checkedOut ? t.success : Brand.gold, borderWidth: 1.5 }}>
                <Row style={{ alignItems: 'flex-start' }}>
                  <IconBubble name={checkedOut ? 'checkCircle' : 'logout'} color={checkedOut ? t.success : Brand.gold} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt variant="bodyStrong">
                      {checkedOut
                        ? `Checked out at ${data?.checkOutTime || 'today'}`
                        : 'Daily Report verified — Check-Out unlocked'}
                    </Txt>
                    <Txt variant="caption" tone="muted">
                      {checkedOut
                        ? 'Your attendance and Detailed Daily Activity Report are both complete for today.'
                        : `${data?.report?.reportNo ? `${data.report.reportNo} · ` : ''}Management has received your full daily activity log. Tap below when leaving the office.`}
                    </Txt>
                  </View>
                </Row>
                {canCheckout ? (
                  <Button
                    title="Check Out Now"
                    kind="gold"
                    icon="logout"
                    loading={busy === 'checkout'}
                    disabled={!!busy}
                    onPress={handleCheckout}
                    style={{ marginTop: space.md }}
                  />
                ) : null}
              </Card>
            ) : null}

            {/* RETURNED FOR CLARIFICATION MANAGER FEEDBACK */}
            {data?.report?.status === 'Returned for Clarification' && data.report.managerFeedback ? (
              <Card style={{ borderColor: t.danger, borderWidth: 1.5 }}>
                <Txt variant="label" tone="danger">
                  Returned by Manager for Clarification
                </Txt>
                <Txt style={{ marginTop: 4 }}>{data.report.managerFeedback}</Txt>
              </Card>
            ) : null}

            {/* SECTION 1: WORKDAY MODE */}
            <View style={{ gap: space.sm }}>
              <Txt variant="label" tone="muted">
                1 · Workday mode
              </Txt>
              <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
                {WORK_MODES.map((m) => (
                  <Chip key={m} label={m} selected={workMode === m} onPress={locked ? undefined : () => setWorkMode(m)} />
                ))}
              </Row>
            </View>

            {/* SECTION 2: DAILY ACTIVITY SCORECARD */}
            <View style={{ gap: space.sm }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="label" tone="muted">
                  2 · Daily activity counts
                </Txt>
                <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
                  {totalCountedActivities} total logged
                </Txt>
              </Row>
              <View style={styles.metricGrid}>
                {METRIC_FIELDS.map((mf) => {
                  const val = metrics[mf.key];
                  return (
                    <View key={mf.key} style={[styles.metricTile, { backgroundColor: t.surface, borderColor: t.border }]}>
                      <Txt variant="caption" tone="muted" numberOfLines={1} style={{ fontWeight: '600' }}>
                        {mf.label}
                      </Txt>
                      <Row style={{ justifyContent: 'space-between', marginTop: 6, gap: 6 }}>
                        {!locked ? (
                          <Pressable
                            onPress={() => {
                              tap();
                              setMetric(mf.key, val - 1);
                            }}
                            hitSlop={6}
                            accessibilityLabel={`Decrease ${mf.label}`}
                            style={[styles.stepBtn, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                            <Txt variant="bodyStrong">−</Txt>
                          </Pressable>
                        ) : null}
                        <TextInput
                          value={String(val)}
                          editable={!locked}
                          keyboardType="number-pad"
                          onChangeText={(s) => setMetric(mf.key, Number(s.replace(/\D/g, '')) || 0)}
                          style={[
                            styles.metricInput,
                            { color: t.text, fontFamily: fontFor(800) },
                          ]}
                        />
                        {!locked ? (
                          <Pressable
                            onPress={() => {
                              tap();
                              setMetric(mf.key, val + 1);
                            }}
                            hitSlop={6}
                            accessibilityLabel={`Increase ${mf.label}`}
                            style={[styles.stepBtn, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                            <Txt variant="bodyStrong">+</Txt>
                          </Pressable>
                        ) : null}
                      </Row>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* SECTION 3: ACTIVITY-BY-ACTIVITY LOG */}
            <View style={{ gap: space.sm }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Txt variant="label" tone="muted">
                    3 · Activity-by-activity log ({activities.length})
                  </Txt>
                  <Txt variant="caption" tone="faint">
                    Log every call, viewing, meeting, listing, follow-up, or task done today.
                  </Txt>
                </View>
                {!locked ? (
                  <Button
                    small
                    kind={addingActivity ? 'secondary' : 'primary'}
                    icon={addingActivity ? 'close' : 'plus'}
                    title={addingActivity ? 'Close' : 'Add entry'}
                    onPress={() => {
                      if (!addingActivity) setActTime(currentDubaiTimeLabel());
                      setAddingActivity((v) => !v);
                    }}
                  />
                ) : null}
              </Row>

              {addingActivity && !locked ? (
                <Card style={{ gap: space.md, borderColor: t.primary, borderWidth: 1 }}>
                  <Txt variant="bodyStrong">New activity entry</Txt>
                  <View style={{ gap: 6 }}>
                    <Txt variant="caption" tone="muted" style={{ fontWeight: '600' }}>
                      Category
                    </Txt>
                    <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                      {ACTIVITY_CATEGORIES.map((c) => (
                        <Chip key={c} label={c} selected={actCategory === c} onPress={() => setActCategory(c)} />
                      ))}
                    </Row>
                  </View>
                  <Row style={{ gap: space.sm, alignItems: 'flex-end' }}>
                    <View style={{ width: 115 }}>
                      <Field label="Time" value={actTime} onChangeText={setActTime} placeholder="11:30 AM" maxLength={30} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Field
                        label="Client / Project / Ref"
                        value={actClient}
                        onChangeText={setActClient}
                        placeholder="e.g. Marina Gate / Mr. Ahmed"
                        maxLength={160}
                      />
                    </View>
                  </Row>
                  <Field
                    label="What did you do? *"
                    value={actDetails}
                    onChangeText={setActDetails}
                    placeholder="Full details of the call, viewing, meeting, or action taken…"
                    multiline
                    maxLength={1000}
                  />
                  <View style={{ gap: 6 }}>
                    <Txt variant="caption" tone="muted" style={{ fontWeight: '600' }}>
                      Outcome
                    </Txt>
                    <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                      {ACTIVITY_OUTCOMES.map((o) => (
                        <Chip key={o} label={o} selected={actOutcome === o} onPress={() => setActOutcome(o)} />
                      ))}
                    </Row>
                  </View>
                  <Button title="Add to today's log" icon="plus" onPress={addActivity} />
                </Card>
              ) : null}

              {activities.length === 0 ? (
                <Card>
                  <Txt variant="caption" tone="muted">
                    {locked
                      ? 'No individual timeline entries attached to this report.'
                      : 'No activity entries added yet. Tap "Add entry" to log each task, call, viewing, or meeting you handled today.'}
                  </Txt>
                </Card>
              ) : (
                <Card padded={false}>
                  {activities.map((a, idx) => (
                    <View key={a.id}>
                      {idx > 0 ? <Divider inset={16} /> : null}
                      <View style={{ padding: space.md, gap: 4 }}>
                        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                          <Row style={{ gap: 6, flex: 1, flexWrap: 'wrap' }}>
                            {a.time ? (
                              <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
                                {a.time}
                              </Txt>
                            ) : null}
                            <Badge label={a.category} tone="info" />
                            <Badge label={a.outcome || 'Completed'} tone={a.outcome === 'Closed / Won' ? 'success' : a.outcome === 'Follow-up Needed' ? 'warning' : 'neutral'} />
                          </Row>
                          {!locked ? (
                            <Pressable onPress={() => removeActivity(a.id)} hitSlop={8} accessibilityLabel="Remove activity">
                              <Icon name="trash" size={16} color={t.danger} />
                            </Pressable>
                          ) : null}
                        </Row>
                        {a.clientOrProject ? (
                          <Txt variant="bodyStrong" style={{ marginTop: 2 }}>
                            {a.clientOrProject}
                          </Txt>
                        ) : null}
                        <Txt variant="caption" tone="text" style={{ lineHeight: 19 }}>
                          {a.details}
                        </Txt>
                      </View>
                    </View>
                  ))}
                </Card>
              )}
            </View>

            {/* SECTION 4: DETAILED WRITTEN REPORT */}
            <View style={{ gap: space.md }}>
              <Txt variant="label" tone="muted">
                4 · Full daily activity breakdown
              </Txt>
              <Field
                label={`Everything accomplished today * (${workSummary.trim().length}/20 min)`}
                value={workSummary}
                onChangeText={setWorkSummary}
                editable={!locked}
                placeholder="Summarize every key task, deal movement, client outcome, and result achieved today…"
                multiline
                maxLength={5000}
              />
              <Field
                label="Leads, clients & deals update *"
                value={leadsAndDealsUpdate}
                onChangeText={setLeadsAndDealsUpdate}
                editable={!locked}
                placeholder="Hot buyers/sellers, offers discussed, deal stages updated, viewing feedback…"
                multiline
                maxLength={4000}
              />
              <Field
                label="Field visits, viewings & external meetings"
                value={fieldAndMeetingsNotes}
                onChangeText={setFieldAndMeetingsNotes}
                editable={!locked}
                placeholder="Property viewings, developer briefings, DLD trustee or bank visits…"
                multiline
                maxLength={4000}
              />
              <Field
                label="Pending items & client follow-ups"
                value={pendingAndFollowUps}
                onChangeText={setPendingAndFollowUps}
                editable={!locked}
                placeholder="Documents awaited, callbacks promised, pending approvals…"
                multiline
                maxLength={4000}
              />
              <Field
                label="Blockers, challenges & management support needed"
                value={blockersAndSupport}
                onChangeText={setBlockersAndSupport}
                editable={!locked}
                placeholder="Anything blocking your deals or requiring owner/admin/coordinator help…"
                multiline
                maxLength={4000}
              />
              <Field
                label="Supporting references / deal codes / evidence"
                value={evidenceReferences}
                onChangeText={setEvidenceReferences}
                editable={!locked}
                placeholder="Deal codes, Form A/B/F numbers, Trakheesi permits, viewing refs…"
                multiline
                maxLength={2000}
              />
              <Field
                label={`Tomorrow's action plan & top priorities * (${planTomorrow.trim().length}/15 min)`}
                value={planTomorrow}
                onChangeText={setPlanTomorrow}
                editable={!locked}
                placeholder="Exact follow-ups, viewings, calls, and deliverables planned for tomorrow…"
                multiline
                maxLength={4000}
              />

              <Card>
                <Row style={{ justifyContent: 'space-between', gap: space.md }}>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">Confidential HR / compliance escalation</Txt>
                    <Txt variant="caption" tone="muted">
                      Routes privately to compliance & leadership separate from normal reporting.
                    </Txt>
                  </View>
                  <Switch value={confidentialEscalation} disabled={locked} onValueChange={setConfidentialEscalation} />
                </Row>
              </Card>
            </View>

            {/* SUBMIT & CHECK-OUT GATE ACTIONS */}
            {!reportSubmitted ? (
              <View style={{ gap: space.sm }}>
                <Button
                  title="Submit Detailed Daily Report"
                  kind="gold"
                  icon="checkCircle"
                  loading={busy === 'submit'}
                  disabled={!!busy}
                  onPress={() => void saveReport(false)}
                />
                <Button
                  title="Save Draft (Continue Later)"
                  kind="secondary"
                  icon="note"
                  loading={busy === 'draft'}
                  disabled={!!busy}
                  onPress={() => void saveReport(true)}
                />
                <Pressable onPress={handleCheckout} style={[styles.lockedBox, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                  <Icon name="lock" size={20} color={t.textMuted} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong" tone="muted">
                      Office Check-Out Locked
                    </Txt>
                    <Txt variant="caption" tone="faint">
                      Submit today’s Detailed Daily Activity Report above to unlock check-out.
                    </Txt>
                  </View>
                </Pressable>
              </View>
            ) : null}

            {/* RECENT DAILY REPORTS HISTORY */}
            {data?.recentReports && data.recentReports.length > 0 ? (
              <View>
                <SectionHeader title="Recent daily reports" />
                <Card padded={false}>
                  {data.recentReports.map((r, i) => (
                    <View key={r.id}>
                      {i > 0 ? <Divider inset={16} /> : null}
                      <View style={{ padding: space.md, gap: 4 }}>
                        <Row style={{ justifyContent: 'space-between' }}>
                          <Txt variant="bodyStrong">
                            {r.reportDate} · {r.reportNo}
                          </Txt>
                          <Badge
                            label={r.status}
                            tone={
                              r.status === 'Approved by Manager' || r.status === 'Submitted (Frozen)'
                                ? 'success'
                                : r.status === 'Returned for Clarification'
                                  ? 'danger'
                                  : 'warning'
                            }
                          />
                        </Row>
                        {r.summary ? (
                          <Txt variant="caption" tone="muted" numberOfLines={2}>
                            {r.summary}
                          </Txt>
                        ) : null}
                        {r.managerFeedback ? (
                          <Txt variant="caption" tone="primary" style={{ marginTop: 2 }}>
                            Manager note: {r.managerFeedback}
                          </Txt>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </Card>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  hero: {
    padding: space.lg,
    overflow: 'hidden',
  },
  stepsWrap: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.md,
  },
  stepPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  sysChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  metricTile: {
    width: '48.5%',
    borderRadius: radius.md,
    borderWidth: 1,
    padding: space.md,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricInput: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    paddingVertical: 2,
  },
  lockedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
});
