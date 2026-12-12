import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, Header, Loading, SectionTitle, Txt } from '@/components/ui';
import { apiPost, errorText } from '@/lib/api';
import { radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface LessonResp {
  course: { id: string; title: string; color: string };
  lesson: {
    id: string;
    title: string;
    minutes: number;
    summary: string;
    sections: { heading: string; paragraphs: string[]; points?: string[] }[];
    keyTakeaways: string[];
    practice?: { title: string; lines: string[] };
    quiz: { q: string; options: string[] }[];
  };
  position: number;
  of: number;
  next_id: string | null;
  done: boolean;
  score: number | null;
  pass_mark: number;
}
interface Result { score: number; passed: boolean; right: number; total: number; results: { correct: boolean; answer: number; why: string }[] }

export default function LessonScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const r = useApi<LessonResp>(`/api/academy/lessons/${id}`);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [forLesson, setForLesson] = useState(id);
  if (forLesson !== id) {
    setForLesson(id);
    setAnswers([]);
    setResult(null);
  }
  if (r.loading || !r.data) return <Loading />;
  const { lesson, course } = r.data;

  const submit = async () => {
    if (answers.filter((a) => a !== undefined).length < lesson.quiz.length) return Alert.alert('Answer every question first');
    setBusy(true);
    try {
      setResult(await apiPost<Result>(`/api/academy/lessons/${lesson.id}/submit`, { answers }));
      void r.reload();
    } catch (e) {
      Alert.alert('Not submitted', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title={lesson.title} subtitle={`${course.title} · ${r.data.position}/${r.data.of} · ${lesson.minutes} min`} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}>
        <Txt variant="muted">{lesson.summary}</Txt>
        {lesson.sections.map((s) => (
          <View key={s.heading} style={{ gap: space.sm }}>
            <Txt variant="heading">{s.heading}</Txt>
            {s.paragraphs.map((p, i) => (
              <Txt key={i} style={{ lineHeight: 24 }}>
                {p}
              </Txt>
            ))}
            {s.points?.map((p, i) => (
              <Txt key={`p${i}`} style={{ lineHeight: 24 }}>
                •  {p}
              </Txt>
            ))}
          </View>
        ))}
        {lesson.practice ? (
          <Card style={{ gap: 6, borderLeftWidth: 4, borderLeftColor: course.color }}>
            <Txt variant="label">{lesson.practice.title}</Txt>
            {lesson.practice.lines.map((l, i) => (
              <Txt key={i}>{l}</Txt>
            ))}
          </Card>
        ) : null}
        <Card style={{ gap: 6 }}>
          <Txt variant="label">Key takeaways</Txt>
          {lesson.keyTakeaways.map((k, i) => (
            <Txt key={i}>✓  {k}</Txt>
          ))}
        </Card>

        <SectionTitle>{`Quiz · pass mark ${r.data.pass_mark}%`}</SectionTitle>
        {lesson.quiz.map((qq, qi) => (
          <Card key={qi} style={{ gap: space.sm }}>
            <Txt variant="label">
              {qi + 1}. {qq.q}
            </Txt>
            {qq.options.map((o, oi) => {
              const picked = answers[qi] === oi;
              const res = result?.results[qi];
              const right = res && res.answer === oi;
              const wrong = res && picked && !res.correct;
              return (
                <Pressable
                  key={oi}
                  disabled={Boolean(result)}
                  onPress={() => setAnswers((a) => Object.assign([...a], { [qi]: oi }))}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: right ? t.success : wrong ? t.danger : picked ? t.brand : t.border, backgroundColor: picked ? t.brandSoft : t.surface }}
                >
                  <Icon name={picked ? 'checkCircle' : 'circle'} size={18} color={right ? t.success : wrong ? t.danger : picked ? t.brand : t.textFaint} />
                  <Txt style={{ flex: 1 }}>{o}</Txt>
                </Pressable>
              );
            })}
            {result ? <Txt variant="small">{result.results[qi]?.why}</Txt> : null}
          </Card>
        ))}
        {result ? (
          <Card style={{ gap: 6, borderLeftWidth: 4, borderLeftColor: result.passed ? t.success : t.warning }}>
            <Txt variant="heading">{result.passed ? `Passed · ${result.score}%` : `${result.score}% · try again`}</Txt>
            <Txt variant="muted">
              {result.right} of {result.total} correct.
            </Txt>
            {result.passed && r.data.next_id ? <Button label="Next lesson" icon="arrow" onPress={() => router.replace(`/academy/lesson/${r.data!.next_id}`)} /> : null}
            {!result.passed ? (
              <Button
                label="Retake quiz"
                tone="secondary"
                onPress={() => {
                  setResult(null);
                  setAnswers([]);
                }}
              />
            ) : null}
          </Card>
        ) : (
          <Button label="Submit answers" icon="check" loading={busy} onPress={() => void submit()} />
        )}
      </ScrollView>
    </View>
  );
}
