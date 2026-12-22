import { uuid } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { secure } from './secure';

const K_DEVICE = 'swk.device';

/** Sent with every password sign-in, so the Owner can see, approve and block this phone. The id is random, made once per install and holds no hardware number. */
export async function signInDevice() {
  let id = await secure.get(K_DEVICE).catch(() => null);
  if (!id) {
    id = `${Platform.OS}-${uuid.v4()}`;
    await secure.set(K_DEVICE, id).catch(() => {});
  }
  return {
    device_id: id,
    device_name: [Device.manufacturer, Device.modelName].filter(Boolean).join(' ').slice(0, 120),
    platform: Platform.OS,
    app_version: String(Constants.expoConfig?.version ?? '').slice(0, 40),
  };
}
