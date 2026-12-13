import { useEffect } from 'react';
import { Alert, Linking, Pressable, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Txt } from '@/components/ui';
import { useApi } from '@/lib/use-api';
import { radius, space, useTheme } from '@/lib/theme';

export interface UpdateStatus {
  latestBuild: number | null;
  myBuild: number | null;
  needsUpdate: boolean;
  downloadUrl: string;
}

const PATH = '/api/inside/update-status';
/** Ask again at most every 6 hours while the app stays open; the banner under You stays until the update is installed. */
const ASK_EVERY_MS = 6 * 60 * 60 * 1000;
let lastAskedAt = 0;

export function useUpdateStatus() {
  return useApi<UpdateStatus>(PATH, { pollMs: 60 * 60_000 }).data;
}

const openDownload = (url: string) => void Linking.openURL(url);

/** A one-tap question when a newer SWK Inside is ready: "Update now" opens the download page. */
export function UpdatePrompt() {
  const status = useUpdateStatus();
  useEffect(() => {
    if (!status?.needsUpdate) return;
    if (Date.now() - lastAskedAt < ASK_EVERY_MS) return;
    lastAskedAt = Date.now();
    // Let the first screen settle before asking.
    const timer = setTimeout(() => {
      Alert.alert(
        'Update SWK Inside',
        'A new version of SWK Inside is ready. Updating keeps calls and messages working. Your chats and settings stay as they are.',
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Update now', onPress: () => openDownload(status.downloadUrl) },
        ],
      );
    }, 2500);
    return () => clearTimeout(timer);
  }, [status]);
  return null;
}

/** Banner for the You screen while an update is waiting. */
export function UpdateBanner() {
  const t = useTheme();
  const status = useUpdateStatus();
  if (!status?.needsUpdate) return null;
  return (
    <Pressable
      onPress={() => openDownload(status.downloadUrl)}
      accessibilityRole="button"
      accessibilityLabel="Update SWK Inside"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        marginHorizontal: space.lg,
        marginTop: space.md,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: t.brand,
        opacity: pressed ? 0.9 : 1,
      })}>
      <Icon name="download" size={22} color="#ffffff" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt variant="label" style={{ color: '#ffffff' }}>
          Update available
        </Txt>
        <Txt variant="small" style={{ color: '#e6eef7' }} numberOfLines={2}>
          Tap to download the new SWK Inside. Your chats and settings stay as they are.
        </Txt>
      </View>
    </Pressable>
  );
}
