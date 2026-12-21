import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyActivity, daySheet, REQUIREMENT_FIELDS, SEGMENTS, STAGES_BY_SEGMENT } from './segments.ts';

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

test('day sheet splits calls by source, visits by kind, interest and data received like the SWK sheet', () => {
  const d = daySheet([
    { category: 'Call', source: 'Data' },
    { category: 'Call', source: 'Data', interest: 'Buy' },
    { category: 'WhatsApp', source: 'Lead', interest: 'Take on rent' },
    { category: 'Follow-up' },
    { category: 'Meeting' },
    { category: 'Agent meeting' },
    { category: 'Developer visit' },
    { category: 'Area visit' },
    { category: 'Data received', source: 'Campaign leads', details: '25 leads' },
    { category: 'Data received', source: 'Media' },
    { category: 'Deal' },
  ]);
  assert.equal(d.calls.Data, 2);
  assert.equal(d.calls.Lead, 1);
  assert.equal(d.calls['Follow-up'], 1);
  assert.equal(d.totalCalls, 4);
  assert.equal(d.visits['Developer / area visits'], 2);
  assert.equal(d.totalVisits, 4);
  assert.equal(d.summary.Buy, 1);
  assert.equal(d.summary['Take on rent'], 1);
  assert.equal(d.data['Campaign leads'], 25);
  assert.equal(d.data.Media, 1);
  assert.equal(d.closed, 1);
});
