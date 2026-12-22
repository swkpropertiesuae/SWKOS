import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, View } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Badge, Button, Card, Chip, EmptyState, ErrorBanner, Field, Row, SectionHeader, Skeleton, success, tap, Txt, warn } from '@/components/ui';
import { QuickCounts, QuickLines } from '@/components/quick-entry';
import { api } from '@/lib/api';
import { ACTIVITY_TYPES, OUTCOMES, isoDay } from '@/lib/segments';
import { space, useTheme } from '@/lib/theme';
import type { DailyActivityItem, DailyWorkDay } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Draft = { category: string; phone: string; clientOrProject: string; outcome: string; details: string; planItemId?: string; planLabel?: string };
const EMPTY: Draft = { category: 'Call', phone: '', clientOrProject: '', outcome: '', details: '' };

/** Daily work (Betterway Day log): what was done today, entry by entry; planned items tick off as they are logged. */
export default function DayLogScreen() {
  const t = useTheme();
  // Managers arrive from Team day with ?userId=&date= to read a staff member's work.
  const params = useLocalSearchParams<{ userId?: string; date?: string }>();
  const [day, setDay] = useState<'today' | 'yesterday'>(params.date && params.date === isoDay(-1) ? 'yesterday' : 'today');
  const qs = new URLSearchParams();
  if (params.userId) qs.set('userId', params.userId);
  if (day === 'yesterday') qs.set('date', isoDay(-1));
  const { data, error, loading, refreshing, refresh, reload } = useApi<DailyWorkDay>(`/daily-work${qs.toString() ? `?${qs.toString()}` : ''}`);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v }));

  const save = async () => {
    if (!draft.clientOrProject.trim() && !draft.details.trim() && !draft.phone.trim()) return Alert.alert('Add a client, phone or what happened');
    setSaving(true);
    try {
      const { planItemId, planLabel: _planLabel, ...body } = draft;
      const r = await api<{ matchedPlan: string | null }>('/daily-work', { body: { ...body, planItemId } });
      success();
      setDraft({ ...EMPTY, category: draft.category });
      Alert.alert(r.matchedPlan ? `Matched your plan: “${r.matchedPlan}” is done.` : 'Added to today’s work.');
      reload();
    } catch (err) {
      warn();
      Alert.alert('Could not save', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = (e: DailyActivityItem) =>
    Alert.alert('Remove this entry?', `${e.category}${e.clientOrProject ? ` · ${e.clientOrProject}` : ''}`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void api(`/daily-work/${encodeURIComponent(e.id)}`, { method: 'DELETE' })
            .then(reload)
            .catch((err: Error) => Alert.alert('Could not remove', err.message)),
      },
    ]);

  const logFromPlan = (p: DailyActivityItem) => {
    tap();
    setDraft({ category: p.category, phone: p.phone, clientOrProject: p.clientOrProject, outcome: '', details: '', planItemId: p.id, planLabel: p.clientOrProject || p.details || p.category });
  };

  const counts = Object.entries(data?.counts ?? {}).sort((a, b) => b[1] - a[1]);
  const isToday = data ? data.date === data.today : day === 'today';

  return (
    <KeyboardScroll
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
      <Txt variant="caption" tone="muted">
        {data && !data.own ? `${data.name}’s work` : 'Calls, visits and work done, section by section'}
      </Txt>
      <Row style={{ gap: 6 }}>
        <Chip label="Today" selected={day === 'today'} onPress={() => setDay('today')} />
        <Chip label="Yesterday" selected={day === 'yesterday'} onPress={() => setDay('yesterday')} />
      </Row>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {loading && !data ? <Skeleton height={160} /> : null}

      {data ? (
        <>
          {data.canEdit ? <QuickCounts target="work" items={data.entries} onSaved={reload} /> : null}
          <Card>
            <Txt variant="label" tone="muted">
              Work done, by section
            </Txt>
            {counts.length ? (
              <Row style={{ flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
                {counts.map(([k, n]) => (
                  <View key={k} style={{ width: '30%' }}>
                    <Txt variant="numeral">{n}</Txt>
                    <Txt variant="caption" tone="muted">
                      {k}
                    </Txt>
                  </View>
                ))}
              </Row>
            ) : (
              <Txt variant="caption" tone="faint" style={{ marginTop: 6 }}>
                Nothing logged
              </Txt>
            )}
            <Txt variant="caption" tone="faint" style={{ marginTop: space.sm }}>
              Also recorded in the system: {data.system.calls} calls · {data.system.leadsContacted} enquiries worked · {data.system.tasksCompleted} tasks completed
            </Txt>
          </Card>

          <View style={{ gap: space.sm }}>
            <SectionHeader title={`Plan for ${isToday ? 'today' : data.date}`} />
            {data.plan.length ? (
              <>
                <Txt variant="caption" style={{ color: data.planDone === data.plan.length ? t.success : t.textMuted, fontWeight: '700' }}>
                  {data.planDone} of {data.plan.length} planned items done
                </Txt>
                {data.plan.map((p) => (
                  <Card key={p.id}>
                    <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                      <View style={{ flex: 1 }}>
                        <Txt variant="bodyStrong" numberOfLines={1}>
                          {(p.qty ?? 1) > 1 ? `${p.qty} × ` : ''}
                          {p.category}
                          {p.clientOrProject ? ` · ${p.clientOrProject}` : ''}
                        </Txt>
                        {p.details ? (
                          <Txt variant="caption" tone="muted" numberOfLines={2}>
                            {p.details}
                          </Txt>
                        ) : null}
                      </View>
                      <Badge label={p.done ? 'Done' : isToday ? 'Due today' : 'Not done'} tone={p.done ? 'success' : isToday ? 'warning' : 'danger'} />
                    </Row>
                    {!p.done && data.canEdit && !p.id.startsWith('q-') ? (
                      <Button title="Log as done" icon="check" kind="secondary" small style={{ marginTop: space.sm, alignSelf: 'flex-start' }} onPress={() => logFromPlan(p)} />
                    ) : null}
                  </Card>
                ))}
              </>
            ) : (
              <Txt variant="caption" tone="faint">
                No plan was made for this day.
              </Txt>
            )}
          </View>

          {data.canEdit ? <QuickLines target="work" onSaved={reload} /> : null}

          {data.canEdit ? (
            <Card>
              <Txt variant="bodyStrong">Log one in detail</Txt>
              {draft.planItemId ? (
                <Row style={{ justifyContent: 'space-between', marginTop: 6, gap: space.sm }}>
                  <Txt variant="caption" tone="primary" style={{ flex: 1 }}>
                    Logging your planned item: {draft.planLabel}
                  </Txt>
                  <Pressable onPress={() => setDraft((d) => ({ ...d, planItemId: undefined, planLabel: undefined }))} hitSlop={8}>
                    <Txt variant="caption" tone="muted">
                      Stop linking to the plan item
                    </Txt>
                  </Pressable>
                </Row>
              ) : null}
              <Txt variant="field" style={{ marginTop: space.md, marginBottom: 6 }}>
                Section
              </Txt>
              <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                {ACTIVITY_TYPES.map((c) => (
                  <Chip key={c} label={c} selected={draft.category === c} onPress={() => set('category', c)} />
                ))}
              </Row>
              <View style={{ gap: space.md, marginTop: space.md }}>
                <Field label="Contact phone" value={draft.phone} onChangeText={(v) => set('phone', v)} keyboardType="phone-pad" placeholder="050 123 4567" />
                <Field label="Client or reference" value={draft.clientOrProject} onChangeText={(v) => set('clientOrProject', v)} autoCapitalize="words" />
              </View>
              <Txt variant="field" style={{ marginTop: space.md, marginBottom: 6 }}>
                Result
              </Txt>
              <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                {OUTCOMES.map((o) => (
                  <Chip key={o} label={o} selected={draft.outcome === o} onPress={() => set('outcome', draft.outcome === o ? '' : o)} />
                ))}
              </Row>
              <View style={{ marginTop: space.md }}>
                <Field label="Notes" value={draft.details} onChangeText={(v) => set('details', v)} placeholder="What happened and what is next" multiline />
              </View>
              <Button title="Add to today’s work" icon="plus" loading={saving} style={{ marginTop: space.md }} onPress={() => void save()} />
            </Card>
          ) : isToday && data.submitted ? (
            <Txt variant="caption" tone="muted">
              Today’s daily report is submitted, so its work log is fixed.
            </Txt>
          ) : null}

          <View style={{ gap: space.sm }}>
            <SectionHeader title={`${isToday ? 'Today’s' : 'That day’s'} work · ${data.entries.length}`} />
            {data.entries.length ? (
              data.entries.map((e) => (
                <Card key={e.id}>
                  <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="bodyStrong" numberOfLines={1}>
                        {(e.qty ?? 1) > 1 ? `${e.qty} × ` : ''}
                        {e.category}
                        {e.clientOrProject ? ` · ${e.clientOrProject}` : ''}
                      </Txt>
                      <Txt variant="caption" tone="faint">
                        {[e.time, e.phone, e.outcome && `Result: ${e.outcome}`].filter(Boolean).join(' · ')}
                      </Txt>
                    </View>
                    {e.id.startsWith('p-') ? <Badge label="From plan" tone="info" /> : null}
                  </Row>
                  {e.details ? (
                    <Txt variant="caption" tone="muted" style={{ marginTop: 4 }}>
                      {e.details}
                    </Txt>
                  ) : null}
                  {data.canEdit ? (
                    <Pressable onPress={() => remove(e)} hitSlop={8} style={{ marginTop: space.sm, alignSelf: 'flex-start' }}>
                      <Txt variant="caption" style={{ color: t.danger, fontWeight: '700' }}>
                        Remove entry
                      </Txt>
                    </Pressable>
                  ) : null}
                </Card>
              ))
            ) : (
              <EmptyState icon="note" title="No work was logged on this day." body={data.canEdit ? 'Add your first entry above.' : undefined} />
            )}
          </View>
        </>
      ) : null}
    </KeyboardScroll>
  );
}
