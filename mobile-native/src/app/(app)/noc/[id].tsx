import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NocBadge, NocPage, useNocs } from '@/components/noc-parts';
import { Button, Card, EmptyState, ErrorBanner, Skeleton, Txt } from '@/components/ui';
import { downloadAndShare } from '@/lib/files';
import { showDates } from '@/lib/dates';
import { lines, nocStatus } from '@/lib/nocs';
import { openOsPage } from '@/lib/os-nav';
import { space, useTheme } from '@/lib/theme';

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <Card style={{ gap: 6 }}>
      <Txt variant="h2">{title}</Txt>
      {items.map((x) => (
        <Txt key={x} selectable>{`• ${x}`}</Txt>
      ))}
    </Card>
  );
}

/** One NOC: its state, the rules for the building, and the letter itself, ready to show. */
export default function NocScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useNocs();
  const [sharing, setSharing] = useState(0);
  const noc = data?.nocs.find((n) => String(n.id) === id);
  const share = async (file: { id: number; name: string; mime: string }) => {
    setSharing(file.id);
    try {
      await downloadAndShare(`/api/nocs/files/${file.id}`, file.name, file.mime);
    } catch (e) {
      Alert.alert('Could not share', (e as Error).message);
    } finally {
      setSharing(0);
    }
  };
  const buildings = lines(noc?.buildings ?? null);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: Math.max(60, insets.bottom + 40) }}>
      {!noc ? (
        data ? <EmptyState icon="doc" title="This NOC was removed" body="Ask the office if a new one has come." /> : error ? <ErrorBanner message={error.message} onRetry={reload} /> : <Skeleton height={400} />
      ) : (
        <>
          <View style={{ gap: 6 }}>
            <Txt variant="title">{noc.name}</Txt>
            <Txt tone="muted">{noc.company}</Txt>
            <NocBadge noc={noc} />
          </View>
          {nocStatus(noc.expiry_date).state === 'expired' ? (
            <Card style={{ borderColor: t.danger }}>
              <Txt variant="bodyStrong" tone="danger">This NOC has ended. Do not advertise or show with it. Ask the office for the new one.</Txt>
            </Card>
          ) : null}
          <List title="Rules for this building" items={lines(noc.notes)} />
          {noc.files.map((f) => (
            <View key={f.id} style={{ gap: space.sm }}>
              {Array.from({ length: f.pages }, (_, i) => (
                <NocPage key={i} fileId={f.id} page={i + 1} width={width - space.xl * 2} />
              ))}
              <Button kind="secondary" icon="send" title="Send or open the file" loading={sharing === f.id} onPress={() => void share(f)} />
            </View>
          ))}
          {!noc.files.length ? <Txt tone="muted">No file has been added to this NOC yet.</Txt> : null}
          <Card style={{ gap: 6 }}>
            <Txt variant="h2">Details</Txt>
            <Txt>{`Allowed for: ${noc.allowed_for}`}</Txt>
            <Txt>{`Area: ${noc.areas}`}</Txt>
            {noc.issue_date ? <Txt>{`Issued: ${showDates(noc.issue_date)}`}</Txt> : null}
            {noc.validity ? <Txt>{`Dates: ${noc.validity}`}</Txt> : null}
            {noc.reference ? <Txt>{`NOC number: ${noc.reference}`}</Txt> : null}
          </Card>
          <List title={`Buildings on this NOC (${buildings.length})`} items={buildings} />
          <List title="Who to contact" items={lines(noc.contact)} />
          {data?.can_edit ? <Button kind="secondary" icon="note" title="Replace or edit this NOC" onPress={() => void openOsPage(`/nocs?edit=${noc.id}`)} /> : null}
        </>
      )}
    </ScrollView>
  );
}
