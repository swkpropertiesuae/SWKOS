import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { ChatAttachmentView, formatFileBytes } from '@/components/chat-attachment';
import { Icon } from '@/components/icon';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorBanner,
  Field,
  Row,
  Skeleton,
  success,
  tap,
  Txt,
  warn,
} from '@/components/ui';
import { api, uploadSocialMediaFiles, type PickedMobileFile, type UploadedAttachment } from '@/lib/api';
import { downloadAndShare } from '@/lib/files';
import { timeAgo } from '@/lib/format';
import { Brand, radius, space, useTheme } from '@/lib/theme';
import type { ChatAttachment } from '@/lib/types';
import { useApi } from '@/lib/use-api';

type PlatformKey = 'facebook' | 'instagram' | 'x' | 'reddit' | 'youtube' | 'whatsapp' | 'linkedin' | 'tiktok';

interface PlatformMeta {
  key: PlatformKey;
  label: string;
  shortLabel: string;
  color: string;
}

interface MediaFile {
  id: string;
  name: string;
  mime: string;
  size: number;
  url: string;
}

interface PlatformStatusEntry {
  status: 'pending' | 'scheduled' | 'posted';
  postUrl: string;
  updatedBy: string;
  updatedAt: string;
}

interface SocialSubmission {
  id: number;
  refNo: string;
  userId: number;
  authorName: string;
  title: string;
  contentType: string;
  caption: string;
  briefNotes: string;
  targetPlatforms: PlatformKey[];
  rawFiles: MediaFile[];
  status: string;
  editorUserId: number | null;
  editorName: string;
  editedFiles: MediaFile[];
  editedCaption: string;
  editedHashtags: string;
  editorNotes: string;
  seoTitle: string;
  seoDescription: string;
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One receiver of a post and the platforms they ticked on their own accounts. */
interface PostTarget {
  userId: number;
  name: string;
  posted: Partial<Record<PlatformKey, { url: string; at: string }>>;
  postedAt: string | null;
}

interface SocialDailyUpdate {
  id: number;
  updateDate: string;
  submissionId: number | null;
  createdBy: number;
  authorName: string;
  title: string;
  caption: string;
  hashtags: string;
  shareLink: string;
  seoTitle: string;
  seoDescription: string;
  sentTo: number;
  mine: PostTarget | null;
  targets: PostTarget[];
  files: MediaFile[];
  platforms: Record<PlatformKey, PlatformStatusEntry>;
  postedCount: number;
  totalPlatforms: number;
  createdAt: string;
  updatedAt: string;
}

interface PlatformDailySummary {
  platform: PlatformKey;
  label: string;
  shortLabel: string;
  color: string;
  postedToday: number;
  scheduledToday: number;
  totalToday: number;
  lastUpdatedAt: string | null;
  lastUpdatedBy: string | null;
  postUrl: string | null;
}

interface SocialOverview {
  todayDubai: string;
  date: string;
  isEditor: boolean;
  staff: { id: number; name: string }[];
  platforms: PlatformMeta[];
  contentTypes: string[];
  dailyPlatformSummary: PlatformDailySummary[];
  submissions: SocialSubmission[];
  dailyUpdates: SocialDailyUpdate[];
  counts: {
    pendingEdit: number;
    inEditing: number;
    editedReturned: number;
    todayUpdatesCount: number;
    platformsPostedToday: number;
    totalPlatforms: number;
    toPost: number;
  };
}

const DEFAULT_PLATFORMS: PlatformMeta[] = [
  { key: 'facebook', label: 'Facebook', shortLabel: 'FB', color: '#1D9AED' },
  { key: 'instagram', label: 'Instagram', shortLabel: 'IG', color: '#E1306C' },
  { key: 'x', label: 'X (Twitter)', shortLabel: 'X', color: '#0F172A' },
  { key: 'reddit', label: 'Reddit', shortLabel: 'Reddit', color: '#FF4500' },
  { key: 'youtube', label: 'YouTube', shortLabel: 'YT', color: '#FF0000' },
  { key: 'whatsapp', label: 'WhatsApp', shortLabel: 'WA', color: '#25D366' },
  { key: 'linkedin', label: 'LinkedIn', shortLabel: 'IN', color: '#0F77BD' },
  { key: 'tiktok', label: 'TikTok', shortLabel: 'TT', color: '#111827' },
];

const DEFAULT_CONTENT_TYPES = [
  'Video / Reel',
  'Photo Carousel',
  'Property Tour',
  'Market Update',
  'Story / Status',
  'Infographic / Poster',
  'Written Post',
];

const EDIT_STATUSES = ['In Editing', 'Edited & Returned', 'Revision Requested'] as const;

function toChatAttachment(f: MediaFile): ChatAttachment {
  return {
    id: String(f.id),
    name: f.name,
    mimeType: f.mime,
    sizeBytes: f.size,
    downloadUrl: f.url,
  };
}

function buildShareText(title: string, caption: string, hashtags: string, shareLink: string): string {
  return [title, caption, hashtags, shareLink].map((s) => s.trim()).filter(Boolean).join('\n\n');
}

function platformShareUrl(platform: PlatformKey, title: string, fullText: string, link: string): string | null {
  const targetUrl = link.trim() || 'https://www.swkpropertiesuae.com';
  const encText = encodeURIComponent(fullText);
  const encUrl = encodeURIComponent(targetUrl);
  const encTitle = encodeURIComponent(title);
  switch (platform) {
    case 'whatsapp':
      return `https://wa.me/?text=${encText}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encUrl}&quote=${encText}`;
    case 'x':
      return `https://twitter.com/intent/tweet?text=${encodeURIComponent(fullText.slice(0, 270))}`;
    case 'reddit':
      return `https://www.reddit.com/submit?url=${encUrl}&title=${encTitle}`;
    case 'linkedin':
      return `https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`;
    case 'youtube':
      return 'https://studio.youtube.com/';
    default:
      return null;
  }
}

/** The title typed, else the first line of the text, else the file name: a post is never refused for a missing title. */
function postTitle(title: string, files: UploadedAttachment[], text: string): string {
  const own = title.trim();
  if (own.length > 1) return own;
  const line = text.trim().split('\n')[0]!.slice(0, 80);
  return line.length > 1 ? line : (files[0]?.name.replace(/\.\w+$/, '') ?? '').padEnd(2, '.') || 'New post';
}

async function pickMediaFiles(): Promise<PickedMobileFile[]> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['video/*', 'image/*', 'application/pdf', '*/*'],
    multiple: true,
    copyToCacheDirectory: true,
  });
  if (res.canceled || !res.assets?.length) return [];
  return res.assets.slice(0, 8).map((a) => ({
    uri: a.uri,
    name: a.name || 'media',
    mimeType: a.mimeType,
    size: a.size,
    file: a.file,
  }));
}

