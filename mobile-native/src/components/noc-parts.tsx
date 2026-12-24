import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthImage } from '@/components/auth-image';
import { Badge, Button, Card, Row, Txt } from '@/components/ui';
import { saveNocs, savedNocs, savedPage } from '@/lib/noc-store';
import { nocStatus, nocsForPlace, type Noc, type NocList, type NocState } from '@/lib/nocs';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const TONE: Record<NocState, 'danger' | 'warning' | 'success'> = { expired: 'danger', soon: 'warning', valid: 'success', open: 'success' };

/** The NOC list: from the server when there is signal, otherwise the copy on the phone. */
export function useNocs() {
  const q = useApi<NocList>('/api/nocs');
  const [saved] = useState(savedNocs);
  useEffect(() => {
    if (q.data) void saveNocs(q.data);
  }, [q.data]);
  return { ...q, data: q.data ?? saved, offline: !q.data && !!saved && !!q.error };
}

export function NocBadge({ noc }: { noc: Noc }) {
  const s = nocStatus(noc.expiry_date);
  return <Badge label={s.label} tone={TONE[s.state]} style={{ alignSelf: 'flex-start' }} />;
}

/** On the site visit screen: the NOCs for the place of the visit, one tap from the paper. */
export function SiteNocs({ place }: { place: string }) {
  const { data } = useNocs();
  const fit = useMemo(() => (data ? nocsForPlace(data.nocs, place).slice(0, 5) : []), [data, place]);
  return (
    <Card style={{ gap: space.md }}>
      <Txt variant="h2">{fit.length ? 'NOCs for this place' : 'Building NOCs'}</Txt>
      {fit.length ? (
        fit.map((n) => (
          <Pressable key={n.id} accessibilityRole="button" onPress={() => router.push(`/noc/${n.id}` as never)} style={{ gap: 6, paddingVertical: space.xs }}>
            <Txt variant="bodyStrong">{n.name}</Txt>
            <NocBadge noc={n} />
          </Pressable>
        ))
      ) : (
        <Txt tone="muted">Open the landlord’s letter and show it to building security. It also opens without signal.</Txt>
      )}
      <Button kind={fit.length ? 'secondary' : 'primary'} icon="search" title="Find a NOC" onPress={() => router.push('/nocs' as never)} />
    </Card>
  );
}

function Picture({ fileId, page, width }: { fileId: number; page: number; width: number }) {
  const [ratio, setRatio] = useState(1.414);
  const saved = savedPage(fileId, page);
  const size = { width, height: width * ratio, backgroundColor: '#FFFFFF' };
  const onLoad = (e: { source: { width: number; height: number } }) => e.source.width && setRatio(e.source.height / e.source.width);
  return saved ? (
    <Image source={{ uri: saved }} style={size} contentFit="contain" onLoad={onLoad} accessibilityLabel={`Page ${page}`} />
  ) : (
    <AuthImage path={`/api/nocs/files/${fileId}/page/${page}`} style={size} contentFit="contain" onLoad={onLoad} accessibilityLabel={`Page ${page}`} />
  );
}

const ZOOM = [1, 1.6, 2.4, 3.4];

/** One page across the screen. A tap opens it on the full screen, where it can be made larger and moved with one finger. */
export function NocPage({ fileId, page, width }: { fileId: number; page: number; width: number }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const close = () => {
    setOpen(false);
    setZoom(1);
  };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Page ${page}, open on the full screen`} onPress={() => setOpen(true)} style={{ borderRadius: radius.md, overflow: 'hidden' }}>
        <Picture fileId={fileId} page={page} width={width} />
      </Pressable>
      <Modal visible={open} animationType="fade" onRequestClose={close} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: '#122535', paddingTop: insets.top }}>
          {/* iPhone also zooms with two fingers; Android has no such setting on a scroll view, so the buttons do it there. */}
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} maximumZoomScale={Platform.OS === 'ios' ? 4 : 1} minimumZoomScale={1}>
            <ScrollView horizontal nestedScrollEnabled contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
              <Picture fileId={fileId} page={page} width={win.width * ZOOM[zoom - 1]} />
            </ScrollView>
          </ScrollView>
          <Row style={{ padding: space.md, paddingBottom: Math.max(space.md, insets.bottom), gap: space.sm, backgroundColor: '#FFFFFF' }}>
            <Button small kind="secondary" title="Smaller" disabled={zoom === 1} onPress={() => setZoom((z) => z - 1)} style={{ flex: 1 }} />
            <Button small kind="secondary" title="Larger" disabled={zoom === ZOOM.length} onPress={() => setZoom((z) => z + 1)} style={{ flex: 1 }} />
            <Button small title="Close" onPress={close} style={{ flex: 1 }} />
          </Row>
        </View>
      </Modal>
    </>
  );
}
