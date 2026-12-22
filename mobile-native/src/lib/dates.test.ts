import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseDate, showDates } from './dates.ts';

test('dates are shown as DD/MM/YYYY', () => {
  assert.equal(showDates('Due 2026-12-22 · John'), 'Due 22/12/2026 · John');
  assert.equal(showDates('2026-12-01 – 2026-12-31'), '01/12/2026 – 31/12/2026');
  assert.equal(showDates('2026-12-22T14:05'), '22/12/2026 14:05');
  assert.equal(showDates('2026-12-31T21:05:09.123Z'), '01/01/2027 01:05'); // Dubai time
  for (const same of ['report-2026-12-22.xlsx', '2026-12-22.csv', 'AB2026-12-22', '2026-13-40', '/x/2026-12-22', '050-123-4567']) assert.equal(showDates(same), same);
});

test('typed dates are read day first', () => {
  for (const s of ['31/12/2026', '31-12-26', '31122026', '2026-12-31', '31.12.2026']) assert.equal(parseDate(s), '2026-12-31');
  assert.equal(parseDate('1/2/2027'), '2027-02-01');
  for (const s of ['', '31/02/2026', '12/31/2026', 'soon', '31/12']) assert.equal(parseDate(s), '');
});

test('no screen goes back to the old keyboard handling, month names in dates or typed ISO dates', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !/dates(\.test)?\.ts$/.test(f));
  for (const f of files) {
    const s = readFileSync(join('src', f), 'utf8');
    const rn = /import \{([^}]*)\} from 'react-native';/.exec(s)?.[1] ?? '';
    assert.ok(!/KeyboardAvoidingView/.test(rn), `${f}: use KeyboardScroll or KeyboardFrame`);
    assert.ok(!/(label|placeholder)=["'][^"']*YYYY-MM-DD/.test(s), `${f}: use DateField`);
    assert.ok(!/toLocaleDateString\(|day: '(numeric|2-digit)', month: '(short|long)'/.test(s), `${f}: use showDates()`);
  }
});
