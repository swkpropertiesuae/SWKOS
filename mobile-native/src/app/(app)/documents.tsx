import * as DocumentPicker from 'expo-document-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import {
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorBanner,
  Field,
  IconBubble,
  Row,
  SectionHeader,
  Skeleton,
  Txt,
  success,
  tap,
  warn,
} from '@/components/ui';
import { deleteAttachment, uploadAttachments, type PickedMobileFile } from '@/lib/api';
import { downloadAndShare } from '@/lib/files';
import { timeAgo } from '@/lib/format';
import { Brand, fontFor, radius, space, useTheme } from '@/lib/theme';
import type { MobileDocumentItem, MobileDocumentsResponse } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { formatFileSize } from '@/lib/workspace/attachments-types';

type SectionTab = 'all' | 'personal' | 'deals' | 'tasks' | 'company' | 'myuploads';

function docIconFor(doc: MobileDocumentItem): { name: IconName; color: string } {
  if (doc.isPdf) return { name: 'doc', color: '#B92B27' };
  if (doc.isImage) return { name: 'eye', color: Brand.teal };
  if (doc.section === 'personal') return { name: 'shield', color: Brand.navy };
  if (doc.section === 'deals') return { name: 'building', color: Brand.teal };
  if (doc.section === 'tasks') return { name: 'tasks', color: Brand.gold };
  return { name: 'paperclip', color: Brand.navy };
}

function expiryMeta(iso: string | null): { label: string; tone: 'danger' | 'warning' | 'neutral' } | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return { label: `Exp ${iso}`, tone: 'neutral' }
  const days = Math.ceil((ms - Date.now()) / 86_400_000)
  if (days < 0) return { label: `Expired ${iso}`, tone: 'danger' }
  if (days <= 30) return { label: `Expires in ${days}d`, tone: 'warning' }
  return { label: `Exp ${iso}`, tone: 'neutral' }
}

