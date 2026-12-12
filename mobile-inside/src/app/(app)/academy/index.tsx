import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { Card, ErrorNote, Header, Loading, SearchBar, SectionTitle, Segmented, Stat, Txt } from '@/components/ui';
import { radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface CourseCard { id: string; title: string; track: string; level: string; tagline: string; color: string; lessons: number; minutes: number; completed: number; percent: number }
interface Overview { brand: { name: string; tagline?: string }; courses: CourseCard[]; me: { lessons_done: number; lessons_total: number; percent: number; average_score: number | null; courses_completed: number } }
interface Term { term: string; area: string; definition: string; arabic?: string }

export default function Academy() {
  const t = useTheme();
  const [tab, setTab] = useState<'courses' | 'terms'>('courses');
  const [q, setQ] = useState('');
  const data = useApi<Overview>('/api/academy');
  const terms = useApi<{ rows: Term[] }>(tab === 'terms' ? '/api/academy/encyclopedia' : null);
  const s = q.trim().toLowerCase();

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title="Academy" subtitle={data.data?.brand.name ?? 'SWK Real Estate Academy'} onBack={() => router.back()} />
      <View style={{ padding: space.lg, gap: space.md }}>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'courses', label: 'Courses' },
            { value: 'terms', label: 'Encyclopedia' },
          ]}
        />
        {tab === 'terms' ? <SearchBar value={q} onChangeText={setQ} placeholder="Search a term: Ejari, Oqood, Form F…" /> : null}
      </View>
      {data.loading ? (
        <Loading />
      ) : data.error && !data.data ? (
        <ErrorNote text={data.error} onRetry={() => void data.reload()} />
      ) : tab === 'courses' ? (
        <ScrollView refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={data.refresh} />} contentContainerStyle={{ paddingBottom: 48 }}>
          <View style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg }}>
            <Stat label="Progress" value={`${data.data!.me.percent}%`} tone={t.success} />
            <Stat label="Lessons done" value={`${data.data!.me.lessons_done}/${data.data!.me.lessons_total}`} />
          </View>
          <SectionTitle>Courses</SectionTitle>
          <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
            {data.data!.courses.map((c) => (
              <Card key={c.id} onPress={() => router.push(`/academy/course/${c.id}`)} style={{ gap: 6, borderLeftWidth: 5, borderLeftColor: c.color }}>
                <Txt variant="small">
                  {c.track} · {c.level} · {c.lessons} lessons · {c.minutes} min
                </Txt>
                <Txt variant="heading">{c.title}</Txt>
                <Txt variant="muted">{c.tagline}</Txt>
                <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: t.surfaceAlt, marginTop: 6, overflow: 'hidden' }}>
                  <View style={{ width: `${c.percent}%`, height: 6, backgroundColor: c.color }} />
                </View>
              </Card>
            ))}
          </View>
        </ScrollView>
      ) : terms.loading ? (
        <Loading />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md, paddingBottom: 48 }}>
          {(terms.data?.rows ?? [])
            .filter((r) => !s || `${r.term} ${r.area} ${r.definition} ${r.arabic ?? ''}`.toLowerCase().includes(s))
            .map((r) => (
              <Card key={r.term} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                  <Txt variant="label" style={{ flex: 1 }}>
                    {r.term}
                  </Txt>
                  <Txt variant="small">{r.area}</Txt>
                </View>
                {r.arabic ? <Txt variant="muted">{r.arabic}</Txt> : null}
                <Txt>{r.definition}</Txt>
              </Card>
            ))}
        </ScrollView>
      )}
    </View>
  );
}
