import { useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, Button, Card, Chip, Field, Row, tap, Txt } from '@/components/ui';
import {
  ACTIVITY_TYPES,
  CALL_SOURCES,
  DATA_SOURCES,
  INTERESTS,
  isoDay,
  isSegment,
  OUTCOMES,
  REQUIREMENT_FIELDS,
  requirementLine,
  SEGMENT_COLOR,
  SEGMENTS,
  SOURCED_TYPES,
  STAGES_BY_SEGMENT,
  type Segment,
} from '@/lib/segments';
import { radius, space, useTheme } from '@/lib/theme';
import type { DailyActivityItem } from '@/lib/types';

const QUICK_TYPES = ['Call', 'Follow-up', 'Meeting', 'Viewing', 'Area visit', 'Developer visit', 'Data received'] as const;

const FOLLOW_UPS = [
  ['None', ''],
  ['Today', 0],
  ['Tomorrow', 1],
  ['In 3 days', 3],
  ['Next week', 7],
] as const;

const nowHm = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

const blank = (category: string, planned: boolean): DailyActivityItem => ({
  id: `act-${Date.now().toString(36)}`,
  time: planned ? '' : nowHm(),
  category,
  clientOrProject: '',
  phone: '',
  email: '',
  segment: '',
  requirement: '',
  area: '',
  stage: '',
  details: '',
  outcome: '',
  nextFollowUp: '',
  nextAction: '',
  source: '',
  interest: '',
});

/**
 * Detailed activity log: every call, meeting, viewing, area visit and follow-up with full client detail.
 * `planned` turns it into the next-day plan list (no outcome, "what to do" instead of "what happened").
 */
export function ActivityLog({
  items,
  onAdd,
  onUpdate,
  onRemove,
  planned = false,
  locked = false,
  headerRight,
}: {
  items: DailyActivityItem[];
  onAdd: (a: DailyActivityItem) => void;
  onUpdate: (a: DailyActivityItem) => void;
  onRemove: (a: DailyActivityItem) => void;
  planned?: boolean;
  locked?: boolean;
  headerRight?: ReactNode;
}) {
  const t = useTheme();
  const [editing, setEditing] = useState<{ item: DailyActivityItem; isNew: boolean } | null>(null);

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', gap: space.sm, marginBottom: space.sm }}>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong">{planned ? 'Tomorrow’s planned work' : 'Today’s activity log'}</Txt>
          <Txt variant="caption" tone="muted">
            {items.length
              ? `${items.length} ${items.length === 1 ? 'entry' : 'entries'}${planned ? '' : ' · counts below fill in automatically'}`
              : planned
                ? 'Add each call, meeting and viewing you will do'
                : 'Log each call, meeting, viewing and follow-up as it happens'}
          </Txt>
        </View>
        {headerRight}
      </Row>

      {!locked ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs, paddingBottom: space.sm }}>
          {QUICK_TYPES.map((ty) => (
            <Chip key={ty} label={`+ ${ty}`} onPress={() => setEditing({ item: blank(ty, planned), isNew: true })} />
          ))}
          <Chip label="+ Other" onPress={() => setEditing({ item: blank('WhatsApp', planned), isNew: true })} />
        </ScrollView>
      ) : null}

      <View style={{ gap: space.sm }}>
        {items.map((a) => (
          <EntryRow key={a.id} a={a} planned={planned} onPress={locked ? undefined : () => setEditing({ item: a, isNew: false })} />
        ))}
        {!items.length ? (
          <View style={[st.empty, { borderColor: t.border }]}>
            <Txt variant="caption" tone="faint" style={{ textAlign: 'center' }}>
              Nothing logged yet. Tap a + button above.
            </Txt>
          </View>
        ) : null}
      </View>

      {editing ? (
        <ActivityEditor
          initial={editing.item}
          isNew={editing.isNew}
          planned={planned}
          onClose={() => setEditing(null)}
          onSave={(a) => {
            (editing.isNew ? onAdd : onUpdate)(a);
            setEditing(null);
          }}
          onDelete={
            editing.isNew
              ? undefined
              : () => {
                  onRemove(editing.item);
                  setEditing(null);
                }
          }
        />
      ) : null}
    </Card>
  );
}

