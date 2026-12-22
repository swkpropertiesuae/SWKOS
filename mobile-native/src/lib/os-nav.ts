import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Alert } from 'react-native';

import { api } from './api';
import { getActiveApiBaseUrl } from './config';

/** OS pages that have their own app screen. /e/<list> opens the app's record screens; everything else opens the OS page itself. */
const NATIVE: Record<string, string> = {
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
  '/academy': '/academy',
  '/documents': '/documents',
  '/utilities': '/utilities',
  '/utilities/translator': '/translator',
  '/utilities/uae-search': '/search',
  '/inventory-import': '/inventory-import',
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
