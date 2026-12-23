import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { OsIcon } from '@/components/os-icon';
import { ErrorBanner, Field, SectionHeader, Skeleton, tap, Txt } from '@/components/ui';
import { openOsOption } from '@/lib/os-nav';
import { Brand, radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface OsApp {
  key: string;
  label: string;
  items: { label: string; to: string; icon: string; desc: string }[];
}

/** Every option this person has on the website, as icon shortcuts. The server sends the same menu the website draws. */
export function OsOptions() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const { data, error, loading, reload } = useApi<{ apps: OsApp[] }>('/launcher');
  const [find, setFind] = useState('');
  const needle = find.trim().toLowerCase();
  const all = data?.apps ?? [];
  // Sections with one option share the first grid, so the page stays short.
  const single = all.filter((a) => a.items.length === 1);
  const sections = single.length > 1 ? [{ key: 'everyday', label: 'Everyday', items: single.flatMap((a) => a.items) }, ...all.filter((a) => a.items.length > 1)] : all;
  const apps = sections
    .map((a) => ({ ...a, items: needle ? a.items.filter((i) => `${a.label} ${i.label} ${i.desc}`.toLowerCase().includes(needle)) : a.items }))
    .filter((a) => a.items.length);

  return (
    <View style={{ gap: space.lg }}>
      <Field label="Find an option" value={find} onChangeText={setFind} placeholder="Payslips, viewings, reports" autoCorrect={false} />
      {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {loading && !data ? <Skeleton height={220} /> : null}
      {data && !apps.length ? <Txt tone="muted">{needle ? `No option matches “${find.trim()}”.` : 'No options are open to you yet. Ask the Admin.'}</Txt> : null}
      {apps.map((a) => (
        <View key={a.key}>
          <SectionHeader title={a.label} />
          <View style={st.grid}>
            {a.items.map((i) => (
              <Pressable
                key={i.to}
                accessibilityRole="button"
                accessibilityLabel={i.label}
                accessibilityHint={i.desc}
                onPress={() => {
                  tap();
                  openOsOption(i.to);
                }}
                style={({ pressed }) => [st.tile, { opacity: pressed ? 0.7 : 1 }]}>
                <View style={[st.icon, { backgroundColor: dark ? 'rgba(53, 173, 237,0.16)' : t.surface, borderColor: t.border }]}>
                  <OsIcon name={i.icon} color={dark ? '#C9E9FB' : Brand.teal} />
                </View>
                <Txt variant="caption" tone="text" numberOfLines={2} style={st.label}>
                  {i.label}
                </Txt>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  tile: { width: '25%', alignItems: 'center', paddingHorizontal: 3 },
  icon: { width: 52, height: 52, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  label: { marginTop: 6, fontSize: 11.5, lineHeight: 14, fontWeight: '600', textAlign: 'center' },
});