function EntryRow({ a, planned, onPress }: { a: DailyActivityItem; planned: boolean; onPress?: () => void }) {
  const t = useTheme();
  const segColor = isSegment(a.segment) ? SEGMENT_COLOR[a.segment] : t.textMuted;
  const contact = [a.phone, a.email].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      style={({ pressed }) => [st.entry, { borderColor: t.border, borderLeftColor: segColor, backgroundColor: pressed ? t.surfaceAlt : t.surface }]}>
      <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt variant="bodyStrong" numberOfLines={1}>
            {a.category}
            {a.source ? ` (${a.source})` : ''}
            {a.clientOrProject ? ` · ${a.clientOrProject}` : ''}
          </Txt>
          {contact ? (
            <Txt variant="caption" tone="muted" numberOfLines={1}>
              {contact}
            </Txt>
          ) : null}
        </View>
        {a.time ? (
          <Txt variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
            {a.time}
          </Txt>
        ) : null}
      </Row>
      {a.segment || a.stage || a.interest ? (
        <Row style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
          {a.segment ? (
            <View style={[st.pill, { backgroundColor: `${segColor}1f` }]}>
              <Txt variant="caption" style={{ color: segColor, fontSize: 11, fontWeight: '700' }}>
                {a.segment}
              </Txt>
            </View>
          ) : null}
          {a.stage ? <Badge label={a.stage} tone={a.stage === 'Not interested' ? 'danger' : 'info'} /> : null}
          {!planned && a.outcome ? <Badge label={a.outcome} /> : null}
          {a.interest ? <Badge label={a.interest} tone="gold" /> : null}
        </Row>
      ) : null}
      {a.requirement || a.area ? (
        <Txt variant="caption" style={{ marginTop: 6 }} numberOfLines={2}>
          {[a.area, a.requirement].filter(Boolean).join(' — ')}
        </Txt>
      ) : null}
      {a.details ? (
        <Txt variant="caption" tone="muted" style={{ marginTop: 2 }} numberOfLines={3}>
          {a.details}
        </Txt>
      ) : null}
      {a.nextFollowUp ? (
        <Txt variant="caption" tone="warning" style={{ marginTop: 4, fontWeight: '600' }} numberOfLines={1}>
          Next: {a.nextFollowUp}
          {a.nextAction ? ` — ${a.nextAction}` : ''}
        </Txt>
      ) : null}
    </Pressable>
  );
}

/** One horizontally scrolling chip row: never wraps or overflows, on any screen width. */
function ChipRow({ label, options, value, onChange, colorFor }: { label: string; options: readonly string[]; value: string; onChange: (v: string) => void; colorFor?: (v: string) => string | undefined }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="field">{label}</Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
        {options.map((o) => (
          <Chip key={o} label={o} selected={value === o} color={colorFor?.(o)} onPress={() => onChange(value === o ? '' : o)} />
        ))}
      </ScrollView>
    </View>
  );
}

