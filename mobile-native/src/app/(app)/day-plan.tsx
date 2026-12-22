import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, TextInput, View } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Icon } from '@/components/icon';
import { Badge, Button, Card, Chip, EmptyState, ErrorBanner, Field, Row, SectionHeader, Skeleton, success, Txt, warn } from '@/components/ui';
import { QuickCounts, QuickLines } from '@/components/quick-entry';
import { api } from '@/lib/api';
import { ACTIVITY_TYPES } from '@/lib/segments';
import { fontFor, radius, space, useTheme } from '@/lib/theme';
import type { DayPlanItem, DayPlanView } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const STATUS: Record<DayPlanItem['status'], { label: string; tone: 'info' | 'success' | 'warning' | 'danger' }> = {
  planned: { label: 'Planned', tone: 'info' },
  done: { label: 'Done', tone: 'success' },
  due: { label: 'Due today', tone: 'warning' },
  missed: { label: 'Not done', tone: 'danger' },
};
const itemTitle = (i: DayPlanItem) => `${(i.qty ?? 1) > 1 ? `${i.qty} × ` : ''}${i.category}${i.clientOrProject ? ` · ${i.clientOrProject}` : ''}`;

/** Next-day plan (Betterway Day plan): plan tomorrow item by item, check earlier plans, explain what was not done. */
export default function DayPlanScreen() {
  const t = useTheme();
  const { userId } = useLocalSearchParams<{ userId?: string }>();
  const [pick, setPick] = useState<'tomorrow' | 'today' | 'yesterday'>('tomorrow');
  const params = new URLSearchParams();
  if (userId) params.set('userId', userId);
  const { data, error, loading, refreshing, refresh, reload } = useApi<DayPlanView>(`/day-plan${params.toString() ? `?${params.toString()}` : ''}`);
  const dateFor = { tomorrow: data?.tomorrow, today: data?.today, yesterday: data?.missed.date };
  const dayParams = new URLSearchParams(params);
  if (pick !== 'tomorrow' && dateFor[pick]) dayParams.set('date', dateFor[pick]!);
  const day = useApi<DayPlanView>(pick === 'tomorrow' ? null : `/day-plan?${dayParams.toString()}`);
  const view = pick === 'tomorrow' ? data : day.data;

  const [form, setForm] = useState({ category: 'Call', phone: '', clientOrProject: '', details: '' });
  const [saving, setSaving] = useState(false);
  const add = async () => {
    if (!form.clientOrProject.trim() && !form.details.trim() && !form.phone.trim()) return Alert.alert('Add a client, phone or what you will do');
    setSaving(true);
    try {
      await api('/day-plan', { body: form });
      success();
      setForm((f) => ({ ...f, phone: '', clientOrProject: '', details: '' }));
      reload();
    } catch (err) {
      warn();
      Alert.alert('Could not add to the plan', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const [filling, setFilling] = useState(false);
  const fill = async () => {
    setFilling(true);
    try {
      const r = await api<{ added: number }>('/day-plan/fill', { method: 'POST' });
      success();
      Alert.alert(r.added ? `${r.added} added to tomorrow` : 'Nothing more is due');
      reload();
    } catch (err) {
      warn();
      Alert.alert('Could not fill the plan', (err as Error).message);
    } finally {
      setFilling(false);
    }
  };
  const remove = (i: DayPlanItem) =>
    Alert.alert('Remove from the plan?', itemTitle(i), [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void api(`/day-plan/${encodeURIComponent(i.id)}`, { method: 'DELETE' })
            .then(reload)
            .catch((err: Error) => Alert.alert('Could not remove', err.message)),
      },
    ]);

  const needReason = data?.own ? data.missed.items.filter((i) => !i.reason) : [];

  return (
    <KeyboardScroll
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ padding: space.xl, paddingBottom: 60, gap: space.lg }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing || day.refreshing}
          onRefresh={() => {
            refresh();
            if (pick !== 'tomorrow') day.refresh();
          }}
          tintColor={t.primary}
        />
      }>
      <Txt variant="caption" tone="muted">
        {data && !data.own ? `${data.name}’s plan` : 'Plan tomorrow’s calls, visits and work'}
      </Txt>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {loading && !data ? <Skeleton height={160} /> : null}

      {needReason.length ? (
        <Card style={{ borderColor: t.danger, borderWidth: 1 }}>
          <Txt variant="bodyStrong" style={{ color: t.danger }}>
            {needReason.length} planned item{needReason.length === 1 ? ' was' : 's were'} not done
          </Txt>
          <Txt variant="caption" tone="muted" style={{ marginBottom: space.sm }}>
            Your manager sees these. Say why each one was not done.
          </Txt>
          {needReason.map((i) => (
            <ReasonRow key={i.id} item={i} date={data!.missed.date} onSaved={reload} />
          ))}
        </Card>
      ) : null}

      {data ? (
        <View style={{ gap: space.sm }}>
          <Txt variant="field">Plan ahead</Txt>
          <Row style={{ gap: 6 }}>
            <Chip label={`Next work day · ${data.tomorrow}`} count={data.items.length} selected={pick === 'tomorrow'} onPress={() => setPick('tomorrow')} />
          </Row>
          <Txt variant="field" style={{ marginTop: space.sm }}>
            Check earlier plans
          </Txt>
          <Row style={{ gap: 6 }}>
            <Chip label="Today" selected={pick === 'today'} onPress={() => setPick('today')} />
            <Chip label="Yesterday" selected={pick === 'yesterday'} onPress={() => setPick('yesterday')} />
          </Row>
        </View>
      ) : null}

      {day.error && pick !== 'tomorrow' ? <ErrorBanner message={day.error.message} onRetry={day.reload} /> : null}
      {pick !== 'tomorrow' && day.loading && !day.data ? <Skeleton height={120} /> : null}

      {view ? (
        <>
          {view.canEdit ? (
            <>
              <Button title="Add follow-ups and unfinished work" icon="bolt" kind="gold" loading={filling} onPress={() => void fill()} />
              <QuickCounts target="plan" items={view.items} onSaved={reload} />
              <QuickLines target="plan" onSaved={reload} />
            </>
          ) : null}
          <View style={{ gap: space.sm }}>
            <SectionHeader title={`${pick === 'tomorrow' ? 'Tomorrow' : pick === 'today' ? 'Today' : 'Yesterday'} · ${view.items.length} item${view.items.length === 1 ? '' : 's'}`} />
            {view.items.length ? (
              view.items.map((i) => (
                <Card key={i.id}>
                  <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="bodyStrong" numberOfLines={1}>
                        {itemTitle(i)}
                      </Txt>
                      {i.phone || i.details ? (
                        <Txt variant="caption" tone="muted" numberOfLines={2}>
                          {[i.phone, i.details].filter(Boolean).join(' · ')}
                        </Txt>
                      ) : null}
                      {i.reason ? (
                        <Txt variant="caption" style={{ color: t.danger, marginTop: 2 }}>
                          Reason: {i.reason}
                        </Txt>
                      ) : null}
                    </View>
                    <Badge label={STATUS[i.status].label} tone={STATUS[i.status].tone} />
                    {view.canEdit ? (
                      <Pressable onPress={() => remove(i)} hitSlop={10} accessibilityLabel="Remove from plan">
                        <Icon name="trash" size={18} color={t.textMuted} />
                      </Pressable>
                    ) : null}
                  </Row>
                  {i.status === 'due' && view.own ? (
                    <Button title="Log as done" icon="check" kind="secondary" small style={{ marginTop: space.sm, alignSelf: 'flex-start' }} onPress={() => router.push('/day-log')} />
                  ) : null}
                </Card>
              ))
            ) : (
              <EmptyState
                icon="calendar"
                title="Nothing planned"
                body={view.canEdit ? 'Add what you will do on this day below.' : 'No plan was made for this day.'}
              />
            )}
          </View>

          {view.canEdit ? (
            <Card>
              <Txt variant="bodyStrong">Add to {view.date}</Txt>
              <Txt variant="field" style={{ marginTop: space.md, marginBottom: 6 }}>
                Section
              </Txt>
              <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                {ACTIVITY_TYPES.map((c) => (
                  <Chip key={c} label={c} selected={form.category === c} onPress={() => setForm((f) => ({ ...f, category: c }))} />
                ))}
              </Row>
              <View style={{ gap: space.md, marginTop: space.md }}>
                <Field label="Contact phone" value={form.phone} onChangeText={(v) => setForm((f) => ({ ...f, phone: v }))} keyboardType="phone-pad" placeholder="050 123 4567" />
                <Field label="Client or reference" value={form.clientOrProject} onChangeText={(v) => setForm((f) => ({ ...f, clientOrProject: v }))} autoCapitalize="words" />
                <Field label="Notes" value={form.details} onChangeText={(v) => setForm((f) => ({ ...f, details: v }))} placeholder="What you will do" multiline />
              </View>
              <Button title="Add to plan" icon="plus" loading={saving} style={{ marginTop: space.md }} onPress={() => void add()} />
            </Card>
          ) : view.own ? (
            <Txt variant="caption" tone="muted">
              {pick === 'tomorrow' && view.submitted
                ? 'Today’s daily report is submitted, so tomorrow’s plan is fixed.'
                : pick !== 'tomorrow'
                  ? 'This day has started, so its plan is fixed. Log the work done under Daily work.'
                  : ''}
            </Txt>
          ) : null}
        </>
      ) : null}
    </KeyboardScroll>
  );
}

function ReasonRow({ item, date, onSaved }: { item: DayPlanItem; date: string; onSaved: () => void }) {
  const t = useTheme();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api(`/day-plan/${encodeURIComponent(item.id)}/reason`, { body: { date, reason: reason.trim() } });
      success();
      onSaved();
    } catch (err) {
      warn();
      Alert.alert('Could not save', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={{ borderTopWidth: 1, borderColor: t.border, paddingVertical: space.sm, gap: 6 }}>
      <Txt variant="caption" style={{ fontWeight: '700' }} numberOfLines={1}>
        {itemTitle(item)}
      </Txt>
      <Row style={{ gap: space.sm }}>
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder="Why was it not done?"
          placeholderTextColor={t.textFaint}
          style={{ flex: 1, borderWidth: 1, borderColor: t.border, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, color: t.text, fontFamily: fontFor(400), fontSize: 13.5 }}
        />
        <Button title="Save" small loading={saving} disabled={reason.trim().length < 3} onPress={() => void save()} />
      </Row>
    </View>
  );
}
