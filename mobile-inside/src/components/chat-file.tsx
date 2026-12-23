import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { tap } from '@/components/ui';
import { authFileHeaders, classifyChatFile, formatFileSize, openOriginalChatFile, resolveInsideFileUrl } from '@/lib/files';
import { duration } from '@/lib/format';
import { font, radius, space } from '@/lib/theme';
import type { ChatFile } from '@/lib/types';

function fileExt(name: string, mime?: string): string {
  const m = /\.([a-z0-9]{1,6})$/i.exec(String(name || '').trim());
  if (m) return m[1]!.toUpperCase();
  if (mime?.includes('pdf')) return 'PDF';
  if (mime?.includes('spreadsheet') || mime?.includes('excel')) return 'XLSX';
  if (mime?.includes('word')) return 'DOCX';
  return 'FILE';
}

function extBadgeColor(ext: string): string {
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
      return '#2F5F8F';
  }
}

function useAuthenticatedImageSource(rawUrl: string | null) {
  const fullUrl = rawUrl ? resolveInsideFileUrl(rawUrl) : null;
  const [webUrl, setWebUrl] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || !fullUrl) return;
    let alive = true;
    let objUrl: string | null = null;
    fetch(fullUrl, { headers: authFileHeaders() })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!alive || !blob) return;
        objUrl = URL.createObjectURL(blob);
        setWebUrl(objUrl);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [fullUrl]);

  if (!fullUrl) return null;
  if (Platform.OS === 'web') return webUrl ? { uri: webUrl } : null;
  return { uri: fullUrl, headers: authFileHeaders() };
}

function AudioFileBubble({ file, mine, fg, muted }: { file: ChatFile; mine: boolean; fg: string; muted: string }) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const loaded = useRef(false);

  const toggle = () => {
    tap();
    if (status.playing) {
      player.pause();
      return;
    }
    if (!loaded.current) {
      const fullUrl = resolveInsideFileUrl(file.url);
      if (!fullUrl) return;
      player.replace({ uri: fullUrl, headers: authFileHeaders() });
      loaded.current = true;
    } else if (status.duration > 0 && status.currentTime >= status.duration - 0.1) {
      void player.seekTo(0);
    }
    player.play();
  };

  const total = status.duration || 0;
  const progress = total > 0 ? Math.min(1, status.currentTime / total) : 0;

  return (
    <View
      style={[
        styles.audioRow,
        { backgroundColor: mine ? 'rgba(255,255,255,0.12)' : 'rgba(47, 95, 143,0.06)' },
      ]}>
      <Pressable
        onPress={toggle}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause audio' : 'Play audio'}
        style={[styles.audioBtn, { backgroundColor: mine ? '#ffffff' : '#2F5F8F' }]}>
        <Icon name={status.playing ? 'pause' : 'play'} size={18} color={mine ? '#2F5F8F' : '#ffffff'} />
      </Pressable>
      <View style={{ flex: 1, gap: 5 }}>
        <View style={[styles.audioTrack, { backgroundColor: mine ? 'rgba(255,255,255,0.28)' : 'rgba(47, 95, 143,0.18)' }]}>
          <View style={[styles.audioFill, { width: `${progress * 100}%`, backgroundColor: mine ? '#8CC9F2' : '#2F5F8F' }]} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontFamily: font.medium, fontSize: 11, color: muted }} numberOfLines={1}>
            {status.playing || status.currentTime > 0 ? duration(status.currentTime) : total > 0 ? duration(total) : file.name}
          </Text>
          {file.size ? <Text style={{ fontFamily: font.medium, fontSize: 10.5, color: muted }}>{formatFileSize(file.size)}</Text> : null}
        </View>
      </View>
      <Icon name="mic" size={16} color={fg} />
    </View>
  );
}

