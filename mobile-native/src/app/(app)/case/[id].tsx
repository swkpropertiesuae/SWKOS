import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import {
  SirenActionCapsule,
  SirenAttributeStrip,
  SirenBentoPair,
  SirenDetailHeader,
  SirenMedallionSheet,
} from '@/components/siren-ui';
import { Badge, Button, Card, Divider, EmptyState, ErrorBanner, ListRow, Row, SectionHeader, Txt, success, tap, warn } from '@/components/ui';
import { uploadAttachments, type PickedMobileFile } from '@/lib/api';
import { downloadAndShare } from '@/lib/files';
import { aed, humanize, timeAgo } from '@/lib/format';
import { nextStageOf, STAGES, stageOf } from '@/lib/stages';
import { Brand, fontFor, space, useTheme } from '@/lib/theme';
import type { MortgageCase } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { formatFileSize } from '@/lib/workspace/attachments-types';

type CaseTab = 'overview' | 'docs';

export default function CaseDetail() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState<CaseTab>('overview');
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);

  const { data, error, reload } = useApi<{ cases: MortgageCase[] }>('/pipeline/cases');
  const c = data?.cases.find((x) => x.id === id);

  if (!c) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <SirenDetailHeader title="Property Deal" verified={false} />
        <View style={{ flex: 1, padding: space.xl, justifyContent: 'center' }}>
          {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
          <EmptyState icon="pipeline" title={data ? 'Deal not found' : error ? 'Could not load deal' : 'Loading deal…'} />
        </View>
      </View>
    );
  }

  const st = stageOf(c.stage_code);
  const next = nextStageOf(c.stage_code);
  const docs = c.case_documents ?? [];
  const mandatory = docs.filter((d) => d.mandatory);
  const received = mandatory.filter((d) => /received|verified|approved|uploaded/i.test(d.status)).length;
  const phoneUsable = Boolean(c.borrower_phone && !/[•*]/.test(c.borrower_phone));
  const digits = c.borrower_phone?.replace(/[^\d]/g, '');
  const locationLabel = [c.community, c.emirate].filter(Boolean).join(', ') || 'Dubai';

  const uploadDealFiles = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const files: PickedMobileFile[] = res.assets.slice(0, 10).map((a) => ({
        uri: a.uri,
        name: a.name || 'deal-document',
        mimeType: a.mimeType,
        size: a.size,
        file: a.file,
      }));
      setUploadingDoc(true);
      await uploadAttachments('jobs', c.id, files, { category: 'KYC' });
      success();
      reload();
      Alert.alert('Uploaded', `${files.length} document${files.length === 1 ? '' : 's'} attached to ${c.case_code} and synced to SWK OS.`);
    } catch (err) {
      warn();
      Alert.alert('Upload failed', (err as Error).message);
    } finally {
      setUploadingDoc(false);
    }
  };

  const openDealDoc = async (doc: NonNullable<MortgageCase['case_documents']>[number]) => {
    if (!doc.download_url) return;
    tap();
    setOpeningDocId(doc.id);
    try {
      await downloadAndShare(doc.download_url, doc.doc_name, doc.mime || 'application/octet-stream');
    } catch (err) {
      warn();
      Alert.alert('Could not open document', (err as Error).message);
    } finally {
      setOpeningDocId(null);
    }
  };

  const openNewTask = () =>
    router.push({
      pathname: '/new-task',
      params: { caseId: c.id, caseLabel: `${c.case_code} · ${c.borrower_name}` },
    });

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 96 }}>
        <SirenDetailHeader
          title={c.case_code}
          verified
          rightIcon={phoneUsable ? 'call' : 'plus'}
          rightAccessibilityLabel={phoneUsable ? 'Call client' : 'Add task'}
          onPressRight={() => {
            if (phoneUsable) void Linking.openURL(`tel:${c.borrower_phone}`).catch(() => {});
            else openNewTask();
          }}
        />

        <View style={{ paddingHorizontal: space.md }}>
          <SirenMedallionSheet
            icon="building"
            iconColor={st.accentHex || Brand.teal}
            title={c.borrower_name}
            subtitle={`${aed(c.requested_loan_aed)} · Property ${aed(c.property_price_aed)}`}
            tags={[st.shortLabel, c.mortgage_type, humanize(c.borrower_profile)]}
            tabs={[
              { key: 'overview', label: 'Overview', icon: 'desk' },
              { key: 'docs', label: 'Docs & Banks', icon: 'doc' },
            ]}
            activeTab={tab}
            onChangeTab={(k) => setTab(k as CaseTab)}>
            <SirenAttributeStrip
              items={[
                {
                  icon: 'me',
                  iconColor: Brand.teal,
                  value: humanize(c.borrower_profile),
                  label: 'Profile',
                },
                {
                  icon: 'building',
                  iconColor: Brand.emeraldBright,
                  value: `${Number(c.ltv_pct).toFixed(0)}%`,
                  label: 'LTV Ratio',
                },
                {
                  icon: 'calculator',
                  iconColor: Number(c.dbr_pct) > 50 ? '#B92B27' : Brand.gold,
                  value: `${Number(c.dbr_pct).toFixed(1)}%`,
                  label: 'DBR Cap',
                  valueTone: Number(c.dbr_pct) > 50 ? 'danger' : 'default',
                },
              ]}
            />

            {tab === 'overview' ? (
              <View style={{ gap: 14 }}>
                {/* 12-Stage Pipeline Progress */}
                <View
                  style={[
                    styles.stageBox,
                    {
                      backgroundColor: dark ? '#0F223B' : '#F4F8FC',
                      borderColor: dark ? '#1E3A5F' : '#DCE6F2',
                    },
                  ]}>
                  <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <View style={{ flex: 1, minWidth: 150 }}>
                      <Txt variant="label" tone="faint">
                        Stage {st.order} of 12
                      </Txt>
                      <Txt variant="h2" style={{ marginTop: 2 }}>
                        {st.label}
                      </Txt>
                    </View>
                    <Badge label={st.ownerDesk} tone="info" />
                  </Row>
                  <Row style={{ gap: 3, marginTop: space.md }}>
                    {STAGES.map((s) => (
                      <View
                        key={s.code}
                        style={{
                          flex: 1,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: s.order <= st.order ? st.accentHex : dark ? '#1B3454' : '#DCE6F2',
                        }}
                      />
                    ))}
                  </Row>
                  <Txt variant="caption" tone="muted" style={{ marginTop: space.md }}>
                    Next action: {c.next_action || st.requiredEvidence}
                  </Txt>
                </View>

                {/* 2-Column Bento Metric Tiles */}
                <SirenBentoPair
                  left={{
                    icon: 'money',
                    iconColor: Brand.teal,
                    label: 'Monthly Income',
                    value: aed(c.monthly_income_aed, false),
                    hint: humanize(c.residency_status),
                  }}
                  right={{
                    icon: 'pin',
                    iconColor: Brand.gold,
                    label: 'Location',
                    value: locationLabel,
                    hint: [c.developer, c.project_name].filter(Boolean).join(' · ') || 'UAE Asset',
                  }}
                />

                {/* Expandable Client & Property Dossier */}
                <View
                  style={[
                    styles.dossierBox,
                    {
                      backgroundColor: dark ? '#0F223B' : '#F7FAFD',
                      borderColor: dark ? '#1E3A5F' : '#DCE6F2',
                    },
                  ]}>
                  <Txt variant="bodyStrong">Deal Dossier</Txt>
                  <Txt variant="caption" tone="muted" style={{ marginTop: 4 }}>
                    {humanize(c.residency_status)} client for {c.mortgage_type} in {locationLabel}.
                  </Txt>

                  {detailsExpanded ? (
                    <View style={{ marginTop: 12, gap: 10 }}>
                      {[
                        ['Phone', c.borrower_phone || '—'],
                        ['Email', c.borrower_email || '—'],
                        ['Nationality', c.nationality || '—'],
                        ['Developer / Project', [c.developer, c.project_name].filter(Boolean).join(' · ') || '—'],
                        ['Last Updated', timeAgo(c.updated_at)],
                      ].map(([k, v]) => (
                        <Row key={k} style={{ justifyContent: 'space-between' }}>
                          <Txt variant="caption" tone="muted">
                            {k}
                          </Txt>
                          <Txt
                            variant="caption"
                            style={{ fontWeight: '700', flexShrink: 1, textAlign: 'right' }}
                            numberOfLines={1}>
                            {v}
                          </Txt>
                        </Row>
                      ))}
                    </View>
                  ) : null}

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      tap();
                      setDetailsExpanded((v) => !v);
                    }}
                    style={{ marginTop: 10, alignSelf: 'flex-start' }}>
                    <Txt style={[styles.readMoreLink, { color: dark ? Brand.goldGleam : Brand.teal }]}>
                      {detailsExpanded ? 'Show Less ▴' : 'Read More ▾'}
                    </Txt>
                  </Pressable>
                </View>

                {/* Quick Outreach & Task Actions */}
                <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
                  <Button
                    small
                    kind="secondary"
                    icon="plus"
                    title="Task"
                    style={{ flexGrow: 1, minWidth: 96 }}
                    onPress={openNewTask}
                  />
                  {phoneUsable ? (
                    <>
                      <Button
                        small
                        kind="secondary"
                        icon="call"
                        title="Call"
                        style={{ flexGrow: 1, minWidth: 96 }}
                        onPress={() => void Linking.openURL(`tel:${c.borrower_phone}`).catch(() => {})}
                      />
                      <Button
                        small
                        kind="secondary"
                        icon="chat"
                        title="WhatsApp"
                        style={{ flexGrow: 1, minWidth: 112 }}
                        onPress={() => void Linking.openURL(`https://wa.me/${digits}`).catch(() => {})}
                      />
                    </>
                  ) : null}
                </Row>
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                <SectionHeader
                  title={mandatory.length ? `Documents · ${received}/${mandatory.length} required` : `Deal Documents (${docs.length})`}
                  action={uploadingDoc ? 'Uploading…' : '+ Upload'}
                  onAction={() => {
                    if (!uploadingDoc) void uploadDealFiles();
                  }}
                />
                <Button
                  small
                  kind="secondary"
                  icon="paperclip"
                  loading={uploadingDoc}
                  title={uploadingDoc ? 'Uploading deal document…' : 'Upload Deal Document (PDF / Photo / MOU)'}
                  onPress={() => void uploadDealFiles()}
                />
                {docs.length ? (
                  <Card padded={false}>
                    {docs.slice(0, 30).map((d, i) => {
                      const ok = /received|verified|approved|uploaded/i.test(d.status);
                      const opening = openingDocId === d.id;
                      const metaParts = [
                        d.category,
                        d.size ? formatFileSize(d.size) : null,
                        d.uploaded_by ? `By ${d.uploaded_by}` : null,
                        d.created_at ? timeAgo(d.created_at) : null,
                      ].filter(Boolean);
                      return (
                        <View key={d.id}>
                          {i ? <Divider inset={48} /> : null}
                          <ListRow
                            left={
                              <Icon
                                name={ok ? 'checkCircle' : 'circle'}
                                size={20}
                                color={ok ? t.success : d.mandatory ? t.warning : t.textFaint}
                              />
                            }
                            title={d.doc_name}
                            subtitle={metaParts.length ? metaParts.join(' · ') : humanize(d.status)}
                            onPress={d.download_url ? () => void openDealDoc(d) : undefined}
                            right={
                              opening ? (
                                <ActivityIndicator size="small" color={Brand.teal} />
                              ) : d.download_url ? (
                                <Icon name="download" size={16} color={Brand.teal} />
                              ) : (
                                <Txt variant="caption" tone="muted">
                                  {humanize(d.status)}
                                </Txt>
                              )
                            }
                            chevron={false}
                          />
                        </View>
                      );
                    })}
                  </Card>
                ) : (
                  <EmptyState
                    icon="doc"
                    title="No documents attached to this deal yet"
                    body="Upload KYC, title deed, or Form A/B/F files here or from Web OS — both stay synced automatically."
                    action={<Button small title="Upload Deal Document" icon="paperclip" onPress={() => void uploadDealFiles()} />}
                  />
                )}

                {c.bank_submissions?.length ? (
                  <>
                    <SectionHeader title="Bank submissions" />
                    <Card padded={false}>
                      {c.bank_submissions.map((b, i) => (
                        <View key={b.id}>
                          {i ? <Divider inset={16} /> : null}
                          <ListRow
                            title={b.bank_name ?? 'Bank'}
                            right={<Badge label={humanize(b.status ?? 'submitted')} tone="info" />}
                            chevron={false}
                          />
                        </View>
                      ))}
                    </Card>
                  </>
                ) : null}

                {c.stage_evidence_log?.length ? (
                  <>
                    <SectionHeader title="Stage History" />
                    <Card>
                      {[...c.stage_evidence_log].reverse().slice(0, 10).map((e, i) => (
                        <View key={`${e.at}-${i}`} style={{ flexDirection: 'row', gap: space.md, paddingBottom: space.md }}>
                          <View
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 4,
                              marginTop: 6,
                              backgroundColor: stageOf(e.to).accentHex,
                            }}
                          />
                          <View style={{ flex: 1 }}>
                            <Txt variant="bodyStrong">{stageOf(e.to).label}</Txt>
                            <Txt variant="caption" tone="muted">
                              {e.evidence}
                            </Txt>
                            <Txt variant="caption" tone="faint">
                              {e.actorName} · {timeAgo(e.at)}
                            </Txt>
                          </View>
                        </View>
                      ))}
                    </Card>
                  </>
                ) : null}
              </View>
            )}
          </SirenMedallionSheet>
        </View>
      </ScrollView>

      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: dark ? 'rgba(6, 20, 40, 0.94)' : 'rgba(238, 242, 247, 0.94)',
            paddingBottom: Math.max(insets.bottom, 14),
          },
        ]}>
        <SirenActionCapsule
          label={next ? `Move to ${next.label}` : 'Change Pipeline Stage'}
          icon="arrow"
          onPress={() => router.push({ pathname: '/advance', params: { id: c.id } })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stageBox: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  dossierBox: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  readMoreLink: {
    fontFamily: fontFor(700),
    fontSize: 13,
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
