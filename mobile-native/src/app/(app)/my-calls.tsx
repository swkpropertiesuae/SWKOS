import { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { PersonChips } from '@/components/person-chips';
import { Badge, Button, Card, Chip, DateField, EmptyState, ErrorBanner, Field, Row, Skeleton, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { parseDate } from '@/lib/dates';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface Num {
  id: number;
  phone: string;
  name: string;
  list: string;
  status: string;
  remark: string;
  followUp: string | null;
  calls: number;
  lastCalled: string | null;
  details: { label: string; value: string }[];
}
type View = 'todo' | 'followups' | 'today' | 'all';
interface Data {
  userId: number;
  canCall: boolean;
  people: { id: number; name: string }[];
  results: string[];
  counts: Record<View, number>;
  page: number;
  pages: number;
  rows: Num[];
}
const VIEWS: [View, string][] = [
  ['todo', 'To call'],
  ['followups', 'Follow-ups'],
  ['today', 'Called today'],
  ['all', 'All'],
];

/** The numbers assigned to one person: call, choose the result, save. */
export default function MyCallsScreen() {
  const t = useTheme();
  const [view, setView] = useState<View>('todo');
  const [user, setUser] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const { data, error, reload } = useApi<Data>(`/my-calls?view=${view}&page=${page}${user ? `&user=${user}` : ''}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`);
  const change = (fn: () => void) => {
    fn();
    setPage(1);
    setOpen(null);
  };
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}>
      {data && data.people.length > 1 ? <PersonChips people={data.people} value={user ?? data.userId} onChange={(id) => change(() => setUser(id))} /> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {VIEWS.map(([k, label]) => (
          <Chip key={k} label={label} count={data?.counts[k]} selected={view === k} onPress={() => change(() => setView(k))} />
        ))}
      </ScrollView>
      <Field label="Search" value={q} onChangeText={(v) => change(() => setQ(v))} placeholder="Name, phone or any detail" autoCorrect={false} />
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {!data && !error ? <Skeleton height={260} /> : null}
      {data && !data.rows.length ? (
        <EmptyState icon="dialpad" title={data.counts.all ? 'Nothing here' : 'No numbers assigned yet'} body={data.counts.all ? 'Choose another list above.' : 'The Owner, Admin or HR assigns the numbers.'} />
      ) : null}
      {data?.rows.map((r) => (
        <NumberCard key={`${r.id}-${r.calls}`} r={r} results={data.results} canCall={data.canCall} open={open === r.id} toggle={() => setOpen(open === r.id ? null : r.id)} saved={reload} />
      ))}
      {data && data.pages > 1 ? (
        <Row style={{ gap: space.md, justifyContent: 'center' }}>
          <Button small kind="secondary" title="Previous" disabled={page <= 1} onPress={() => setPage(page - 1)} />
          <Txt tone="muted">
            {data.page} of {data.pages}
          </Txt>
          <Button small kind="secondary" title="Next" disabled={page >= data.pages} onPress={() => setPage(page + 1)} />
        </Row>
      ) : null}
    </KeyboardScroll>
  );
}

function NumberCard({ r, results, canCall, open, toggle, saved }: { r: Num; results: string[]; canCall: boolean; open: boolean; toggle: () => void; saved: () => void }) {
  const [status, setStatus] = useState('');
  const [remark, setRemark] = useState(r.remark);
  const [followUp, setFollowUp] = useState(r.followUp ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (followUp && !parseDate(followUp)) {
      warn();
      return Alert.alert('Check the date', 'Write the follow-up date as DD/MM/YYYY.');
    }
    setBusy(true);
    try {
      await api(`/my-calls/${r.id}`, { body: { status, remark, followUp } });
      success();
      saved();
    } catch (e) {
      warn();
      Alert.alert('Not saved', (e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={toggle} style={{ gap: 2 }}>
        <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
          <Txt style={{ fontWeight: '700', flexShrink: 1 }}>{r.name || 'No name'}</Txt>
          <Badge label={r.status} tone={/^Interested/.test(r.status) ? 'success' : r.status === 'New' ? 'neutral' : 'info'} />
        </Row>
        <Txt>{r.phone}</Txt>
        <Txt variant="caption" tone="muted">
          {[r.list, r.calls ? `${r.calls} ${r.calls === 1 ? 'call' : 'calls'}` : '', r.lastCalled ? `last ${r.lastCalled}` : '', r.followUp ? `follow up ${r.followUp}` : ''].filter(Boolean).join(' · ')}
        </Txt>
        {r.remark && !open ? <Txt variant="caption">{r.remark}</Txt> : null}
      </Pressable>
      <Row style={{ gap: space.sm }}>
        {canCall ? <Button small icon="call" title="Call" onPress={() => { if (!open) toggle(); void Linking.openURL(`tel:${r.phone}`); }} /> : null}
        <Button small kind="secondary" icon="chat" title="WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/${r.phone.slice(1)}`)} />
        <Button small kind="secondary" title={open ? 'Close' : canCall ? 'Result' : 'Details'} onPress={toggle} />
      </Row>
      {open ? (
        <>
          {r.details.map((d, i) => (
            <Txt key={i} variant="caption" selectable>
              <Txt variant="caption" tone="muted">{d.label}: </Txt>
              {d.value}
            </Txt>
          ))}
          {canCall ? (
            <>
              <Txt variant="field">Result of the call</Txt>
              <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                {results.map((s) => (
                  <Chip key={s} label={s} selected={status === s} onPress={() => setStatus(s)} />
                ))}
              </Row>
              <Field label="Remark" value={remark} onChangeText={setRemark} multiline maxLength={2000} />
              <DateField label="Follow-up date (if any)" value={followUp} onChange={setFollowUp} />
              <Button title="Save" loading={busy} disabled={!status} onPress={() => void save()} />
            </>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
