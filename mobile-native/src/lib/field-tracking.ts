import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { getAuthToken, nativeClientHeaders } from './api';
import { getActiveApiBaseUrl } from './config';
import { secure } from './secure';

/**
 * Background "live field location" for agents on field duty. After a field check-in — and for the
 * duration of any field visit — the phone shares its GPS with the office so the Owner/Admin live map
 * stays live. The staff sees a permanent foreground-service notice while it runs (transparent, not hidden).
 */
export const FIELD_LOCATION_TASK = 'swk-field-location';
const K_VISIT = 'swk.field.visitId';
const K_TOKEN = 'swk.token'; // written by the auth provider on sign-in
const K_BASE = 'swk.apiBaseUrl'; // written when the user picks a server

/** Posts one waypoint to the open field visit. Self-contained so it also works in the headless task context. */
async function postWaypoint(coords: { latitude: number; longitude: number; accuracy?: number | null }): Promise<void> {
  const [visitId, savedToken, savedBase] = await Promise.all([
    secure.get(K_VISIT).catch(() => null),
    secure.get(K_TOKEN).catch(() => null),
    secure.get(K_BASE).catch(() => null),
  ]);
  if (!visitId) return;
  const token = getAuthToken() ?? savedToken;
  if (!token) return;
  const base = savedBase || getActiveApiBaseUrl();
  await fetch(`${base}/api/v1/field-gps`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...nativeClientHeaders(),
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'waypoint',
      visitId,
      lat: coords.latitude,
      lng: coords.longitude,
      accuracyM: coords.accuracy != null ? Math.round(coords.accuracy) : undefined,
    }),
  }).catch(() => {
    /* a dropped ping is retried on the next location update; never crash the task */
  });
}

// Defined at module load (imported from the root layout) so the OS can wake the task for background updates.
if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(FIELD_LOCATION_TASK)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(FIELD_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    const last = data.locations[data.locations.length - 1];
    if (last) await postWaypoint(last.coords);
  });
}

export function isFieldTrackingOn(): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(false);
  return Location.hasStartedLocationUpdatesAsync(FIELD_LOCATION_TASK).catch(() => false);
}

/** Turns live location on for the given field visit. Idempotent: starting again only re-points it at the new visit. */
export async function startFieldTracking(visitId: string): Promise<{ ok: boolean; reason?: string }> {
  if (Platform.OS === 'web') return { ok: false, reason: 'Live location runs in the phone app.' };
  await secure.set(K_VISIT, String(visitId));
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return { ok: false, reason: 'Allow location so the office can see your field duty position.' };
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (await isFieldTrackingOn()) return { ok: true }; // already running; the stored visit id above is enough
  await Location.startLocationUpdatesAsync(FIELD_LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 120_000,
    distanceInterval: 25,
    deferredUpdatesInterval: 120_000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    activityType: Location.ActivityType.Other,
    foregroundService: {
      notificationTitle: 'SWK OS field duty',
      notificationBody: 'Sharing your live location with the office while you are on field duty.',
      notificationColor: '#134A6E',
    },
  });
  return {
    ok: true,
    reason: bg.granted ? undefined : 'For live location when the app is closed, set location to “Allow all the time”.',
  };
}

export async function stopFieldTracking(): Promise<void> {
  await secure.del(K_VISIT);
  if (Platform.OS === 'web') return;
  if (await isFieldTrackingOn()) await Location.stopLocationUpdatesAsync(FIELD_LOCATION_TASK).catch(() => {});
}
