import { Image, type ImageProps } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { getAuthToken, nativeClientHeaders } from '@/lib/api';
import { getActiveApiBaseUrl } from '@/lib/config';

/** A picture from the SWK server that only a signed-in person may open. */
export function AuthImage({ path, ...props }: Omit<ImageProps, 'source'> & { path: string }) {
  const uri = `${getActiveApiBaseUrl()}${path}`;
  const headers = { ...nativeClientHeaders(), Authorization: `Bearer ${getAuthToken()}` };
  const [blob, setBlob] = useState('');
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let url = '';
    let live = true;
    void fetch(uri, { headers })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (b && live) setBlob((url = URL.createObjectURL(b)));
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the headers follow the sign-in, not the picture
  }, [uri]);
  return <Image {...props} source={Platform.OS === 'web' ? blob || undefined : { uri, headers }} cachePolicy="memory" transition={150} />;
}
