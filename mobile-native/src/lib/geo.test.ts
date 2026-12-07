import assert from 'node:assert/strict';
import { test } from 'node:test';

import { distanceMeters } from './geo.ts';

const office = { latitude: 25.2397, longitude: 55.3119 };

test('zero at the office and symmetric', () => {
  assert.equal(distanceMeters(office, office), 0);
  const p = { latitude: 25.2405, longitude: 55.3125 };
  assert.equal(distanceMeters(office, p), distanceMeters(p, office));
});

test('0.001° of latitude ≈ 111 m (inside a 150 m fence), 0.002° ≈ 222 m (outside)', () => {
  assert.equal(distanceMeters(office, { latitude: 25.2407, longitude: 55.3119 }), 111);
  assert.equal(distanceMeters(office, { latitude: 25.2417, longitude: 55.3119 }), 222);
});
