import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, Share, TextInput, View } from 'react-native';

import { AuthImage } from '@/components/auth-image';
import { PersonChips } from '@/components/person-chips';
import { Button, Card, Chip, EmptyState, ErrorBanner, Row, SectionHeader, Segmented, Skeleton, success, Txt } from '@/components/ui';
import { getActiveApiBaseUrl } from '@/lib/config';
import { downloadAndShare } from '@/lib/files';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface KitFile {
  id: string;
  title: string;
  use: string;
  width: number;
  height: number;
  url: string;
}
interface Kit {
  person: { id: number; name: string; title: string };
  publicPath: string | null;
  print: string;
  cards: KitFile[];
  profile: KitFile[];
  posts: { sizes: { id: string; title: string; width?: number; height?: number; aspect: string }[]; labels: string[] } | null;
  people: { id: number; name: string }[];
}
type Tab = 'cards' | 'profile' | 'posts';

/** Business card, profile pictures and listing posts in the company style. The server draws them, so the OS and the app show the same. */
export default function BusinessCards() {
  const t = useTheme();
  const [who, setWho] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>('cards');
  const { data, error, loading, refreshing, refresh, reload } = useApi<Kit>(`/brand-kit${who ? `?user=${who}` : ''}`);
  const link = data?.publicPath ? `${getActiveApiBaseUrl()}${data.publicPath}` : '';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: 60 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'cards', label: 'Card' },
          { value: 'profile', label: 'Profile' },
          ...(data?.posts ? [{ value: 'posts' as const, label: 'Listing posts' }] : []),
        ]}
      />
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {loading && !data ? <Skeleton height={220} /> : null}
      {data && tab !== 'posts' ? (
        <>
          <PersonChips people={data.people} value={who} all="My card" onChange={setWho} />
          {tab === 'cards' && link ? (
            <Card style={{ gap: space.md }}>
              <Txt variant="bodyStrong">Send this card to a client</Txt>
              <Txt variant="caption" tone="muted">
                The client opens a page with the phone number, email and a button to save the contact.
              </Txt>
              <Row>
                <Button small title="Send link" icon="send" style={{ flex: 1 }} onPress={() => void Share.share({ message: `${data.person.name}, ${data.person.title}\n${link}` }).catch(() => {})} />
                <Button
                  small
                  title="Copy link"
                  kind="secondary"
                  style={{ flex: 1 }}
                  onPress={() => {
                    void Clipboard.setStringAsync(link);
                    success();
                  }}
                />
              </Row>
            </Card>
          ) : null}
          {(tab === 'cards' ? data.cards : data.profile).map((f) => (
            <FileCard key={f.url} title={f.title} hint={f.use} path={f.url} ratio={f.width / f.height} name={`${f.id}.png`} />
          ))}
          {tab === 'cards' ? <Button title="Print file (PDF)" icon="doc" kind="secondary" onPress={() => void send(data.print, 'business-card.pdf', 'application/pdf')} /> : null}
        </>
      ) : null}
      {data?.posts && tab === 'posts' ? <Posts posts={data.posts} /> : null}
    </ScrollView>
  );
}

const send = (path: string, name: string, type = 'image/png') => downloadAndShare(path, name, type).catch((e: Error) => Alert.alert('Could not open the file', e.message));

function FileCard({ title, hint, path, ratio, name }: { title: string; hint: string; path: string; ratio: number; name: string }) {
  const t = useTheme();
  return (
    <Card style={{ gap: space.md }}>
      <AuthImage path={path} accessibilityLabel={title} contentFit="contain" style={{ width: '100%', aspectRatio: ratio, borderRadius: 14, backgroundColor: t.surfaceAlt }} />
      <Row>
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong">{title}</Txt>
          <Txt variant="caption" tone="muted">
            {hint}
          </Txt>
        </View>
        <Button small title="Share" icon="send" onPress={() => void send(path, name)} />
      </Row>
    </Card>
  );
}

function Posts({ posts }: { posts: NonNullable<Kit['posts']> }) {
  const t = useTheme();
  const [text, setText] = useState('');
  const [property, setProperty] = useState<{ id: number; title: string } | null>(null);
  const [size, setSize] = useState(posts.sizes[0]?.id ?? 'portrait');
  const [label, setLabel] = useState(posts.labels[0] ?? 'New listing');
  const list = useApi<{ rows: { id: number; title: string; place: string }[] }>(`/brand-kit/properties?q=${encodeURIComponent(text.trim())}`);
  const [w, h] = (posts.sizes.find((s) => s.id === size)?.aspect ?? '4:5').split(':').map(Number);
  if (!property)
    return (
      <>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Find a property"
          placeholderTextColor={t.textMuted}
          accessibilityLabel="Find a property"
          style={{ height: 48, borderRadius: 24, paddingHorizontal: 18, fontSize: 15, backgroundColor: t.surface, color: t.text }}
        />
        {list.data && !list.data.rows.length ? <EmptyState icon="building" title="No property found" body="Add the property first, then make the post." action={<Button small title="Add a property" onPress={() => router.push('/quick-inventory')} />} /> : null}
        {list.data?.rows.map((r) => (
          <Card key={r.id} onPress={() => setProperty(r)}>
            <Txt variant="bodyStrong">{r.title}</Txt>
            {r.place ? (
              <Txt variant="caption" tone="muted">
                {r.place}
              </Txt>
            ) : null}
          </Card>
        ))}
      </>
    );
  return (
    <>
      <SectionHeader title={property.title} action="Change" onAction={() => setProperty(null)} />
      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
        {posts.sizes.map((s) => (
          <Chip key={s.id} label={s.title} selected={size === s.id} onPress={() => setSize(s.id)} />
        ))}
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
        {posts.labels.map((l) => (
          <Chip key={l} label={l} selected={label === l} onPress={() => setLabel(l)} />
        ))}
      </Row>
      <FileCard title={label} hint="Ready for Instagram, WhatsApp and Facebook" path={`/api/v1/brand-kit/post?property=${property.id}&size=${size}&label=${encodeURIComponent(label)}`} ratio={(w || 4) / (h || 5)} name={`post-${property.id}.png`} />
    </>
  );
}
