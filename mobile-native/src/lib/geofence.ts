import * as Location from 'expo-location';
import * as Network from 'expo-network';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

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
  onOfficeWifiIp?: boolean;
  officeWifiSsid?: string;
  /** False: the office check-in needs no photo. An older server does not say, and still wants one. */
  officePhoto?: boolean;
  checkIn: { state: 'waiting' | 'refused' | 'done'; field: boolean; time: string; late_minutes: number; place: string; answer: string } | null;
  fieldReasons: string[];
  canReview: boolean;
  canSetWifi: boolean;
  networks: { network: string; name: string; by: string; at: string }[];
  suggestions: { network: string; staff: string[]; first_at: string; distance_m: number | null }[];
  myIp: string;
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
            body: 'Connect to the office Wi-Fi and check in.',
            sound: 'default',
            categoryIdentifier: 'swk_attendance_action',
            data: { url: '/check-in' },
          }
        : {
            title: 'Leaving SWK Properties HQ?',
            body: 'Submit your Detailed Daily Activity Report to unlock check-out.',
            sound: 'default',
            categoryIdentifier: 'swk_attendance_action',
            data: { url: '/daily-report' },
          },
      trigger: Platform.OS === 'android' ? { channelId: 'attendance' } : null,
    });
  });
}

/** Opt-in arrival / leaving reminders. Needs "Always" location; office Wi-Fi check-in works indoors regardless of GPS drift. */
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

/** The place that goes with a check-in, read now. Android says when another app invented it. */
export async function placeNow(): Promise<Record<string, number | boolean>> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return {};
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { gps_lat: p.coords.latitude, gps_lng: p.coords.longitude, gps_accuracy_m: Math.round(p.coords.accuracy ?? 9999), mocked: p.mocked === true };
  } catch {
    return {};
  }
}

/** Office Wi-Fi as the server sees it, and the live GPS position. */
export function useOfficeDistance() {
  const { data, error, reload } = useApi<AttendanceToday>('/attendance/checkin', { pollMs: 10_000 });
  const branch = data?.branch ?? null;
  const [pos, setPos] = useState<Location.LocationObjectCoords | null>(null);
  const [denied, setDenied] = useState(false);
  const [onWifi, setOnWifi] = useState(false);

  const refreshNetwork = useCallback(() => {
    reload();
    if (Platform.OS === 'web') return;
    Network.getNetworkStateAsync()
      .then((n) => setOnWifi(n.type === Network.NetworkStateType.WIFI && Boolean(n.isConnected)))
      .catch(() => setOnWifi(false));
  }, [reload]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    refreshNetwork();
    const net = Network.addNetworkStateListener(() => refreshNetwork());
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') refreshNetwork();
    });
    return () => {
      net.remove();
      sub.remove();
    };
  }, [refreshNetwork]);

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
  const wifiVerified = Boolean(data?.onOfficeWifiIp);

  return {
    data,
    error,
    denied,
    distance,
    inside: distance !== null && branch ? distance <= branch.geofence_radius_m : null,
    onWifi,
    wifiVerified,
    refreshNetwork,
  };
}
