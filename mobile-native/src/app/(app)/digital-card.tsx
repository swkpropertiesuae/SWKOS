import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { Button, Row, success, Txt } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { COMPANY } from '@/lib/config';
import { Brand, radius, space, useTheme } from '@/lib/theme';

export default function DigitalCardScreen() {
  const t = useTheme();
  const { user } = useAuth();
  const [qrUri, setQrUri] = useState<string | null>(null);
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

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(vcard, {
      width: 280,
      margin: 1,
      color: { dark: '#061428', light: '#F4F7FB' },
    })
      .then((u) => {
        if (active) setQrUri(u);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [vcard]);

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
      contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 60 }}>
      {/* Corporate Midnight Navy & Glacial Chrome NFC Card Preview */}
      <View style={styles.luxuryCard}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View>
            <Text style={styles.wordmark}>SWK PROPERTIES</Text>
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
          {qrUri ? (
            <Image source={{ uri: qrUri }} style={{ width: 170, height: 170 }} contentFit="contain" />
          ) : (
            <Txt variant="caption" style={{ color: '#061428' }}>
              Generating QR…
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
        <Button title="Share Digital Card Link" icon="send" kind="primary" onPress={() => void onShare()} />
        <Button
          title={copied ? 'Card URL Copied ✓' : 'Copy NFC Card URL'}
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
    padding: 24,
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
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 3,
  },
  subWordmark: {
    color: '#9ec5e6',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: 3,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(94, 158, 210, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(184, 216, 244, 0.40)',
  },
  badgeText: {
    color: '#dcebfb',
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1.2,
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
