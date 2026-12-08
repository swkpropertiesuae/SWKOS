import { Image } from 'expo-image';
import { useDeferredValue, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, Chip, Field, Row, Txt } from '@/components/ui';
import { COMPANY } from '@/lib/config';
import { buildQrSvgDataUri } from '@/lib/qr-svg';
import { Brand, space, useTheme } from '@/lib/theme';

const PRESETS = [
  { label: 'WhatsApp office', value: `https://wa.me/${COMPANY.whatsapp}` },
  { label: 'Website', value: COMPANY.website },
  { label: 'Call office', value: COMPANY.phoneHref },
  { label: 'Email', value: `mailto:${COMPANY.email}` },
];

/** Branded QR rendered natively as a single crisp SVG vector (zero multi-thousand-View lag). */
export default function QrGenerator() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [text, setText] = useState<string>(PRESETS[0].value);
  const deferredText = useDeferredValue(text);

  const qr = useMemo(
    () => buildQrSvgDataUri(deferredText, { errorCorrectionLevel: 'H', darkColor: Brand.navy, lightColor: '#ffffff', margin: 2 }),
    [deferredText],
  );

  const box = Math.max(180, Math.min(260, width - 96));
  const logo = box * 0.22;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: Math.max(40, insets.bottom + space.xl) }}
        keyboardShouldPersistTaps="handled">
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          {PRESETS.map((p) => (
            <Chip key={p.label} label={p.label} selected={text === p.value} onPress={() => setText(p.value)} />
          ))}
        </Row>
        <Field label="Link or text" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} multiline maxLength={900} />
        <Card style={{ alignItems: 'center', backgroundColor: '#ffffff' }}>
          {qr ? (
            <View style={{ width: box, height: box }} accessibilityLabel={`QR code for ${deferredText}`}>
              <Image source={{ uri: qr.uri }} style={{ width: box, height: box }} contentFit="contain" />
              <View style={{ position: 'absolute', left: (box - logo) / 2, top: (box - logo) / 2, width: logo, height: logo, borderRadius: 12, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' }}>
                <Image source={require('@/../assets/brand/mark.png')} style={{ width: logo * 0.8, height: logo * 0.8 }} contentFit="contain" />
              </View>
            </View>
          ) : (
            <Txt style={{ color: '#475b75' }}>Enter a link or text.</Txt>
          )}
          <Txt variant="caption" style={{ color: '#475b75', marginTop: space.md }}>
            SWK Properties · scan with any phone camera
          </Txt>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
