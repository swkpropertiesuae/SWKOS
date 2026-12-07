import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { distanceMeters } from './geo';
import { useApi } from './use-api';

export { distanceMeters };

export const GEOFENCE_TASK = 'swk-office-geofence';

export interface OfficeBranch {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  geofence_radius_m: number;
  geofence_lock_enabled: boolean;
  wifi_ssid?: string | null;
  wifi_lock_enabled?: boolean;
}

export interface AttendanceToday {
  todayDubai: string;
  branch: OfficeBranch | null;
  events: { event_kind: 'CHECK_IN' | 'CHECK_OUT' | string; dubai_time_str: string; created_at: string }[];
}

// Must be defined at module load (imported from the root layout) so the OS can wake the app for region events.
if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(GEOFENCE_TASK)) {
  TaskManager.defineTask<{ eventType: Location.GeofencingEventType }>(GEOFENCE_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const entered = data.eventType === Location.GeofencingEventType.Enter;
    await Notifications.scheduleNotificationAsync({
      content: entered
        ? {
            title: 'Arrived at SWK Properties HQ (Al Saqr Tower)',
            body: 'Connect to SWK_Properties Wi-Fi and tap to scan Reception QR or show your Staff Badge.',
            sound: 'default',
            categoryIdentifier: 'swk_attendance_action',
            data: { url: '/check-in' },
          }
        : {
            title: 'Leaving SWK Properties HQ?',
            body: 'Submit your 60-second Daily Close report before checking out.',
            sound: 'default',
            categoryIdentifier: 'swk_attendance_action',
            data: { url: '/day-close' },
          },
      trigger: Platform.OS === 'android' ? { channelId: 'attendance' } : null,
    });
  });
}

/** Opt-in arrival / leaving reminders. Needs "Always" location; the server still enforces the real geofence. */
export async function startOfficeReminders(branch: OfficeBranch): Promise<{ ok: boolean; reason?: string }> {
  const notif = await Notifications.requestPermissionsAsync();
  if (!notif.granted) return { ok: false, reason: 'Allow notifications to get arrival reminders.' };
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return { ok: false, reason: 'Allow location access first.' };
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (!bg.granted) return { ok: false, reason: 'Choose "Allow all the time" / "Always" for location so reminders work when the app is closed.' };
  await Location.startGeofencingAsync(GEOFENCE_TASK, [
    {
      identifier: branch.id,
      latitude: branch.latitude,
      longitude: branch.longitude,
      // OS region monitoring is unreliable under ~100 m.
      radius: Math.max(100, branch.geofence_radius_m),
      notifyOnEnter: true,
      notifyOnExit: true,
    },
  ]);
  return { ok: true };
}

export async function stopOfficeReminders() {
  if (await Location.hasStartedGeofencingAsync(GEOFENCE_TASK).catch(() => false)) await Location.stopGeofencingAsync(GEOFENCE_TASK);
}

export const officeRemindersOn = () => Location.hasStartedGeofencingAsync(GEOFENCE_TASK).catch(() => false);

/** Live foreground position against the office geofence while a screen is open. */
export function useOfficeDistance() {
  const { data } = useApi<AttendanceToday>('/attendance/checkin');
  const branch = data?.branch ?? null;
  const [pos, setPos] = useState<Location.LocationObjectCoords | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let alive = true;
    (async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        if (alive) setDenied(true);
        return;
      }
      const nextSub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 5 }, (p) => {
        if (alive) setPos(p.coords);
      });
      if (!alive) {
        nextSub.remove();
        return;
      }
      sub = nextSub;
    })().catch(() => {
      if (alive) setDenied(true);
    });
    return () => {
      alive = false;
      sub?.remove();
    };
  }, []);

  const distance = branch && pos ? distanceMeters(pos, branch) : null;
  return {
    data,
    branch,
    coords: pos,
    denied,
    distance,
    inside: distance !== null && branch ? distance <= branch.geofence_radius_m : null,
  };
}
