import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyActivity, REQUIREMENT_FIELDS, SEGMENTS, STAGES_BY_SEGMENT } from './segments.ts';

const zero = {
  callsMade: 0, whatsappChats: 0, newLeadsLogged: 0, followUpsDone: 0, viewingsConducted: 0,
  clientMeetings: 0, listingsAdded: 0, offersSubmitted: 0, dealsProgressed: 0, tasksCompleted: 0,
};

test('a new-enquiry call counts as a call and a new lead, and removal undoes it', () => {
  const a = { category: 'Call', stage: 'New enquiry' };
  const m = applyActivity(zero, a, 1);
  assert.equal(m.callsMade, 1);
  assert.equal(m.newLeadsLogged, 1);
  assert.deepEqual(applyActivity(m, a, -1), zero);
});

test('counts never go below zero', () => {
  assert.equal(applyActivity(zero, { category: 'Viewing', stage: '' }, -1).viewingsConducted, 0);
});

test('no enquiry form asks for salary, income or a free-text price', () => {
  for (const s of SEGMENTS) {
    for (const f of REQUIREMENT_FIELDS[s]) assert.doesNotMatch(f.label, /salary|income|price/i);
    assert.equal(STAGES_BY_SEGMENT[s].at(-1), 'Not interested');
  }
});
