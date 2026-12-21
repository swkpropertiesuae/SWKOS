import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActivityLog } from '@/components/activity-log';
import { DaySheetCard } from '@/components/day-sheet';
import { Badge, Button, Card, Chip, Divider, ErrorBanner, Field, ProgressBar, Row, Skeleton, success, tap, Txt, warn } from '@/components/ui';
import { WorkSheet } from '@/components/work-sheet';
import { api } from '@/lib/api';
import { applyActivity } from '@/lib/segments';
import { Brand, fontFor, radius, space, useTheme } from '@/lib/theme';
import type {
  DailyActivityItem,
  DailyReportMetrics,
  DailyReportStatusResponse,
  DailySectionNotes,
} from '@/lib/types';
import { useApi } from '@/lib/use-api';

const WORK_MODES = ['Office Workday', 'Field Duty Day', 'Office & Field Split', 'Client Meetings & Viewings'] as const;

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

const EMPTY_SECTION_NOTES: DailySectionNotes = {
  calls: '',
  leads: '',
  visits: '',
  inventory: '',
  deals: '',
};

const WORK_SECTIONS: {
  id: keyof DailySectionNotes;
  title: string;
  placeholder: string;
  fields: { key: keyof DailyReportMetrics; label: string }[];
}[] = [
  {
    id: 'calls',
    title: '1. Calls & Comms',
    placeholder: 'Key client calls & WhatsApp highlights...',
    fields: [
      { key: 'callsMade', label: 'Client Calls' },
      { key: 'whatsappChats', label: 'WhatsApp Chats' },
    ],
  },
  {
    id: 'leads',
    title: '2. Leads & Follow-Ups',
    placeholder: 'Enquiries handled & follow-ups completed...',
    fields: [
      { key: 'newLeadsLogged', label: 'New Leads' },
      { key: 'followUpsDone', label: 'Follow-Ups' },
    ],
  },
  {
    id: 'visits',
    title: '3. Visits & Meetings',
    placeholder: 'Property viewings & client meetings...',
    fields: [
      { key: 'viewingsConducted', label: 'Site Visits / Viewings' },
      { key: 'clientMeetings', label: 'Client Meetings' },
    ],
  },
  {
    id: 'inventory',
    title: '4. Inventory & Listings',
    placeholder: 'Bayut / Off-Plan / Secondary listings added...',
    fields: [
      { key: 'listingsAdded', label: 'Listings Added' },
      { key: 'offersSubmitted', label: 'Offers / MOUs' },
    ],
  },
  {
    id: 'deals',
    title: '5. Deals & Execution',
    placeholder: 'Deals moved forward & tasks completed...',
    fields: [
      { key: 'dealsProgressed', label: 'Deals Progressed' },
      { key: 'tasksCompleted', label: 'Tasks Done' },
    ],
  },
];

