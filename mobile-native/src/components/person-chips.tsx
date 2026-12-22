import { ScrollView } from 'react-native';

import { Chip } from '@/components/ui';

/** Pick one person from a sideways list. Shows nothing when there is nobody to choose. */
export function PersonChips({ people, value, all, onChange }: { people: { id: number; name: string }[]; value: number | null; all?: string; onChange: (id: number | null) => void }) {
  if (!people.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingRight: 16 }}>
      {all ? <Chip label={all} selected={value === null} onPress={() => onChange(null)} /> : null}
      {people.map((p) => (
        <Chip key={p.id} label={p.name} selected={value === p.id} onPress={() => onChange(p.id)} />
      ))}
    </ScrollView>
  );
}
