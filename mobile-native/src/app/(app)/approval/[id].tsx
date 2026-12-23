import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import {
  SirenActionCapsule,
  SirenAttributeStrip,
  SirenBentoPair,
  SirenDetailHeader,
  SirenMedallionSheet,
} from '@/components/siren-ui';
import { Badge, Button, Card, ErrorBanner, Field, Skeleton, success, Txt, warn } from '@/components/ui';
import { api } from '@/lib/api';
import { APPROVAL_KIND, isOpen, waitingOnCoOwner } from '@/lib/approvals';
import { useAuth } from '@/lib/auth';
import { aed, humanize, timeAgo } from '@/lib/format';
import { Brand, space, useTheme } from '@/lib/theme';
import type { Approval } from '@/lib/types';
import { useApi } from '@/lib/use-api';

export default function ApprovalSheet() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, biometricLabel, confirmWithBiometrics } = useAuth();
  const { data, error, loading, reload } = useApi<{ approvals: Approval[] }>('/approvals');
  const a = data?.approvals.find((x) => x.id === id);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'APPROVED' | 'REJECTED' | null>(null);

  if (error && !data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <SirenDetailHeader title="Owner Decision" verified={false} />
        <View style={{ padding: space.xl }}>
          <ErrorBanner message={error.message} onRetry={reload} />
        </View>
      </View>
    );
  }

  if (loading && !data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <SirenDetailHeader title="Owner Decision" verified={false} />
        <View style={{ padding: space.xl }}>
          <Skeleton height={240} />
        </View>
      </View>
    );
  }

  if (!a) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <SirenDetailHeader title="Decision Queue" verified />
        <View style={{ padding: space.xl, gap: space.md }}>
          <Txt variant="h2">Decision already processed</Txt>
          <Txt tone="muted">This approval request is no longer pending in the Owner queue.</Txt>
          <Button title="Back to approvals" kind="secondary" onPress={() => router.back()} />
        </View>
      </View>
    );
  }

  const kind = APPROVAL_KIND[a.approval_kind]?.label ?? humanize(a.approval_kind);
  const waiting = waitingOnCoOwner(a, user?.id);
  const isSecondOwnerStep = a.status === 'OWNER_1_APPROVED';
  const canDecide = isOpen(a) && !waiting;

  const confirmDialog = (title: string, message: string) =>
    new Promise<boolean>((resolve) => {
      Alert.alert(title, message, [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: title, style: title === 'Reject' ? 'destructive' : 'default', onPress: () => resolve(true) },
      ]);
    });

  const decide = async (decision: 'APPROVED' | 'REJECTED') => {
    if (decision === 'REJECTED' && !note.trim()) {
      warn();
      Alert.alert('Add a reason', 'Tell the team why this is rejected so they can fix it.');
      return;
    }
    const ok = biometricLabel
      ? await confirmWithBiometrics(`${decision === 'APPROVED' ? 'Approve' : 'Reject'}: ${a.title}`)
      : await confirmDialog(
          decision === 'APPROVED' ? 'Approve' : 'Reject',
          `${decision === 'APPROVED' ? 'Confirm approval of' : 'Confirm rejection of'} "${a.title}"?`,
        );
    if (!ok) return;
    setBusy(decision);
    try {
      await api(`/approvals/${encodeURIComponent(a.id)}/decide`, { body: { decision, note: note.trim() } });
      success();
      reload();
      router.back();
    } catch (err) {
      warn();
      Alert.alert('Could not save decision', (err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll
        style={{ flex: 1, backgroundColor: t.bg }}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 16) + 96,
        }}
        keyboardShouldPersistTaps="handled">
        <SirenDetailHeader title={kind} verified />

        <View style={{ paddingHorizontal: space.md }}>
          <SirenMedallionSheet
            icon="approvals"
            iconColor={a.approval_kind === 'DELETE_PURGE' ? t.danger : Brand.gold}
            title={a.title}
            subtitle={Number(a.amount_aed) > 0 ? aed(a.amount_aed, false) : 'SWK Owner Governance Queue'}
            tags={[
              kind,
              a.approval_mode === '2_OF_2' ? '2-of-2 Quorum' : '1-of-2 Owner',
              waiting ? 'Waiting Co-Owner' : humanize(a.status),
            ]}>
            <SirenAttributeStrip
              items={[
                {
                  icon: 'shield',
                  iconColor: Brand.gold,
                  value: a.approval_mode === '2_OF_2' ? '2-of-2' : '1-of-2',
                  label: 'Quorum',
                },
                {
                  icon: 'me',
                  iconColor: Brand.teal,
                  value: a.requested_by || 'System',
                  label: 'Requested By',
                },
                {
                  icon: 'clock',
                  iconColor: Brand.emeraldBright,
                  value: timeAgo(a.created_at),
                  label: 'Submitted',
                },
              ]}
            />

            <SirenBentoPair
              left={{
                icon: 'money',
                iconColor: Brand.gold,
                label: 'Financial Value',
                value: Number(a.amount_aed) > 0 ? aed(a.amount_aed, false) : 'Governance Sign-Off',
              }}
              right={{
                icon: 'approvals',
                iconColor: Brand.teal,
                label: 'Queue Status',
                value: waiting ? 'Waiting Co-Owner' : isSecondOwnerStep ? 'Needs 2nd Owner' : humanize(a.status),
              }}
            />

            {a.summary ? (
              <View
                style={[
                  styles.detailBox,
                  {
                    backgroundColor: dark ? '#0F293B' : '#F4F9FC',
                    borderColor: dark ? '#2A4354' : '#DCEAF2',
                  },
                ]}>
                <Txt variant="label" tone="faint" style={{ marginBottom: 4 }}>
                  Request Summary
                </Txt>
                <Txt>{a.summary}</Txt>
              </View>
            ) : null}

            {isSecondOwnerStep ? (
              <Card
                style={{
                  backgroundColor: dark ? '#102E42' : '#EEF7FC',
                  borderColor: dark ? '#2A6185' : '#BDDCEF',
                }}>
                <Txt variant="bodyStrong">First owner approved</Txt>
                <Txt variant="caption" tone="muted">
                  {waiting ? 'You approved this. Waiting for your co-owner.' : 'Your approval completes this request.'}
                  {a.approver_1_note ? `  “${a.approver_1_note}”` : ''}
                </Txt>
              </Card>
            ) : null}

            {canDecide ? (
              <View style={{ gap: 12 }}>
                <Field
                  label="Note to team (required to reject)"
                  value={note}
                  onChangeText={setNote}
                  placeholder="Optional note for approval, required if rejecting"
                  multiline
                  maxLength={1000}
                />
                <Button
                  title="Reject Decision"
                  kind="secondary"
                  loading={busy === 'REJECTED'}
                  disabled={!!busy}
                  onPress={() => void decide('REJECTED')}
                />
              </View>
            ) : (
              <Badge
                label={humanize(a.status)}
                tone={a.status === 'APPROVED' ? 'success' : a.status === 'REJECTED' ? 'danger' : 'neutral'}
              />
            )}

            {a.rejection_note ? (
              <Txt variant="caption" tone="danger">
                Reason: {a.rejection_note}
              </Txt>
            ) : null}
          </SirenMedallionSheet>
        </View>
      </KeyboardScroll>

      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: dark ? 'rgba(18, 37, 53, 0.94)' : 'rgba(240, 247, 252, 0.94)',
            paddingBottom: Math.max(insets.bottom, 14),
          },
        ]}>
        {canDecide ? (
          <SirenActionCapsule
            label={biometricLabel ? `Approve · ${biometricLabel}` : 'Approve Decision'}
            icon={biometricLabel ? 'faceid' : 'check'}
            loading={busy === 'APPROVED'}
            disabled={!!busy}
            onPress={() => void decide('APPROVED')}
          />
        ) : (
          <SirenActionCapsule label="Back to Approvals" icon="back" onPress={() => router.back()} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  detailBox: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.xl,
    paddingTop: 10,
  },
});
