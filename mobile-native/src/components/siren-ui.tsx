import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateText as Text } from '@/components/date-text';
import { Brand, fontFor, space, useTheme } from '@/lib/theme';
import { Icon, type IconName } from './icon';
import { press, tap } from './ui';

// ---------------------------------------------------------------------------
// Pure-RN Geometric Micro-Glyphs (zero unverified AndroidSymbol names)
// ---------------------------------------------------------------------------

function BookmarkRibbonGlyph({ color = Brand.gold, active = true }: { color?: string; active?: boolean }) {
  const fill = active ? color : '#98A9B4';
  return (
    <View style={{ width: 12, height: 15, alignItems: 'center' }}>
      <View
        style={{
          width: 11,
          height: 11,
          backgroundColor: fill,
          borderTopLeftRadius: 2.5,
          borderTopRightRadius: 2.5,
        }}
      />
      <View style={{ flexDirection: 'row', width: 11, justifyContent: 'space-between', marginTop: -1 }}>
        <View
          style={{
            width: 0,
            height: 0,
            borderTopWidth: 5,
            borderTopColor: fill,
            borderRightWidth: 5.5,
            borderRightColor: 'transparent',
          }}
        />
        <View
          style={{
            width: 0,
            height: 0,
            borderTopWidth: 5,
            borderTopColor: fill,
            borderLeftWidth: 5.5,
            borderLeftColor: 'transparent',
          }}
        />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// SirenFilterPills
// ---------------------------------------------------------------------------

export interface SirenFilterPillItem {
  key: string;
  label: string;
  count?: number;
}

export function SirenFilterPills({
  items,
  selectedKey,
  onSelect,
  contentContainerStyle,
}: {
  items: readonly SirenFilterPillItem[];
  selectedKey: string;
  onSelect: (key: string) => void;
  contentContainerStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.pillsRow, contentContainerStyle]}>
      {items.map((item) => {
        const active = item.key === selectedKey;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => {
              tap();
              onSelect(item.key);
            }}
            style={({ pressed }) => [pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] }]}>
            {active ? (
              <LinearGradient
                colors={[Brand.emeraldBright, Brand.teal]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.pillActive}>
                <Text style={styles.pillTextActive} numberOfLines={1}>
                  {item.label}
                </Text>
                {item.count !== undefined ? (
                  <View style={styles.pillCountActive}>
                    <Text style={styles.pillCountTextActive}>{item.count}</Text>
                  </View>
                ) : null}
              </LinearGradient>
            ) : (
              <View style={styles.pillInactive}>
                <Text style={styles.pillTextInactive} numberOfLines={1}>
                  {item.label}
                </Text>
                {item.count !== undefined ? (
                  <View style={styles.pillCountInactive}>
                    <Text style={styles.pillCountTextInactive}>{item.count}</Text>
                  </View>
                ) : null}
              </View>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// SirenFloatingDock
// ---------------------------------------------------------------------------

export interface SirenDockItem {
  key: string;
  label: string;
  icon: IconName;
  badge?: number;
}

export interface SirenFloatingDockProps {
  leftTabs: readonly SirenDockItem[];
  rightTabs: readonly SirenDockItem[];
  activeKey: string;
  onSelectTab: (key: string) => void;
  orbIcon?: IconName;
  orbLabel?: string;
  onPressOrb: () => void;
}

export function SirenFloatingDock({
  leftTabs,
  rightTabs,
  activeKey,
  onSelectTab,
  orbIcon = 'qr',
  orbLabel = 'Open Quick Scanner and Tools',
  onPressOrb,
}: SirenFloatingDockProps) {
  const insets = useSafeAreaInsets();
  const t = useTheme();

  const renderSlot = (tab: SirenDockItem) => {
    const active = activeKey === tab.key;
    const badge = tab.badge ?? 0;
    return (
      <Pressable
        key={tab.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={badge > 0 ? `${tab.label}, ${badge} waiting` : tab.label}
        onPress={press(tab.label, () => onSelectTab(tab.key), { kind: 'tab' })}
        style={styles.dockSlot}>
        <View style={[styles.dockPill, active && { backgroundColor: t.active }]}>
          <Icon name={tab.icon} size={22} color={active ? t.text : t.textMuted} />
          {badge > 0 ? (
            <View style={styles.dockBadge}>
              <Text style={styles.dockBadgeText}>{badge > 99 ? '99+' : String(badge)}</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} style={[styles.dockLabel, { color: active ? t.text : t.textMuted, fontFamily: fontFor(active ? 700 : 500) }]}>
          {tab.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.dockBar, { backgroundColor: t.surface, paddingBottom: Math.max(insets.bottom, 10) }]}>
      {leftTabs.map(renderSlot)}
      <View style={styles.orbSlot}>
        <Pressable accessibilityRole="button" accessibilityLabel={orbLabel} onPress={press(orbLabel, onPressOrb)} style={({ pressed }) => [styles.orbCore, { backgroundColor: t.primary }, pressed && { transform: [{ scale: 0.94 }] }]}>
          <Icon name={orbIcon} size={25} color="#FFFFFF" />
        </Pressable>
      </View>
      {rightTabs.map(renderSlot)}
    </View>
  );
}

// ---------------------------------------------------------------------------
// SirenDetailHeader
// ---------------------------------------------------------------------------

export interface SirenDetailHeaderProps {
  title: string;
  verified?: boolean;
  onBack?: () => void;
  rightIcon?: IconName;
  bookmarked?: boolean;
  onPressRight?: () => void;
  rightAccessibilityLabel?: string;
}

export function SirenDetailHeader({
  title,
  verified = true,
  onBack,
  rightIcon,
  bookmarked = true,
  onPressRight,
  rightAccessibilityLabel = 'Quick action',
}: SirenDetailHeaderProps) {
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient
      colors={[Brand.mistStart, Brand.mistMid, Brand.alabaster]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.detailHeaderBackdrop, { paddingTop: insets.top + 10 }]}>
      <View style={styles.detailHeaderRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
          onPress={() => {
            tap();
            if (onBack) onBack();
            else router.back();
          }}
          style={({ pressed }) => [styles.detailCircleBtn, pressed && { opacity: 0.82, transform: [{ scale: 0.95 }] }]}>
          <Icon name="back" size={19} color={Brand.navy} />
        </Pressable>

        <View style={styles.detailHeaderTitleWrap}>
          <Text style={styles.detailHeaderTitle} numberOfLines={1}>
            {title}
          </Text>
          {verified ? <Icon name="checkCircle" size={15} color={Brand.teal} /> : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={rightAccessibilityLabel}
          disabled={!onPressRight}
          hitSlop={8}
          onPress={() => {
            if (!onPressRight) return;
            tap();
            onPressRight();
          }}
          style={({ pressed }) => [
            styles.detailCircleBtn,
            pressed && onPressRight && { opacity: 0.82, transform: [{ scale: 0.95 }] },
          ]}>
          {rightIcon ? (
            <Icon name={rightIcon} size={18} color={Brand.teal} />
          ) : (
            <BookmarkRibbonGlyph color={Brand.gold} active={bookmarked} />
          )}
        </Pressable>
      </View>
    </LinearGradient>
  );
}

// ---------------------------------------------------------------------------
// SirenMedallionSheet
// ---------------------------------------------------------------------------

export interface SirenSheetTab {
  key: string;
  label: string;
  icon?: IconName;
}

export interface SirenMedallionSheetProps {
  medallion?: ReactNode;
  icon?: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  tags?: readonly string[];
  tabs?: readonly [SirenSheetTab, SirenSheetTab];
  activeTab?: string;
  onChangeTab?: (key: string) => void;
  children?: ReactNode;
}

export function SirenMedallionSheet({
  medallion,
  icon = 'building',
  iconColor = Brand.teal,
  title,
  subtitle,
  tags = [],
  tabs,
  activeTab,
  onChangeTab,
  children,
}: SirenMedallionSheetProps) {
  const pillTags = tags.filter(Boolean).slice(0, 3);
  return (
    <View style={styles.medallionSheet}>
      <View style={styles.medallionOuter}>
        {medallion ?? (
          <View style={[styles.medallionInnerIcon, { backgroundColor: `${iconColor}16` }]}>
            <Icon name={icon} size={28} color={iconColor} />
          </View>
        )}
      </View>

      <Text style={styles.sheetTitle} numberOfLines={2}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={styles.sheetSubtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}

      {pillTags.length > 0 ? (
        <View style={styles.sheetTagsRow}>
          {pillTags.map((tag, idx) => (
            <View key={`${tag}-${idx}`} style={styles.softMetaPill}>
              <Text style={styles.softMetaPillText} numberOfLines={1}>
                {tag}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {tabs && activeTab && onChangeTab ? (
        <View accessibilityRole="tablist" style={styles.sheetSegmentTrack}>
          {tabs.map((tab) => {
            const active = tab.key === activeTab;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  tap();
                  onChangeTab(tab.key);
                }}
                style={[styles.sheetSegmentBtn, active && styles.sheetSegmentBtnActive]}>
                {tab.icon ? (
                  <Icon name={tab.icon} size={15} color={active ? Brand.teal : '#697A86'} />
                ) : null}
                <Text
                  numberOfLines={1}
                  style={[
                    styles.sheetSegmentText,
                    {
                      color: active ? Brand.navy : '#697A86',
                      fontFamily: fontFor(active ? 700 : 600),
                    },
                  ]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={{ marginTop: 18, gap: 14 }}>{children}</View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// SirenAttributeStrip
// ---------------------------------------------------------------------------

export interface SirenAttributeItem {
  icon: IconName;
  iconColor?: string;
  value: string;
  label: string;
  valueTone?: 'default' | 'danger' | 'success';
}

export function SirenAttributeStrip({ items }: { items: readonly SirenAttributeItem[] }) {
  return (
    <View style={styles.attributeStrip}>
      {items.slice(0, 3).map((item, idx) => {
        const tint = item.iconColor ?? Brand.teal;
        const valueColor =
          item.valueTone === 'danger' ? '#B91C1C' : item.valueTone === 'success' ? '#059669' : Brand.navy;
        return (
          <View key={`${item.label}-${idx}`} style={styles.attributeColWrap}>
            {idx > 0 ? <View style={styles.attributeDivider} /> : null}
            <View style={styles.attributeCol}>
              <View style={[styles.attributeIconCircle, { backgroundColor: `${tint}16` }]}>
                <Icon name={item.icon} size={16} color={tint} />
              </View>
              <Text
                style={[styles.attributeValue, { color: valueColor }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.76}>
                {item.value}
              </Text>
              <Text style={styles.attributeLabel} numberOfLines={1}>
                {item.label}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// SirenBentoPair
// ---------------------------------------------------------------------------

export interface SirenBentoTile {
  icon: IconName;
  iconColor?: string;
  label: string;
  value: string;
  hint?: string;
  onPress?: () => void;
}

export function SirenBentoPair({ left, right }: { left: SirenBentoTile; right: SirenBentoTile }) {
  const renderTile = (tile: SirenBentoTile) => {
    const tint = tile.iconColor ?? Brand.teal;
    const body = (
      <View style={styles.bentoCard}>
        <View style={[styles.bentoIconWrap, { backgroundColor: `${tint}15` }]}>
          <Icon name={tile.icon} size={17} color={tint} />
        </View>
        <Text style={styles.bentoLabel} numberOfLines={1}>
          {tile.label}
        </Text>
        <Text style={styles.bentoValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.76}>
          {tile.value}
        </Text>
        {tile.hint ? (
          <Text style={styles.bentoHint} numberOfLines={1}>
            {tile.hint}
          </Text>
        ) : null}
      </View>
    );
    if (!tile.onPress) return <View style={{ flex: 1 }}>{body}</View>;
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          tap();
          tile.onPress?.();
        }}
        style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.86, transform: [{ scale: 0.98 }] }]}>
        {body}
      </Pressable>
    );
  };

  return (
    <View style={styles.bentoRow}>
      {renderTile(left)}
      {renderTile(right)}
    </View>
  );
}

// ---------------------------------------------------------------------------
// SirenActionCapsule
// ---------------------------------------------------------------------------

export interface SirenActionCapsuleProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
}

const CHEVRON_OPACITIES = [0.3, 0.46, 0.64, 0.82, 1.0] as const;

export function SirenActionCapsule({
  label,
  onPress,
  icon,
  loading = false,
  disabled = false,
}: SirenActionCapsuleProps) {
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: loading }}
      disabled={off}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        { opacity: off ? 0.58 : pressed ? 0.9 : 1 },
        pressed && !off && { transform: [{ scale: 0.988 }] },
      ]}>
      <LinearGradient
        colors={[Brand.emeraldBright, Brand.teal]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.capsuleOuter}>
        <View style={styles.capsuleWhitePill}>
          {loading ? (
            <ActivityIndicator color={Brand.navy} size="small" />
          ) : (
            <>
              {icon ? <Icon name={icon} size={17} color={Brand.navy} /> : null}
              <Text
                style={styles.capsulePillText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}>
                {label}
              </Text>
            </>
          )}
        </View>

        <View style={styles.capsuleChevrons} pointerEvents="none">
          {CHEVRON_OPACITIES.map((op, idx) => (
            <Text key={idx} style={[styles.capsuleChevronChar, { opacity: op }]}>
              ›
            </Text>
          ))}
        </View>
      </LinearGradient>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 4,
  },
  pillActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 999,
    shadowColor: Brand.teal,
    shadowOpacity: 0.25,
    shadowRadius: 10,
      elevation: 3,
  },
  pillTextActive: {
    fontFamily: fontFor(700),
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  pillCountActive: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  pillCountTextActive: {
    fontFamily: fontFor(700),
    fontSize: 11.5,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  pillInactive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 15,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Brand.cardBorder,
  },
  pillTextInactive: {
    fontFamily: fontFor(600),
    fontSize: 13.5,
    color: '#2A4354',
  },
  pillCountInactive: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: '#ECF3F8',
  },
  pillCountTextInactive: {
    fontFamily: fontFor(700),
    fontSize: 11.5,
    color: '#4D616F',
    fontVariant: ['tabular-nums'],
  },
  softMetaPill: {
    backgroundColor: '#EFF6FB',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#D6E7F2',
    maxWidth: '100%',
  },
  softMetaPillText: {
    fontFamily: fontFor(600),
    fontSize: 12,
    color: '#0B5C8A',
  },
  dockBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingHorizontal: 8,
    borderTopWidth: 1,
    borderColor: Brand.cardBorder,
    shadowColor: Brand.navy,
    shadowOpacity: 0.09,
    shadowRadius: 20,
      elevation: 16,
  },
  dockSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 2,
  },
  dockLabel: {
    fontSize: 11,
    lineHeight: 14,
  },
  dockPill: { minWidth: 56, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dockBadge: {
    position: 'absolute',
    top: -4,
    right: 6,
    minWidth: 17,
    height: 17,
    borderRadius: 8.5,
    paddingHorizontal: 4,
    backgroundColor: '#D11A2A',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockBadgeText: {
    color: '#FFFFFF',
    fontFamily: fontFor(800),
    fontSize: 9.5,
    lineHeight: 11,
    fontVariant: ['tabular-nums'],
  },
  orbSlot: {
    width: 74,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbCore: {
    marginTop: -26,
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Brand.teal,
    shadowOpacity: 0.3,
    shadowRadius: 12,
      elevation: 8,
  },
  detailHeaderBackdrop: {
    paddingHorizontal: space.xl,
    paddingBottom: 52,
  },
  detailHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Brand.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Brand.navy,
    shadowOpacity: 0.06,
    shadowRadius: 8,
      elevation: 2,
  },
  detailHeaderTitleWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  detailHeaderTitle: {
    fontFamily: fontFor(700),
    fontSize: 15.5,
    color: Brand.navy,
    flexShrink: 1,
  },
  medallionSheet: {
    marginTop: -26,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingHorizontal: 20,
    paddingBottom: 24,
    borderWidth: 1,
    borderColor: Brand.cardBorder,
    shadowColor: Brand.navy,
    shadowOpacity: 0.06,
    shadowRadius: 20,
      elevation: 4,
  },
  medallionOuter: {
    alignSelf: 'center',
    marginTop: -37,
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Brand.navy,
    shadowOpacity: 0.1,
    shadowRadius: 14,
      elevation: 5,
  },
  medallionInnerIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    marginTop: 12,
    fontFamily: fontFor(800),
    fontSize: 21,
    lineHeight: 27,
    color: Brand.navy,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  sheetSubtitle: {
    marginTop: 4,
    fontFamily: fontFor(500),
    fontSize: 14.5,
    lineHeight: 20,
    color: '#4D616F',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  sheetTagsRow: {
    marginTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 7,
  },
  sheetSegmentTrack: {
    marginTop: 16,
    flexDirection: 'row',
    backgroundColor: '#EBF4F9',
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  sheetSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 999,
    paddingHorizontal: 10,
  },
  sheetSegmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: Brand.navy,
    shadowOpacity: 0.08,
    shadowRadius: 6,
      elevation: 2,
  },
  sheetSegmentText: {
    fontSize: 13.5,
  },
  attributeStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: '#F5FAFD',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Brand.cardBorder,
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  attributeColWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  attributeDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: '#D5E5EF',
  },
  attributeCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  attributeIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  attributeValue: {
    fontFamily: fontFor(800),
    fontSize: 14.5,
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  attributeLabel: {
    fontFamily: fontFor(500),
    fontSize: 11.5,
    lineHeight: 15,
    color: '#566A78',
    textAlign: 'center',
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  bentoCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Brand.cardBorder,
    padding: 15,
    gap: 4,
    shadowColor: Brand.navy,
    shadowOpacity: 0.04,
    shadowRadius: 10,
      elevation: 1,
  },
  bentoIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  bentoLabel: {
    fontFamily: fontFor(500),
    fontSize: 12,
    color: '#566A78',
  },
  bentoValue: {
    fontFamily: fontFor(800),
    fontSize: 16,
    lineHeight: 21,
    color: Brand.navy,
    fontVariant: ['tabular-nums'],
  },
  bentoHint: {
    fontFamily: fontFor(500),
    fontSize: 11.5,
    color: '#748A98',
  },
  capsuleOuter: {
    height: 60,
    borderRadius: 999,
    padding: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: Brand.teal,
    shadowOpacity: 0.3,
    shadowRadius: 16,
      elevation: 6,
  },
  capsuleWhitePill: {
    height: 48,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    flexShrink: 1,
    minWidth: 168,
    shadowColor: Brand.navy,
    shadowOpacity: 0.08,
    shadowRadius: 6,
      elevation: 2,
  },
  capsulePillText: {
    fontFamily: fontFor(800),
    fontSize: 14.5,
    color: Brand.navy,
    flexShrink: 1,
  },
  capsuleChevrons: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 16,
    paddingLeft: 8,
    gap: 3,
  },
  capsuleChevronChar: {
    fontFamily: fontFor(800),
    fontSize: 22,
    lineHeight: 24,
    color: '#FFFFFF',
  },
});
