import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Alert } from 'react-native';

import { api } from './api';
import { getActiveApiBaseUrl } from './config';
import { mapWebHrefToNativeRoute } from './notifications-engine';

/** OS pages that have their own app screen. /e/<list> opens the app's record screens; everything else opens the OS page itself. */
const NATIVE: Record<string, string> = {
  '/enquiries': '/pipeline',
  '/my-team': '/my-team',
  '/digital-card': '/digital-card',
  '/daily-work': '/day-log',
  '/staff-report': '/staff-report',
  '/attendance-sheet': '/attendance-sheet',
  '/sheets': '/sheets',
  '/expenses-claims': '/expenses',
  '/my-calls': '/my-calls',
  '/call-lists': '/call-lists',
  '/sales-desk': '/sales-desk',
  '/social-media': '/social-media',
  '/field-duty': '/field-duty',
  '/nocs': '/nocs',
  '/academy': '/academy',
  '/documents': '/documents',
  '/utilities': '/utilities',
  '/utilities/translator': '/translator',
  '/utilities/uae-search': '/search',
  '/available-inventory': '/available-inventory',
  '/inventory-lists': '/inventory-lists',
  '/permits': '/permits',
  '/mobile-apps': '/apps',
  '/my-deals': '/my-cases',
  '/crm?new=1': '/new-lead',
  '/cold-calling?tab=followups': '/follow-ups',
  '/shabibs-corner?tab=approvals': '/approvals',
};

/** Opens an OS page, signed in as the same person. The link works once, for one minute. */
export async function openOsPage(path: string): Promise<void> {
  try {
    const { url } = await api<{ url: string }>('/os-link', { body: { path } });
    await openBrowserAsync(`${getActiveApiBaseUrl()}${url}`);
  } catch (err) {
    Alert.alert('Could not open this page', (err as Error).message);
  }
}

export function openOsOption(to: string): void {
  const native = NATIVE[to];
  const list = /^\/e\/([a-z_]+)$/.exec(to)?.[1];
  if (native) router.push(native as never);
  else if (list) router.push(`/records/${list}` as never);
  else void openOsPage(to);
}

/** Opens what an alert is about: its own app screen, or the OS page when the app has none. */
export function openAlert(href: string, isOwner: boolean): void {
  const route = mapWebHrefToNativeRoute(href, { isOwner });
  if (route !== '/notifications') router.push(route as never);
  else if (href.startsWith('/') && href !== '/home') openOsOption(href);
}
