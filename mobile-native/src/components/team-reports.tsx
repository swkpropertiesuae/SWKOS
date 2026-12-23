import { useState } from 'react';
import { Alert, View } from 'react-native';

import { Badge, Button, Card, Chip, EmptyState, ErrorBanner, Field, Row, Skeleton, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import type { TeamReport } from '@/lib/team';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const TONE = { 'With Owner': 'warning', 'Explanation asked': 'info', Explained: 'info', 'Warning issued': 'danger', Closed: 'neutral' } as const;

/** Reports about staff. The Owner and Admin decide, a leader sees the ones they sent, a staff member answers what is asked. */
export function TeamReports() {
  const { data, error, reload } = useApi<{ decides: boolean; canWarn: boolean; levels: string[]; reports: TeamReport[] }>('/team/reports', { pollMs: 60_000 });
  const [open, setOpen] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [level, setLevel] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (path: string, body: object) => {
    setBusy(true);
    try {
      await api(`/team/reports/${path}`, { body });
      setText('');
      setLevel('');
      await reload();
    } catch (e) {
      Alert.alert('Not saved', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (error) return <ErrorBanner message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton height={160} />;
  if (!data.reports.length) return <EmptyState icon="shield" title="No reports" body="A leader opens a person under People and taps Report to the Owner." />;
  return (
    <View style={{ gap: space.md }}>
      {data.reports.map((r) => {
        const decide = (action: 'explain' | 'warn' | 'close') => void run(`${r.id}/decision`, { action, note: text.trim(), level: level || undefined });
        return (
          <Card key={r.id} onPress={open === r.id ? undefined : () => { setOpen(r.id); setText(''); }} style={{ gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="bodyStrong" style={{ flex: 1 }}>
                {r.staff}
              </Txt>
              <Badge label={r.status} tone={TONE[r.status as keyof typeof TONE] ?? 'neutral'} />
            </Row>
            <Txt variant="caption" tone="muted">
              {[r.category, r.by && `Reported by ${r.by}`, timeAgo(r.createdAt)].filter(Boolean).join(' · ')}
            </Txt>
            {open === r.id ? (
              <>
                {r.details ? <Txt>{r.details}</Txt> : null}
                {r.events.map((e) => (
                  <Txt key={e.id} variant="caption" tone="muted">
                    {[`${e.day} ${e.time}`.trim(), e.title, e.detail].filter(Boolean).join(' · ')}
                  </Txt>
                ))}
                {r.ownerNote ? <Txt>Owner: {r.ownerNote}</Txt> : null}
                {r.reply ? (
                  <Txt>
                    {r.staff}: {r.reply}
                  </Txt>
                ) : null}
                {data.decides && !['Closed', 'Warning issued'].includes(r.status) ? (
                  <View style={{ gap: space.sm }}>
                    <Field label="Your note" multiline value={text} onChangeText={setText} maxLength={4000} placeholder="Write the question, or the warning in full" />
                    {data.canWarn ? (
                      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                        {data.levels.map((l) => (
                          <Chip key={l} label={l} selected={level === l} onPress={() => setLevel(level === l ? '' : l)} />
                        ))}
                      </Row>
                    ) : null}
                    <Button title="Ask for an explanation" disabled={busy || text.trim().length < 3} onPress={() => decide('explain')} />
                    {data.canWarn ? (
                      <Button
                        title="Issue a warning"
                        kind="danger"
                        disabled={busy || text.trim().length < 3}
                        onPress={() =>
                          Alert.alert(`Issue a warning to ${r.staff}?`, 'They are told at once.', [
                            { text: 'Cancel', style: 'cancel' },
                            { text: 'Issue warning', style: 'destructive', onPress: () => decide('warn') },
                          ])
                        }
                      />
                    ) : null}
                    <Button title="Close, no action" kind="secondary" disabled={busy} onPress={() => decide('close')} />
                  </View>
                ) : null}
                {r.canReply ? (
                  <View style={{ gap: space.sm }}>
                    <Field label="Your explanation" multiline value={text} onChangeText={setText} maxLength={4000} />
                    <Button title="Send to the Owner" disabled={busy || text.trim().length < 3} onPress={() => void run(`${r.id}/reply`, { reply: text.trim() })} />
                  </View>
                ) : null}
              </>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}