function ActivityEditor({
  initial,
  isNew,
  planned,
  onClose,
  onSave,
  onDelete,
}: {
  initial: DailyActivityItem;
  isNew: boolean;
  planned: boolean;
  onClose: () => void;
  onSave: (a: DailyActivityItem) => void;
  onDelete?: () => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [a, setA] = useState<DailyActivityItem>(initial);
  const [req, setReq] = useState<Record<string, string>>({});
  const set = <K extends keyof DailyActivityItem>(k: K, v: DailyActivityItem[K]) => setA((p) => ({ ...p, [k]: v }));
  const segment: Segment | null = isSegment(a.segment) ? a.segment : null;
  // Visits, agent / developer meetings and data received are about places or partners, not one client.
  const isAreaVisit = ['Area visit', 'Listing', 'Developer visit', 'Agent meeting', 'Other meeting', 'Data received'].includes(a.category);
  const isData = a.category === 'Data received';

  const save = () => {
    const chosen = requirementLine(req);
    const out: DailyActivityItem = {
      ...a,
      clientOrProject: a.clientOrProject.trim(),
      phone: a.phone.trim(),
      email: a.email.trim(),
      area: a.area.trim(),
      details: a.details.trim(),
      nextAction: a.nextAction.trim(),
      requirement: chosen ? [chosen, a.requirement.trim()].filter(Boolean).join(' · ') : a.requirement.trim(),
    };
    if (!out.clientOrProject && !out.area && !out.details) {
      return Alert.alert('Add a little detail', isAreaVisit ? 'Add the area, building or project visited.' : 'Add the client name or a short note.');
    }
    if (!isAreaVisit && !out.segment) {
      return Alert.alert('Choose the business line', 'Is this Leasing, Off-Plan, Secondary or Commercial?');
    }
    onSave(out);
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Row style={[st.sheetHead, { borderBottomColor: t.border, paddingTop: Platform.OS === 'android' ? insets.top + space.sm : space.md }]}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Txt variant="bodyStrong" tone="muted">
              Cancel
            </Txt>
          </Pressable>
          <Txt variant="bodyStrong" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>
            {isNew ? (planned ? 'Plan an activity' : 'Log an activity') : 'Edit activity'}
          </Txt>
          <Pressable onPress={save} hitSlop={10}>
            <Txt variant="bodyStrong" tone="primary">
              Save
            </Txt>
          </Pressable>
        </Row>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: insets.bottom + space.xxl }}
          keyboardShouldPersistTaps="handled">
          <ChipRow label="Type" options={ACTIVITY_TYPES} value={a.category} onChange={(v) => setA((p) => ({ ...p, category: v || p.category, source: '' }))} />
          {SOURCED_TYPES.includes(a.category) ? (
            <ChipRow label={isData ? 'Data from' : 'Call source'} options={isData ? DATA_SOURCES : CALL_SOURCES} value={a.source ?? ''} onChange={(v) => set('source', v)} />
          ) : null}
          <ChipRow
            label="Business line"
            options={SEGMENTS}
            value={a.segment}
            colorFor={(s) => SEGMENT_COLOR[s as Segment]}
            onChange={(v) => {
              setReq({});
              setA((p) => ({ ...p, segment: v, stage: '' }));
            }}
          />
          {!isData ? <ChipRow label="Client wants to" options={INTERESTS} value={a.interest ?? ''} onChange={(v) => set('interest', v)} /> : null}

          <Field
            label={isAreaVisit ? 'Contact / landlord / developer (optional)' : 'Client name'}
            value={a.clientOrProject}
            onChangeText={(v) => set('clientOrProject', v)}
            textContentType="name"
            maxLength={160}
          />
          <Row style={{ gap: space.md, alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Field label="Phone / WhatsApp" value={a.phone} onChangeText={(v) => set('phone', v)} keyboardType="phone-pad" placeholder="+971 5x xxx xxxx" maxLength={40} />
            </View>
            <View style={{ width: 92 }}>
              <Field label="Time" value={a.time} onChangeText={(v) => set('time', v)} placeholder="10:30" maxLength={5} keyboardType="numbers-and-punctuation" />
            </View>
          </Row>
          <Field label="Email (optional)" value={a.email} onChangeText={(v) => set('email', v)} keyboardType="email-address" autoCapitalize="none" maxLength={160} />
          <Field
            label={isAreaVisit ? 'Area / building / project visited' : 'Area / community / project'}
            value={a.area}
            onChangeText={(v) => set('area', v)}
            placeholder="e.g. Dubai Marina, JVC, Business Bay"
            maxLength={160}
          />

          {segment ? (
            <View style={{ gap: space.md }}>
              <Txt variant="label" tone="muted">
                {segment} requirement
              </Txt>
              {REQUIREMENT_FIELDS[segment].map((f) =>
                f.options ? (
                  <ChipRow key={f.key} label={f.label} options={f.options} value={req[f.key] || ''} onChange={(v) => setReq((p) => ({ ...p, [f.key]: v }))} />
                ) : (
                  <Field key={f.key} label={f.label} value={req[f.key] || ''} onChangeText={(v) => setReq((p) => ({ ...p, [f.key]: v }))} placeholder={f.placeholder} maxLength={120} />
                ),
              )}
              <Field
                label={isNew ? 'Other requirement notes' : 'Requirement'}
                value={a.requirement}
                onChangeText={(v) => set('requirement', v)}
                placeholder="View, floor, parking, pets…"
                maxLength={300}
              />
              <ChipRow
                label="Stage"
                options={STAGES_BY_SEGMENT[segment]}
                value={a.stage}
                onChange={(v) => set('stage', v)}
              />
            </View>
          ) : null}

          {!planned ? <ChipRow label="Outcome" options={OUTCOMES} value={a.outcome} onChange={(v) => set('outcome', v)} /> : null}

          <Field
            label={planned ? 'What to do' : 'What happened'}
            value={a.details}
            onChangeText={(v) => set('details', v)}
            placeholder={planned ? 'e.g. Show 2 options in Marina Gate, send payment plan' : 'Key points the client said…'}
            multiline
            maxLength={1000}
          />

          {!planned ? (
            <View style={{ gap: space.sm }}>
              <Txt variant="field">Next follow-up</Txt>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
                {FOLLOW_UPS.map(([label, off]) => {
                  const day = off === '' ? '' : isoDay(off);
                  return <Chip key={label} label={label} selected={a.nextFollowUp === day} onPress={() => set('nextFollowUp', day)} />;
                })}
              </ScrollView>
              {a.nextFollowUp ? (
                <Field label={`Action on ${a.nextFollowUp}`} value={a.nextAction} onChangeText={(v) => set('nextAction', v)} placeholder="e.g. Call back with landlord answer" maxLength={300} />
              ) : null}
            </View>
          ) : null}

          <Button title={isNew ? 'Save entry' : 'Save changes'} icon="checkCircle" onPress={save} />
          {onDelete ? (
            <Button
              title="Delete entry"
              kind="secondary"
              onPress={() =>
                Alert.alert('Delete this entry?', undefined, [
                  { text: 'Keep', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: onDelete },
                ])
              }
            />
          ) : null}
          {a.phone.replace(/\D/g, '').length >= 7 ? (
            <Row style={{ gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Button title="Call" kind="secondary" small onPress={() => { tap(); void Linking.openURL(`tel:${a.phone.replace(/[^\d+]/g, '')}`); }} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="WhatsApp" kind="secondary" small onPress={() => { tap(); void Linking.openURL(`https://wa.me/${a.phone.replace(/\D/g, '')}`); }} />
              </View>
            </Row>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  entry: {
    borderWidth: 1,
    borderLeftWidth: 4,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.sm, paddingVertical: space.lg, paddingHorizontal: space.md },
  sheetHead: { alignItems: 'center', gap: space.md, paddingHorizontal: space.xl, paddingBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
});
