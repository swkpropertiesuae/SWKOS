import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { Badge, Button, Card, Row, SectionHeader, Skeleton, Txt } from '@/components/ui';
import { api, isAbortError } from '@/lib/api';
import { space } from '@/lib/theme';

interface Result {
  title: string;
  snippet: string;
  source: string;
  url: string;
}
interface GroupResult {
  ok: boolean;
  results: Result[];
  links: { label: string; url: string }[];
}

const GROUPS = [
  { key: 'swk', title: 'SWK area guide' },
  { key: 'portals', title: 'Property portals' },
  { key: 'projects', title: 'Off-plan projects' },
  { key: 'prices', title: 'Prices and rents' },
  { key: 'mortgage', title: 'Mortgage' },
  { key: 'rules', title: 'Rules and fees' },
  { key: 'news', title: 'News' },
];
const SHOWN = 4;
const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

/** UAE-wide results for one search, filled group by group. Give it key={term} so a new search starts clean. */
export function UaeResults({ term }: { term: string }) {
  const [groups, setGroups] = useState<Record<string, GroupResult>>({});

  useEffect(() => {
    const ctrl = new AbortController();
    void (async () => {
      // One at a time: the free search provider refuses bursts.
      for (const { key } of GROUPS) {
        let res: GroupResult;
        try {
          res = await api<GroupResult>(`/utilities/uae-search?group=${key}&q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        } catch (e) {
          if (ctrl.signal.aborted || isAbortError(e)) return;
          res = { ok: false, results: [], links: [] };
        }
        if (ctrl.signal.aborted) return;
        setGroups((prev) => ({ ...prev, [key]: res }));
      }
    })();
    return () => ctrl.abort();
  }, [term]);

  return (
    <View style={{ gap: space.lg, marginTop: space.lg }}>
      {GROUPS.map((g) => (
        <Group key={g.key} title={g.title} data={groups[g.key]} hideEmpty={g.key === 'swk'} />
      ))}
    </View>
  );
}

function Group({ title, data, hideEmpty }: { title: string; data?: GroupResult; hideEmpty: boolean }) {
  const [all, setAll] = useState(false);
  if (data?.ok && !data.results.length && hideEmpty) return null;
  const more = (data?.results.length ?? 0) > SHOWN;
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader title={title} action={more ? (all ? 'Show less' : `All ${data!.results.length}`) : undefined} onAction={() => setAll(!all)} />
      {!data ? <Skeleton height={68} /> : null}
      {data && !data.results.length ? (
        <Txt variant="caption" tone="muted">
          {data.ok ? 'No results.' : 'Could not load these here.'}
          {data.links.length ? ' Open the search directly:' : ''}
        </Txt>
      ) : null}
      {data?.results.slice(0, all ? undefined : SHOWN).map((r, i) => (
        <Card key={`${r.url}-${i}`} onPress={r.url ? () => open(r.url) : undefined}>
          <Row style={{ alignItems: 'flex-start' }}>
            <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>
              {r.title}
            </Txt>
            <Badge label={r.source} tone="info" />
          </Row>
          {r.snippet ? (
            <Txt variant="caption" tone="muted" numberOfLines={3} style={{ marginTop: 4 }}>
              {r.snippet}
            </Txt>
          ) : null}
        </Card>
      ))}
      {data?.links.length ? (
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          {data.links.map((l) => (
            <Button key={l.label} title={l.label} kind="secondary" small onPress={() => open(l.url)} />
          ))}
        </Row>
      ) : null}
    </View>
  );
}
