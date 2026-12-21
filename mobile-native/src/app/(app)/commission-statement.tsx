import { Stack } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';

import { EmptyState, ErrorBanner, KpiTile, SectionHeader, Skeleton, Txt } from '@/components/ui';
import { Table, type Col } from '@/components/work-sheet';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface Deal {
  id: number;
  date: string;
  client: string;
  client_nationality: string;
  developer: string;
  project: string;
  unit_ref: string;
  property_type: string;
  price_aed: number | null;
  payment_plan: string;
  client_paid_pct: number | null;
  spa_signed: boolean;
  commission_pct: number | null;
  cashback_pct: number | null;
  cashback_aed: number;
  commission_aed: number;
  advisor_pct: number;
  advisor_aed: number;
  swk_aed: number;
  commission_status: string;
}
interface Line { date: string; deal_id: number; description: string; debit: number; credit: number; balance: number }
interface Statement { name: string; deals: Deal[]; lines: Line[]; balance: number; expected: number }

const n = (v: number | null | undefined) => (v ? Math.round(v).toLocaleString('en-AE') : '');
const pct = (v: number | null | undefined) => (v == null ? '' : `${v}%`);

const DEAL_COLS: Col<Deal>[] = [
  { title: 'Date', width: 92, get: (r) => r.date },
  { title: 'Client', width: 140, get: (r) => r.client },
  { title: 'Nationality', width: 100, get: (r) => r.client_nationality },
  { title: 'Developer', width: 110, get: (r) => r.developer },
  { title: 'Project', width: 130, get: (r) => r.project },
  { title: 'Unit', width: 70, get: (r) => r.unit_ref },
  { title: 'Type', width: 90, get: (r) => r.property_type },
  { title: 'Price', width: 104, get: (r) => n(r.price_aed) },
  { title: 'Payment plan', width: 110, get: (r) => r.payment_plan },
  { title: 'Client paid', width: 84, get: (r) => pct(r.client_paid_pct) },
  { title: 'SPA', width: 52, get: (r) => (r.spa_signed ? 'Yes' : '') },
  { title: 'Deal comm.', width: 84, get: (r) => pct(r.commission_pct) },
  { title: 'Return', width: 96, get: (r) => (r.cashback_aed ? `${pct(r.cashback_pct)} · ${n(r.cashback_aed)}` : '') },
  { title: 'Commission', width: 100, get: (r) => n(r.commission_aed) },
  { title: 'Advisor', width: 110, get: (r) => `${pct(r.advisor_pct)} · ${n(r.advisor_aed)}` },
  { title: 'SWK', width: 96, get: (r) => n(r.swk_aed) },
  { title: 'Status', width: 104, get: (r) => r.commission_status },
];
const LINE_COLS: Col<Line>[] = [
  { title: 'Date', width: 92, get: (r) => r.date },
  { title: 'Description', width: 260, get: (r) => r.description },
  { title: 'Debit', width: 96, get: (r) => n(r.debit) },
  { title: 'Credit', width: 96, get: (r) => n(r.credit) },
  { title: 'Balance', width: 104, get: (r) => n(r.balance) || '0' },
];

/** Deal Closed sheet + advisor account statement (SWK Staff Submission sheet). */
export default function CommissionStatement() {
  const t = useTheme();
  const s = useApi<Statement>('/api/sales-desk/statement', { pollMs: 120_000 });
  const d = s.data;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} refreshControl={<RefreshControl refreshing={s.refreshing} onRefresh={s.refresh} />}>
      <Stack.Screen options={{ title: 'Commission statement' }} />
      {s.error && !d ? <ErrorBanner message={s.error.message} onRetry={s.reload} /> : null}
      {!d ? (
        <Skeleton height={220} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            <KpiTile label="Owed to you" value={`AED ${n(d.balance) || 0}`} icon="money" tone={t.success} />
            <KpiTile label="Expected (not yet received)" value={`AED ${n(d.expected) || 0}`} icon="clock" tone={t.warning} />
          </View>
          <SectionHeader title={`Deals closed (${d.deals.length})`} />
          {d.deals.length ? <Table cols={DEAL_COLS} rows={d.deals} rowKey={(r) => String(r.id)} /> : <EmptyState icon="pipeline" title="No closed deals with commission yet" />}
          <SectionHeader title="Account statement" />
          {d.lines.length ? <Table cols={LINE_COLS} rows={d.lines} rowKey={(r, i) => `${r.deal_id}-${i}`} /> : <Txt tone="muted">Entries appear when commission is received.</Txt>}
        </>
      )}
    </ScrollView>
  );
}