function statusTone(status: string): 'warning' | 'info' | 'success' | 'danger' | 'neutral' {
  if (status === 'Edited & Returned' || status === 'Shared to Daily Feed') return 'success';
  if (status === 'In Editing') return 'info';
  if (status === 'Revision Requested') return 'danger';
  if (status === 'Submitted for Editing') return 'warning';
  return 'neutral';
}

export default function SocialMediaScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { data, error, loading, refreshing, refresh, reload } = useApi<SocialOverview>('/api/social-media/overview', {
    pollMs: 30_000,
  });

  const [tab, setTab] = useState<'daily' | 'studio'>('daily');
  const [subFilter, setSubFilter] = useState<'all' | 'pending' | 'edited' | 'shared'>('all');

  // New Daily Update composer state
  const [showNewUpdate, setShowNewUpdate] = useState(false);
  const [updTitle, setUpdTitle] = useState('');
  const [updCaption, setUpdCaption] = useState('');
  const [updHashtags, setUpdHashtags] = useState('#SWKProperties #DubaiRealEstate #UAEProperties');
  const [updLink, setUpdLink] = useState('https://www.swkpropertiesuae.com');
  const [updFiles, setUpdFiles] = useState<UploadedAttachment[]>([]);
  const [updPosted, setUpdPosted] = useState<PlatformKey[]>([]);
  const [updSeoTitle, setUpdSeoTitle] = useState('');
  const [updSeoDesc, setUpdSeoDesc] = useState('');
  /** Who gets the post; empty = all staff. */
  const [updStaff, setUpdStaff] = useState<number[]>([]);
  const [updUploading, setUpdUploading] = useState(false);
  const [updBusy, setUpdBusy] = useState(false);

  // Staff Raw Upload for Editing composer state
  const [showNewSub, setShowNewSub] = useState(false);
  const [subTitle, setSubTitle] = useState('');
  const [subType, setSubType] = useState<string>(DEFAULT_CONTENT_TYPES[0]);
  const [subCaption, setSubCaption] = useState('');
  const [subBrief, setSubBrief] = useState('');
  const [subPlatforms, setSubPlatforms] = useState<PlatformKey[]>(['facebook', 'instagram', 'x', 'reddit', 'youtube', 'whatsapp']);
  const [subFiles, setSubFiles] = useState<UploadedAttachment[]>([]);
  const [subUploading, setSubUploading] = useState(false);
  const [subBusy, setSubBusy] = useState(false);

  // Admin / IT Editor drawer state
  const [editingSubId, setEditingSubId] = useState<number | null>(null);
  const [editStatus, setEditStatus] = useState<(typeof EDIT_STATUSES)[number]>('Edited & Returned');
  const [editCaption, setEditCaption] = useState('');
  const [editHashtags, setEditHashtags] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editSeoTitle, setEditSeoTitle] = useState('');
  const [editSeoDesc, setEditSeoDesc] = useState('');
  const [editFiles, setEditFiles] = useState<UploadedAttachment[]>([]);
  const [editPublishFeed, setEditPublishFeed] = useState(false);
  const [editUploading, setEditUploading] = useState(false);
  const [editBusy, setEditBusy] = useState(false);

  const [busyKey, setBusyKey] = useState<string | null>(null);

  const platforms = data?.platforms ?? DEFAULT_PLATFORMS;
  const contentTypes = data?.contentTypes ?? DEFAULT_CONTENT_TYPES;
  const isEditor = Boolean(data?.isEditor);

  const toggleInList = (list: PlatformKey[], key: PlatformKey, setter: (next: PlatformKey[]) => void) => {
    tap();
    setter(list.includes(key) ? list.filter((p) => p !== key) : [...list, key]);
  };

  const handleUploadFiles = async (
    setUploading: (v: boolean) => void,
    append: (next: UploadedAttachment[]) => void,
  ) => {
    try {
      const picked = await pickMediaFiles();
      if (!picked.length) return;
      setUploading(true);
      // One at a time, so the files that arrived stay in the form when a later one fails.
      for (const file of picked) append(await uploadSocialMediaFiles([file]));
      success();
    } catch (err) {
      warn();
      Alert.alert('Upload failed', (err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const createSubmission = async () => {
    if (!subFiles.length && !subCaption.trim() && !subBrief.trim()) {
      warn();
      return Alert.alert('Add video or content', 'Upload at least one video/photo/file or enter your script/caption.');
    }
    setSubBusy(true);
    try {
      await api('/api/social-media/submissions', {
        body: {
          title: postTitle(subTitle, subFiles, subCaption || subBrief),
          contentType: subType,
          caption: subCaption.trim(),
          briefNotes: subBrief.trim(),
          targetPlatforms: subPlatforms,
          rawFiles: subFiles,
        },
      });
      success();
      setSubTitle('');
      setSubCaption('');
      setSubBrief('');
      setSubFiles([]);
      setShowNewSub(false);
      reload();
      Alert.alert('Sent to Admin / IT', 'Your raw video & content has been sent for editing. You will be notified once edited content is returned.');
    } catch (err) {
      warn();
      Alert.alert('Could not submit', (err as Error).message);
    } finally {
      setSubBusy(false);
    }
  };

  const openEditorFor = (s: SocialSubmission) => {
    tap();
    if (editingSubId === s.id) {
      setEditingSubId(null);
      return;
    }
    setEditingSubId(s.id);
    setEditStatus(s.status === 'In Editing' ? 'Edited & Returned' : s.status === 'Revision Requested' ? 'Revision Requested' : 'Edited & Returned');
    setEditCaption(s.editedCaption || s.caption || '');
    setEditHashtags(s.editedHashtags || '#SWKProperties #DubaiRealEstate');
    setEditNotes(s.editorNotes || '');
    setEditFiles(s.editedFiles);
    setEditSeoTitle(s.seoTitle);
    setEditSeoDesc(s.seoDescription);
    setEditPublishFeed(false);
  };

  const sendBackEdited = async (subId: number) => {
    setEditBusy(true);
    try {
      await api(`/api/social-media/submissions/${subId}/edit`, {
        method: 'PATCH',
        body: {
          status: editStatus,
          editedFiles: editFiles,
          editedCaption: editCaption.trim(),
          editedHashtags: editHashtags.trim(),
          editorNotes: editNotes.trim(),
          seoTitle: editSeoTitle.trim(),
          seoDescription: editSeoDesc.trim(),
          publishToDailyFeed: editPublishFeed && editStatus === 'Edited & Returned',
        },
      });
      success();
      setEditingSubId(null);
      reload();
      Alert.alert(
        'Edited content sent back',
        editPublishFeed && editStatus === 'Edited & Returned'
          ? 'Returned to the sender and sent to all other staff to post.'
          : 'Returned to the staff member with notification.',
      );
    } catch (err) {
      warn();
      Alert.alert('Could not save edit', (err as Error).message);
    } finally {
      setEditBusy(false);
    }
  };

  const promoteSubmissionToDaily = async (s: SocialSubmission) => {
    setBusyKey(`promote-${s.id}`);
    try {
      await api('/api/social-media/daily-updates', {
        body: {
          submissionId: s.id,
          scheduledPlatforms: s.targetPlatforms,
        },
      });
      success();
      reload();
      setTab('daily');
      Alert.alert('Shared to Daily Updates', 'This content is now live on the Daily Social Updates feed ready to share across all platforms.');
    } catch (err) {
      warn();
      Alert.alert('Could not share', (err as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  const createDailyUpdate = async () => {
    if (updTitle.trim().length < 2 && !updFiles.length && !updCaption.trim()) {
      warn();
      return Alert.alert('Add content', 'Add a photo or video, a caption or a title.');
    }
    setUpdBusy(true);
    try {
      await api('/api/social-media/daily-updates', {
        body: {
          title: postTitle(updTitle, updFiles, updCaption),
          caption: updCaption.trim(),
          hashtags: updHashtags.trim(),
          shareLink: updLink.trim(),
          files: updFiles,
          postedPlatforms: updPosted,
          seoTitle: updSeoTitle.trim(),
          seoDescription: updSeoDesc.trim(),
          assignTo: updStaff,
        },
      });
      success();
      setUpdTitle('');
      setUpdCaption('');
      setUpdFiles([]);
      setUpdPosted([]);
      setUpdSeoTitle('');
      setUpdSeoDesc('');
      setUpdStaff([]);
      setShowNewUpdate(false);
      reload();
    } catch (err) {
      warn();
      Alert.alert('Could not publish update', (err as Error).message);
    } finally {
      setUpdBusy(false);
    }
  };

  /** Tick a platform as posted on my own account (or untick it). */
  const markMine = async (upd: SocialDailyUpdate, platform: PlatformKey, posted: boolean) => {
    setBusyKey(`plat-${upd.id}-${platform}`);
    try {
      await api(`/api/social-media/daily-updates/${upd.id}/my-post`, { method: 'PATCH', body: { platform, posted } });
      if (posted) success();
      reload();
    } catch (err) {
      warn();
      Alert.alert('Could not update status', (err as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  const cyclePlatformStatus = async (upd: SocialDailyUpdate, platform: PlatformKey) => {
    const cur = upd.platforms[platform]?.status ?? 'pending';
    const next: 'pending' | 'scheduled' | 'posted' =
      cur === 'pending' ? 'posted' : cur === 'posted' ? 'scheduled' : 'pending';
    setBusyKey(`plat-${upd.id}-${platform}`);
    tap();
    try {
      await api(`/api/social-media/daily-updates/${upd.id}/platform`, {
        method: 'PATCH',
        body: { platform, status: next },
      });
      if (next === 'posted') success();
      reload();
    } catch (err) {
      warn();
      Alert.alert('Could not update status', (err as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  const shareToPlatform = async (upd: SocialDailyUpdate, pm: PlatformMeta) => {
    const fullText = buildShareText(upd.seoTitle || upd.title, upd.caption, upd.hashtags, upd.shareLink);
    await Clipboard.setStringAsync(fullText);
    tap();

    const firstFile = upd.files[0];
    const preferNativeFileShare =
      Platform.OS !== 'web' &&
      Boolean(firstFile) &&
      (pm.key === 'instagram' || pm.key === 'tiktok' || pm.key === 'youtube' || pm.key === 'whatsapp' || pm.key === 'facebook');

    const finishPrompt = () => {
      if (upd.mine ? upd.mine.posted[pm.key] : !isEditor || upd.platforms[pm.key]?.status === 'posted') return;
      Alert.alert(
        `Shared on ${pm.label}?`,
        `Caption & hashtags were copied to your clipboard. Mark ${pm.label} as posted?`,
        [
          { text: 'Not yet', style: 'cancel' },
          {
            text: `Mark ${pm.label} Posted`,
            onPress: () => {
              if (upd.mine) return void markMine(upd, pm.key, true);
              void api(`/api/social-media/daily-updates/${upd.id}/platform`, {
                method: 'PATCH',
                body: { platform: pm.key, status: 'posted' },
              })
                .then(() => {
                  success();
                  reload();
                })
                .catch(() => {});
            },
          },
        ],
      );
    };

    if (preferNativeFileShare && firstFile) {
      setBusyKey(`share-${upd.id}-${pm.key}`);
      try {
        await downloadAndShare(firstFile.url, firstFile.name, firstFile.mime || 'application/octet-stream');
        finishPrompt();
      } catch {
        const deep = platformShareUrl(pm.key, upd.title, fullText, upd.shareLink);
        if (deep) await Linking.openURL(deep).catch(() => {});
        finishPrompt();
      } finally {
        setBusyKey(null);
      }
      return;
    }

    const url = platformShareUrl(pm.key, upd.title, fullText, upd.shareLink);
    if (url) {
      await Linking.openURL(url).catch(() => {});
    }
    finishPrompt();
  };

  const filteredSubmissions = (data?.submissions ?? []).filter((s) => {
    if (subFilter === 'pending') return s.status === 'Submitted for Editing' || s.status === 'In Editing' || s.status === 'Revision Requested';
    if (subFilter === 'edited') return s.status === 'Edited & Returned';
    if (subFilter === 'shared') return s.status === 'Shared to Daily Feed';
    return true;
  });

  const c = data?.counts;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, paddingBottom: Math.max(space.xxl * 2, insets.bottom + 48), gap: space.lg }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.primary} />}>
        {error ? <ErrorBanner message={error.message} onRetry={reload} /> : null}

        {loading && !data ? (
          <View style={{ gap: space.md }}>
            <Skeleton height={160} />
            <Skeleton height={120} />
            <Skeleton height={220} />
          </View>
        ) : (
          <>
            {/* HERO DAILY SOCIAL MEDIA STATUS BOARD */}
            <View style={[styles.hero, { backgroundColor: t.hero, borderRadius: t.cardRadius + 4 }]}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Txt variant="label" style={{ color: Brand.goldGleam }}>
                  SOCIAL MEDIA STUDIO · {data?.todayDubai || ''}
                </Txt>
                {isEditor ? <Badge label="Admin / IT Editor" tone="gold" /> : <Badge label="Staff Creator" tone="info" />}
              </Row>

              <Txt variant="title" tone="heroText" style={{ marginTop: space.xs }}>
                {c ? `${c.platformsPostedToday}/${c.totalPlatforms} Platforms Updated Today` : 'Social Media Hub'}
              </Txt>
              <Txt variant="caption" tone="heroMuted" style={{ marginTop: 2 }}>
                {isEditor ? 'Send finished posts for staff to share, and return their raw videos edited with SEO text and captions.' : 'Share the posts sent to you on your own accounts, or send your raw videos and photos to be edited.'}
              </Txt>

              {/* LIVE PLATFORM STATUS STRIP (FB, IG, X, Reddit, YouTube, WhatsApp, LinkedIn, TikTok) */}
              <View style={styles.platformGrid}>
                {(data?.dailyPlatformSummary ?? []).map((ps) => {
                  const done = ps.postedToday > 0;
                  const sched = !done && ps.scheduledToday > 0;
                  return (
                    <View
                      key={ps.platform}
                      style={[
                        styles.platformPill,
                        {
                          borderColor: done ? Brand.mint : sched ? Brand.gold : 'rgba(255,255,255,0.16)',
                          backgroundColor: done ? 'rgba(52,211,153,0.16)' : 'rgba(255,255,255,0.07)',
                        },
                      ]}>
                      <View style={[styles.platDot, { backgroundColor: ps.color }]} />
                      <Txt variant="caption" tone="heroText" style={{ fontWeight: '700', fontSize: 11.5 }} numberOfLines={1}>
                        {ps.shortLabel}
                      </Txt>
                      <Icon
                        name={done ? 'checkCircle' : sched ? 'clock' : 'circle'}
                        size={13}
                        color={done ? Brand.mint : sched ? Brand.goldGleam : '#98A9B4'}
                      />
                    </View>
                  );
                })}
              </View>

              {c ? (
                <Row style={{ marginTop: space.md, gap: 6, flexWrap: 'wrap' }}>
                  <View style={styles.kpiChip}>
                    <Txt variant="caption" tone="heroMuted" style={{ fontSize: 11 }}>
                      Needs Edit
                    </Txt>
                    <Txt variant="caption" tone="heroText" style={{ fontWeight: '800', fontSize: 12 }}>
                      {c.pendingEdit + c.inEditing}
                    </Txt>
                  </View>
                  <View style={styles.kpiChip}>
                    <Txt variant="caption" tone="heroMuted" style={{ fontSize: 11 }}>
                      Edited &amp; Ready
                    </Txt>
                    <Txt variant="caption" tone="heroText" style={{ fontWeight: '800', fontSize: 12 }}>
                      {c.editedReturned}
                    </Txt>
                  </View>
                  <View style={styles.kpiChip}>
                    <Txt variant="caption" tone="heroMuted" style={{ fontSize: 11 }}>
                      Today’s Updates
                    </Txt>
                    <Txt variant="caption" tone="heroText" style={{ fontWeight: '800', fontSize: 12 }}>
                      {c.todayUpdatesCount}
                    </Txt>
                  </View>
                </Row>
              ) : null}
            </View>

            {/* SEGMENTED TAB SWITCH */}
            <View style={[styles.tabBar, { backgroundColor: t.surface, borderColor: t.border }]}>
              {(
                [
                  ['daily', isEditor ? `Posts to staff (${data?.dailyUpdates.length ?? 0})` : `Posts for me (${c?.toPost ?? 0})`],
                  ['studio', `${isEditor ? 'To edit' : 'My content'} (${data?.submissions.length ?? 0})`],
                ] as const
              ).map(([id, label]) => {
                const active = tab === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      tap();
                      setTab(id);
                    }}
                    style={[styles.tabBtn, active && { backgroundColor: t.primary }]}>
                    <Txt variant="caption" style={{ fontWeight: '700', color: active ? t.primaryText : t.text }} numberOfLines={1}>
                      {label}
                    </Txt>
                  </Pressable>
                );
              })}
            </View>

            {/* ==================== TAB 1: DAILY UPDATES & MULTI-PLATFORM SHARE ==================== */}
            {tab === 'daily' ? (
              <View style={{ gap: space.md }}>
                {isEditor ? (
                  <Button
                    title={showNewUpdate ? 'Close' : 'Send a post to staff'}
                    kind={showNewUpdate ? 'secondary' : 'gold'}
                    icon={showNewUpdate ? 'close' : 'plus'}
                    onPress={() => setShowNewUpdate((v) => !v)}
                  />
                ) : null}

                {showNewUpdate ? (
                  <Card style={{ gap: space.md, borderColor: t.primary, borderWidth: 1 }}>
                    <Txt variant="h2">Send a post to staff</Txt>
                    <Field
                      label="Headline / Topic"
                      value={updTitle}
                      onChangeText={setUpdTitle}
                      placeholder="e.g. Dubai Marina Waterfront 2BR Launch"
                      maxLength={200}
                    />
                    <Field
                      label="Post caption"
                      value={updCaption}
                      onChangeText={setUpdCaption}
                      placeholder="The caption staff will post"
                      multiline
                      maxLength={4000}
                    />
                    <Field label="Hashtags" value={updHashtags} onChangeText={setUpdHashtags} maxLength={1000} />
                    <Field label="SEO title" value={updSeoTitle} onChangeText={setUpdSeoTitle} maxLength={200} />
                    <Field label="SEO description" value={updSeoDesc} onChangeText={setUpdSeoDesc} multiline maxLength={1000} />
                    <Field label="Target link (optional)" value={updLink} onChangeText={setUpdLink} maxLength={500} />

                    <View style={{ gap: space.sm }}>
                      <Txt variant="label" tone="muted">
                        Attach original video / photo / creative ({updFiles.length})
                      </Txt>
                      {updFiles.map((f) => (
                        <Row key={f.id} style={[styles.filePill, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                          <Icon name="doc" size={16} color={t.primary} />
                          <Txt variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
                            {f.name} {f.size ? `(${formatFileBytes(f.size)})` : ''}
                          </Txt>
                          <Pressable onPress={() => setUpdFiles((all) => all.filter((x) => x.id !== f.id))} hitSlop={8}>
                            <Icon name="trash" size={15} color={t.danger} />
                          </Pressable>
                        </Row>
                      ))}
                      <Button
                        small
                        kind="secondary"
                        icon="paperclip"
                        loading={updUploading}
                        title={updUploading ? 'Uploading…' : 'Upload video / image / file'}
                        onPress={() => void handleUploadFiles(setUpdUploading, (next) => setUpdFiles((p) => [...p, ...next]))}
                      />
                    </View>

                    <View style={{ gap: space.sm }}>
                      <Txt variant="label" tone="muted">
                        Already on the company accounts (optional)
                      </Txt>
                      <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                        {platforms.map((pm) => (
                          <Chip
                            key={pm.key}
                            label={pm.label}
                            selected={updPosted.includes(pm.key)}
                            color={pm.color}
                            onPress={() => toggleInList(updPosted, pm.key, setUpdPosted)}
                          />
                        ))}
                      </Row>
                    </View>

                    <View style={{ gap: space.sm }}>
                      <Txt variant="label" tone="muted">
                        Who should post it
                      </Txt>
                      <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                        <Chip label="All staff" selected={!updStaff.length} onPress={() => setUpdStaff([])} />
                        {(data?.staff ?? []).map((p) => (
                          <Chip key={p.id} label={p.name} selected={updStaff.includes(p.id)} onPress={() => setUpdStaff((l) => (l.includes(p.id) ? l.filter((x) => x !== p.id) : [...l, p.id]))} />
                        ))}
                      </Row>
                    </View>

                    <Button title={updStaff.length ? `Send to ${updStaff.length} staff` : 'Send to all staff'} icon="send" loading={updBusy} disabled={updUploading} onPress={() => void createDailyUpdate()} />
                  </Card>
                ) : null}

                {(data?.dailyUpdates ?? []).length === 0 ? (
                  <EmptyState
                    icon="globe"
                    title="No posts yet"
                    body="Finished posts from the media team show here, ready to share."
                  />
                ) : (
                  (data?.dailyUpdates ?? []).map((upd) => (
                    <Card key={upd.id} style={{ gap: space.md }}>
                      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: space.sm }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
                            {upd.updateDate} · {upd.authorName}
                          </Txt>
                          <Txt variant="h2" style={{ marginTop: 2 }}>
                            {upd.title}
                          </Txt>
                        </View>
                        <Badge
                          label={isEditor && upd.sentTo ? `${upd.targets.filter((x) => x.postedAt).length} of ${upd.sentTo} posted` : upd.mine?.postedAt ? 'Posted' : 'To post'}
                          tone={(isEditor && upd.sentTo ? upd.targets.every((x) => x.postedAt) : upd.mine?.postedAt) ? 'success' : 'warning'}
                        />
                      </Row>

                      {/* ORIGINAL SHARED MEDIA PREVIEWS */}
                      {upd.files.length > 0 ? (
                        <View style={{ gap: 6 }}>
                          {upd.files.map((f) => (
                            <ChatAttachmentView
                              key={`${upd.id}-${f.id}`}
                              attachment={toChatAttachment(f)}
                              mine={false}
                              fg={t.text}
                              accent={t.primary}
                            />
                          ))}
                        </View>
                      ) : null}

                      {upd.caption ? (
                        <Txt style={{ lineHeight: 21 }} selectable>
                          {upd.caption}
                        </Txt>
                      ) : null}
                      {upd.hashtags ? (
                        <Txt variant="caption" tone="primary" selectable>
                          {upd.hashtags}
                        </Txt>
                      ) : null}

                      {upd.seoTitle || upd.seoDescription ? (
                        <Txt variant="caption" tone="muted" selectable>
                          SEO: {[upd.seoTitle, upd.seoDescription].filter(Boolean).join(' · ')}
                        </Txt>
                      ) : null}
                      {isEditor && upd.targets.length ? (
                        <Txt variant="caption" tone="muted">
                          {upd.targets
                            .map((x) => `${x.name}: ${x.postedAt ? platforms.filter((p) => x.posted[p.key]).map((p) => p.label).join(', ') : 'not yet'}`)
                            .join('\n')}
                        </Txt>
                      ) : null}

                      <Row style={{ gap: space.sm }}>
                        <Button
                          small
                          kind="secondary"
                          icon="copy"
                          title="Copy Caption & Tags"
                          onPress={async () => {
                            await Clipboard.setStringAsync(buildShareText(upd.title, upd.caption, upd.hashtags, upd.shareLink));
                            success();
                            Alert.alert('Copied', 'Caption, hashtags, and link copied to clipboard.');
                          }}
                        />
                      </Row>

                      {/* MULTI-PLATFORM SHARE & DAILY UPDATE STATUS MATRIX */}
                      <View style={{ gap: space.sm }}>
                        <Txt variant="label" tone="muted">
                          {upd.mine ? 'My accounts: tap to share, then tick' : 'Company accounts'}
                        </Txt>
                        <View style={styles.shareGrid}>
                          {platforms.map((pm) => {
                            const st = upd.mine ? (upd.mine.posted[pm.key] ? 'posted' : 'pending') : (upd.platforms[pm.key]?.status ?? 'pending');
                            const isPosted = st === 'posted';
                            const isSched = st === 'scheduled';
                            return (
                              <View
                                key={pm.key}
                                style={[
                                  styles.shareRow,
                                  {
                                    backgroundColor: t.surfaceAlt,
                                    borderColor: isPosted ? t.success : t.border,
                                  },
                                ]}>
                                <Pressable
                                  onPress={() => void shareToPlatform(upd, pm)}
                                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                  <View style={[styles.platBadge, { backgroundColor: pm.color }]}>
                                    <Txt style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{pm.shortLabel}</Txt>
                                  </View>
                                  <View style={{ flex: 1, minWidth: 0 }}>
                                    <Txt variant="caption" style={{ fontWeight: '700' }} numberOfLines={1}>
                                      {busyKey === `share-${upd.id}-${pm.key}` ? 'Sharing…' : `Share ${pm.label}`}
                                    </Txt>
                                    {!upd.mine && upd.platforms[pm.key]?.updatedBy && st !== 'pending' ? (
                                      <Txt variant="caption" tone="faint" style={{ fontSize: 10.5 }} numberOfLines={1}>
                                        {upd.platforms[pm.key].updatedBy}
                                      </Txt>
                                    ) : null}
                                  </View>
                                </Pressable>
                                <Pressable
                                  onPress={() => void (upd.mine ? markMine(upd, pm.key, !isPosted) : cyclePlatformStatus(upd, pm.key))}
                                  disabled={(!upd.mine && !isEditor) || busyKey === `plat-${upd.id}-${pm.key}`}
                                  hitSlop={6}
                                  style={[
                                    styles.statusToggle,
                                    {
                                      backgroundColor: isPosted ? `${t.success}22` : isSched ? `${t.warning}22` : t.surface,
                                      borderColor: isPosted ? t.success : isSched ? t.warning : t.border,
                                    },
                                  ]}>
                                  <Icon
                                    name={isPosted ? 'checkCircle' : isSched ? 'clock' : 'circle'}
                                    size={13}
                                    color={isPosted ? t.success : isSched ? t.warning : t.textFaint}
                                  />
                                  <Txt
                                    variant="caption"
                                    style={{
                                      fontSize: 11,
                                      fontWeight: '700',
                                      color: isPosted ? t.success : isSched ? t.warning : t.textMuted,
                                    }}>
                                    {isPosted ? 'Posted' : isSched ? 'Sched.' : 'Pending'}
                                  </Txt>
                                </Pressable>
                              </View>
                            );
                          })}
                        </View>
                      </View>
                    </Card>
                  ))
                )}
              </View>
            ) : (
              /* ==================== TAB 2: STAFF UPLOAD -> ADMIN / IT EDITED RETURN ==================== */
              <View style={{ gap: space.md }}>
                <Button
                  title={showNewSub ? 'Close Upload Form' : 'Send raw video or photos'}
                  kind={showNewSub ? 'secondary' : 'gold'}
                  icon={showNewSub ? 'close' : 'video'}
                  onPress={() => setShowNewSub((v) => !v)}
                />

                {showNewSub ? (
                  <Card style={{ gap: space.md, borderColor: t.primary, borderWidth: 1 }}>
                    <Txt variant="h2">Send Raw Content to Admin / IT</Txt>
                    <Field
                      label="Title"
                      value={subTitle}
                      onChangeText={setSubTitle}
                      placeholder="e.g. Palm Jumeirah Villa Walkthrough Video"
                      maxLength={200}
                    />
                    <View style={{ gap: 6 }}>
                      <Txt variant="label" tone="muted">
                        Content type
                      </Txt>
                      <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                        {contentTypes.map((ct) => (
                          <Chip key={ct} label={ct} selected={subType === ct} onPress={() => setSubType(ct)} />
                        ))}
                      </Row>
                    </View>
                    <View style={{ gap: 6 }}>
                      <Txt variant="label" tone="muted">
                        Target social platforms
                      </Txt>
                      <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                        {platforms.map((pm) => (
                          <Chip
                            key={pm.key}
                            label={pm.label}
                            selected={subPlatforms.includes(pm.key)}
                            color={pm.color}
                            onPress={() => toggleInList(subPlatforms, pm.key, setSubPlatforms)}
                          />
                        ))}
                      </Row>
                    </View>
                    <Field
                      label="Draft caption / script"
                      value={subCaption}
                      onChangeText={setSubCaption}
                      placeholder="Key price, community, handover, CTA…"
                      multiline
                      maxLength={4000}
                    />
                    <Field
                      label="Editing instructions for Admin / IT"
                      value={subBrief}
                      onChangeText={setSubBrief}
                      placeholder="Add SWK logo intro, Arabic/English subtitles, upbeat music, trim first 3 seconds…"
                      multiline
                      maxLength={4000}
                    />

                    <View style={{ gap: space.sm }}>
                      <Txt variant="label" tone="muted">
                        Raw videos / photos / files ({subFiles.length})
                      </Txt>
                      {subFiles.map((f) => (
                        <Row key={f.id} style={[styles.filePill, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                          <Icon name="video" size={16} color={t.primary} />
                          <Txt variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
                            {f.name} {f.size ? `(${formatFileBytes(f.size)})` : ''}
                          </Txt>
                          <Pressable onPress={() => setSubFiles((all) => all.filter((x) => x.id !== f.id))} hitSlop={8}>
                            <Icon name="trash" size={15} color={t.danger} />
                          </Pressable>
                        </Row>
                      ))}
                      <Button
                        small
                        kind="secondary"
                        icon="paperclip"
                        loading={subUploading}
                        title={subUploading ? 'Uploading raw media…' : 'Pick raw video / photos / files'}
                        onPress={() => void handleUploadFiles(setSubUploading, (next) => setSubFiles((p) => [...p, ...next]))}
                      />
                    </View>

                    <Button title="Submit to Admin / IT for Editing" icon="send" loading={subBusy} disabled={subUploading} onPress={() => void createSubmission()} />
                  </Card>
                ) : null}

                {/* FILTER CHIPS */}
                <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['all', 'All'],
                      ['pending', 'Needs Edit'],
                      ['edited', 'Edited & Ready'],
                      ['shared', 'Shared to Feed'],
                    ] as const
                  ).map(([k, label]) => (
                    <Chip key={k} label={label} selected={subFilter === k} onPress={() => setSubFilter(k)} />
                  ))}
                </Row>

                {filteredSubmissions.length === 0 ? (
                  <EmptyState
                    icon="video"
                    title="No content submissions here"
                    body="Upload your raw property videos, reels, or photos and Admin / IT will edit and return them directly here."
                  />
                ) : (
                  filteredSubmissions.map((s) => (
                    <Card key={s.id} style={{ gap: space.md }}>
                      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: space.sm }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Txt variant="caption" tone="muted" style={{ fontWeight: '700' }}>
                            {s.refNo} · {s.contentType} · {s.authorName} · {timeAgo(s.createdAt)}
                          </Txt>
                          <Txt variant="h2" style={{ marginTop: 2 }}>
                            {s.title}
                          </Txt>
                        </View>
                        <Badge label={s.status} tone={statusTone(s.status)} />
                      </Row>

                      {s.targetPlatforms.length > 0 ? (
                        <Row style={{ gap: 5, flexWrap: 'wrap' }}>
                          {s.targetPlatforms.map((pk) => {
                            const pm = platforms.find((p) => p.key === pk);
                            if (!pm) return null;
                            return (
                              <View key={pk} style={[styles.miniPlatTag, { backgroundColor: `${pm.color}1c`, borderColor: `${pm.color}55` }]}>
                                <Txt style={{ fontSize: 10.5, fontWeight: '700', color: pm.color }}>{pm.label}</Txt>
                              </View>
                            );
                          })}
                        </Row>
                      ) : null}

                      {/* RAW UPLOADED CONTENT */}
                      <View style={[styles.subBox, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
                        <Txt variant="label" tone="muted">
                          Raw Content Uploaded by {s.authorName}
                        </Txt>
                        {s.rawFiles.length > 0 ? (
                          <View style={{ gap: 6, marginTop: 6 }}>
                            {s.rawFiles.map((f) => (
                              <ChatAttachmentView
                                key={`raw-${s.id}-${f.id}`}
                                attachment={toChatAttachment(f)}
                                mine={false}
                                fg={t.text}
                                accent={t.primary}
                              />
                            ))}
                          </View>
                        ) : null}
                        {s.caption ? (
                          <Txt variant="caption" style={{ marginTop: 4 }}>
                            Caption: {s.caption}
                          </Txt>
                        ) : null}
                        {s.briefNotes ? (
                          <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                            Edit brief: {s.briefNotes}
                          </Txt>
                        ) : null}
                      </View>

                      {/* EDITED CONTENT RETURNED BY ADMIN / IT */}
                      {s.editedFiles.length > 0 || s.editedCaption || s.editorNotes ? (
                        <View style={[styles.subBox, { backgroundColor: `${t.success}12`, borderColor: `${t.success}55` }]}>
                          <Row style={{ justifyContent: 'space-between' }}>
                            <Txt variant="label" tone="success">
                              Edited Content Returned · {s.editorName || 'Admin / IT'}
                            </Txt>
                            {s.editedAt ? (
                              <Txt variant="caption" tone="faint" style={{ fontSize: 11 }}>
                                {timeAgo(s.editedAt)}
                              </Txt>
                            ) : null}
                          </Row>
                          {s.editedFiles.length > 0 ? (
                            <View style={{ gap: 6, marginTop: 6 }}>
                              {s.editedFiles.map((f) => (
                                <ChatAttachmentView
                                  key={`ed-${s.id}-${f.id}`}
                                  attachment={toChatAttachment(f)}
                                  mine={false}
                                  fg={t.text}
                                  accent={t.success}
                                />
                              ))}
                            </View>
                          ) : null}
                          {s.editedCaption ? (
                            <Txt variant="caption" style={{ marginTop: 6, lineHeight: 19 }} selectable>
                              {s.editedCaption}
                            </Txt>
                          ) : null}
                          {s.editedHashtags ? (
                            <Txt variant="caption" tone="primary" style={{ marginTop: 2 }} selectable>
                              {s.editedHashtags}
                            </Txt>
                          ) : null}
                          {s.seoTitle || s.seoDescription ? (
                            <Txt variant="caption" style={{ marginTop: 4 }} selectable>
                              SEO: {[s.seoTitle, s.seoDescription].filter(Boolean).join(' · ')}
                            </Txt>
                          ) : null}
                          {s.editorNotes ? (
                            <Txt variant="caption" tone="muted" style={{ marginTop: 4 }}>
                              Editor note: {s.editorNotes}
                            </Txt>
                          ) : null}
                          <Row style={{ gap: space.sm, marginTop: space.sm, flexWrap: 'wrap' }}>
                            {isEditor && s.status !== 'Shared to Daily Feed' ? (
                              <Button
                                small
                                kind="gold"
                                icon="send"
                                loading={busyKey === `promote-${s.id}`}
                                title="Send to all staff"
                                onPress={() => void promoteSubmissionToDaily(s)}
                              />
                            ) : null}
                            <Button
                              small
                              kind="secondary"
                              icon="copy"
                              title="Copy Final Caption"
                              onPress={async () => {
                                await Clipboard.setStringAsync([s.editedCaption || s.caption, s.editedHashtags].filter(Boolean).join('\n\n'));
                                success();
                                Alert.alert('Copied', 'Final edited caption copied.');
                              }}
                            />
                          </Row>
                        </View>
                      ) : null}

                      {/* ADMIN / IT EDITOR ACTIONS */}
                      {isEditor ? (
                        <View style={{ gap: space.sm }}>
                          <Button
                            small
                            kind={editingSubId === s.id ? 'secondary' : 'primary'}
                            icon={editingSubId === s.id ? 'close' : 'note'}
                            title={editingSubId === s.id ? 'Close Editor Panel' : 'Admin / IT: Send Back Edited Content'}
                            onPress={() => openEditorFor(s)}
                          />

                          {editingSubId === s.id ? (
                            <View style={[styles.editorPanel, { backgroundColor: t.surfaceAlt, borderColor: t.primary }]}>
                              <Txt variant="bodyStrong">Admin / IT Edited Content Delivery</Txt>
                              <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                                {EDIT_STATUSES.map((st) => (
                                  <Chip key={st} label={st} selected={editStatus === st} onPress={() => setEditStatus(st)} />
                                ))}
                              </Row>

                              <View style={{ gap: space.xs }}>
                                <Txt variant="label" tone="muted">
                                  Edited final videos / graphics ({editFiles.length})
                                </Txt>
                                {editFiles.map((f) => (
                                  <Row key={f.id} style={[styles.filePill, { backgroundColor: t.surface, borderColor: t.border }]}>
                                    <Icon name="checkCircle" size={15} color={t.success} />
                                    <Txt variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
                                      {f.name}
                                    </Txt>
                                    <Pressable onPress={() => setEditFiles((all) => all.filter((x) => x.id !== f.id))} hitSlop={8}>
                                      <Icon name="trash" size={15} color={t.danger} />
                                    </Pressable>
                                  </Row>
                                ))}
                                <Button
                                  small
                                  kind="secondary"
                                  icon="paperclip"
                                  loading={editUploading}
                                  title={editUploading ? 'Uploading edited files…' : 'Attach edited video / graphic'}
                                  onPress={() => void handleUploadFiles(setEditUploading, (next) => setEditFiles((p) => [...p, ...next]))}
                                />
                              </View>

                              <Field label="Final polished caption" value={editCaption} onChangeText={setEditCaption} multiline maxLength={4000} />
                              <Field label="Final hashtags" value={editHashtags} onChangeText={setEditHashtags} maxLength={1000} />
                              <Field label="SEO title" value={editSeoTitle} onChangeText={setEditSeoTitle} maxLength={200} />
                              <Field label="SEO description" value={editSeoDesc} onChangeText={setEditSeoDesc} multiline maxLength={1000} />
                              <Field label="Editor notes for staff" value={editNotes} onChangeText={setEditNotes} multiline maxLength={4000} />

                              {editStatus === 'Edited & Returned' ? (
                                <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                                  <Txt variant="caption" style={{ flex: 1, fontWeight: '600' }}>
                                    Also send this post to all other staff
                                  </Txt>
                                  <Switch value={editPublishFeed} onValueChange={setEditPublishFeed} />
                                </Row>
                              ) : null}

                              <Button
                                title="Send Edited Content Back"
                                kind="gold"
                                icon="send"
                                loading={editBusy}
                                disabled={editUploading}
                                onPress={() => void sendBackEdited(s.id)}
                              />
                            </View>
                          ) : null}
                        </View>
                      ) : null}
                    </Card>
                  ))
                )}
              </View>
            )}
          </>
        )}
      </KeyboardScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    padding: space.lg,
    overflow: 'hidden',
  },
  platformGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: space.md,
  },
  platformPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  platDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  kpiChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  tabBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  filePill: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 8,
  },
  shareGrid: {
    gap: 7,
  },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  platBadge: {
    minWidth: 38,
    height: 28,
    paddingHorizontal: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  miniPlatTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  subBox: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 4,
  },
  editorPanel: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: space.md,
  },
});
