import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, View } from 'react-native';

import { Avatar, Divider, Empty, Header, ListRow, Loading, SearchBar } from '@/components/ui';
import { apiPost, errorText } from '@/lib/api';
import { space, useTheme } from '@/lib/theme';
import type { Person } from '@/lib/types';
import { useApi } from '@/lib/use-api';

export default function NewChat() {
  const t = useTheme();
  const people = useApi<Person[]>('/api/chat/people');
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (people.data ?? []).filter((p) => !s || `${p.name} ${p.designation ?? ''}`.toLowerCase().includes(s));
  }, [people.data, q]);

  const open = async (p: Person) => {
    try {
      const r = await apiPost<{ id: number }>('/api/chat/threads', { user_ids: [p.id] });
      router.replace(`/chat/${r.id}`);
    } catch (e) {
      Alert.alert('Could not open chat', errorText(e));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header title="New chat" subtitle={`${people.data?.length ?? 0} people`} onBack={() => router.back()} />
      <View style={{ padding: space.lg }}>
        <SearchBar value={q} onChangeText={setQ} placeholder="Search people" />
      </View>
      {people.loading ? (
        <Loading />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(p) => String(p.id)}
          ItemSeparatorComponent={() => <Divider />}
          ListEmptyComponent={<Empty icon="team" title="Nobody found" />}
          renderItem={({ item }) => (
            <ListRow title={item.name} subtitle={item.designation || 'SWK team'} left={<Avatar name={item.name} online={item.online} />} onPress={() => void open(item)} />
          )}
        />
      )}
    </View>
  );
}
