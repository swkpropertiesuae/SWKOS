import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, Row, tap, Txt } from '@/components/ui';
import { isVoiceNote, VoiceNote } from '@/components/voice-note';
import { getAuthToken } from '@/lib/api';
import { getActiveApiBaseUrl, isTrustedApiBaseUrl, normalizeApiBaseUrl } from '@/lib/config';
import { downloadAndShare } from '@/lib/files';
import { Brand, radius, space } from '@/lib/theme';
import type { ChatAttachment } from '@/lib/types';

export type AttachmentMediaKind = 'image' | 'video' | 'audio' | 'file';

export function classifyAttachment(a: Pick<ChatAttachment, 'name' | 'mimeType'>): AttachmentMediaKind {
  const mime = String(a.mimeType || '').toLowerCase();
  const name = String(a.name || '').toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp|heic|heif)$/i.test(name)) return 'image';
  if (mime.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv|3gp)$/i.test(name)) return 'video';
  if (mime.startsWith('audio/') || /\.(m4a|mp3|ogg|oga|wav|aac|opus)$/i.test(name) || /^voice-.*\.m4a$/i.test(name)) return 'audio';
  return 'file';
}

export function formatFileBytes(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileExtLabel(name: string, mime?: string): string {
  const m = /\.([a-z0-9]{1,6})$/i.exec(name.trim());
  if (m) return m[1]!.toUpperCase();
  if (mime?.includes('pdf')) return 'PDF';
  if (mime?.includes('spreadsheet') || mime?.includes('excel')) return 'XLSX';
  if (mime?.includes('word')) return 'DOCX';
  return 'FILE';
}

function badgeColorForExt(ext: string): string {
  switch (ext) {
    case 'PDF':
      return '#dc2626';
    case 'XLS':
    case 'XLSX':
    case 'CSV':
      return '#15803d';
    case 'DOC':
    case 'DOCX':
      return '#1D8DD8';
    case 'PPT':
    case 'PPTX':
      return '#d97706';
    case 'ZIP':
    case 'RAR':
      return '#6d28d9';
    default:
      return Brand.teal;
  }
}

export function resolveAttachmentFullUrl(rawUrl?: string | null): string | null {
  const u = String(rawUrl || '').trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) return u;
  const base = getActiveApiBaseUrl().replace(/\/+$/, '');
  if (u.startsWith('/api/')) return `${base}${u}`;
  return `${base}/api/v1${u.startsWith('/') ? '' : '/'}${u}`;
}