/** Renders the actual shared original file inside an SWK Inside chat bubble (image + fullscreen viewer, inline audio, video card, or original file card). */
export function ChatFileView({
  file,
  msgKind,
  mine,
  fg,
  muted,
}: {
  file: ChatFile;
  msgKind?: string;
  mine: boolean;
  fg: string;
  muted: string;
}) {
  const insets = useSafeAreaInsets();
  const mediaKind = classifyChatFile(file, msgKind);
  const imgSource = useAuthenticatedImageSource(mediaKind === 'image' ? file.url : null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [opening, setOpening] = useState(false);

  const openOriginal = async () => {
    if (opening) return;
    tap();
    setOpening(true);
    try {
      await openOriginalChatFile(file);
    } catch (e) {
      Alert.alert('Could not open file', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setOpening(false);
    }
  };

  if (mediaKind === 'audio') {
    return <AudioFileBubble file={file} mine={mine} fg={fg} muted={muted} />;
  }

  const ext = fileExt(file.name, file.mime);
  const sizeLabel = formatFileSize(file.size);

  if (mediaKind === 'image' && !imgFailed) {
    return (
      <>
        <Pressable
          onPress={() => {
            tap();
            setViewerOpen(true);
          }}
          accessibilityRole="imagebutton"
          accessibilityLabel={`View shared image ${file.name}`}
          style={styles.imageBox}>
          {imgSource ? (
            <Image
              source={imgSource}
              style={styles.imageThumb}
              contentFit="cover"
              transition={150}
              onError={() => setImgFailed(true)}
            />
          ) : (
            <View style={[styles.imageThumb, styles.center]}>
              <ActivityIndicator color="#8CC9F2" />
            </View>
          )}
          <View style={styles.imageBar}>
            <Text numberOfLines={1} style={styles.imageTitle}>
              {file.name}
            </Text>
            {sizeLabel ? <Text style={styles.imageSize}>{sizeLabel}</Text> : null}
          </View>
        </Pressable>

        <Modal visible={viewerOpen} transparent animationType="fade" onRequestClose={() => setViewerOpen(false)}>
          <View style={styles.modalBg}>
            <View style={[styles.modalTop, { paddingTop: insets.top + space.sm }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={styles.modalTitle}>
                  {file.name}
                </Text>
                <Text style={styles.modalSub}>{[ext, sizeLabel].filter(Boolean).join(' · ')}</Text>
              </View>
              <Pressable onPress={() => setViewerOpen(false)} style={styles.modalClose} accessibilityLabel="Close viewer">
                <Icon name="close" size={20} color="#ffffff" />
              </Pressable>
            </View>
            <View style={styles.modalStage}>
              {imgSource ? (
                <Image source={imgSource} style={styles.modalImg} contentFit="contain" />
              ) : (
                <ActivityIndicator color="#ffffff" size="large" />
              )}
            </View>
            <View style={[styles.modalFooter, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
              <Pressable
                onPress={() => void openOriginal()}
                disabled={opening}
                style={({ pressed }) => [styles.modalActionBtn, { opacity: opening ? 0.65 : pressed ? 0.85 : 1 }]}>
                {opening ? (
                  <ActivityIndicator color="#071726" />
                ) : (
                  <>
                    <Icon name="download" size={18} color="#071726" />
                    <Text style={styles.modalActionText}>Open / Save Original File</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        </Modal>
      </>
    );
  }

  if (mediaKind === 'video') {
    return (
      <Pressable
        onPress={() => void openOriginal()}
        accessibilityRole="button"
        accessibilityLabel={`Play shared video ${file.name}`}
        style={styles.videoBox}>
        <View style={styles.videoStage}>
          <View style={styles.playPill}>
            {opening ? <ActivityIndicator color="#071726" /> : <Icon name="play" size={24} color="#071726" />}
          </View>
          <View style={styles.videoExt}>
            <Text style={styles.videoExtText}>{ext}</Text>
          </View>
        </View>
        <View style={styles.videoMeta}>
          <Text numberOfLines={1} style={styles.videoName}>
            {file.name}
          </Text>
          <Text style={styles.videoSub}>
            {opening ? 'Opening original video…' : [sizeLabel, 'Tap to play original video'].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={() => void openOriginal()}
      accessibilityRole="button"
      accessibilityLabel={`Open original file ${file.name}`}
      style={[
        styles.docCard,
        {
          backgroundColor: mine ? 'rgba(255,255,255,0.14)' : 'rgba(47, 95, 143,0.06)',
          borderColor: mine ? 'rgba(255,255,255,0.22)' : 'rgba(47, 95, 143,0.12)',
        },
      ]}>
      <View style={[styles.extBox, { backgroundColor: extBadgeColor(ext) }]}>
        <Text numberOfLines={1} style={styles.extText}>
          {ext.slice(0, 4)}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={{ fontFamily: font.bold, fontSize: 13.5, lineHeight: 18, color: fg }}>
          {file.name}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: font.medium, fontSize: 11.5, color: muted, marginTop: 2 }}>
          {opening ? 'Opening original file…' : [sizeLabel, ext, 'Tap to open'].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {opening ? <ActivityIndicator size="small" color={fg} /> : <Icon name="download" size={20} color={fg} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  imageBox: {
    width: 232,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0c1f38',
    marginBottom: 4,
  },
  imageThumb: {
    width: 232,
    height: 184,
  },
  imageBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: 'rgba(7,23,38,0.82)',
  },
  imageTitle: {
    flex: 1,
    color: '#ffffff',
    fontFamily: font.medium,
    fontSize: 12,
  },
  imageSize: {
    color: '#C4DAE8',
    fontFamily: font.regular,
    fontSize: 11,
  },
  modalBg: {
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
  modalTitle: {
    color: '#ffffff',
    fontFamily: font.bold,
    fontSize: 16,
  },
  modalSub: {
    color: '#98A9B4',
    fontFamily: font.medium,
    fontSize: 12,
    marginTop: 2,
  },
  modalClose: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  modalImg: {
    width: '100%',
    height: '100%',
  },
  modalFooter: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
  modalActionBtn: {
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: '#C8A870',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  modalActionText: {
    color: '#071726',
    fontFamily: font.bold,
    fontSize: 15,
  },
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 210,
    maxWidth: 250,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: 4,
  },
  audioBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  audioFill: {
    height: 4,
    borderRadius: 2,
  },
  videoBox: {
    width: 232,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#071726',
    marginBottom: 4,
  },
  videoStage: {
    height: 126,
    backgroundColor: '#0E3047',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playPill: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#C8A870',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoExt: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(7,23,38,0.82)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  videoExtText: {
    color: '#ffffff',
    fontFamily: font.bold,
    fontSize: 10,
  },
  videoMeta: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  videoName: {
    color: '#ffffff',
    fontFamily: font.bold,
    fontSize: 13,
  },
  videoSub: {
    color: '#C4DAE8',
    fontFamily: font.regular,
    fontSize: 11,
  },
  docCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 215,
    maxWidth: 255,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 4,
  },
  extBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extText: {
    color: '#ffffff',
    fontFamily: font.bold,
    fontSize: 10.5,
  },
});
