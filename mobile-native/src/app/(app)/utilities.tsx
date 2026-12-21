import { router, type Href } from 'expo-router';
import { Linking, ScrollView, View } from 'react-native';

import type { IconName } from '@/components/icon';
import { Card, Divider, IconBubble, ListRow, SectionHeader, Txt } from '@/components/ui';
import { isSupervisor, useAuth } from '@/lib/auth';
import { CALCULATORS } from '@/lib/calculators';
import { useApi } from '@/lib/use-api';
import { getActiveApiBaseUrl } from '@/lib/config';
import { Brand, space, useTheme } from '@/lib/theme';

type Item = { icon: IconName; title: string; subtitle: string; href: Href; color?: string };

/** Opens the SWK Inside app if it is installed, otherwise its download page. */
async function openInside() {
  const deep = 'swkinside://';
  try {
    if (await Linking.canOpenURL(deep)) return void (await Linking.openURL(deep));
  } catch {
    /* fall through to the download page */
  }
  await Linking.openURL(`${getActiveApiBaseUrl()}/get-inside`);
}

export default function Utilities() {
  const t = useTheme();
  const { user } = useAuth();

  const desk = useApi<{ supervisor: boolean; handler_only?: boolean }>('/api/sales-desk/meta');
  const sales: Item[] = [
    ...(desk.data
      ? [
          desk.data.handler_only
            ? { icon: 'doc' as IconName, title: 'NOCs & permits', subtitle: 'Applications a colleague handed to you', href: '/sales-desk' as Href, color: t.success }
            : { icon: 'pipeline' as IconName, title: 'Sales Desk', subtitle: 'Pipeline per line, inventory, viewings, NOCs & permits', href: '/sales-desk' as Href, color: t.success },
        ]
      : []),
    { icon: 'video', title: 'Social Media Studio', subtitle: 'Upload videos for Admin/IT editing & share daily updates', href: '/social-media', color: '#E1306C' },
    { icon: 'doc', title: 'SWK Real Estate Academy', subtitle: 'Courses, scripts, compliance & encyclopedia', href: '/academy' as Href, color: Brand.gold },
  ];
  const field: Item[] = [
    { icon: 'qr', title: 'Office check-in', subtitle: 'Geofenced reception QR', href: '/check-in' },
    { icon: 'pin', title: 'Field duty & SOS', subtitle: 'Property viewings, developer & DLD trustee visits', href: '/field-duty', color: t.info },
    { icon: 'doc', title: 'Field meeting report', subtitle: 'GPS-pinned report with photos', href: '/field-report', color: t.accent },
    { icon: 'note', title: 'Daily Activity Report', subtitle: 'Log full daily activities to unlock check-out', href: '/daily-report', color: t.warning },
  ];
  const docs: Item[] = [
    { icon: 'doc', title: 'My Documents & Uploads', subtitle: 'OS documents assigned to you + upload files from phone', href: '/documents', color: Brand.teal },
    { icon: 'doc', title: 'Letter studio', subtitle: 'Quotes & letters → branded PDF', href: '/letters' },
    { icon: 'qr', title: 'Scan to PDF & OCR', subtitle: 'Camera multi-page scan, ID/salary extraction', href: '/scan', color: t.info },
    { icon: 'globe', title: 'Property glossary', subtitle: 'Approved terms in 8 languages', href: '/translator', color: t.accent },
    { icon: 'qr', title: 'QR generator', subtitle: 'Branded QR for links, WhatsApp, listings', href: '/qr', color: Brand.gold },
    { icon: 'pipeline', title: 'Unified search', subtitle: 'Deals, enquiries, banks, developers', href: '/search', color: t.success },
  ];

  const list = (items: Item[]) => (
    <Card padded={false}>
      {items.map((it, i) => (
        <View key={it.title}>
          {i ? <Divider inset={64} /> : null}
          <ListRow left={<IconBubble name={it.icon} color={it.color ?? t.primary} />} title={it.title} subtitle={it.subtitle} onPress={() => router.push(it.href)} />
        </View>
      ))}
    </Card>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, paddingBottom: 80 }}>
      <Txt tone="muted">Every SWK tool, on your phone.</Txt>
      <Card onPress={() => void openInside()} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg }}>
        <IconBubble name="chat" color={t.success} />
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong">SWK Inside</Txt>
          <Txt variant="caption" tone="muted">
            Team chat, WhatsApp, calls and your leads now live in the SWK Inside app
          </Txt>
        </View>
      </Card>

      <SectionHeader title="Sales & learning" />
      {list(sales)}

      <SectionHeader title="Field day" />
      {list(field)}

      <SectionHeader title={`Calculators & converters · ${CALCULATORS.length + 1}`} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Card onPress={() => router.push('/calculator')} style={{ width: '48.5%' }}>
          <IconBubble name="calculator" color={t.primary} size={32} />
          <Txt variant="bodyStrong" style={{ marginTop: space.sm }}>
            Quick quote
          </Txt>
          <Txt variant="caption" tone="faint">
            Share on WhatsApp
          </Txt>
        </Card>
        {CALCULATORS.map((c) => (
          <Card key={c.id} onPress={() => router.push({ pathname: '/tool/[id]', params: { id: c.id } })} style={{ width: '48.5%' }}>
            <IconBubble name={c.icon} color={t.primary} size={32} />
            <Txt variant="bodyStrong" style={{ marginTop: space.sm }} numberOfLines={1}>
              {c.title}
            </Txt>
            <Txt variant="caption" tone="faint" numberOfLines={1}>
              {c.tag}
            </Txt>
          </Card>
        ))}
      </View>

      <SectionHeader title="Documents & language" />
      {list(docs)}

      {isSupervisor(user) || user?.role === 'HR_MANAGER' ? (
        <>
          <SectionHeader title="Reports" />
          {list([{ icon: 'money', title: 'Excel reports & backups', subtitle: '2026 bank matrix, master backup, 50 data exports', href: '/reports', color: Brand.gold }])}
        </>
      ) : null}
    </ScrollView>
  );
}
