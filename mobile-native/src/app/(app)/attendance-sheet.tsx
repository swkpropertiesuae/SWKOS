import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, ErrorBanner, Row, Skeleton, tap, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { downloadAndShare } from '@/lib/files';
import { aed } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface Day {
  date: string;
  code: string;
  in: string;
  out: string;
  lateMinutes: number;
  hours: number;
}
interface Person {
  employeeId: number;
  name: string;
  designation: string;
  days: Day[];
  present: number;
  late: number;
  half: number;
  absent: number;
  paidLeave: number;
  unpaidLeave: number;
  hours: number;
  noRecord: boolean;
  gross: number;
  deductionDays: number;
  deduction: number;
  net: number;
}
interface Sheet {
  month: string;
  today: string;
  scope: 'team' | 'self';
  canEdit: boolean;
  policy: { latesPerDay: number; holidays: string[] };
  rows: Person[];
}

const LABEL: Record<string, string> = { P: 'Present', L: 'Late', H: 'Half day', A: 'Absent', U: 'Unpaid leave', V: 'Paid leave', F: 'Field visit', R: 'Remote', PH: 'Public holiday', O: 'Weekly off' };
const MARKS = ['Present', 'Half day', 'Remote', 'Field Site Visit', 'On leave', 'Absent'] as const;
const COLS: { label: string; width: number; get: (r: Person) => string }[] = [
  { label: 'Present', width: 62, get: (r) => String(r.present) },
  { label: 'Late', width: 46, get: (r) => String(r.late) },
  { label: 'Half', width: 46, get: (r) => String(r.half) },
  { label: 'Absent', width: 58, get: (r) => String(r.absent) },
  { label: 'Paid leave', width: 78, get: (r) => String(r.paidLeave) },
  { label: 'Unpaid', width: 60, get: (r) => String(r.unpaidLeave) },
  { label: 'Hours', width: 58, get: (r) => String(Math.round(r.hours)) },
  { label: 'Salary', width: 96, get: (r) => aed(r.gross) },
  { label: 'Days cut', width: 68, get: (r) => String(r.deductionDays) },
  { label: 'Deduction', width: 96, get: (r) => aed(r.deduction) },
  { label: 'To pay', width: 96, get: (r) => aed(r.net) },
];
const NAME_W = 118;
const DAY_W = 30;
const ROW_H = 46;
const shift = (m: string, by: number) => {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
};
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The month as a sheet: names stay in place while the days, totals and deduction scroll sideways. */
export default function AttendanceSheetScreen() {
  const t = useTheme();
  const [month, setMonth] = useState('');
  const { data, error, reload } = useApi<Sheet>(`/attendance/month${month ? `?month=${month}` : ''}`);
  const [sel, setSel] = useState<{ row: Person; day: Day } | null>(null);
  const [sharing, setSharing] = useState(false);
  const current = month || data?.month;
  const holiday = sel ? data?.policy.holidays.includes(sel.day.date) : false;
  const color = (c: string) => (['A', 'U'].includes(c) ? t.danger : ['L', 'H'].includes(c) ? t.warning : ['P', 'F', 'R'].includes(c) ? t.success : t.textMuted);

  const go = (by: number) => {
    if (!current) return;
    setSel(null);
    setMonth(shift(current, by));
  };
  const mark = async (body: Record<string, unknown>) => {
    try {
      await api('/attendance/month/mark', { body });
      setSel(null);
      void reload();
    } catch (err) {
      warn();
      Alert.alert('Could not save', (err as Error).message);
    }
  };
  const share = async () => {
    setSharing(true);
    try {
      await downloadAndShare(`/api/v1/attendance/month?month=${current}&format=csv`, `attendance-${current}.csv`, 'text/csv');
    } catch (err) {
      Alert.alert('Could not share the sheet', (err as Error).message);
    } finally {
      setSharing(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: 60, gap: space.md }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: space.sm }}>
        <Button small kind="secondary" icon="back" title="Earlier" onPress={() => go(-1)} />
        <Txt variant="bodyStrong">{current ? monthLabel(current) : ''}</Txt>
        <Button small kind="secondary" title="Later" disabled={!data || !current || current >= data.today.slice(0, 7)} onPress={() => go(1)} />
      </Row>
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {!data && !error ? <Skeleton height={260} /> : null}

      {sel ? (
        <Card style={{ gap: space.sm }}>
          <Txt variant="bodyStrong">
            {sel.row.name} · {sel.day.date}
          </Txt>
          <Txt variant="caption" tone="muted">
            {[LABEL[sel.day.code] ?? 'No record', sel.day.in && `in ${sel.day.in}`, sel.day.out && `out ${sel.day.out}`, sel.day.lateMinutes && `${sel.day.lateMinutes} min late`, sel.day.hours && `${sel.day.hours} hours`].filter(Boolean).join(' · ')}
          </Txt>
          {data?.canEdit ? (
            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
              {MARKS.map((s) => (
                <Button key={s} small kind="secondary" title={s === 'Field Site Visit' ? 'Field visit' : s} onPress={() => void mark({ date: sel.day.date, employeeId: sel.row.employeeId, status: s })} />
              ))}
              <Button small kind="secondary" title={holiday ? 'Not a holiday' : 'Holiday for everyone'} onPress={() => void mark({ date: sel.day.date, status: holiday ? 'Working day' : 'Public holiday' })} />
            </Row>
          ) : null}
          <Button small kind="secondary" icon="close" title="Close" onPress={() => setSel(null)} />
        </Card>
      ) : null}

      {data && !data.rows.length ? <EmptyState icon="calendar" title="No attendance to show" body={data.scope === 'self' ? 'Ask HR to link your account to your employee record.' : undefined} /> : null}
      {data?.rows.length ? (
        <Card padded={false}>
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ width: NAME_W, borderRightWidth: 1, borderColor: t.border }}>
              <Cell h={36} w={NAME_W} text="Staff" muted />
              {data.rows.map((r) => (
                <View key={r.employeeId} style={[st.name, { borderColor: t.border }]}>
                  <Txt variant="field" numberOfLines={1} style={{ fontSize: 12.5 }}>
                    {r.name}
                  </Txt>
                  <Txt variant="caption" tone="faint" numberOfLines={1} style={{ fontSize: 10.5 }}>
                    {r.noRecord ? 'No check-in' : r.designation}
                  </Txt>
                </View>
              ))}
            </View>
            <ScrollView horizontal style={{ flex: 1 }}>
              <View>
                <Row>
                  {data.rows[0]!.days.map((d) => (
                    <Cell key={d.date} h={36} w={DAY_W} text={String(Number(d.date.slice(8)))} muted />
                  ))}
                  {COLS.map((c) => (
                    <Cell key={c.label} h={36} w={c.width} text={c.label} muted />
                  ))}
                </Row>
                {data.rows.map((r) => (
                  <Row key={r.employeeId} style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.border }}>
                    {r.days.map((d) => (
                      <Pressable
                        key={d.date}
                        disabled={d.date > data.today}
                        accessibilityRole="button"
                        accessibilityLabel={`${r.name}, ${d.date}: ${LABEL[d.code] ?? 'no record'}`}
                        onPress={() => {
                          tap();
                          setSel({ row: r, day: d });
                        }}
                        style={{ backgroundColor: sel?.row.employeeId === r.employeeId && sel.day.date === d.date ? t.surfaceAlt : undefined }}>
                        <Cell h={ROW_H} w={DAY_W} text={d.code || '·'} color={color(d.code)} />
                      </Pressable>
                    ))}
                    {COLS.map((c) => (
                      <Cell key={c.label} h={ROW_H} w={c.width} text={c.get(r)} color={c.label === 'Deduction' && r.deduction ? t.danger : t.text} />
                    ))}
                  </Row>
                ))}
              </View>
            </ScrollView>
          </Row>
        </Card>
      ) : null}
      {data ? (
        <>
          <Button kind="secondary" icon="download" title="Share as Excel (CSV)" loading={sharing} onPress={() => void share()} />
          <Txt variant="caption" tone="muted">
            {Object.entries(LABEL)
              .map(([k, v]) => `${k} ${v}`)
              .join(' · ')}
          </Txt>
          <Txt variant="caption" tone="muted">
            Absent and unpaid leave days cost one day’s pay, a half day costs half. One day’s pay is the salary divided by the working days, Monday to Saturday.
            {data.policy.latesPerDay ? ` Every ${data.policy.latesPerDay} late arrivals cost one more day.` : ' Late arrivals cost nothing.'}
          </Txt>
        </>
      ) : null}
    </ScrollView>
  );
}

function Cell({ text, w, h, color, muted }: { text: string; w: number; h: number; color?: string; muted?: boolean }) {
  return (
    <View style={{ width: w, height: h, alignItems: 'center', justifyContent: 'center' }}>
      <Txt variant="caption" tone={muted ? 'muted' : undefined} numberOfLines={1} style={{ fontSize: 11.5, fontWeight: '700', ...(color ? { color } : {}) }}>
        {text}
      </Txt>
    </View>
  );
}

const st = StyleSheet.create({
  name: { height: ROW_H, justifyContent: 'center', paddingHorizontal: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
});
