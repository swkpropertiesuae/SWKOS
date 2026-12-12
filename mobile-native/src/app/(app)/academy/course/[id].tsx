import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, Skeleton, Txt } from '@/components/ui';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface Course { id: string; title: string; track: string; level: string; description: string; percent: number; lessons_list: { id: string; title: string; minutes: number; done: boolean; score: number | null }[] }

export default function AcademyCourse() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useApi<Course>(`/api/academy/courses/${id}`);
  if (!c.data) return <Skeleton height={300} style={{ margin: space.xl }} />;
  const d = c.data;
  const next = d.lessons_list.find((l) => !l.done) ?? d.lessons_list[0];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: 80 }}>
      <Stack.Screen options={{ title: d.title }} />
      <Txt variant="caption" tone="muted">
        {d.track} · {d.level} · {d.percent}% done
      </Txt>
      <Txt>{d.description}</Txt>
      {next ? <Button title={d.percent ? 'Continue' : 'Start course'} icon="play" onPress={() => router.push({ pathname: '/academy/lesson/[id]', params: { id: next.id } })} /> : null}
      {d.lessons_list.map((l, i) => (
        <Card key={l.id} onPress={() => router.push({ pathname: '/academy/lesson/[id]', params: { id: l.id } })} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Icon name={l.done ? 'checkCircle' : 'circle'} size={22} color={l.done ? t.success : t.textFaint} />
          <View style={{ flex: 1 }}>
            <Txt variant="bodyStrong">
              {i + 1}. {l.title}
            </Txt>
            <Txt variant="caption" tone="muted">
              {l.minutes} min{l.score != null ? ` · quiz ${l.score}%` : ''}
            </Txt>
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}
