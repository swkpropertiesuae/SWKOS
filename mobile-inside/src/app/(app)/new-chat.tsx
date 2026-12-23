import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SirenFilterPills } from '@/components/siren-ui';
import { Avatar, Empty, ErrorNote, Header, Loading, tap } from '@/components/ui';
import { apiPost, errorText } from '@/lib/api';
import { Brand, font, useTheme } from '@/lib/theme';
import type { Person } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type Mode = 'dm' | 'group';

export default function NewChat() {
  const t = useTheme();
  const people = useApi<Person[]>('/api/chat/people');
  const [mode, setMode] = useState<Mode>('dm');
  const [q, setQ] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const [pickedIds, setPickedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (people.data ?? []).filter((p) => !s || `${p.name} ${p.designation ?? ''}`.toLowerCase().includes(s));
  }, [people.data, q]);

  const openDirect = async (p: Person) => {
    if (busy) return;
    setBusy(true);
    tap();
    try {
      const r = await apiPost<{ id: number }>('/api/chat/threads', { user_ids: [p.id] });
      router.replace(`/chat/${r.id}`);
    } catch (e) {
      Alert.alert('Could not open chat', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleMember = (p: Person) => {
    tap();
    setPickedIds((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]));
  };

  const createGroup = async () => {
    if (!groupTitle.trim()) {
      Alert.alert('Group name needed', 'Enter a group subject (e.g. Marina Villa Deal Room).');
      return;
    }
    if (pickedIds.length === 0) {
      Alert.alert('Add participants', 'Select at least one colleague for this group.');
      return;
    }
    setBusy(true);
    tap();
    try {
      const r = await apiPost<{ id: number }>('/api/chat/threads', {
        title: groupTitle.trim(),
        kind: 'group',
        user_ids: pickedIds,
      });
      router.replace(`/chat/${r.id}`);
    } catch (e) {
      Alert.alert('Could not create group', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header
        title={mode === 'group' ? 'New Group Chat' : 'New Chat'}
        subtitle={`${people.data?.length ?? 0} SWK colleagues`}
        onBack={() => router.back()}
      />

      <View style={{ paddingTop: 10 }}>
        <SirenFilterPills<Mode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'dm', label: '1:1 Direct Chat', icon: 'chat' },
            { value: 'group', label: 'New Group', icon: 'team' },
          ]}
        />
      </View>

      <View style={{ paddingHorizontal: 18, paddingTop: 10, gap: 10 }}>
        {mode === 'group' ? (
          <View style={styles.card}>
            <TextInput
              value={groupTitle}
              onChangeText={setGroupTitle}
              placeholder="Group subject (e.g. Downtown Off-Plan Deal Room)"
              placeholderTextColor="#98A9B4"
              style={styles.input}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
              <Text style={styles.helperText}>{pickedIds.length} colleague(s) selected</Text>
              <Pressable
                disabled={busy || pickedIds.length === 0}
                onPress={() => void createGroup()}
                style={[styles.smallCreateBtn, (busy || pickedIds.length === 0) && { opacity: 0.45 }]}
              >
                <Text style={styles.smallCreateBtnText}>{busy ? 'Creating…' : 'Create Group ✓'}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.searchBox}>
          <Icon name="search" size={18} color="#697A86" />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search colleagues by name or role…"
            placeholderTextColor="#98A9B4"
            style={styles.searchInput}
          />
        </View>
      </View>

      {people.loading && !people.data ? (
        <Loading />
      ) : people.error && !people.data ? (
        <ErrorNote text={people.error} onRetry={() => void people.reload()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(p) => String(p.id)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 80 }}
          ListEmptyComponent={<Empty icon="team" title="Nobody found" />}
          renderItem={({ item }) => {
            const selected = pickedIds.includes(item.id);
            return (
              <Pressable
                onPress={() => (mode === 'group' ? toggleMember(item) : void openDirect(item))}
                style={({ pressed }) => [
                  styles.contactRow,
                  selected && { borderColor: Brand.emerald, backgroundColor: '#EDF6FC' },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Avatar name={item.name} size={46} online={item.online} tone={Brand.emerald} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={styles.contactName}>
                    {item.name}
                  </Text>
                  <Text numberOfLines={1} style={styles.contactSub}>
                    {item.designation || 'SWK Team'}
                  </Text>
                </View>
                {mode === 'group' ? (
                  <Icon
                    name={selected ? 'checkCircle' : 'circle'}
                    size={22}
                    color={selected ? Brand.emerald : '#C4DAE8'}
                  />
                ) : (
                  <Icon name="chat" size={19} color={Brand.emerald} />
                )}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#DBE9F1',
  },
  helperText: {
    fontFamily: font.regular,
    fontSize: 13,
    color: '#596E7C',
  },
  input: {
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: '#F4F9FC',
    borderWidth: 1,
    borderColor: '#DBE9F1',
    paddingHorizontal: 14,
    fontFamily: font.regular,
    fontSize: 14,
    color: Brand.midnight,
  },
  smallCreateBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Brand.emerald,
  },
  smallCreateBtnText: {
    fontFamily: font.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  searchBox: {
    height: 46,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBE9F1',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontFamily: font.regular,
    fontSize: 14,
    color: Brand.midnight,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBE9F1',
  },
  contactName: {
    fontFamily: font.bold,
    fontSize: 15,
    color: Brand.midnight,
  },
  contactSub: {
    fontFamily: font.regular,
    fontSize: 13,
    color: '#697A86',
    marginTop: 2,
  },
});
