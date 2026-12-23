import { View } from 'react-native';

import { QuickTiles } from '@/components/home-parts';
import { KeyboardScroll } from '@/components/keyboard-scroll';
import { OsOptions } from '@/components/os-options';
import { SectionHeader } from '@/components/ui';
import { useShortcuts } from '@/lib/shortcuts';
import { space, useTheme } from '@/lib/theme';

/** Everything this person can open: the daily shortcuts, then the same menu as the website. */
export default function OptionsScreen() {
  const t = useTheme();
  const shortcuts = useShortcuts();
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, paddingBottom: 60 }}>
      <OsOptions>
        <View>
          <SectionHeader title="Most used" />
          <QuickTiles items={shortcuts} />
        </View>
      </OsOptions>
    </KeyboardScroll>
  );
}
