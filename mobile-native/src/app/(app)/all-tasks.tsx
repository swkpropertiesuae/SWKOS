import { router, Stack } from 'expo-router';

import { TasksView } from '@/components/tasks-view';
import { Button } from '@/components/ui';

export default function AllTasks() {
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => <Button small icon="plus" title="Assign" onPress={() => router.push('/new-task')} />,
        }}
      />
      <TasksView initialScope="team" showHeader={false} />
    </>
  );
}
