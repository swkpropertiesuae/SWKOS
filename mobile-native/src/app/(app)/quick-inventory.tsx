import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Button, Card, Chip, DateField, Field, Row, success, Txt, warn } from '@/components/ui';
import { api, uploadForm } from '@/lib/api';
import { radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

const DEPTS = [
  { id: 'Off-Plan', label: 'Off-plan' },
  { id: 'Secondary', label: 'For sale' },
  { id: 'Leasing', label: 'For rent' },
] as const;
const PROP_TYPES = ['Apartment', 'Villa', 'Townhouse', 'Penthouse', 'Studio', 'Office', 'Retail'] as const;
const EMPTY = { title: '', community: '', developer: '', building: '', price: '', bedrooms: '', bathrooms: '', size_sqft: '', payment_plan: '', handover: '', permit_no: '', description: '' };

type Saved = {
  record: { title: string };
  approval: unknown;
  website: { error?: string; listing?: { liveUrl: string }; deploy?: { status?: string } | null } | null;
};

function outcome({ approval, website }: Saved): string {
  if (approval) return 'It is with the Manager now, then the Owner. After both approve, it goes on the website.';
  if (!website) return 'It is saved in SWK OS and not on the website.';
  if (website.error) return `It is saved in SWK OS. ${website.error}`;
  const sent = website.deploy?.status === 'deployed' || website.deploy?.status === 'unchanged';
  return sent ? `Sent to the website. The page opens in a few minutes:\n${website.listing?.liveUrl}` : 'It is saved, and waits for the website. Website Studio in SWK OS says why.';
}

export default function QuickInventoryScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { data: access } = useApi<{ canPublish: boolean }>('/api/website/access');
  const [department, setDepartment] = useState<(typeof DEPTS)[number]['id']>('Off-Plan');
  const [propertyType, setPropertyType] = useState<string>('Apartment');
  const [f, setF] = useState(EMPTY);
  const [permitExpiry, setPermitExpiry] = useState('');
  const [permitChecked, setPermitChecked] = useState(false);
  const [photos, setPhotos] = useState<DocumentPicker.DocumentPickerAsset[]>([]);
  const [toWebsite, setToWebsite] = useState(true);
  const [saving, setSaving] = useState(false);

  const offPlan = department === 'Off-Plan';
  const field = (k: keyof typeof EMPTY) => ({ value: f[k], onChangeText: (v: string) => setF((s) => ({ ...s, [k]: v })) });
  const number = (k: keyof typeof EMPTY) => ({ ...field(k), keyboardType: 'numeric' as const });
  const publishing = toWebsite && !!access?.canPublish;
  const missing =
    f.title.trim().length < 3 ? 'Enter the name'
    : f.community.trim().length < 2 ? 'Enter the community'
    : !(Number(f.price.replace(/[^0-9.]/g, '')) > 0) ? 'Enter the price'
    : !offPlan && permitExpiry && !/^\d{4}-\d{2}-\d{2}$/.test(permitExpiry) ? 'Check the permit date'
    : publishing && !f.bedrooms.trim() && !['Studio', 'Office', 'Retail'].includes(propertyType) ? 'Enter the bedrooms'
    : publishing && !photos.length ? 'Add a photo'
    : publishing && !offPlan && !(f.permit_no.trim() && permitExpiry && permitChecked) ? 'Enter and check the permit'
    : '';

  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: 'image/*', multiple: true, copyToCacheDirectory: true });
    if (!r.canceled) setPhotos((p) => [...p, ...(r.assets ?? [])].slice(0, 20));
  };

  const save = async () => {
    setSaving(true);
    try {
      const { urls } = photos.length
        ? await uploadForm<{ urls: string[] }>('/api/website/upload-listing-photo', photos.map((a) => ({ uri: a.uri, name: a.name || 'photo.jpg', mimeType: a.mimeType, size: a.size, file: a.file })))
        : { urls: [] };
      const text = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
      const saved = await api<Saved>('/api/website/quick-inventory', {
        body: {
          ...text,
          price: f.price.replace(/[^0-9.]/g, ''),
          size_sqft: f.size_sqft.replace(/[^0-9.]/g, '') || undefined,
          department,
          property_type: propertyType,
          ...(offPlan
            ? { permit_no: undefined }
            : { payment_plan: undefined, handover: undefined, developer: undefined, permit_expiry: permitExpiry || undefined, permit_verified: permitChecked }),
          photos: urls,
          submit_for_website: toWebsite,
        },
      });
      success();
      Alert.alert('Saved', outcome(saved), [{ text: 'Done', onPress: () => router.back() }]);
    } catch (err) {
      warn();
      Alert.alert('Could not save it', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: Math.max(64, insets.bottom + 48) }}>
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          {DEPTS.map((d) => (
            <Chip key={d.id} label={d.label} selected={department === d.id} onPress={() => setDepartment(d.id)} />
          ))}
        </Row>

        <Field label={offPlan ? 'Project name *' : 'Title *'} {...field('title')} placeholder={offPlan ? 'e.g. Binghatti Hills' : 'e.g. 2 bedroom apartment near the metro'} maxLength={180} />
        {offPlan ? <Field label="Developer" {...field('developer')} placeholder="e.g. Danube Properties" maxLength={120} /> : null}
        <Field label="Community *" {...field('community')} placeholder="e.g. Business Bay" maxLength={120} />
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          {PROP_TYPES.map((p) => (
            <Chip key={p} label={p} selected={propertyType === p} onPress={() => setPropertyType(p)} />
          ))}
        </Row>

        <Row style={{ gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Field label={department === 'Leasing' ? 'Rent per year, AED *' : offPlan ? 'Price from, AED *' : 'Price, AED *'} {...number('price')} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Size in sq ft" {...number('size_sqft')} />
          </View>
        </Row>
        <Row style={{ gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Field label="Bedrooms" {...number('bedrooms')} placeholder="0 = studio" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Bathrooms" {...number('bathrooms')} />
          </View>
        </Row>

        {offPlan ? (
          <Row style={{ gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Field label="Payment plan" {...field('payment_plan')} placeholder="e.g. 60/40" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Handover" {...field('handover')} placeholder="e.g. Q4 2029" />
            </View>
          </Row>
        ) : (
          <Card>
            <View style={{ gap: space.md }}>
              <Field label="Trakheesi permit number" {...number('permit_no')} />
              <DateField label="Permit valid until" value={permitExpiry} onChange={setPermitExpiry} />
              <Row style={{ justifyContent: 'space-between', gap: space.md }}>
                <Txt variant="caption" style={{ flex: 1 }}>I checked this permit in Trakheesi. It is active and it is for this home.</Txt>
                <Switch accessibilityLabel="I checked this permit in Trakheesi" value={permitChecked} onValueChange={setPermitChecked} trackColor={{ true: t.primary, false: t.border }} />
              </Row>
            </View>
          </Card>
        )}

        <Button kind="secondary" icon="paperclip" title={photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'}. Add more` : 'Add photos'} onPress={pick} />
        {photos.length ? <Button kind="ghost" small title="Remove the photos" onPress={() => setPhotos([])} /> : null}
        <Field label="Building" {...field('building')} maxLength={120} />
        <Field label="Description" {...field('description')} multiline />

        <Card>
          <Row style={{ justifyContent: 'space-between', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Txt variant="field">Show it on swkpropertiesuae.com</Txt>
              {access && !access.canPublish ? <Txt variant="caption" tone="muted">The Manager and the Owner approve it first.</Txt> : null}
            </View>
            <Switch accessibilityLabel="Show it on the website" value={toWebsite} onValueChange={setToWebsite} trackColor={{ true: t.primary, false: t.border }} />
          </Row>
        </Card>

        <Button
          title={missing || (!toWebsite ? 'Save in SWK OS' : publishing ? 'Publish to website' : 'Save and send for approval')}
          icon="checkCircle"
          loading={saving}
          disabled={!!missing}
          onPress={save}
          style={{ borderRadius: radius.md }}
        />
      </KeyboardScroll>
    </View>
  );
}
