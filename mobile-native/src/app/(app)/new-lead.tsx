import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Chip, Field, Row, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { CLIENT_FIELDS, isoDay, REQUIREMENT_FIELDS, SEGMENT_COLOR, SEGMENTS, type Segment } from '@/lib/segments';
import { space, useTheme } from '@/lib/theme';

// Mirrors ENQUIRY_CHANNELS in the web OS (src/lib/domain/workflow.ts).
const SOURCES = ['WhatsApp', 'Phone Call', 'Referral', 'Website', 'Walk-in (Al Saqr HQ)', 'Bayut', 'Property Finder', 'Dubizzle', 'Social Media', 'SWK Partner Relay'];

const FOLLOW_UPS = [
  ['Today', 0],
  ['Tomorrow', 1],
  ['In 3 days', 3],
  ['Next week', 7],
] as const;

function ChipRow({ label, options, value, onChange, color }: { label: string; options: readonly string[]; value: string; onChange: (v: string) => void; color?: (v: string) => string | undefined }) {
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="field">{label}</Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
        {options.map((o) => (
          <Chip key={o} label={o} selected={value === o} color={color?.(o)} onPress={() => onChange(value === o ? '' : o)} />
        ))}
      </ScrollView>
    </View>
  );
}

export default function NewLead() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [segment, setSegment] = useState<Segment | ''>('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [source, setSource] = useState('WhatsApp');
  const [area, setArea] = useState('');
  const [req, setReq] = useState<Record<string, string>>({});
  const [profile, setProfile] = useState<Record<string, string>>({});
  const [followUp, setFollowUp] = useState(isoDay(1));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!segment) {
      warn();
      return Alert.alert('Choose the business line', 'Is this enquiry Leasing, Off-Plan, Secondary or Commercial?');
    }
    if (!name.trim() || phone.replace(/\D/g, '').length < 7) {
      warn();
      return Alert.alert('Name and phone needed', 'Add the client name and a valid phone number.');
    }
    const beds = Number.parseInt(req.beds ?? '', 10);
    setBusy(true);
    try {
      await api('/crm/leads', {
        body: {
          contactName: name.trim(),
          contactPhone: phone.trim(),
          contactEmail: email.trim(),
          sourceChannel: source,
          segment,
          area: area.trim(),
          bedrooms: req.beds === 'Studio' ? 0 : Number.isFinite(beds) ? beds : undefined,
          requirements: { ...profile, ...req },
          nextFollowUp: followUp || undefined,
          notes: notes.trim(),
          sourcePage: 'swk-mobile-app',
        },
      });
      success();
      router.back();
    } catch (err) {
      warn();
      Alert.alert('Could not save enquiry', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, paddingTop: space.xxl, paddingBottom: Math.max(space.xxl, insets.bottom + space.xl), gap: space.lg }}
        keyboardShouldPersistTaps="handled">
        <Txt variant="title">New enquiry</Txt>

        <ChipRow
          label="Business line"
          options={SEGMENTS}
          value={segment}
          color={(s) => SEGMENT_COLOR[s as Segment]}
          onChange={(v) => {
            setSegment(v as Segment | '');
            setReq({});
          }}
        />

        <Field label="Client name" value={name} onChangeText={setName} textContentType="name" maxLength={160} />
        <Field label="Phone / WhatsApp" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+971 5x xxx xxxx" textContentType="telephoneNumber" maxLength={40} />
        <Field label="Email (optional)" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" textContentType="emailAddress" maxLength={160} />
        <ChipRow label="Source" options={SOURCES} value={source} onChange={(v) => setSource(v || source)} />
        {CLIENT_FIELDS.map((f) =>
          f.options ? (
            <ChipRow key={f.key} label={f.label} options={f.options} value={profile[f.key] || ''} onChange={(v) => setProfile((p) => ({ ...p, [f.key]: v }))} />
          ) : (
            <Field key={f.key} label={f.label} value={profile[f.key] || ''} onChangeText={(v) => setProfile((p) => ({ ...p, [f.key]: v }))} placeholder={f.placeholder} maxLength={80} />
          ),
        )}

        {segment ? (
          <View style={{ gap: space.lg }}>
            <Txt variant="label" tone="muted">
              {segment} requirement
            </Txt>
            <Field label="Preferred area / community" value={area} onChangeText={setArea} placeholder="e.g. Dubai Marina, JVC, Business Bay" maxLength={160} />
            {REQUIREMENT_FIELDS[segment].map((f) =>
              f.options ? (
                <ChipRow key={f.key} label={f.label} options={f.options} value={req[f.key] || ''} onChange={(v) => setReq((p) => ({ ...p, [f.key]: v }))} />
              ) : (
                <Field key={f.key} label={f.label} value={req[f.key] || ''} onChangeText={(v) => setReq((p) => ({ ...p, [f.key]: v }))} placeholder={f.placeholder} maxLength={120} />
              ),
            )}
          </View>
        ) : null}

        <View style={{ gap: space.sm }}>
          <Txt variant="field">First follow-up</Txt>
          <Row style={{ gap: space.xs, flexWrap: 'wrap' }}>
            {FOLLOW_UPS.map(([label, off]) => {
              const day = isoDay(off);
              return <Chip key={label} label={label} selected={followUp === day} onPress={() => setFollowUp(followUp === day ? '' : day)} />;
            })}
          </Row>
        </View>

        <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="View, floor, parking, pets, timeline…" multiline maxLength={2000} />
        <Button title="Save enquiry" loading={busy} onPress={save} />
        <Txt variant="caption" tone="faint" style={{ textAlign: 'center' }}>
          Logged to the CRM with PDPL consent tracking. Phone numbers stay masked for non-owners.
        </Txt>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
