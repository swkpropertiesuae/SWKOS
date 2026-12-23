import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Row, Txt, tap } from '@/components/ui';
import { radius, space, useTheme } from '@/lib/theme';

export type MobileBasemap = 'street' | 'hybrid' | 'satellite';

export interface MobileMapPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  badge?: string;
  color?: string;
  onPress?: () => void;
}

const TILE_SIZE = 256;
const DUBAI_DEFAULT = { lat: 25.2048, lng: 55.2708 };

function lngToWorldX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * Math.pow(2, zoom) * TILE_SIZE;
}

function latToWorldY(lat: number, zoom: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clamped * Math.PI) / 180;
  const merc = Math.log(Math.tan(rad) + 1 / Math.cos(rad));
  return ((1 - merc / Math.PI) / 2) * Math.pow(2, zoom) * TILE_SIZE;
}

function esriUrl(service: string, z: number, y: number, x: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/${z}/${y}/${x}`;
}

export function LiveTileMap({
  center,
  pins = [],
  initialZoom = 14,
  height = 230,
  title,
  subtitle,
}: {
  center?: { lat: number; lng: number } | null;
  pins?: MobileMapPin[];
  initialZoom?: number;
  height?: number;
  title?: string;
  subtitle?: string;
}) {
  const t = useTheme();
  const [style, setStyle] = useState<MobileBasemap>('street');
  const [zoom, setZoom] = useState<number>(Math.max(10, Math.min(18, Math.round(initialZoom))));
  const [width, setWidth] = useState<number>(340);

  const validCenter = useMemo(() => {
    if (center && Number.isFinite(center.lat) && Number.isFinite(center.lng) && (center.lat !== 0 || center.lng !== 0)) {
      return center;
    }
    const firstPin = pins.find((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0));
    return firstPin ? { lat: firstPin.lat, lng: firstPin.lng } : DUBAI_DEFAULT;
  }, [center, pins]);

  const { tiles, projectedPins } = useMemo(() => {
    const cx = lngToWorldX(validCenter.lng, zoom);
    const cy = latToWorldY(validCenter.lat, zoom);
    const originX = cx - width / 2;
    const originY = cy - height / 2;
    const maxTile = Math.pow(2, zoom) - 1;

    const minTx = Math.max(0, Math.floor(originX / TILE_SIZE));
    const maxTx = Math.min(maxTile, Math.floor((originX + width) / TILE_SIZE));
    const minTy = Math.max(0, Math.floor(originY / TILE_SIZE));
    const maxTy = Math.min(maxTile, Math.floor((originY + height) / TILE_SIZE));

    const tileList: Array<{ key: string; x: number; y: number; left: number; top: number }> = [];
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty <= maxTy; ty++) {
        tileList.push({
          key: `${zoom}-${tx}-${ty}`,
          x: tx,
          y: ty,
          left: tx * TILE_SIZE - originX,
          top: ty * TILE_SIZE - originY,
        });
      }
    }

    const pinList = pins
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0))
      .map((p) => ({
        ...p,
        left: lngToWorldX(p.lng, zoom) - originX,
        top: latToWorldY(p.lat, zoom) - originY,
      }))
      .filter((p) => p.left >= -20 && p.left <= width + 20 && p.top >= -20 && p.top <= height + 20);

    return { tiles: tileList, projectedPins: pinList };
  }, [validCenter, zoom, width, height, pins]);

  const baseService = style === 'street' ? 'World_Street_Map' : 'World_Imagery';

  return (
    <View style={[styles.wrap, { borderColor: t.border, backgroundColor: t.surface }]}>
      {title ? (
        <Row style={styles.header}>
          <View style={{ flex: 1 }}>
            <Txt variant="bodyStrong">{title}</Txt>
            {subtitle ? (
              <Txt variant="caption" tone="muted" numberOfLines={1}>
                {subtitle}
              </Txt>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tap();
              void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${validCenter.lat},${validCenter.lng}`).catch(() => {});
            }}
            style={[styles.mapsBtn, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
            <Txt variant="caption" tone="primary" style={{ fontWeight: '700' }}>
              Directions
            </Txt>
          </Pressable>
        </Row>
      ) : null}

      <View
        style={[styles.canvas, { height }]}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 40 && Math.abs(w - width) > 2) setWidth(w);
        }}>
        {tiles.map((tile) => (
          <Image
            key={`${baseService}-${tile.key}`}
            source={esriUrl(baseService, zoom, tile.y, tile.x)}
            style={[styles.tile, { left: tile.left, top: tile.top }]}
            contentFit="fill"
            transition={120}
          />
        ))}
        {style === 'hybrid'
          ? tiles.map((tile) => (
              <Image
                key={`labels-${tile.key}`}
                source={esriUrl('Reference/World_Boundaries_and_Places', zoom, tile.y, tile.x)}
                style={[styles.tile, { left: tile.left, top: tile.top }]}
                contentFit="fill"
              />
            ))
          : null}

        {projectedPins.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={p.label}
            onPress={() => {
              tap();
              if (p.onPress) p.onPress();
              else void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`).catch(() => {});
            }}
            style={[styles.pinWrap, { left: p.left, top: p.top }]}>
            <View style={[styles.pinDot, { backgroundColor: p.color || t.primary }]}>
              <Txt variant="caption" style={styles.pinText}>
                {(p.badge || '●').slice(0, 4)}
              </Txt>
            </View>
            <View style={styles.pinLabelBox}>
              <Txt variant="caption" numberOfLines={1} style={styles.pinLabel}>
                {p.label}
              </Txt>
            </View>
          </Pressable>
        ))}

        {/* Basemap switcher */}
        <View style={styles.topLeftControls}>
          {(['street', 'hybrid', 'satellite'] as MobileBasemap[]).map((id) => {
            const active = style === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  tap();
                  setStyle(id);
                }}
                style={[styles.ctrlPill, active && { backgroundColor: t.primary, borderColor: t.primary }]}>
                <Txt variant="caption" style={[styles.ctrlTxt, active && { color: '#fff' }]}>
                  {id === 'street' ? 'Street' : id === 'hybrid' ? 'Hybrid' : 'Sat'}
                </Txt>
              </Pressable>
            );
          })}
        </View>

        {/* Zoom controls */}
        <View style={styles.topRightControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
            onPress={() => {
              tap();
              setZoom((z) => Math.min(18, z + 1));
            }}
            style={styles.zoomBtn}>
            <Txt variant="bodyStrong" style={{ color: '#122535' }}>
              +
            </Txt>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
            onPress={() => {
              tap();
              setZoom((z) => Math.max(10, z - 1));
            }}
            style={styles.zoomBtn}>
            <Txt variant="bodyStrong" style={{ color: '#122535' }}>
              −
            </Txt>
          </Pressable>
        </View>

        <View style={styles.attribution}>
          <Txt variant="caption" style={styles.attrTxt}>
            Esri · {validCenter.lat.toFixed(4)}, {validCenter.lng.toFixed(4)}
          </Txt>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.sm,
  },
  mapsBtn: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  canvas: {
    position: 'relative',
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#dcecf7',
  },
  tile: {
    position: 'absolute',
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  pinWrap: {
    position: 'absolute',
    transform: [{ translateX: -16 }, { translateY: -16 }],
    alignItems: 'center',
  },
  pinDot: {
    minWidth: 28,
    height: 28,
    paddingHorizontal: 5,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  pinText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  pinLabelBox: {
    marginTop: 2,
    maxWidth: 120,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: 'rgba(18,37,53,0.88)',
  },
  pinLabel: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
  },
  topLeftControls: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'row',
    gap: 4,
  },
  ctrlPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  ctrlTxt: {
    color: '#122535',
    fontSize: 11,
    fontWeight: '700',
  },
  topRightControls: {
    position: 'absolute',
    top: 8,
    right: 8,
    gap: 4,
  },
  zoomBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attribution: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.86)',
  },
  attrTxt: {
    fontSize: 9.5,
    color: '#334155',
    fontWeight: '600',
  },
});
