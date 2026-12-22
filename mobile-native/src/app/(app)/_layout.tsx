import { Stack } from 'expo-router';

import { fontFor, useTheme } from '@/lib/theme';

// Screens opened from a notification or deep link sit on top of the tabs, so Back returns to the app instead of closing it.
export const unstable_settings = { anchor: '(tabs)' };

export default function AppLayout() {
  const t = useTheme();
  return (
    <Stack
      screenOptions={{
        headerTintColor: t.primary,
        headerStyle: { backgroundColor: t.bg },
        headerTitleStyle: { color: t.text, fontFamily: fontFor(800), fontSize: 18 },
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
      <Stack.Screen name="day-plan" options={{ title: 'Next-day plan' }} />
      <Stack.Screen name="team-day" options={{ title: 'Team day' }} />
      <Stack.Screen name="my-team" options={{ title: 'My team' }} />
      <Stack.Screen name="my-cases" options={{ title: 'My cases' }} />
      <Stack.Screen name="new-lead" options={{ title: 'New enquiry' }} />
      <Stack.Screen name="documents" options={{ title: 'My Documents' }} />
      <Stack.Screen name="quick-inventory" options={{ title: 'Add Inventory' }} />
      <Stack.Screen name="daily-report" options={{ title: 'Daily Work & Next-Day Plan' }} />
      <Stack.Screen name="day-close" options={{ title: 'Daily Activity Report' }} />
      <Stack.Screen name="bio-setup" options={{ title: 'Fingerprint sign-in' }} />
      <Stack.Screen name="check-in" options={{ presentation: 'fullScreenModal', headerShown: false }} />
      <Stack.Screen name="call/[id]" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false, animation: 'fade' }} />
      <Stack.Screen name="call-people" options={{ presentation: 'modal', title: 'New call' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="digital-card" options={{ title: 'Digital NFC Card' }} />
      <Stack.Screen name="calculator" options={{ title: 'Quick quote' }} />
      <Stack.Screen name="profile" options={{ title: 'Profile' }} />
      <Stack.Screen name="all-tasks" options={{ title: 'Team tasks' }} />
      <Stack.Screen name="staff-report/index" options={{ title: 'Staff report' }} />
      <Stack.Screen name="staff-report/[id]" options={{ title: '' }} />
      <Stack.Screen name="sheets/index" options={{ title: 'Sheets' }} />
      <Stack.Screen name="sheets/[key]" options={{ title: '' }} />
      <Stack.Screen name="expenses" options={{ title: 'Expenses & claims' }} />
      <Stack.Screen name="my-calls" options={{ title: 'My numbers to call' }} />
      <Stack.Screen name="call-lists" options={{ title: 'Calling lists' }} />
      <Stack.Screen name="attendance-sheet" options={{ title: 'Monthly attendance' }} />
      <Stack.Screen name="records/[entity]/index" options={{ title: '' }} />
      <Stack.Screen name="records/[entity]/[id]" options={{ title: '' }} />
      <Stack.Screen name="utilities" options={{ title: 'Utilities' }} />
      <Stack.Screen name="apps" options={{ title: 'Latest App Downloads' }} />
      <Stack.Screen name="social-media" options={{ title: 'Social Media' }} />
      <Stack.Screen name="sales-desk" options={{ title: 'Sales Desk' }} />
      <Stack.Screen name="desk/[id]" options={{ title: '' }} />
      <Stack.Screen name="academy/index" options={{ title: 'Academy' }} />
      <Stack.Screen name="academy/course/[id]" options={{ title: '' }} />
      <Stack.Screen name="academy/lesson/[id]" options={{ title: '' }} />
      <Stack.Screen name="tool/[id]" options={{ title: '' }} />
      <Stack.Screen name="qr" options={{ title: 'QR generator' }} />
      <Stack.Screen name="search" options={{ title: 'Search' }} />
      <Stack.Screen name="translator" options={{ title: 'Property glossary' }} />
      <Stack.Screen name="letters" options={{ title: 'Letter studio' }} />
      <Stack.Screen name="scan" options={{ title: 'Scan & extract' }} />
      <Stack.Screen name="field-duty" options={{ title: 'Field duty' }} />
      <Stack.Screen name="field-report" options={{ title: 'Field report' }} />
      <Stack.Screen name="reports" options={{ title: 'Excel reports' }} />
      <Stack.Screen name="office/board" options={{ title: 'Home board' }} />
      <Stack.Screen name="office/notes" options={{ title: 'Notes & alarms' }} />
      <Stack.Screen name="office/new-note" options={{ title: 'New note' }} />
      <Stack.Screen name="office/invoices" options={{ title: 'Invoices' }} />
      <Stack.Screen name="office/invoice" options={{ title: 'Invoice' }} />
      <Stack.Screen name="office/commissions" options={{ title: 'Agent commissions' }} />
      <Stack.Screen name="office/commission" options={{ title: 'Commission' }} />
      <Stack.Screen name="office/warnings" options={{ title: 'Warnings' }} />
      <Stack.Screen name="office/warning" options={{ title: 'Warning' }} />
    </Stack>
  );
}
