import { router, Tabs } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { SirenFloatingDock, type SirenDockTab } from '@/components/siren-ui';
import { Sheet, tap } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { Brand, font, space } from '@/lib/theme';

function QuickActionRow({
  icon,
  tone,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  tone: string;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: 16,
        borderRadius: 22,
        backgroundColor: pressed ? '#EEF4FA' : '#FFFFFF',
        borderWidth: 1,
        borderColor: '#DCE5F0',
        shadowColor: Brand.midnight,
        shadowOpacity: 0.05,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      })}
    >
      <View
        style={{
          width: 46,
          height: 46,
          borderRadius: 15,
          backgroundColor: `${tone}18`,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={22} color={tone} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 15.5, color: Brand.midnight }}>
          {title}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: font.medium, fontSize: 12.5, color: '#536782' }}>
          {subtitle}
        </Text>
      </View>
      <Icon name="chevron" size={18} color="#7689A3" />
    </Pressable>
  );
}

export default function TabsLayout() {
  const { boot } = useAuth();
  const [quickOpen, setQuickOpen] = useState(false);

  const showDesk = Boolean(boot?.permissions.sales_desk);

  const leftTabs: readonly SirenDockTab[] = [
    {
      key: 'index',
      label: 'Chats',
      icon: 'inbox',
      badge: boot?.counts.chat_unread,
    },
    {
      key: 'calls',
      label: 'Calls',
      icon: 'call',
    },
  ];

  const rightTabs: readonly SirenDockTab[] = [
    {
      key: 'leads',
      label: 'Leads',
      icon: 'leads',
      badge: boot?.counts.follow_ups_due,
    },
    {
      key: 'me',
      label: 'You',
      icon: 'me',
    },
  ];

  return (
    <>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={(props) => {
          const activeRoute = props.state.routes[props.state.index]?.name ?? 'index';
          return (
            <SirenFloatingDock
              leftTabs={leftTabs}
              rightTabs={rightTabs}
              activeKey={activeRoute}
              orbIcon="dialpad"
              orbLabel="SWK Quick Connect"
              onPressOrb={() => setQuickOpen(true)}
              onSelectTab={(key) => {
                if (activeRoute === key) return;
                const href =
                  key === 'calls'
                    ? '/calls'
                    : key === 'leads'
                      ? '/leads'
                      : key === 'desk'
                        ? '/desk'
                        : key === 'me'
                          ? '/me'
                          : '/';
                router.navigate(href);
              }}
            />
          );
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Chats' }} />
        <Tabs.Screen name="calls" options={{ title: 'Calls' }} />
        <Tabs.Screen name="leads" options={{ title: 'Leads' }} />
        <Tabs.Screen name="desk" options={{ title: 'Desk', href: showDesk ? undefined : null }} />
        <Tabs.Screen name="me" options={{ title: 'You' }} />
      </Tabs>

      <Sheet visible={quickOpen} onClose={() => setQuickOpen(false)} title="SWK Quick Connect">
        <QuickActionRow
          icon="call"
          tone={Brand.emerald}
          title="Start LiveKit Voice Call"
          subtitle="1:1 or group HD voice call with colleagues"
          onPress={() => {
            setQuickOpen(false);
            router.push({ pathname: '/call-people', params: { video: '0' } });
          }}
        />
        <QuickActionRow
          icon="video"
          tone={Brand.midnight}
          title="Start LiveKit HD Video Call"
          subtitle="Instant encrypted team video meeting room"
          onPress={() => {
            setQuickOpen(false);
            router.push({ pathname: '/call-people', params: { video: '1' } });
          }}
        />
        {showDesk ? (
          <QuickActionRow
            icon="desk"
            tone={Brand.gold}
            title="Open Sales Desk"
            subtitle="Daily calls, viewings, offers, listings & follow-ups"
            onPress={() => {
              setQuickOpen(false);
              router.navigate('/desk');
            }}
          />
        ) : null}
        <QuickActionRow
          icon="note"
          tone={Brand.emerald}
          title="New Team Chat"
          subtitle="Start a direct message or real-estate group thread"
          onPress={() => {
            setQuickOpen(false);
            router.push('/new-chat');
          }}
        />
      </Sheet>
    </>
  );
}