export default function DocumentsScreen() {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const insets = useSafeAreaInsets();

  const { data, loading, error, reload } = useApi<MobileDocumentsResponse>('/documents', { pollMs: 30_000 });
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<SectionTab>('all');
  const [search, setSearch] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pickedFiles, setPickedFiles] = useState<PickedMobileFile[]>([]);
  const [targetIdx, setTargetIdx] = useState(0);
  const [staffTargetId, setStaffTargetId] = useState<string>('');
  const [category, setCategory] = useState('Personal / ID');
  const [note, setNote] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [uploading, setUploading] = useState(false);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.resolve(reload());
    } finally {
      setTimeout(() => setRefreshing(false), 350);
    }
  };

  const allDocs = useMemo(() => data?.documents ?? [], [data?.documents]);
  const counts = data?.counts ?? { all: 0, personal: 0, deals: 0, tasks: 0, company: 0, myUploads: 0 };
  const categories = data?.categories ?? [
    'Personal / ID',
    'HR & Visa',
    'KYC',
    'Sale Agreement',
    'Lease Agreement',
    'Contract',
    'Invoice / Bill',
    'Receipt',
    'Photo',
    'General',
    'Other',
  ];
  const uploadTargets = data?.uploadTargets ?? [
    { scope: 'users' as const, entityId: '0', label: 'My Personal Vault', sublabel: 'Visible to you & SWK HR / Leadership' },
  ];
  const staffTargets = data?.staffTargets ?? [];

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDocs.filter((d) => {
      if (tab === 'myuploads') {
        if (!d.uploadedByMe) return false;
      } else if (tab !== 'all' && d.section !== tab) {
        return false;
      }
      if (q) {
        const hay = `${d.fileName} ${d.category} ${d.linkLabel} ${d.note ?? ''} ${d.uploadedByName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allDocs, search, tab]);

  const openDocument = async (doc: MobileDocumentItem) => {
    tap();
    setOpeningId(doc.id);
    try {
      await downloadAndShare(doc.downloadUrl, doc.fileName, doc.mime || 'application/octet-stream');
    } catch (err) {
      warn();
      Alert.alert('Could not open document', (err as Error).message);
    } finally {
      setOpeningId(null);
    }
  };

  const confirmDelete = (doc: MobileDocumentItem) => {
    Alert.alert('Remove document?', `Delete "${doc.fileName}" from SWK OS and mobile?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setDeletingId(doc.id);
          try {
            await deleteAttachment(doc.id);
            success();
            reload();
          } catch (err) {
            warn();
            Alert.alert('Delete failed', (err as Error).message);
          } finally {
            setDeletingId(null);
          }
        },
      },
    ]);
  };

  const pickFiles = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const next: PickedMobileFile[] = res.assets.map((a) => ({
        uri: a.uri,
        name: a.name || 'document',
        mimeType: a.mimeType,
        size: a.size,
        file: a.file,
      }));
      setPickedFiles((prev) => [...prev, ...next].slice(0, 10));
    } catch (err) {
      warn();
      Alert.alert('Could not open file picker', (err as Error).message);
    }
  };

  const submitUpload = async () => {
    if (!pickedFiles.length) {
      warn();
      Alert.alert('Select a file', 'Choose at least one PDF, photo, or document to upload.');
      return;
    }
    if (expiryDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate.trim())) {
      warn();
      Alert.alert('Invalid expiry date', 'Please use YYYY-MM-DD format (e.g. 2027-06-30) or leave blank.');
      return;
    }
    setUploading(true);
    try {
      const target = staffTargetId
        ? { scope: 'users', entityId: staffTargetId }
        : (uploadTargets[targetIdx] ?? { scope: 'users', entityId: '0' });
      await uploadAttachments(target.scope, target.entityId, pickedFiles, {
        category,
        note: note.trim() || undefined,
        expiryDate: expiryDate.trim() || undefined,
        targetUserId: staffTargetId || undefined,
      });
      success();
      setUploadOpen(false);
      setPickedFiles([]);
      setNote('');
      setExpiryDate('');
      setStaffTargetId('');
      setTargetIdx(0);
      reload();
      Alert.alert('Uploaded', 'Your document is saved and synced live across SWK OS and Mobile.');
    } catch (err) {
      warn();
      Alert.alert('Upload failed', (err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const sectionTabs: { key: SectionTab; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'personal', label: 'For Me & HR', count: counts.personal },
    { key: 'deals', label: 'Deals & Leads', count: counts.deals },
    { key: 'tasks', label: 'Tasks', count: counts.tasks },
    { key: 'company', label: 'Company', count: counts.company },
    { key: 'myuploads', label: 'My Uploads', count: counts.myUploads },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.lg, paddingBottom: Math.max(insets.bottom, 16) + 90, gap: space.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Brand.teal} />}>
        {/* Hero Summary & Quick Actions */}
        <Card>
          <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Txt variant="h2">My Documents Vault</Txt>
              <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                Every document uploaded for you in SWK OS plus files you upload from your phone — synced live.
              </Txt>
            </View>
            <IconBubble name="doc" color={Brand.teal} size={42} />
          </Row>

          <Row style={{ gap: space.sm, marginTop: space.md }}>
            <View style={[st.statTile, { backgroundColor: dark ? '#0F223B' : '#EEF2F7' }]}>
              <Txt variant="numeral" style={{ fontSize: 18, color: dark ? '#B8D8F4' : Brand.navy }}>
                {counts.all}
              </Txt>
              <Txt variant="caption" tone="muted">
                Total Files
              </Txt>
            </View>
            <View style={[st.statTile, { backgroundColor: dark ? '#0F223B' : '#EEF2F7' }]}>
              <Txt variant="numeral" style={{ fontSize: 18, color: Brand.teal }}>
                {counts.personal}
              </Txt>
              <Txt variant="caption" tone="muted">
                For Me / HR
              </Txt>
            </View>
            <View style={[st.statTile, { backgroundColor: dark ? '#0F223B' : '#EEF2F7' }]}>
              <Txt variant="numeral" style={{ fontSize: 18, color: Brand.emerald }}>
                {counts.myUploads}
              </Txt>
              <Txt variant="caption" tone="muted">
                My Uploads
              </Txt>
            </View>
          </Row>

          <Row style={{ gap: space.sm, marginTop: space.md }}>
            <Button
              title="Upload Files"
              icon="plus"
              style={{ flex: 1 }}
              onPress={() => {
                tap();
                setUploadOpen(true);
              }}
            />
            <Button
              title="Scan PDF"
              icon="qr"
              kind="secondary"
              onPress={() => {
                tap();
                router.push('/scan');
              }}
            />
          </Row>
        </Card>

        {/* Search Input */}
        <View
          style={[
            st.searchWrap,
            {
              backgroundColor: t.surface,
              borderColor: t.border,
            },
          ]}>
          <Icon name="search" size={16} color={t.textFaint} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search filename, category, deal, or uploader…"
            placeholderTextColor={t.textFaint}
            style={[st.searchInput, { color: t.text }]}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Icon name="close" size={15} color={t.textFaint} />
            </Pressable>
          ) : null}
        </View>

        {/* Section Filter Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {sectionTabs.map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  tap();
                  setTab(item.key);
                }}
                style={[
                  st.chip,
                  {
                    backgroundColor: active ? Brand.navy : t.surface,
                    borderColor: active ? Brand.navy : t.border,
                  },
                ]}>
                <Txt
                  variant="caption"
                  style={{
                    fontFamily: fontFor(700),
                    color: active ? '#FFFFFF' : t.text,
                  }}>
                  {item.label} ({item.count})
                </Txt>
              </Pressable>
            );
          })}
        </ScrollView>

        {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}

        {loading && !data ? (
          <View style={{ gap: space.sm }}>
            <Skeleton height={86} />
            <Skeleton height={86} />
            <Skeleton height={86} />
          </View>
        ) : filteredDocs.length ? (
          <Card padded={false}>
            {filteredDocs.map((doc, idx) => {
              const ic = docIconFor(doc);
              const exp = expiryMeta(doc.expiryDate);
              const isOpening = openingId === doc.id;
              const isDeleting = deletingId === doc.id;
              return (
                <View key={doc.id}>
                  {idx > 0 ? <Divider inset={16} /> : null}
                  <Pressable
                    onPress={() => void openDocument(doc)}
                    disabled={isOpening}
                    style={({ pressed }) => [st.docRow, { opacity: pressed ? 0.85 : 1 }]}>
                    <IconBubble name={ic.name} color={ic.color} size={40} />
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Row style={{ alignItems: 'center', gap: 6 }}>
                        <Txt variant="bodyStrong" numberOfLines={2} style={{ flexShrink: 1 }}>
                          {doc.fileName}
                        </Txt>
                        {doc.docVersion > 1 ? <Badge label={`v${doc.docVersion}`} tone="info" /> : null}
                      </Row>

                      <Row style={{ flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <Badge label={doc.category} tone="neutral" />
                        <Badge label={doc.linkLabel} tone={doc.section === 'personal' ? 'info' : 'neutral'} />
                        {exp ? <Badge label={exp.label} tone={exp.tone} /> : null}
                      </Row>

                      {doc.note ? (
                        <Txt variant="caption" tone="muted" numberOfLines={2}>
                          {doc.note}
                        </Txt>
                      ) : null}

                      <Txt variant="caption" tone="faint" numberOfLines={1}>
                        {doc.uploadedByMe ? 'Uploaded by Me' : `Uploaded by ${doc.uploadedByName}`} · {formatFileSize(doc.size)} ·{' '}
                        {timeAgo(doc.createdAt)}
                      </Txt>
                    </View>

                    <View style={{ alignItems: 'flex-end', gap: 8 }}>
                      <Pressable
                        onPress={() => void openDocument(doc)}
                        disabled={isOpening}
                        style={[st.actionBtn, { backgroundColor: dark ? '#16355C' : '#EEF5FC' }]}>
                        {isOpening ? (
                          <ActivityIndicator size="small" color={Brand.teal} />
                        ) : (
                          <Icon name="download" size={16} color={dark ? '#B8D8F4' : Brand.teal} />
                        )}
                      </Pressable>
                      {doc.canDelete ? (
                        <Pressable
                          onPress={() => confirmDelete(doc)}
                          disabled={isDeleting}
                          hitSlop={6}
                          style={[st.actionBtn, { backgroundColor: dark ? 'rgba(185,43,39,0.2)' : '#FEF2F2' }]}>
                          {isDeleting ? (
                            <ActivityIndicator size="small" color="#B92B27" />
                          ) : (
                            <Icon name="trash" size={15} color="#B92B27" />
                          )}
                        </Pressable>
                      ) : null}
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </Card>
        ) : (
          <EmptyState
            icon="doc"
            title={search ? 'No matching documents' : 'No documents in this folder yet'}
            body={
              search
                ? 'Try clearing your search or switching folders above.'
                : 'Documents uploaded for you in SWK OS appear here automatically. Tap "Upload Files" to add your own documents now.'
            }
            action={<Button small title="Upload Files" icon="plus" onPress={() => setUploadOpen(true)} />}
          />
        )}
      </ScrollView>

      {/* Upload File Modal */}
      <Modal visible={uploadOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setUploadOpen(false)}>
        <View style={{ flex: 1, backgroundColor: t.bg }}>
          <View style={[st.modalHeader, { borderBottomColor: t.border, paddingTop: Math.max(insets.top, 16) }]}>
            <View style={{ flex: 1 }}>
              <Txt variant="h2">Upload Documents</Txt>
              <Txt variant="caption" tone="muted">
                Syncs instantly to SWK OS & your Mobile Documents vault
              </Txt>
            </View>
            <Pressable onPress={() => setUploadOpen(false)} hitSlop={10} style={st.closeBtn}>
              <Icon name="close" size={20} color={t.text} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 60 }}>
            {/* 1. File Picker */}
            <Card>
              <SectionHeader title="1. Choose files" />
              <Button
                title={pickedFiles.length ? `Add More Files (${pickedFiles.length}/10 selected)` : 'Select PDF, Photo, Word or Excel'}
                icon="paperclip"
                kind="secondary"
                onPress={() => void pickFiles()}
              />
              {pickedFiles.length ? (
                <View style={{ marginTop: space.md, gap: 8 }}>
                  {pickedFiles.map((f, idx) => (
                    <Row
                      key={`${f.name}-${idx}`}
                      style={[
                        st.pickedRow,
                        { backgroundColor: dark ? '#0F223B' : '#F4F8FC', borderColor: t.border },
                      ]}>
                      <Icon name="doc" size={16} color={Brand.teal} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Txt variant="caption" style={{ fontFamily: fontFor(700) }} numberOfLines={1}>
                          {f.name}
                        </Txt>
                        {f.size ? (
                          <Txt variant="caption" tone="faint">
                            {formatFileSize(f.size)}
                          </Txt>
                        ) : null}
                      </View>
                      <Pressable onPress={() => setPickedFiles((prev) => prev.filter((_, i) => i !== idx))} hitSlop={8}>
                        <Icon name="close" size={15} color={t.textMuted} />
                      </Pressable>
                    </Row>
                  ))}
                </View>
              ) : null}
            </Card>

            {/* 2. Destination */}
            <Card>
              <SectionHeader title="2. Where should this file be saved?" />
              <View style={{ gap: 8 }}>
                {uploadTargets.map((opt, idx) => {
                  const selected = !staffTargetId && targetIdx === idx;
                  return (
                    <Pressable
                      key={`${opt.scope}-${opt.entityId}-${idx}`}
                      onPress={() => {
                        tap();
                        setStaffTargetId('');
                        setTargetIdx(idx);
                      }}
                      style={[
                        st.targetRow,
                        {
                          borderColor: selected ? Brand.teal : t.border,
                          backgroundColor: selected ? (dark ? 'rgba(42,109,176,0.22)' : '#EEF5FC') : t.surface,
                        },
                      ]}>
                      <Icon
                        name={selected ? 'checkCircle' : 'circle'}
                        size={18}
                        color={selected ? Brand.teal : t.textFaint}
                      />
                      <View style={{ flex: 1 }}>
                        <Txt variant="bodyStrong" numberOfLines={1}>
                          {opt.label}
                        </Txt>
                        <Txt variant="caption" tone="muted" numberOfLines={1}>
                          {opt.sublabel}
                        </Txt>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              {staffTargets.length > 0 ? (
                <View style={{ marginTop: space.md }}>
                  <Txt variant="label" tone="muted" style={{ marginBottom: 6 }}>
                    OR ASSIGN DIRECTLY TO A STAFF MEMBER (VISIBLE IN THEIR APP)
                  </Txt>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {staffTargets.map((s) => {
                      const active = staffTargetId === s.userId;
                      return (
                        <Pressable
                          key={s.userId}
                          onPress={() => {
                            tap();
                            setStaffTargetId(active ? '' : s.userId);
                          }}
                          style={[
                            st.chip,
                            {
                              backgroundColor: active ? Brand.teal : t.surface,
                              borderColor: active ? Brand.teal : t.border,
                            },
                          ]}>
                          <Txt
                            variant="caption"
                            style={{ fontFamily: fontFor(700), color: active ? '#FFFFFF' : t.text }}>
                            {s.name}
                          </Txt>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}
            </Card>

            {/* 3. Category & Details */}
            <Card>
              <SectionHeader title="3. Category & details" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: space.md }}>
                {categories.map((cat) => {
                  const active = category === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => {
                        tap();
                        setCategory(cat);
                      }}
                      style={[
                        st.chip,
                        {
                          backgroundColor: active ? Brand.navy : t.surface,
                          borderColor: active ? Brand.navy : t.border,
                        },
                      ]}>
                      <Txt
                        variant="caption"
                        style={{ fontFamily: fontFor(700), color: active ? '#FFFFFF' : t.text }}>
                        {cat}
                      </Txt>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Field
                label="Expiry Date (optional · YYYY-MM-DD)"
                placeholder="e.g. 2027-08-15"
                value={expiryDate}
                onChangeText={setExpiryDate}
                autoCapitalize="none"
              />
              <View style={{ height: space.sm }} />
              <Field
                label="Note (optional)"
                placeholder="e.g. Updated Emirates ID / Client Passport / Signed MOU"
                value={note}
                onChangeText={setNote}
              />
            </Card>

            <Button
              title={uploading ? 'Uploading…' : `Upload ${pickedFiles.length || ''} File${pickedFiles.length === 1 ? '' : 's'} Now`}
              icon="send"
              loading={uploading}
              disabled={!pickedFiles.length || uploading}
              onPress={() => void submitUpload()}
            />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  statTile: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 6,
  },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    padding: space.md,
  },
  actionBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    borderBottomWidth: 1,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
