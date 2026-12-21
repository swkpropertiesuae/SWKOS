import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Chip, Field, Row, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { radius, space, useTheme } from '@/lib/theme';

const DEPTS = ['Off-Plan', 'Secondary', 'Leasing'] as const;
const PROP_TYPES = ['Apartment', 'Villa', 'Townhouse', 'Penthouse', 'Studio', 'Office', 'Retail'] as const;

export default function QuickInventoryScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [department, setDepartment] = useState<(typeof DEPTS)[number]>('Off-Plan');
  const [propertyType, setPropertyType] = useState<string>('Apartment');
  const [title, setTitle] = useState('');
  const [community, setCommunity] = useState('');
  const [building, setBuilding] = useState('');
  const [price, setPrice] = useState('');
  const [bedrooms, setBedrooms] = useState('2');
  const [bathrooms, setBathrooms] = useState('2');
  const [sizeSqft, setSizeSqft] = useState('');
  const [paymentPlan, setPaymentPlan] = useState('60/40');
  const [handover, setHandover] = useState('Q4 2027');
  const [bayutId, setBayutId] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [followupNotes, setFollowupNotes] = useState('');
  const [submitForWebsite, setSubmitForWebsite] = useState(true);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!title.trim() || !community.trim() || !price.trim()) {
      warn();
      Alert.alert('Missing Details', 'Please enter Title, Community, and Price (AED).');
      return;
    }
    setSaving(true);
    try {
      await api('/api/website/quick-inventory', {
        body: {
          department,
          property_type: propertyType,
          title: title.trim(),
          community: community.trim(),
          building: building.trim() || undefined,
          price: Number(price.replace(/[^0-9.]/g, '')) || 0,
          bedrooms: Number(bedrooms) || 0,
          bathrooms: Number(bathrooms) || 0,
          size_sqft: Number(sizeSqft) || 0,
          payment_plan: department === 'Off-Plan' ? paymentPlan.trim() || undefined : undefined,
          handover: department === 'Off-Plan' ? handover.trim() || undefined : undefined,
          bayut_listing_id: bayutId.trim() || undefined,
          photos: photoUrl.trim() ? [photoUrl.trim()] : undefined,
          followup_notes: followupNotes.trim() || undefined,
          submit_for_website: submitForWebsite,
        },
      });
      success();
      Alert.alert(
        'Inventory Saved',
        submitForWebsite
          ? 'Added to SWK OS and sent for Manager (Haseeb) → Owner Website Approval.'
          : 'Added to SWK OS inventory.',
        [{ text: 'Done', onPress: () => router.back() }],
      );
    } catch (err) {
      warn();
      Alert.alert('Could not save inventory', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: Math.max(64, insets.bottom + 48) }}
        keyboardShouldPersistTaps="handled">
        <View>
          <Txt variant="title">Simple Add Inventory</Txt>
          <Txt variant="caption" tone="muted">
            Off-Plan, Secondary, or Leasing — synced live to SWK OS &amp; Website Approval Queue.
          </Txt>
        </View>

        <View style={{ gap: space.sm }}>
          <Txt variant="field">1. Department</Txt>
          <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
            {DEPTS.map((d) => (
              <Chip key={d} label={d} selected={department === d} onPress={() => setDepartment(d)} />
            ))}
          </Row>
        </View>

        <View style={{ gap: space.sm }}>
          <Txt variant="field">2. Property Type</Txt>
          <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
            {PROP_TYPES.map((p) => (
              <Chip key={p} label={p} selected={propertyType === p} onPress={() => setPropertyType(p)} />
            ))}
          </Row>
        </View>

        <Field
          label="Listing Title *"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. 2 BR Marina View Apartment"
          maxLength={180}
        />

        <Field
          label="Community / Area *"
          value={community}
          onChangeText={setCommunity}
          placeholder="e.g. Business Bay, Al Barsha, Dubai Marina"
          maxLength={120}
        />

        <Field
          label="Building / Project"
          value={building}
          onChangeText={setBuilding}
          placeholder="Tower or developer project name"
          maxLength={120}
        />

        <Row style={{ gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Field
              label={department === 'Leasing' ? 'Annual Rent (AED) *' : 'Price (AED) *'}
              value={price}
              onChangeText={setPrice}
              placeholder="e.g. 1450000"
              keyboardType="numeric"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Area (sq ft)"
              value={sizeSqft}
              onChangeText={setSizeSqft}
              placeholder="e.g. 1245"
              keyboardType="numeric"
            />
          </View>
        </Row>

        <Row style={{ gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Field label="Beds (0=Studio)" value={bedrooms} onChangeText={setBedrooms} keyboardType="numeric" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Baths" value={bathrooms} onChangeText={setBathrooms} keyboardType="numeric" />
          </View>
        </Row>

        {department === 'Off-Plan' ? (
          <Row style={{ gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Field label="Payment Plan" value={paymentPlan} onChangeText={setPaymentPlan} placeholder="e.g. 60/40" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Handover" value={handover} onChangeText={setHandover} placeholder="e.g. Q4 2027" />
            </View>
          </Row>
        ) : null}

        <Field label="Bayut Listing ID (optional)" value={bayutId} onChangeText={setBayutId} placeholder="e.g. 17185173" />
        <Field label="Photo URL (optional)" value={photoUrl} onChangeText={setPhotoUrl} placeholder="https://..." autoCapitalize="none" />
        <Field label="Follow-Up Note (optional)" value={followupNotes} onChangeText={setFollowupNotes} placeholder="Landlord availability, keys, next check..." multiline />

        <Card>
          <Row style={{ justifyContent: 'space-between', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Txt variant="field">Submit for Website Listing</Txt>
              <Txt variant="caption" tone="muted">
                Goes to Manager (Haseeb) → Owner (Shabib) → Live on swkpropertiesuae.com
              </Txt>
            </View>
            <Switch value={submitForWebsite} onValueChange={setSubmitForWebsite} trackColor={{ true: t.primary, false: t.border }} />
          </Row>
        </Card>

        <Button
          title={submitForWebsite ? 'Save & Submit for Website Approval' : 'Save Inventory'}
          icon="checkCircle"
          loading={saving}
          disabled={!title.trim() || !community.trim() || !price.trim()}
          onPress={save}
          style={{ borderRadius: radius.md }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
