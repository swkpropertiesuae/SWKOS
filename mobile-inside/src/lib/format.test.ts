import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aed, duration, dubaiIso, initials, telHref } from './format.ts';

test('dubaiIso converts Dubai local time to UTC', () => {
  assert.equal(dubaiIso('2026-12-14', '11:00'), '2026-12-14T07:00:00.000Z');
  assert.equal(dubaiIso('2026-12-14', 'nope'), null);
});

test('money, durations and initials', () => {
  assert.equal(aed(1250000), 'AED 1.25M');
  assert.equal(aed(85000), 'AED 85K');
  assert.equal(duration(125), '2:05');
  assert.equal(initials('Sanket Katariya'), 'SK');
  assert.equal(initials('Fareed'), 'F');
  assert.equal(initials('Mohammed Islam (Rex)'), 'MI');
  assert.equal(initials('  '), '?');
  assert.equal(initials('- Ali -'), 'A');
});

test('telHref keeps digits and plus only', () => {
  assert.equal(telHref('+971 50 444 7788'), 'tel:+971504447788');
  assert.equal(telHref('•••• (Vault Masked)'), null);
});
