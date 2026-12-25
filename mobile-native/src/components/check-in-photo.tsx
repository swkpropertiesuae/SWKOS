import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';

import { Button, Card, Row, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { radius, space, useTheme } from '@/lib/theme';

export interface Shot {
  photo: string;
  photo_token: string;
}

/** The check-in photo: front camera only, never the gallery, with the hand sign the server just picked. */
export function CheckInPhoto({ shot, onShot }: { shot: Shot | null; onShot: (s: Shot | null) => void }) {
  const t = useTheme();
  const cam = useRef<CameraView>(null);
  const [permission, ask] = useCameraPermissions();
  const [task, setTask] = useState<{ photo_token: string; pose: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [round, setRound] = useState(0);
  const taken = !!shot;
  const granted = !!permission?.granted;

  const again = useCallback(() => {
    onShot(null);
    setTask(null);
    setReady(false);
    setErr('');
    setRound((n) => n + 1);
  }, [onShot]);

  useEffect(() => {
    if (taken) {
      const timer = setTimeout(again, 4.5 * 60_000); // the server takes photos up to 5 minutes old
      return () => clearTimeout(timer);
    }
    if (!granted) return;
    let alive = true;
    api<{ photo_token: string; pose: string }>('/attendance/photo-task')
      .then((r) => alive && setTask(r))
      .catch((e: Error) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
  }, [taken, granted, round, again]);

  const snap = async () => {
    if (!task) return;
    setBusy(true);
    try {
      const pic = await cam.current?.takePictureAsync({ quality: 0.8 });
      if (!pic) throw new Error('The camera gave no photo. Try again.');
      const ref = await ImageManipulator.manipulate(pic.uri).resize({ width: 640 }).renderAsync();
      const out = await ref.saveAsync({ compress: 0.8, format: SaveFormat.JPEG, base64: true });
      if (!out.base64) throw new Error('The photo could not be read. Try again.');
      onShot({ photo: out.base64, photo_token: task.photo_token });
    } catch (e) {
      warn();
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (shot)
    return (
      <Card>
        <Row style={{ alignItems: 'center', gap: space.md }}>
          <Image source={{ uri: `data:image/jpeg;base64,${shot.photo}` }} accessibilityLabel="Your check-in photo" style={styles.thumb} contentFit="cover" />
          <View style={{ flex: 1, gap: 8 }}>
            <Txt variant="bodyStrong">Photo ready</Txt>
            <Button title="Take it again" kind="secondary" small onPress={again} style={{ alignSelf: 'flex-start' }} />
          </View>
        </Row>
      </Card>
    );
  if (permission && !granted)
    return (
      <Card>
        <View style={{ gap: space.md }}>
          <Txt variant="bodyStrong">Check-in needs a photo of you, taken now.</Txt>
          <Button title={permission.canAskAgain ? 'Allow the camera' : 'Open the phone settings'} onPress={() => void (permission.canAskAgain ? ask() : Linking.openSettings())} />
        </View>
      </Card>
    );
  return (
    <Card>
      <View style={{ gap: space.md }}>
        <Txt variant="body">
          {task ? 'Show your face and ' : 'Starting the camera…'}
          {task ? <Txt variant="bodyStrong" style={{ color: t.primary }}>{task.pose}</Txt> : null}
        </Txt>
        {err ? (
          <>
            <Txt variant="body" style={{ color: t.danger }}>{err}</Txt>
            <Button title="Try again" kind="secondary" onPress={again} />
          </>
        ) : (
          <>
            <View style={styles.viewport}>
              {granted ? <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="front" mirror onCameraReady={() => setReady(true)} /> : <ActivityIndicator color={t.primary} />}
            </View>
            <Button title="Take the photo" icon="me" loading={busy} disabled={!task || !ready} onPress={() => void snap()} />
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 76, height: 92, borderRadius: radius.md },
  viewport: { width: '100%', aspectRatio: 0.85, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#D3E4F0', alignItems: 'center', justifyContent: 'center' },
});