export function useAuthMediaSource(rawUrl?: string | null) {
  const fullUrl = resolveAttachmentFullUrl(rawUrl);
  const token = getAuthToken();
  const [webBlobUrl, setWebBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || !fullUrl) return;
    let alive = true;
    let objUrl: string | null = null;
    fetch(fullUrl, {
      headers: {
        'X-SWK-Client': 'native',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!alive || !blob) return;
        objUrl = URL.createObjectURL(blob);
        setWebBlobUrl(objUrl);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [fullUrl, token]);

  if (!fullUrl) return null;
  if (Platform.OS === 'web') return webBlobUrl ? { uri: webBlobUrl } : null;
  return {
    uri: fullUrl,
    headers: {
      'X-SWK-Client': 'native',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
}

async function openOriginalFile(a: ChatAttachment) {
  const fullUrl = resolveAttachmentFullUrl(a.downloadUrl);
  if (!fullUrl) throw new Error('File URL is unavailable.');
  const mime = a.mimeType || 'application/octet-stream';

  if (Platform.OS === 'web') {
    const token = getAuthToken();
    const res = await fetch(fullUrl, {
      headers: { 'X-SWK-Client': 'native', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) throw new Error('Could not download the original file.');
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objUrl;
    link.download = a.name || 'file';
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
    return;
  }

  if (/^https?:\/\//i.test(fullUrl) && !isTrustedApiBaseUrl(normalizeApiBaseUrl(fullUrl))) {
    throw new Error('Blocked download from an untrusted host.');
  }
  await downloadAndShare(fullUrl, a.name || 'file', mime);
}

/** Renders the actual shared original file (inline photo + lightbox, voice player, video card, or original document card). */
export function ChatAttachmentView({
  attachment,
  mine,
  fg,
  accent,
  fallbackVoiceSeconds,
}: {
  attachment: ChatAttachment;
  mine: boolean;
  fg: string;
  accent: string;
  fallbackVoiceSeconds?: number;
}) {
  const insets = useSafeAreaInsets();
  const kind = isVoiceNote(attachment) ? 'audio' : classifyAttachment(attachment);
  const mediaSource = useAuthMediaSource(kind === 'image' ? attachment.downloadUrl : null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [opening, setOpening] = useState(false);

  const handleOpen = async () => {
    if (opening) return;
    tap();
    setOpening(true);
    try {
      await openOriginalFile(attachment);
    } catch (err) {
      Alert.alert('Could not open file', (err as Error).message);
    } finally {
      setOpening(false);
    }
  };

  if (kind === 'audio') {
    return <VoiceNote attachment={attachment} color={fg} accent={accent} fallbackSeconds={fallbackVoiceSeconds} />;
  }

  const sizeLabel = formatFileBytes(attachment.sizeBytes);
  const ext = fileExtLabel(attachment.name, attachment.mimeType);

  if (kind === 'image' && !imgFailed) {
    return (
      <>
        <Pressable
          onPress={() => {
            tap();
            setViewerOpen(true);
          }}
          accessibilityRole="imagebutton"
          accessibilityLabel={`View shared image ${attachment.name}`}
          style={styles.imageWrap}>
          {mediaSource ? (
            <Image
              source={mediaSource}
              style={styles.imageThumb}
              contentFit="cover"
              transition={150}
              onError={() => setImgFailed(true)}
            />
          ) : (
            <View style={[styles.imageThumb, styles.imagePlaceholder]}>
              <ActivityIndicator color={accent} />
            </View>
          )}
          <View style={styles.imageOverlay}>
            <Txt variant="caption" numberOfLines={1} style={styles.imageCaption}>
              {attachment.name}
            </Txt>
            {sizeLabel ? (
              <Txt variant="caption" style={styles.imageSize}>
                {sizeLabel}
              </Txt>
            ) : null}
          </View>
        </Pressable>

        <Modal visible={viewerOpen} transparent animationType="fade" onRequestClose={() => setViewerOpen(false)}>
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalTop, { paddingTop: insets.top + space.sm }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt variant="bodyStrong" tone="heroText" numberOfLines={1}>
                  {attachment.name}
                </Txt>
                {sizeLabel ? (
                  <Txt variant="caption" tone="heroMuted">
                    {ext} · {sizeLabel}
                  </Txt>
                ) : null}
              </View>
              <Button small kind="secondary" title="Close" color="#fff" style={styles.modalCloseBtn} onPress={() => setViewerOpen(false)} />
            </View>
            <View style={styles.modalBody}>
              {mediaSource ? (
                <Image source={mediaSource} style={styles.modalImage} contentFit="contain" />
              ) : (
                <ActivityIndicator color="#fff" size="large" />
              )}
            </View>
            <View style={[styles.modalBottom, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
              <Button
                title={opening ? 'Preparing original…' : 'Open / Save Original File'}
                kind="gold"
                icon="doc"
                loading={opening}
                onPress={() => void handleOpen()}
              />
            </View>
          </View>
        </Modal>
      </>
    );
  }

  if (kind === 'video') {
    return (
      <Pressable
        onPress={() => void handleOpen()}
        accessibilityRole="button"
        accessibilityLabel={`Play video ${attachment.name}`}
        style={styles.videoCard}>
        <View style={styles.videoStage}>
          <View style={styles.playCircle}>
            {opening ? <ActivityIndicator color="#122535" /> : <Icon name="play" size={24} color="#122535" />}
          </View>
          <View style={styles.videoBadge}>
            <Txt style={styles.videoBadgeText}>{ext}</Txt>
          </View>
        </View>
        <View style={styles.videoFooter}>
          <Txt variant="caption" numberOfLines={1} style={{ color: '#fff', fontWeight: '700' }}>
            {attachment.name}
          </Txt>
          <Txt variant="caption" style={{ color: '#C4DAE8', fontSize: 11 }}>
            {opening ? 'Downloading original video…' : [sizeLabel, 'Tap to play original video'].filter(Boolean).join(' · ')}
          </Txt>
        </View>
      </Pressable>
    );
  }

  const extBg = badgeColorForExt(ext);
  return (
    <Pressable
      onPress={() => void handleOpen()}
      accessibilityRole="button"
      accessibilityLabel={`Open file ${attachment.name}`}
      style={[
        styles.docCard,
        {
          backgroundColor: mine ? 'rgba(255,255,255,0.14)' : 'rgba(15,42,51,0.06)',
          borderColor: mine ? 'rgba(255,255,255,0.2)' : 'rgba(15,42,51,0.12)',
        },
      ]}>
      <View style={[styles.extBadge, { backgroundColor: extBg }]}>
        <Txt style={styles.extText} numberOfLines={1}>
          {ext.slice(0, 4)}
        </Txt>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt variant="caption" numberOfLines={2} style={{ color: fg, fontWeight: '700', lineHeight: 17 }}>
          {attachment.name}
        </Txt>
        <Row style={{ gap: 6, marginTop: 2 }}>
          <Txt variant="caption" style={{ color: fg, opacity: 0.78, fontSize: 11 }}>
            {opening ? 'Opening original file…' : [sizeLabel, `${ext} · Tap to open`].filter(Boolean).join(' · ')}
          </Txt>
        </Row>
      </View>
      {opening ? <ActivityIndicator size="small" color={fg} /> : <Icon name="doc" size={18} color={fg} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  imageWrap: {
    width: 228,
    borderRadius: radius.md,
    overflow: 'hidden',
    marginBottom: 6,
    backgroundColor: '#0c1f38',
  },
  imageThumb: {
    width: 228,
    height: 178,
  },
  imagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: 'rgba(18, 37, 53,0.78)',
  },
  imageCaption: {
    color: '#fff',
    fontSize: 11.5,
    fontWeight: '600',
    flex: 1,
  },
  imageSize: {
    color: '#C4DAE8',
    fontSize: 10.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(4,12,24,0.96)',
  },
  modalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  modalCloseBtn: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderColor: 'transparent',
  },
  modalBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  modalImage: {
    width: '100%',
    height: '100%',
  },
  modalBottom: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
  videoCard: {
    width: 228,
    borderRadius: radius.md,
    overflow: 'hidden',
    marginBottom: 6,
    backgroundColor: '#08182d',
  },
  videoStage: {
    height: 124,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0E2D42',
  },
  playCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Brand.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(18, 37, 53,0.8)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  videoBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
  },
  videoFooter: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  docCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 210,
    maxWidth: 248,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    marginBottom: 6,
  },
  extBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extText: {
    color: '#ffffff',
    fontSize: 10.5,
    fontWeight: '800',
  },
});