export default function DailyReportScreen() {
  const { tab: initialTab } = useLocalSearchParams<{ tab?: string }>();
  const { data, error, loading, refreshing, refresh, reload } = useApi<DailyReportStatusResponse>('/daily-report');

  const reportKey = data?.report
    ? `${data.report.id}:${data.report.status}:${data.report.submittedAt ?? ''}`
    : data
      ? `empty:${data.todayDubai}`
      : 'loading';

  return (
    <DailyReportContent
      key={reportKey}
      initialMode={initialTab === 'plan' ? 'plan' : 'today'}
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
  initialMode,
  data,
  error,
  loading,
  refreshing,
  refresh,
  reload,
}: {
  initialMode: 'today' | 'plan';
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

  const [mode, setMode] = useState<'today' | 'plan'>(initialMode);
  const [workMode, setWorkMode] = useState<string>(initial?.workMode || WORK_MODES[0]);
  const [metrics, setMetrics] = useState<DailyReportMetrics>(() => ({ ...EMPTY_METRICS, ...(initial?.metrics ?? {}) }));
  const [sectionNotes, setSectionNotes] = useState<DailySectionNotes>(() => ({ ...EMPTY_SECTION_NOTES, ...(initial?.sectionNotes ?? {}) }));
  const [workSummary, setWorkSummary] = useState(initial?.workSummary || '');
  const [nextPlanMetrics, setNextPlanMetrics] = useState<DailyReportMetrics>(() => ({
    ...EMPTY_METRICS,
    ...(initial?.nextDayPlan?.metrics ?? {}),
  }));
  const [nextPlanNotes, setNextPlanNotes] = useState<DailySectionNotes>(() => ({
    ...EMPTY_SECTION_NOTES,
    ...(initial?.nextDayPlan?.sectionNotes ?? {}),
  }));
  const [planTomorrow, setPlanTomorrow] = useState(initial?.nextDayPlan?.summary || initial?.planTomorrow || '');
  const [activities, setActivities] = useState<DailyActivityItem[]>(() => (Array.isArray(initial?.activities) ? initial.activities : []));
  const [plannedActivities, setPlannedActivities] = useState<DailyActivityItem[]>(() => initial?.nextDayPlan?.plannedActivities ?? []);
  const [sheetKey, setSheetKey] = useState(0);
  const [blockersAndSupport, setBlockersAndSupport] = useState(initial?.blockersAndSupport || '');
  const [confidentialEscalation, setConfidentialEscalation] = useState(Boolean(initial?.confidentialEscalation));
  const [busy, setBusy] = useState<'draft' | 'submit' | 'checkout' | null>(null);

  const reportSubmitted = Boolean(data?.reportSubmitted || data?.report?.submitted);
  const checkedIn = Boolean(data?.checkedInToday);
  const checkedOut = Boolean(data?.checkedOutToday);
  const canCheckout = Boolean(data?.canCheckout || (checkedIn && !checkedOut && reportSubmitted));
  const pva = data?.planVsActual;

  const bumpToday = (key: keyof DailyReportMetrics, delta: number) => {
    tap();
    setMetrics((prev) => ({ ...prev, [key]: Math.max(0, (prev[key] || 0) + delta) }));
  };

  const bumpPlan = (key: keyof DailyReportMetrics, delta: number) => {
    tap();
    setNextPlanMetrics((prev) => ({ ...prev, [key]: Math.max(0, (prev[key] || 0) + delta) }));
  };

  // Each logged entry also moves its scorecard counter, so staff never count twice.
  const addToday = (a: DailyActivityItem) => {
    setActivities((p) => [a, ...p]);
    setMetrics((m) => applyActivity(m, a, 1));
  };
  const updateToday = (a: DailyActivityItem) => {
    const old = activities.find((x) => x.id === a.id);
    setActivities((p) => p.map((x) => (x.id === a.id ? a : x)));
    if (old) setMetrics((m) => applyActivity(applyActivity(m, old, -1), a, 1));
  };
  const removeToday = (a: DailyActivityItem) => {
    setActivities((p) => p.filter((x) => x.id !== a.id));
    setMetrics((m) => applyActivity(m, a, -1));
  };
  const addPlan = (a: DailyActivityItem) => {
    setPlannedActivities((p) => [...p, a]);
    setNextPlanMetrics((m) => applyActivity(m, a, 1));
  };
  const updatePlan = (a: DailyActivityItem) => {
    const old = plannedActivities.find((x) => x.id === a.id);
    setPlannedActivities((p) => p.map((x) => (x.id === a.id ? a : x)));
    if (old) setNextPlanMetrics((m) => applyActivity(applyActivity(m, old, -1), a, 1));
  };
  const removePlan = (a: DailyActivityItem) => {
    setPlannedActivities((p) => p.filter((x) => x.id !== a.id));
    setNextPlanMetrics((m) => applyActivity(m, a, -1));
  };
  /** Turns today's "next follow-up = tomorrow" entries into planned items for tomorrow. */
  const pullFollowUps = () => {
    const due = activities.filter((a) => a.nextFollowUp && a.nextFollowUp === data?.tomorrowDate && !plannedActivities.some((p) => p.id === `fu-${a.id}`));
    if (!due.length) return Alert.alert('No follow-ups for tomorrow', 'Set “Next follow-up: Tomorrow” on today’s entries and they appear here.');
    tap();
    due.forEach((a) =>
      addPlan({ ...a, id: `fu-${a.id}`, category: 'Follow-up', time: '', outcome: '', details: a.nextAction || a.details, nextFollowUp: '', nextAction: '' }),
    );
  };

  const copyTodayToPlan = () => {
    tap();
    setNextPlanMetrics({ ...metrics });
  };

  // Live calculation comparing yesterday's planned targets against current live today steppers
  const livePlanItems = (pva?.items ?? []).map((item) => {
    const actual = metrics[item.key] ?? item.actual;
    const shortfall = Math.max(0, item.planned - actual);
    const status = actual >= item.planned ? 'completed' : actual > 0 ? 'partial' : 'missed';
    return { ...item, actual, shortfall, status };
  });
  const liveTotalPlanned = livePlanItems.reduce((s, x) => s + x.planned, 0);
  const liveTotalExec = livePlanItems.reduce((s, x) => s + Math.min(x.planned, x.actual), 0);
  const liveMatchPct = liveTotalPlanned > 0 ? Math.round((liveTotalExec / liveTotalPlanned) * 100) : (pva?.completionPct ?? 100);

  const saveReport = async (saveAsDraft: boolean) => {
    setBusy(saveAsDraft ? 'draft' : 'submit');
    try {
      await api('/daily-report', {
        body: {
          saveAsDraft,
          workMode,
          metrics,
          sectionNotes,
          workSummary: workSummary.trim(),
          nextDayPlan: {
            targetDate: data?.tomorrowDate,
            metrics: nextPlanMetrics,
            sectionNotes: nextPlanNotes,
            summary: planTomorrow.trim(),
            plannedActivities,
          },
          planTomorrow: planTomorrow.trim(),
          blockersAndSupport: blockersAndSupport.trim(),
          activities,
          confidentialEscalation,
        },
      });
      success();
      reload();
      setSheetKey((k) => k + 1);
      Alert.alert(
        saveAsDraft ? 'Progress Saved' : 'Daily Work & Next-Day Plan Submitted',
        saveAsDraft
          ? 'Synced live with SWK OS. You can continue updating throughout the day.'
          : 'Your Daily Work and Tomorrow’s Plan are synced live with Management.',
      );
    } catch (err) {
      warn();
      Alert.alert('Could not save', (err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const doCheckout = async () => {
    setBusy('checkout');
    try {
      await api('/attendance/checkin', { body: { eventKind: 'CHECK_OUT', method: 'MOBILE_REPORT_VERIFIED' } });
      success();
      reload();
      Alert.alert('Checked Out', 'Your shift check-out has been recorded.', [{ text: 'Done', onPress: () => router.back() }]);
    } catch (err) {
      warn();
      Alert.alert('Could not check out', (err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.md }}>
        <Skeleton height={110} />
        <Skeleton height={240} />
        <Skeleton height={200} />
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: Math.max(72, insets.bottom + 56) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}
        keyboardShouldPersistTaps="handled">
        {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}

        {/* Plan-vs-Execution Live Match Card (Boss Verification Preview) */}
        <Card style={{ backgroundColor: Brand.navy, borderColor: 'rgba(94,158,210,0.35)' }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
            <View style={{ flex: 1 }}>
              <Txt variant="label" style={{ color: '#B8D8F4', letterSpacing: 1 }}>
                {pva?.hasPlan ? `TODAY'S PLAN MATCH (PLANNED ${pva.plannedFromDate ?? 'PRIOR DAY'})` : `DAILY EXECUTION · ${data?.todayDubai ?? ''}`}
              </Txt>
              <Txt variant="h2" style={{ color: '#FFFFFF', marginTop: 2 }}>
                {pva?.hasPlan ? `${liveMatchPct}% of Planned Work Executed` : 'Log Today’s Work & Tomorrow’s Plan'}
              </Txt>
            </View>
            <Badge
              label={reportSubmitted ? 'Submitted' : 'Live Draft'}
              tone={reportSubmitted ? 'success' : 'info'}
            />
          </Row>

          {pva?.hasPlan ? (
            <View style={{ gap: space.sm }}>
              <ProgressBar
                value={liveMatchPct / 100}
                color={liveMatchPct >= 80 ? '#34D399' : liveMatchPct >= 50 ? '#FBBF24' : '#FB7185'}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                {livePlanItems.map((it) => (
                  <View
                    key={it.key}
                    style={[
                      st.matchPill,
                      {
                        backgroundColor:
                          it.status === 'completed'
                            ? 'rgba(52,211,153,0.18)'
                            : it.status === 'partial'
                              ? 'rgba(251,191,36,0.20)'
                              : 'rgba(251,113,133,0.22)',
                      },
                    ]}>
                    <Txt
                      variant="caption"
                      style={{
                        color: it.status === 'completed' ? '#A7F3D0' : it.status === 'partial' ? '#FDE68A' : '#FECDD3',
                        fontSize: 11,
                        fontWeight: '700',
                      }}>
                      {it.label}: {it.actual}/{it.planned}
                      {it.shortfall > 0 ? ` (-${it.shortfall})` : ' ✓'}
                    </Txt>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <Txt variant="caption" style={{ color: '#D5E7F7' }}>
              Set structured targets in “Plan Tomorrow” using the exact same sections — tomorrow your Boss and Home screen will automatically verify completion.
            </Txt>
          )}
        </Card>

        {/* Clean 2-Mode Segmented Switcher */}
        <View style={[st.segWrap, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Pressable
            onPress={() => { tap(); setMode('today'); }}
            style={[st.segBtn, mode === 'today' && { backgroundColor: Brand.navy }]}>
            <Txt variant="field" style={{ color: mode === 'today' ? '#FFFFFF' : t.textMuted }}>
              Today’s Work ({data?.date ?? 'Today'})
            </Txt>
          </Pressable>
          <Pressable
            onPress={() => { tap(); setMode('plan'); }}
            style={[st.segBtn, mode === 'plan' && { backgroundColor: Brand.navy }]}>
            <Txt variant="field" style={{ color: mode === 'plan' ? '#FFFFFF' : t.textMuted }}>
              Plan Tomorrow ({data?.tomorrowDate ?? 'Next Day'})
            </Txt>
          </Pressable>
        </View>

        {mode === 'today' ? (
          <View style={{ gap: space.md }}>
            {/* Work Mode Chips */}
            <Row style={{ gap: space.xs, flexWrap: 'wrap' }}>
              {WORK_MODES.map((m) => (
                <Chip key={m} label={m} selected={workMode === m} onPress={() => setWorkMode(m)} />
              ))}
            </Row>

            <ActivityLog items={activities} onAdd={addToday} onUpdate={updateToday} onRemove={removeToday} locked={reportSubmitted} />
            <DaySheetCard items={activities} />

            {/* 5 Structured Work Sections */}
            {WORK_SECTIONS.map((sec) => (
              <Card key={sec.id}>
                <Txt variant="bodyStrong" style={{ marginBottom: space.sm }}>{sec.title}</Txt>
                <View style={{ gap: space.sm }}>
                  {sec.fields.map((f) => {
                    const plannedTarget = pva?.hasPlan ? pva.plannedMetrics[f.key] : 0;
                    const curVal = metrics[f.key] || 0;
                    return (
                      <Row key={f.key} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                        <View style={{ flex: 1 }}>
                          <Txt variant="body" style={{ fontWeight: '600' }}>{f.label}</Txt>
                          {plannedTarget > 0 ? (
                            <Txt variant="caption" style={{ color: curVal >= plannedTarget ? t.success : t.warning }}>
                              Planned: {plannedTarget} · {curVal >= plannedTarget ? 'Completed' : `${plannedTarget - curVal} remaining`}
                            </Txt>
                          ) : null}
                        </View>
                        <Row style={{ gap: space.sm }}>
                          <Pressable
                            onPress={() => bumpToday(f.key, -1)}
                            style={[st.stepBtn, { borderColor: t.border, backgroundColor: t.surfaceAlt }]}>
                            <Txt variant="bodyStrong">−</Txt>
                          </Pressable>
                          <Txt variant="bodyStrong" style={{ minWidth: 32, textAlign: 'center' }}>{curVal}</Txt>
                          <Pressable
                            onPress={() => bumpToday(f.key, 1)}
                            style={[st.stepBtn, { borderColor: t.primary, backgroundColor: t.primary }]}>
                            <Txt variant="bodyStrong" style={{ color: '#FFFFFF' }}>+</Txt>
                          </Pressable>
                        </Row>
                      </Row>
                    );
                  })}
                  <TextInput
                    value={sectionNotes[sec.id] || ''}
                    onChangeText={(txt) => setSectionNotes((prev) => ({ ...prev, [sec.id]: txt }))}
                    placeholder={sec.placeholder}
                    placeholderTextColor={t.textFaint}
                    style={[st.noteInput, { borderColor: t.border, backgroundColor: t.surfaceAlt, color: t.text }]}
                  />
                </View>
              </Card>
            ))}

            <Field
              label="Today’s Key Summary (optional if counts logged)"
              value={workSummary}
              onChangeText={setWorkSummary}
              placeholder="Highlights, client wins, deals moved today..."
              multiline
            />

            <Field
              label="Support Needed / Blockers (optional)"
              value={blockersAndSupport}
              onChangeText={setBlockersAndSupport}
              placeholder="Any help needed from Manager Haseeb or Operations..."
              multiline
            />

            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1, paddingRight: space.md }}>
                  <Txt variant="field">Confidential Escalation to Owner</Txt>
                  <Txt variant="caption" tone="muted">Routes privately to Owner Shabib if needed</Txt>
                </View>
                <Switch value={confidentialEscalation} onValueChange={setConfidentialEscalation} trackColor={{ true: t.primary, false: t.border }} />
              </Row>
            </Card>
          </View>
        ) : (
          <View style={{ gap: space.md }}>
            <Card style={{ backgroundColor: t.surfaceAlt }}>
              <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Txt variant="field">Exact 1:1 Match With Tomorrow’s Work</Txt>
                  <Txt variant="caption" tone="muted">
                    Every target you set below will be automatically matched against tomorrow’s actual work for Boss verification.
                  </Txt>
                </View>
                <Button title="Copy Today" kind="secondary" small onPress={copyTodayToPlan} />
              </Row>
            </Card>

            <ActivityLog
              planned
              items={plannedActivities}
              onAdd={addPlan}
              onUpdate={updatePlan}
              onRemove={removePlan}
              locked={reportSubmitted}
              headerRight={reportSubmitted ? null : <Button title="Pull follow-ups" kind="secondary" small onPress={pullFollowUps} />}
            />
            <DaySheetCard items={plannedActivities} planned />

            {/* Exact Same 5 Structured Sections for Next-Day Plan */}
            {WORK_SECTIONS.map((sec) => (
              <Card key={`plan-${sec.id}`}>
                <Txt variant="bodyStrong" style={{ marginBottom: space.sm }}>{sec.title} (Tomorrow Target)</Txt>
                <View style={{ gap: space.sm }}>
                  {sec.fields.map((f) => {
                    const targetVal = nextPlanMetrics[f.key] || 0;
                    return (
                      <Row key={`plan-${f.key}`} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                        <Txt variant="body" style={{ fontWeight: '600', flex: 1 }}>{f.label}</Txt>
                        <Row style={{ gap: space.sm }}>
                          <Pressable
                            onPress={() => bumpPlan(f.key, -1)}
                            style={[st.stepBtn, { borderColor: t.border, backgroundColor: t.surfaceAlt }]}>
                            <Txt variant="bodyStrong">−</Txt>
                          </Pressable>
                          <Txt variant="bodyStrong" style={{ minWidth: 32, textAlign: 'center', color: t.primary }}>{targetVal}</Txt>
                          <Pressable
                            onPress={() => bumpPlan(f.key, 1)}
                            style={[st.stepBtn, { borderColor: t.primary, backgroundColor: t.primary }]}>
                            <Txt variant="bodyStrong" style={{ color: '#FFFFFF' }}>+</Txt>
                          </Pressable>
                        </Row>
                      </Row>
                    );
                  })}
                  <TextInput
                    value={nextPlanNotes[sec.id] || ''}
                    onChangeText={(txt) => setNextPlanNotes((prev) => ({ ...prev, [sec.id]: txt }))}
                    placeholder={`Tomorrow’s plan for ${sec.title.slice(3)}...`}
                    placeholderTextColor={t.textFaint}
                    style={[st.noteInput, { borderColor: t.border, backgroundColor: t.surfaceAlt, color: t.text }]}
                  />
                </View>
              </Card>
            ))}

            <Field
              label="Tomorrow’s Top Priority Summary"
              value={planTomorrow}
              onChangeText={setPlanTomorrow}
              placeholder="e.g. Close Marina 2BR MOU, conduct 3 Al Barsha viewings, call 15 Bayut leads..."
              multiline
            />
          </View>
        )}

        <Divider />

        {/* Save / Submit / Check-Out Actions */}
        <View style={{ gap: space.sm }}>
          <Row style={{ gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button
                title="Save Live Draft"
                kind="secondary"
                icon="note"
                loading={busy === 'draft'}
                disabled={busy !== null}
                onPress={() => void saveReport(true)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title={reportSubmitted ? 'Submitted ✓' : 'Submit Day & Plan'}
                icon="checkCircle"
                loading={busy === 'submit'}
                disabled={busy !== null || reportSubmitted}
                onPress={() => void saveReport(false)}
              />
            </View>
          </Row>

          {canCheckout ? (
            <Button
              title="Complete Shift Check-Out"
              icon="logout"
              kind="primary"
              loading={busy === 'checkout'}
              disabled={busy !== null}
              onPress={() => void doCheckout()}
            />
          ) : null}
        </View>

        <WorkSheet refreshKey={String(sheetKey)} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  matchPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  segWrap: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteInput: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontFamily: fontFor(400),
    marginTop: 4,
  },
});
