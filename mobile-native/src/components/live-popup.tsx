import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Row, Txt } from '@/components/ui';
import { api } from '@/lib/api';
import { onNewAlert } from '@/lib/notifications-engine';
import { openAlert } from '@/lib/os-nav';
import { space, useTheme } from '@/lib/theme';
import type { NotificationItem } from '@/lib/types';

/** A new alert in the middle of the screen, on any page. Warnings wait for an answer; the others close after nine seconds. */
export function LivePopup({ isOwner }: { isOwner: boolean }) {
  const t = useTheme();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const n = items[0];
  const next = () => setItems((a) => a.slice(1));
  const path = usePathname();

  // A chat that is already on the screen shows the new message itself.
  useEffect(() => onNewAlert((x) => /^\/enquiry\//.test(path) && x.href.endsWith(`?id=${path.split('/')[2]}`) ? undefined : setItems((a) => [...a, x].slice(-5))), [path]);
  useEffect(() => {
    if (!n || n.severity !== 'info') return;
    const id = setTimeout(next, 9000);
    return () => clearTimeout(id);
  }, [n]);

  if (!n) return null;
  const read = () => void api('/notifications', { body: { id: n.id } }).catch(() => {});
  const open = () => {
    read();
    setItems([]);
    openAlert(n.href, isOwner);
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={next}>
      <Pressable style={st.shade} onPress={next} accessibilityLabel="Close">
        <Pressable onPress={() => {}} accessibilityRole="alert" accessibilityViewIsModal style={[st.card, { backgroundColor: t.surface }]}>
          <View style={[st.icon, { backgroundColor: n.severity === 'critical' ? t.danger : t.primary }]}>
            <Icon name={n.severity === 'info' ? 'bell' : 'warning'} size={26} color="#FFFFFF" />
          </View>
          <Txt variant="h2" style={{ textAlign: 'center' }}>
            {n.title}
          </Txt>
          {n.body ? (
            <Txt tone="muted" numberOfLines={6} style={{ textAlign: 'center' }}>
              {n.body}
            </Txt>
          ) : null}
          <Row style={{ alignSelf: 'stretch', marginTop: space.sm }}>
            <Button title="Open" style={{ flex: 1 }} onPress={open} />
            <Button title={items.length > 1 ? `Next (${items.length - 1})` : 'Later'} kind="secondary" style={{ flex: 1 }} onPress={next} />
          </Row>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  shade: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: 'rgba(18, 37, 53, 0.38)' },
  card: { width: '100%', maxWidth: 380, borderRadius: 28, padding: 24, gap: space.md, alignItems: 'center' },
  icon: { width: 58, height: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
