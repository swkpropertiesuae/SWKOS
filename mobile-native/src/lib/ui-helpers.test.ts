import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dueLabel, eventTime, timeAgo } from './format.ts';
import { buildQrSvgDataUri } from './qr-svg.ts';

test('buildQrSvgDataUri generates compact single-path SVG data URI without DOM', () => {
  assert.equal(buildQrSvgDataUri(''), null);
  assert.equal(buildQrSvgDataUri('   '), null);

  const res = buildQrSvgDataUri('https://swkproperties.ae', { errorCorrectionLevel: 'M' });
  assert.ok(res);
  assert.ok(res.size >= 21);
  assert.ok(res.uri.startsWith('data:image/svg+xml;utf8,'));
  const decoded = decodeURIComponent(res.uri.replace('data:image/svg+xml;utf8,', ''));
  assert.ok(decoded.startsWith('<svg '));
  assert.ok(decoded.includes('<path fill="#061428" d="M'));
});

test('dueLabel, timeAgo, and eventTime safely handle empty and malformed dates', () => {
  assert.deepEqual(dueLabel(''), { text: 'No due date', overdue: false, today: false });
  assert.deepEqual(dueLabel(null), { text: 'No due date', overdue: false, today: false });
  assert.deepEqual(dueLabel('not-a-date'), { text: 'No due date', overdue: false, today: false });
  assert.deepEqual(dueLabel('2099-12-31T10:00:00Z'), { text: '31/12/2099', overdue: false, today: false });
  assert.equal(timeAgo(''), '');
  assert.equal(timeAgo('bad-date'), '');
  assert.equal(eventTime('invalid'), '');
});
