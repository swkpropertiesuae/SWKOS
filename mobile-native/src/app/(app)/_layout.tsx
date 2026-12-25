import { Stack } from 'expo-router';
import { useEffect } from 'react';

import { GuideButton } from '@/components/guide-sheet';
import { saveNocs } from '@/lib/noc-store';
import { fontFor, useTheme } from '@/lib/theme';

// Screens opened from a notification or deep link sit on top of the tabs, so Back returns to the app instead of closing it.
export const unstable_settings = { anchor: '(tabs)' };

export default function AppLayout() {
  const t = useTheme();
  // The building NOCs are saved on the phone soon after the app opens, before anyone is at a building without signal.
  useEffect(() => {
    const timer = setTimeout(() => void saveNocs(), 8000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Stack
      screenOptions={{
        headerTintColor: t.text,
        headerStyle: { backgroundColor: t.hero },
        headerRight: () => <GuideButton header />,
        headerTitleStyle: { color: t.text, fontFamily: fontFor(700), fontSize: 18 },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: t.bg },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="staff/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="thread/[channel]" options={{ title: '' }} />
      <Stack.Screen name="approval/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="new-task" options={{ title: 'Assign a task' }} />
      <Stack.Screen name="follow-ups" options={{ title: 'Follow-ups' }} />
      <Stack.Screen name="day-log" options={{ title: 'Daily work' }} />
      <Stack.Screen name="day-plan" options={{ title: 'Plan for tomorrow' }} />
      <Stack.Screen name="team-day" options={{ title: 'Team today' }} />
      <Stack.Screen name="my-team" options={{ title: 'My team' }} />
      <Stack.Screen name="team-person/[id]" options={{ title: '' }} />
      <Stack.Screen name="team-build" options={{ title: 'Create a team' }} />
      <Stack.Screen name="enquiry/[id]" options={{ title: 'Enquiry' }} />
      <Stack.Screen name="options" options={{ title: 'All options' }} />
      <Stack.Screen name="my-cases" options={{ title: 'My clients and deals' }} />
      <Stack.Screen name="new-lead" options={{ title: 'New lead' }} />
      <Stack.Screen name="documents" options={{ title: 'My documents' }} />
      <Stack.Screen name="quick-inventory" options={{ title: 'Add a property' }} />
      <Stack.Screen name="daily-report" options={{ title: 'Daily work and plan' }} />
      <Stack.Screen name="day-close" options={{ title: 'Close my day' }} />
      <Stack.Screen name="bio-setup" options={{ title: 'Fingerprint sign-in' }} />
      <Stack.Screen name="check-in" options={{ presentation: 'fullScreenModal', headerShown: false }} />
      <Stack.Screen name="call/[id]" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="call-people" options={{ presentation: 'modal', title: 'New call' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="digital-card" options={{ title: 'Business cards' }} />
      <Stack.Screen name="calculator" options={{ title: 'Cost calculator' }} />
      <Stack.Screen name="profile" options={{ title: 'Profile' }} />
      <Stack.Screen name="all-tasks" options={{ title: 'Team tasks' }} />
      <Stack.Screen name="staff-report/index" options={{ title: 'Staff report' }} />
      <Stack.Screen name="staff-report/[id]" options={{ title: '' }} />
      <Stack.Screen name="sheets/index" options={{ title: 'Sheets' }} />
      <Stack.Screen name="sheets/[key]" options={{ title: '' }} />
      <Stack.Screen name="expenses" options={{ title: 'Expenses' }} />
      <Stack.Screen name="my-calls" options={{ title: 'Numbers to call' }} />
      <Stack.Screen name="call-lists" options={{ title: 'Calling lists' }} />
      <Stack.Screen name="attendance-sheet" options={{ title: 'Monthly attendance' }} />
      <Stack.Screen name="records/[entity]/index" options={{ title: '' }} />
      <Stack.Screen name="records/[entity]/[id]" options={{ title: '' }} />
      <Stack.Screen name="utilities" options={{ title: 'Tools' }} />
      <Stack.Screen name="apps" options={{ title: 'Apps to install' }} />
      <Stack.Screen name="social-media" options={{ title: 'Social media' }} />
      <Stack.Screen name="sales-desk" options={{ title: 'Deals' }} />
      <Stack.Screen name="desk/[id]" options={{ title: '' }} />
      <Stack.Screen name="academy/index" options={{ title: 'Training' }} />
      <Stack.Screen name="academy/course/[id]" options={{ title: '' }} />
      <Stack.Screen name="academy/lesson/[id]" options={{ title: '' }} />
      <Stack.Screen name="tool/[id]" options={{ title: '' }} />
      <Stack.Screen name="qr" options={{ title: 'Make a QR code' }} />
      <Stack.Screen name="search" options={{ title: 'Search' }} />
      <Stack.Screen name="translator" options={{ title: 'Property glossary' }} />
      <Stack.Screen name="letters" options={{ title: 'Letters' }} />
      <Stack.Screen name="scan" options={{ title: 'Scan a document' }} />
      <Stack.Screen name="field-duty" options={{ title: 'Site visits' }} />
      <Stack.Screen name="available-inventory" options={{ title: 'Available inventory' }} />
      <Stack.Screen name="inventory-lists" options={{ title: 'Inventory lists' }} />
      <Stack.Screen name="permits" options={{ title: 'Trakheesi permits' }} />
      <Stack.Screen name="nocs" options={{ title: 'Building NOCs' }} />
      <Stack.Screen name="noc/[id]" options={{ title: 'NOC' }} />
      <Stack.Screen name="field-report" options={{ title: 'Site visit report' }} />
      <Stack.Screen name="reports" options={{ title: 'Excel reports' }} />
      <Stack.Screen name="office/board" options={{ title: 'Company board' }} />
      <Stack.Screen name="office/notes" options={{ title: 'Notes and reminders' }} />
      <Stack.Screen name="office/new-note" options={{ title: 'New note' }} />
      <Stack.Screen name="office/invoices" options={{ title: 'Invoices' }} />
      <Stack.Screen name="office/invoice" options={{ title: 'Invoice' }} />
      <Stack.Screen name="office/commissions" options={{ title: 'Commissions' }} />
      <Stack.Screen name="office/commission" options={{ title: 'Commission' }} />
      <Stack.Screen name="office/warnings" options={{ title: 'Warnings' }} />
      <Stack.Screen name="office/warning" options={{ title: 'Warning' }} />
    </Stack>
  );
}
