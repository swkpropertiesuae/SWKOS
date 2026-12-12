import { router, useLocalSearchParams } from 'expo-router';
import { Linking, ScrollView, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, Header, Loading, Txt } from '@/components/ui';
import { getActiveApiBaseUrl } from '@/lib/config';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface Course {
  id: string;
  title: string;
  track: string;
  level: string;
  description: string;
  color: string;
  percent: number;
  lessons_list: { id: string; title: string; minutes: number; summary: string; done: boolean; score: number | null }[];
}

export default function CourseScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useApi<Course>(`/api/academy/courses/${id}`);
  if (c.loading || !c.data) return <Loading />;
  const d = c.data;
  const next = d.lessons_list.find((l) => !l.done) ?? d.lessons_list[0];
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title={d.title} subtitle={`${d.track} · ${d.level} · ${d.percent}% done`} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 48 }}>
        <Txt>{d.description}</Txt>
        {next ? <Button label={d.percent ? 'Continue' : 'Start course'} icon="play" onPress={() => router.push(`/academy/lesson/${next.id}`)} /> : null}
        {d.lessons_list.map((l, i) => (
          <Card key={l.id} onPress={() => router.push(`/academy/lesson/${l.id}`)} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
            <Icon name={l.done ? 'checkCircle' : 'circle'} size={22} color={l.done ? t.success : t.textFaint} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="label">
                {i + 1}. {l.title}
              </Txt>
              <Txt variant="small">
                {l.minutes} min{l.score != null ? ` · quiz ${l.score}%` : ''}
              </Txt>
            </View>
          </Card>
        ))}
        <Button label="Download slides (PowerPoint)" tone="secondary" icon="doc" onPress={() => void Linking.openURL(`${getActiveApiBaseUrl()}/api/academy/courses/${d.id}/slides.pptx`)} />
      </ScrollView>
    </View>
  );
}
