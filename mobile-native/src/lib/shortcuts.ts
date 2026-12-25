import { router } from 'expo-router';
import { useMemo } from 'react';

import type { Shortcut } from '@/components/home-parts';
import { isSupervisor, useAuth } from './auth';
import type { DashboardOverview } from './types';
import { useApi } from './use-api';

const go = (path: string) => () => router.push(path as never);

/** The daily shortcuts of this person, most used first. The home screen shows the first eight. */
export function useShortcuts(): Shortcut[] {
  const { user } = useAuth();
  const { data } = useApi<DashboardOverview>('/dashboard/overview');
  const myDay = data?.teamTaskSummary.find((m) => m.userId === user?.id);
  const checkedIn = !!myDay?.checkedInToday;
  const checkedOut = !!myDay?.checkedOutToday;
  const waiting = data?.kpis.pendingApprovalsCount ?? 0;
  const owner = !!user?.isOwner;
  const supervisor = isSupervisor(user);
  return useMemo(() => {
    const approvals: Shortcut = { key: 'approvals', to: '/shabibs-corner?tab=approvals', label: 'Approvals', icon: 'approvals', badge: waiting, onPress: () => router.navigate('/approvals') };
    const enquiries: Shortcut = { key: 'enquiries', to: '/enquiries', label: 'New enquiries', icon: 'inbox', onPress: () => router.navigate('/pipeline') };
    const team: Shortcut = { key: 'team', to: '/my-team', label: 'My team', icon: 'team', onPress: go('/my-team') };
    const cards: Shortcut = { key: 'card', to: '/digital-card', label: 'My card', icon: 'card', onPress: go('/digital-card') };
    const nocs: Shortcut = { key: 'nocs', to: '/nocs', label: 'Building NOCs', icon: 'building', onPress: go('/nocs') };
    const stock: Shortcut = { key: 'stock', to: '/available-inventory', label: 'Available units', icon: 'home', onPress: go('/available-inventory') };
    const addList: Shortcut = { key: 'addlist', to: '/inventory-lists', label: 'Add inventory', icon: 'paperclip', onPress: go('/inventory-lists') };
    const permits: Shortcut = { key: 'permits', to: '/permits', label: 'Permits', icon: 'shield', onPress: go('/permits') };
    const common: Shortcut[] = [
      { key: 'expenses', to: '/expenses-claims', label: 'Expenses', icon: 'money', onPress: go('/expenses') },
      { key: 'sheets', to: '/sheets', label: 'Sheets', icon: 'doc', onPress: go('/sheets') },
      { key: 'desk', to: '/sales-desk', label: 'Deals', icon: 'pipeline', onPress: go('/sales-desk') },
      { key: 'calc', label: 'Calculator', icon: 'calculator', onPress: go('/calculator') },
      cards,
      { key: 'academy', to: '/academy', label: 'Training', icon: 'book', onPress: go('/academy') },
      { key: 'utilities', to: '/utilities', label: 'Tools', icon: 'bolt', onPress: go('/utilities') },
      { key: 'search', label: 'Search', icon: 'search', onPress: go('/search') },
    ];
    if (owner)
      return [
        approvals,
        enquiries,
        team,
        { key: 'report', to: '/staff-report', label: 'Staff report', icon: 'trend', onPress: go('/staff-report') },
        { key: 'calllists', to: '/call-lists', label: 'Calling lists', icon: 'dialpad', onPress: go('/call-lists') },
        addList,
        stock,
        permits,
        ...common.slice(0, 3),
        nocs,
        { key: 'teamday', to: '/daily-work', label: 'Team today', icon: 'clock', onPress: go('/team-day') },
        ...common.slice(3),
      ];
    return [
      checkedOut
        ? { key: 'att', label: 'Day closed', icon: 'checkCircle', onPress: go('/day-close') }
        : checkedIn
          ? { key: 'att', label: 'Close my day', icon: 'clock', onPress: go('/day-close') }
          : { key: 'att', label: 'Check in', icon: 'qr', onPress: go('/check-in') },
      ...(supervisor ? [addList] : []),
      nocs,
      stock,
      { key: 'work', to: '/daily-work', label: 'Daily work', icon: 'note', onPress: go('/day-log') },
      { key: 'plan', to: '/daily-work', label: 'Plan for tomorrow', icon: 'calendar', onPress: go('/day-plan') },
      { key: 'mycalls', to: '/my-calls', label: 'Numbers to call', icon: 'dialpad', onPress: go('/my-calls') },
      { key: 'followups', to: '/cold-calling?tab=followups', label: 'Follow-ups', icon: 'call', onPress: go('/follow-ups') },
      ...(supervisor ? [enquiries, team, approvals] : [cards, common[2], enquiries]),
      permits,
      { key: 'inside', label: 'SWK Inside', icon: 'chat', onPress: () => router.navigate('/inbox') },
      ...common.filter((c) => supervisor || !['card', 'desk'].includes(c.key)),
      { key: 'field', to: '/field-duty', label: 'Site visits', icon: 'pin', onPress: go('/field-duty') },
      ...(supervisor ? [] : [team]),
    ] as Shortcut[];
  }, [checkedIn, checkedOut, owner, supervisor, waiting]);
}
