import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Platform, TextInput, View } from 'react-native';

import { Badge, Card, EmptyState, ErrorBanner, Row, Skeleton, Txt } from '@/components/ui';
import { Icon } from '@/components/icon';
import { api, ApiError, isAbortError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { mapWebHrefToNativeRoute } from '@/lib/notifications-engine';
import { fontFor, radius, space, useTheme } from '@/lib/theme';

interface Hit {
  id?: string;
  type: string;
  title: string;
  subtitle: string;
  href: string;
}

export default function Search() {
  const t = useTheme();
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQueryChange = (next: string) => {
    setQ(next);
    const nextTerm = next.trim();
    if (nextTerm.length < 2) {
      setHits(null);
      setSearching(false);
      setError(null);
    } else {
      setSearching(true);
      setHits(null);
      setError(null);
    }
  };

  // Debounced server search (role-scoped: advisors only see their own cases and enquiries).
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api<{ results: Hit[] }>(`/utilities/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => {
          if (ctrl.signal.aborted) return;
          setHits(r.results);
          setError(null);
          setSearching(false);
        })
        .catch((e) => {
          if (ctrl.signal.aborted || isAbortError(e)) return;
          setError(e instanceof ApiError ? e.message : 'Search failed');
          setSearching(false);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  const targetFor = (h: Hit): (() => void) | undefined => {
    const href = String(h.href || '').trim();
    const caseMatch = /\/(?:case|e\/jobs)\/([^/?#]+)/i.exec(href);
    if (h.type === 'Case') {
      const caseId = h.id || caseMatch?.[1];
      if (caseId) return () => router.push({ pathname: '/case/[id]', params: { id: caseId } });
      return () => router.navigate('/pipeline');
    }
    if (h.type === 'Enquiry') {
      return () => router.navigate({ pathname: '/pipeline', params: { view: 'leads' } });
    }
    if (href) {
      const mapped = mapWebHrefToNativeRoute(href, { isOwner: !!user?.isOwner });
      if (mapped && mapped !== '/notifications') {
        return () => router.push(mapped as never);
      }
    }
    return undefined;
  };

  const term = q.trim();

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      data={term.length >= 2 ? (hits ?? []) : []}
      keyExtractor={(h, i) => `${h.type}-${h.title}-${i}`}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.xl, gap: space.sm, paddingBottom: 60 }}
      ListHeaderComponent={
        <View style={{ gap: space.md, marginBottom: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, height: 54, borderRadius: radius.pill, backgroundColor: t.surfaceAlt, paddingHorizontal: space.lg }}>
            <Icon name="search" size={20} color={t.text} />
            <TextInput
              autoFocus
              value={q}
              onChangeText={handleQueryChange}
              placeholder="Client, deal code, bank, developer, community"
              placeholderTextColor={t.textFaint}
              autoCorrect={false}
              clearButtonMode="while-editing"
              accessibilityLabel="Search"
              style={[{ flex: 1, height: 54, color: t.text, fontSize: 16, fontFamily: fontFor(600) }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
            />
          </View>
          {error ? <ErrorBanner message={error} /> : null}
          {searching ? (
            <View style={{ gap: space.sm }}>
              <Skeleton height={68} />
              <Skeleton height={68} />
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        searching ? undefined : (
          <EmptyState
            icon="pipeline"
            title={term.length < 2 ? 'Search everything' : 'No matches'}
            body={term.length < 2 ? 'Type at least 2 letters.' : undefined}
          />
        )
      }
      renderItem={({ item }) => {
        const onOpen = targetFor(item);
        return (
          <Card onPress={onOpen}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="bodyStrong">{item.title}</Txt>
                <Txt variant="caption" tone="muted">
                  {item.subtitle}
                </Txt>
              </View>
              <Badge label={item.type} tone="info" />
            </Row>
          </Card>
        );
      }}
    />
  );
}
