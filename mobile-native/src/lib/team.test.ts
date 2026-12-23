import assert from 'node:assert/strict';
import test from 'node:test';

import { waitLabel } from './enquiries.ts';
import { periodRange, teamGroups, type TeamPerson } from './team.ts';

const p = (id: number, leaderId: number | null, leaderName = '') => ({ id, name: `P${id}`, leaderId, leaderName }) as TeamPerson;

test('people stand under their leader, also when the leader is not in the list', () => {
  const g = teamGroups([p(1, null), p(2, 1), p(3, 1), p(4, 9, 'Boss'), p(5, null)]);
  assert.deepEqual(g.map((x) => [x.title, x.members.map((m) => m.id)]), [['P1’s team', [2, 3]], ['Boss’s team', [4]], ['Not in a team', [5]]]);
});

test('periods are counted from the Dubai date, across a month end', () => {
  assert.deepEqual(periodRange('yesterday', '2027-01-01'), ['2026-12-31', '2026-12-31']);
  assert.deepEqual(periodRange('week', '2026-12-23'), ['2026-12-17', '2026-12-23']);
  assert.deepEqual(periodRange('month', '2026-12-23'), ['2026-12-01', '2026-12-23']);
});

test('an enquiry turns red after one hour', () => {
  const now = Date.parse('2026-12-23T10:00:00Z');
  assert.deepEqual(waitLabel({ waitingSince: '2026-12-23T09:01:00Z', status: 'New' }, now), { text: 'Waiting 59 min', tone: 'info' });
  assert.deepEqual(waitLabel({ waitingSince: '2026-12-23T09:00:00Z', status: 'New' }, now), { text: 'Waiting 1 h', tone: 'danger' });
  assert.deepEqual(waitLabel({ waitingSince: null, status: 'Closed' }, now), { text: 'Closed', tone: 'neutral' });
});
