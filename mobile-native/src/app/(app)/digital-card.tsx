import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Row, success, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { COMPANY } from '@/lib/config';
import { buildQrSvgDataUri } from '@/lib/qr-svg';
import { Brand, radius, space, useTheme } from '@/lib/theme';

export default function DigitalCardScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);

  const fullName = user?.name || 'SWK Property Advisor';
  const roleLabel = user?.designation || 'Real Estate Advisory';
  const phone = user?.phone || COMPANY.phone;
  const email = user?.email || COMPANY.email;
  const vcard = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${fullName}`,
    `ORG:${COMPANY.legalName}`,
    `TITLE:${roleLabel}`,
    `TEL;TYPE=WORK,VOICE:${phone}`,
    `EMAIL;TYPE=WORK:${email}`,
    `URL:${COMPANY.website}`,
    `ADR;TYPE=WORK:;;${COMPANY.address};Dubai;;UAE`,
    'END:VCARD',
  ].join('\n');
  const shareText = `${fullName}\n${roleLabel} · ${COMPANY.legalName}\nPhone: ${phone}\nEmail: ${email}\n${COMPANY.website}`;

  const qr = useMemo(
    () => buildQrSvgDataUri(vcard, { errorCorrectionLevel: 'M', darkColor: '#061428', lightColor: '#F4F7FB', margin: 1 }),
    [vcard],
  );

  const onShare = async () => {
    await Share.share({
      title: `${fullName} — SWK Properties Digital Card`,
      message: shareText,
      url: COMPANY.website,
    }).catch(() => {});
  };

  const onCopy = async () => {
    await Clipboard.setStringAsync(shareText);
    success();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: Math.max(40, insets.bottom + space.xl) }}>
      {/* Corporate Midnight Navy & Glacial Chrome NFC Card Preview */}
      <View style={styles.luxuryCard}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: space.sm }}>
          <View style={{ flex: 1, flexShrink: 1 }}>
            <Text style={styles.wordmark} numberOfLines={1} adjustsFontSizeToFit>
              SWK PROPERTIES
            </Text>
            <Text style={styles.subWordmark}>REAL ESTATE BROKERAGE L.L.C · DUBAI</Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>NFC · DIGITAL</Text>
          </View>
        </Row>

        <View style={styles.chromeRule} />

        <View style={{ gap: 4 }}>
          <Text style={styles.name}>{user?.name || 'SWK Property Advisor'}</Text>
          <Text style={styles.role}>{(user?.designation || 'Real Estate Advisory').toUpperCase()}</Text>
        </View>

        <View style={styles.qrFrame}>
          {qr ? (
            <Image source={{ uri: qr.uri }} style={{ width: 176, height: 176 }} contentFit="contain" accessibilityLabel={`vCard QR code for ${fullName}`} />
          ) : (
            <Txt variant="caption" style={{ color: '#061428' }}>
              QR unavailable
            </Txt>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.contactLine}>{user?.phone || COMPANY.phone}</Text>
          <Text style={styles.contactMuted}>{user?.email || COMPANY.email}</Text>
          <Text style={styles.licenceLine}>
            {COMPANY.licence} · Al Saqr Business Tower, SZR, Dubai
          </Text>
        </View>
      </View>

      <View style={{ gap: space.sm }}>
        <Button title="Share Digital Card" icon="send" kind="primary" onPress={() => void onShare()} />
        <Button
          title={copied ? 'Contact Details Copied ✓' : 'Copy Contact Details'}
          icon="globe"
          kind="secondary"
          onPress={() => void onCopy()}
        />
      </View>

      <Txt variant="caption" tone="muted" style={{ textAlign: 'center' }}>
        Clients can scan this QR or tap your SWK Corporate Midnight Navy NFC card to save your contact directly to iPhone or Android Contacts.
      </Txt>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  luxuryCard: {
    backgroundColor: Brand.navy,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(94, 158, 210, 0.42)',
    gap: 18,
    shadowColor: '#040e1e',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.34,
    shadowRadius: 24,
    elevation: 10,
  },
  wordmark: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 2.2,
  },
  subWordmark: {
    color: '#9ec5e6',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 3,
  },
  badge: {
    flexShrink: 0,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(94, 158, 210, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(184, 216, 244, 0.40)',
  },
  badgeText: {
    color: '#dcebfb',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
  },
  chromeRule: {
    height: 1,
    backgroundColor: 'rgba(94, 158, 210, 0.36)',
  },
  name: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  role: {
    color: '#9ec5e6',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  qrFrame: {
    alignSelf: 'center',
    padding: 14,
    borderRadius: 18,
    backgroundColor: '#f4f7fb',
    borderWidth: 1,
    borderColor: 'rgba(94, 158, 210, 0.45)',
  },
  footer: {
    gap: 3,
    alignItems: 'center',
  },
  contactLine: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  contactMuted: {
    color: '#b8d8f4',
    fontSize: 12,
  },
  licenceLine: {
    color: '#7da5c9',
    fontSize: 10,
    marginTop: 4,
    textAlign: 'center',
  },
});
