import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, SectionHeader, Skeleton, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface LessonResp {
  course: { title: string; color: string };
  lesson: { id: string; title: string; minutes: number; summary: string; sections: { heading: string; paragraphs: string[]; points?: string[] }[]; keyTakeaways: string[]; practice?: { title: string; lines: string[] }; quiz: { q: string; options: string[] }[] };
  position: number;
  of: number;
  next_id: string | null;
  pass_mark: number;
}
interface Result { score: number; passed: boolean; right: number; total: number; results: { correct: boolean; answer: number; why: string }[] }

export default function AcademyLesson() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const r = useApi<LessonResp>(`/api/academy/lessons/${id}`);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [forId, setForId] = useState(id);
  if (forId !== id) {
    setForId(id);
    setAnswers([]);
    setResult(null);
  }
  if (!r.data) return <Skeleton height={300} style={{ margin: space.xl }} />;
  const { lesson, course } = r.data;

  const submit = async () => {
    if (lesson.quiz.some((_, i) => answers[i] === undefined)) return Alert.alert('Answer every question first');
    setBusy(true);
    try {
      setResult(await api<Result>(`/api/academy/lessons/${lesson.id}/submit`, { method: 'POST', body: { answers } }));
    } catch (e) {
      Alert.alert('Not submitted', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }}>
      <Stack.Screen options={{ title: `${r.data.position}/${r.data.of} · ${course.title}` }} />
      <Txt variant="title">{lesson.title}</Txt>
      <Txt tone="muted">{lesson.summary}</Txt>
      {lesson.sections.map((s) => (
        <View key={s.heading} style={{ gap: space.sm }}>
          <Txt variant="h2">{s.heading}</Txt>
          {s.paragraphs.map((p, i) => (
            <Txt key={i} style={{ lineHeight: 24 }}>
              {p}
            </Txt>
          ))}
          {s.points?.map((p, i) => <Txt key={`p${i}`}>•  {p}</Txt>)}
        </View>
      ))}
      {lesson.practice ? (
        <Card style={{ gap: 6, borderLeftWidth: 4, borderLeftColor: course.color }}>
          <Txt variant="bodyStrong">{lesson.practice.title}</Txt>
          {lesson.practice.lines.map((l, i) => (
            <Txt key={i}>{l}</Txt>
          ))}
        </Card>
      ) : null}
      <Card style={{ gap: 6 }}>
        <Txt variant="bodyStrong">Key takeaways</Txt>
        {lesson.keyTakeaways.map((k, i) => (
          <Txt key={i}>✓  {k}</Txt>
        ))}
      </Card>
      <SectionHeader title={`Quiz · pass mark ${r.data.pass_mark}%`} />
      {lesson.quiz.map((qq, qi) => (
        <Card key={qi} style={{ gap: space.sm }}>
          <Txt variant="bodyStrong">
            {qi + 1}. {qq.q}
          </Txt>
          {qq.options.map((o, oi) => {
            const res = result?.results[qi];
            const picked = answers[qi] === oi;
            const c = res ? (res.answer === oi ? t.success : picked ? t.danger : t.border) : picked ? t.primary : t.border;
            return (
              <Pressable key={oi} disabled={Boolean(result)} onPress={() => setAnswers((a) => Object.assign([...a], { [qi]: oi }))} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: 12, borderWidth: 1, borderColor: c }}>
                <Icon name={picked ? 'checkCircle' : 'circle'} size={18} color={c} />
                <Txt style={{ flex: 1 }}>{o}</Txt>
              </Pressable>
            );
          })}
          {result ? (
            <Txt variant="caption" tone="muted">
              {result.results[qi]?.why}
            </Txt>
          ) : null}
        </Card>
      ))}
      {result ? (
        <Card style={{ gap: space.sm }}>
          <Txt variant="h2" tone={result.passed ? 'success' : 'warning'}>
            {result.passed ? `Passed · ${result.score}%` : `${result.score}% · try again`}
          </Txt>
          {result.passed && r.data.next_id ? <Button title="Next lesson" icon="arrow" onPress={() => router.replace({ pathname: '/academy/lesson/[id]', params: { id: r.data!.next_id! } })} /> : null}
          {!result.passed ? (
            <Button
              title="Retake"
              kind="secondary"
              onPress={() => {
                setResult(null);
                setAnswers([]);
              }}
            />
          ) : null}
        </Card>
      ) : (
        <Button title="Submit answers" icon="check" loading={busy} onPress={() => void submit()} />
      )}
    </ScrollView>
  );
}
