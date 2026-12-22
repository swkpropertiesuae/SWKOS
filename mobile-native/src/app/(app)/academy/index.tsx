import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, TextInput, View } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Card, ErrorBanner, KpiTile, ProgressBar, Segmented, Skeleton, Txt } from '@/components/ui';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface CourseCard { id: string; title: string; track: string; level: string; tagline: string; color: string; lessons: number; minutes: number; completed: number; percent: number }
interface Overview { brand: { name: string }; courses: CourseCard[]; me: { lessons_done: number; lessons_total: number; percent: number } }
interface Term { term: string; area: string; definition: string; arabic?: string }

export default function Academy() {
  const t = useTheme();
  const [tab, setTab] = useState<'courses' | 'terms'>('courses');
  const [q, setQ] = useState('');
  const ov = useApi<Overview>('/api/academy');
  const terms = useApi<{ rows: Term[] }>(tab === 'terms' ? '/api/academy/encyclopedia' : null);
  const s = q.trim().toLowerCase();
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} refreshControl={<RefreshControl refreshing={ov.refreshing} onRefresh={ov.refresh} />}>
      <Stack.Screen options={{ title: 'Academy' }} />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'courses', label: 'Courses' },
          { value: 'terms', label: 'Encyclopedia' },
        ]}
      />
      {ov.error && !ov.data ? <ErrorBanner message={ov.error.message} onRetry={ov.reload} /> : null}
      {!ov.data ? (
        <Skeleton height={240} />
      ) : tab === 'courses' ? (
        <>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <KpiTile label="Your progress" value={`${ov.data.me.percent}%`} icon="trend" tone={t.success} />
            <KpiTile label="Lessons done" value={`${ov.data.me.lessons_done}/${ov.data.me.lessons_total}`} icon="checkCircle" />
          </View>
          {ov.data.courses.map((c) => (
            <Card key={c.id} onPress={() => router.push({ pathname: '/academy/course/[id]', params: { id: c.id } })} style={{ gap: 6, borderLeftWidth: 5, borderLeftColor: c.color }}>
              <Txt variant="caption" tone="muted">
                {c.track} · {c.level} · {c.lessons} lessons · {c.minutes} min
              </Txt>
              <Txt variant="h2">{c.title}</Txt>
              <Txt tone="muted">{c.tagline}</Txt>
              <ProgressBar value={c.percent / 100} color={c.color} />
            </Card>
          ))}
        </>
      ) : (
        <>
          <TextInput value={q} onChangeText={setQ} placeholder="Search: Ejari, Oqood, Form F…" placeholderTextColor={t.textFaint} style={{ backgroundColor: t.surfaceAlt, borderRadius: 14, paddingHorizontal: 16, height: 48, color: t.text }} />
          {!terms.data ? (
            <Skeleton height={200} />
          ) : (
            terms.data.rows
              .filter((r) => !s || `${r.term} ${r.area} ${r.definition} ${r.arabic ?? ''}`.toLowerCase().includes(s))
              .map((r) => (
                <Card key={r.term} style={{ gap: 4 }}>
                  <Txt variant="bodyStrong">
                    {r.term} <Txt variant="caption" tone="muted">· {r.area}</Txt>
                  </Txt>
                  {r.arabic ? <Txt tone="muted">{r.arabic}</Txt> : null}
                  <Txt>{r.definition}</Txt>
                </Card>
              ))
          )}
        </>
      )}
    </KeyboardScroll>
  );
}
