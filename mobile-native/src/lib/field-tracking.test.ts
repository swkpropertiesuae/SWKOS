// The tracker of a field day, with the phone's own modules replaced: what it asks the phone for, and when it starts and stops.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

const phone = { on: false, granted: true, asked: 0, started: [] as any[], posts: [] as any[], reply: { ok: true, running: true } as any, visits: [] as any[], store: new Map<string, string>([['swk.token', 't']]), task: null as any };
(globalThis as any).phone = phone;
const stubs: Record<string, string> = {
  'react-native': `export const Platform = { OS: 'android' };`,
  'expo-task-manager': `export const isTaskDefined = () => false; export const defineTask = (_n, fn) => { phone.task = fn; };`,
  'expo-location': `const perm = async () => ({ granted: phone.granted }), ask = async () => { phone.asked++; return perm(); };
    export const Accuracy = { High: 4 }, ActivityType = { Other: 1 };
    export const getForegroundPermissionsAsync = perm, getBackgroundPermissionsAsync = perm, requestForegroundPermissionsAsync = ask, requestBackgroundPermissionsAsync = ask;
    export const hasStartedLocationUpdatesAsync = async () => phone.on;
    export const startLocationUpdatesAsync = async (_n, o) => { phone.on = true; phone.started.push(o); };
    export const stopLocationUpdatesAsync = async () => { phone.on = false; };`,
  './api': `export const getAuthToken = () => 't', nativeClientHeaders = () => ({}), api = async () => ({ visits: phone.visits });`,
  './config': `export const getActiveApiBaseUrl = () => 'https://os.test';`,
  './secure': `export const secure = { get: async k => phone.store.get(k) ?? null, set: async (k, v) => void phone.store.set(k, v), del: async k => void phone.store.delete(k) };`,
};
registerHooks({
  resolve: (name, ctx, next) => (name in stubs ? { url: `data:text/javascript,${encodeURIComponent(stubs[name]!)}`, shortCircuit: true } : next(name, ctx)),
});
globalThis.fetch = (async (_url: string, init: any) => {
  phone.posts.push(JSON.parse(init.body));
  return new Response(JSON.stringify(phone.reply));
}) as any;
const { resumeFieldTracking, sharedVisitId, startFieldTracking } = await import('./field-tracking.ts');
const fix = { data: { locations: [{ coords: { latitude: 25.1, longitude: 55.2, accuracy: 8 } }] } };

beforeEach(() => {
  Object.assign(phone, { on: false, granted: true, asked: 0, started: [], posts: [], visits: [], reply: { ok: true, running: true } });
  phone.store.delete('swk.field.visitId');
});

test('a phone that stands still, or lies in a pocket, keeps sending', async () => {
  await startFieldTracking('7');
  assert.equal(phone.started[0].distanceInterval, 0, 'no minimum distance: the library uses 50 m when it is left out');
  assert.ok(!phone.started[0].deferredUpdatesInterval, 'a point is sent at once, not held back for the next one');
  assert.ok(phone.started[0].foregroundService, 'behind a visible notice');
});

test('a second start asks the phone again, so a tracker the phone has put to sleep wakes up', async () => {
  await startFieldTracking('7');
  await startFieldTracking('8');
  assert.equal(phone.started.length, 2);
  await phone.task(fix);
  assert.deepEqual(phone.posts.map((p) => [p.action, p.visitId, p.lat]), [['waypoint', '8', 25.1]]);
});

test('opening the app starts it again while the field day runs, without a permission question', async () => {
  phone.visits = [{ id: '3', user_id: '9', status: 'ACTIVE' }, { id: '5', user_id: '2', status: 'ON DUTY' }];
  await resumeFieldTracking('2');
  assert.deepEqual([phone.on, phone.store.get('swk.field.visitId'), phone.asked], [true, '5', 0]);
  Object.assign(phone, { on: false, granted: false });
  await resumeFieldTracking('2');
  assert.deepEqual([phone.on, phone.asked], [false, 0]);
});

test('without a running field day nothing starts', async () => {
  phone.visits = [{ id: '3', user_id: '9', status: 'ACTIVE' }, { id: '4', user_id: '2', status: 'COMPLETED' }];
  await resumeFieldTracking('2');
  assert.equal(phone.on, false);
});

test('"End visit" between two visits keeps it on', () => {
  assert.equal(sharedVisitId([{ id: '5', user_id: '2', status: 'ON DUTY' }], '2'), '5');
  assert.equal(sharedVisitId([{ id: '5', user_id: '2', status: 'COMPLETED' }], '2'), null);
});

test('it stops by itself when the server says the field day is over, and only then', async () => {
  await startFieldTracking('7');
  phone.reply = { ok: true }; // a server that does not say
  await phone.task(fix);
  assert.equal(phone.on, true);
  phone.reply = { ok: true, running: false };
  await phone.task(fix);
  assert.deepEqual([phone.on, phone.store.has('swk.field.visitId')], [false, false]);
});
