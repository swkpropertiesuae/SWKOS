import { ScrollView, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { space, useTheme } from '@/lib/theme';

export interface SheetColumn {
  key: string;
  label: string;
  type?: 'text' | 'num' | 'money';
}

const text = (c: SheetColumn, v: unknown) =>
  v === null || v === undefined || v === '' ? '' : c.type ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(v);

/** Rows and columns: the header and every row scroll sideways together. A column is as wide as its longest text, up to 220. */
export function SheetTable({ columns, rows, totals }: { columns: SheetColumn[]; rows: Record<string, unknown>[]; totals?: Record<string, number> }) {
  const t = useTheme();
  const width = columns.map((c) => Math.min(220, Math.max(56, 22 + 7.6 * Math.max(c.label.length, ...rows.map((r) => text(c, r[c.key]).length)))));
  const line = (key: string, cell: (c: SheetColumn, i: number) => string, bold: boolean, bg?: string) => (
    <View key={key} style={[styles.row, { borderColor: t.border, backgroundColor: bg }]}>
      {columns.map((c, i) => (
        <Txt key={c.key} variant="caption" selectable style={{ width: width[i], paddingHorizontal: 8, textAlign: c.type ? 'right' : 'left', color: t.text, fontWeight: bold ? '700' : '400' }}>
          {cell(c, i)}
        </Txt>
      ))}
    </View>
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View>
        {line('head', (c) => c.label, true, t.surfaceAlt)}
        {rows.map((r, n) => line(String(n), (c) => text(c, r[c.key]), false))}
        {totals && Object.keys(totals).length ? line('total', (c, i) => (i ? (c.type ? text(c, totals[c.key]) : '') : 'Total'), true, t.surfaceAlt) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
});
