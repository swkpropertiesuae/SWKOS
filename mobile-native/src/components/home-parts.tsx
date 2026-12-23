import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuideButton } from '@/components/guide-sheet';
import { Icon, type IconName } from '@/components/icon';
import { Avatar, Button, press, Row, Txt } from '@/components/ui';
import { firstName, greeting } from '@/lib/format';
import { Brand, space, useTheme } from '@/lib/theme';
import type { SessionUser } from '@/lib/types';

/** Greeting, guide, bell and search on a sky band with a rounded bottom. */
export function SkyHeader({ user, online, unread }: { user: SessionUser | null; online: boolean; unread: number }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient colors={[Brand.mistStart, Brand.mistMid]} style={[st.header, { paddingTop: insets.top + 12 }]}>
      <Row style={{ gap: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="My profile" onPress={press('My profile', () => router.push('/profile'))} style={st.avatar}>
          <Avatar name={user?.name} initials={user?.initials} url={user?.avatarUrl} size={44} online={online} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt variant="caption" tone="heroMuted">
            {greeting()},
          </Txt>
          <Txt variant="h2" numberOfLines={1}>
            {firstName(user?.name)}
          </Txt>
        </View>
        <GuideButton />
        <Pressable accessibilityRole="button" accessibilityLabel={`Notifications, ${unread} new`} onPress={press('Notifications', () => router.push('/notifications'))} style={[st.round, { backgroundColor: t.surface }]}>
          <Icon name="bell" size={20} color={t.text} />
          {unread ? (
            <View style={st.count}>
              <Txt style={st.countText}>{unread > 99 ? '99+' : unread}</Txt>
            </View>
          ) : null}
        </Pressable>
      </Row>
      <Row style={{ gap: 10, marginTop: 16 }}>
        <Pressable accessibilityRole="search" onPress={press('Search', () => router.push('/search'))} style={[st.search, { backgroundColor: t.surface }]}>
          <Icon name="search" size={19} color={t.primary} />
          <Txt tone="muted" numberOfLines={1} style={{ flex: 1 }}>
            Search client, deal or area
          </Txt>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="All options" onPress={press('All options', () => router.push('/options'))} style={[st.round, { width: 48, height: 48, borderRadius: 24, backgroundColor: t.surface }]}>
          <Icon name="grid" size={20} color={t.primary} />
        </Pressable>
      </Row>
    </LinearGradient>
  );
}

export interface NextUp {
  kind: string;
  title: string;
  day?: string;
  time?: string;
  icon: IconName;
  go: () => void;
}
/** The one thing to do next. */
export function NextUpCard({ next }: { next: NextUp }) {
  return (
    <Pressable accessibilityRole="button" onPress={press(next.kind, next.go)} style={({ pressed }) => pressed && { opacity: 0.9 }}>
      <LinearGradient colors={['#3F70A0', '#2F5F8F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.next}>
        <View style={st.nextIcon}>
          <Icon name={next.icon} size={24} color="#2F5F8F" />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Txt variant="caption" style={{ color: '#E3F3FD' }}>
            {next.kind}
          </Txt>
          <Txt variant="bodyStrong" numberOfLines={2} style={{ color: '#FFFFFF', fontSize: 16 }}>
            {next.title}
          </Txt>
          {next.day || next.time ? (
            <Row style={{ gap: 14, marginTop: 3 }}>
              {next.day ? <Small icon="calendar" text={next.day} /> : null}
              {next.time ? <Small icon="clock" text={next.time} /> : null}
            </Row>
          ) : null}
        </View>
        <View style={st.arrow}>
          <Icon name="arrow" size={17} color="#2F5F8F" />
        </View>
      </LinearGradient>
    </Pressable>
  );
}
const Small = ({ icon, text }: { icon: IconName; text: string }) => (
  <Row style={{ gap: 5 }}>
    <Icon name={icon} size={14} color="#FFFFFF" />
    <Txt variant="caption" style={{ color: '#FFFFFF' }}>
      {text}
    </Txt>
  </Row>
);

export interface Stat {
  label: string;
  value: string | number;
  icon: IconName;
  go: () => void;
}
const TINT = [
  ['#E1F2FD', '#0A5F93'],
  ['#E3F6EE', '#066A4E'],
  ['#FFF1DD', '#8A4B08'],
] as const;
/** Three numbers of today. Each one opens its list. */
export function StatTiles({ stats }: { stats: Stat[] }) {
  return (
    <Row style={{ gap: 10 }}>
      {stats.slice(0, 3).map((s, i) => (
        <Pressable key={s.label} accessibilityRole="button" accessibilityLabel={`${s.label}, ${s.value}`} onPress={press(s.label, s.go)} style={({ pressed }) => [st.stat, { backgroundColor: TINT[i][0], opacity: pressed ? 0.8 : 1 }]}>
          <Icon name={s.icon} size={20} color={TINT[i][1]} />
          <Txt variant="title" numberOfLines={1} adjustsFontSizeToFit style={{ marginTop: 8 }}>
            {s.value}
          </Txt>
          <Txt variant="caption" tone="muted" numberOfLines={1} style={{ fontSize: 12 }}>
            {s.label}
          </Txt>
        </Pressable>
      ))}
    </Row>
  );
}

export interface Shortcut {
  /** The OS page behind it, for the button guide. */
  to?: string;
  key: string;
  label: string;
  icon: IconName;
  badge?: number;
  onPress: () => void;
}
/** Icon boxes, four in a row. */
export function QuickTiles({ items }: { items: Shortcut[] }) {
  const t = useTheme();
  return (
    <View style={st.grid}>
      {items.map((s) => (
        <Pressable key={s.key} accessibilityRole="button" accessibilityLabel={s.badge ? `${s.label}, ${s.badge} new` : s.label} onPress={press(s.label, s.onPress, { to: s.to })} style={({ pressed }) => [st.tile, { opacity: pressed ? 0.7 : 1 }]}>
          <View style={[st.tileIcon, { backgroundColor: t.primary }]}>
            <Icon name={s.icon} size={24} color="#FFFFFF" />
            {s.badge ? (
              <View style={st.count}>
                <Txt style={st.countText}>{s.badge > 99 ? '99+' : s.badge}</Txt>
              </View>
            ) : null}
          </View>
          <Txt variant="caption" numberOfLines={2} style={st.tileLabel}>
            {s.label}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

/** One line per area; a tap opens the details under it. Keeps the home screen short. */
export function Fold({ title, summary, icon, open: startOpen = false, action, onAction, children }: { title: string; summary?: string; icon: IconName; open?: boolean; action?: string; onAction?: () => void; children: ReactNode }) {
  const t = useTheme();
  const [open, setOpen] = useState(startOpen);
  return (
    <View style={{ gap: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={press(title, () => setOpen(!open))} style={({ pressed }) => [st.fold, { backgroundColor: t.surface, borderColor: t.border, opacity: pressed ? 0.85 : 1 }]}>
        <View style={[st.foldIcon, { backgroundColor: t.primary }]}>
          <Icon name={icon} size={19} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt variant="bodyStrong">{title}</Txt>
          {summary ? (
            <Txt variant="caption" tone="muted" numberOfLines={1}>
              {summary}
            </Txt>
          ) : null}
        </View>
        <Icon name={open ? 'up' : 'down'} size={18} color={t.textMuted} />
      </Pressable>
      {open ? (
        <>
          {children}
          {action ? <Button small title={action} kind="secondary" onPress={() => onAction?.()} /> : null}
        </>
      ) : null}
    </View>
  );
}

const shadow = { shadowColor: '#2F5F8F', shadowOpacity: 0.1, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 2 } as const;
const st = StyleSheet.create({
  header: { paddingHorizontal: space.xl, paddingBottom: 22, borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
  avatar: { padding: 2, borderRadius: 26, backgroundColor: '#FFFFFF' },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  count: { position: 'absolute', right: -4, top: -4, minWidth: 19, height: 19, borderRadius: 10, paddingHorizontal: 4, backgroundColor: '#D11A2A', borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  countText: { color: '#FFFFFF', fontSize: 10, lineHeight: 13, fontWeight: '700' },
  search: { flex: 1, height: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  next: { borderRadius: 26, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14, ...shadow, shadowOpacity: 0.24 },
  nextIcon: { width: 50, height: 50, borderRadius: 17, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  arrow: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  stat: { flex: 1, minWidth: 0, borderRadius: 20, padding: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 },
  tile: { width: '25%', alignItems: 'center', paddingHorizontal: 3 },
  tileIcon: { width: 56, height: 56, borderRadius: 19, alignItems: 'center', justifyContent: 'center', ...shadow },
  tileLabel: { marginTop: 7, fontSize: 12, lineHeight: 15, fontWeight: '600', textAlign: 'center' },
  fold: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 22, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 13, ...shadow, shadowOpacity: 0.06 },
  foldIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
