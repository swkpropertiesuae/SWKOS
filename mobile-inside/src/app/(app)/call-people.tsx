import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, FlatList, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/icon";
import {
  Avatar,
  Button,
  Divider,
  Empty,
  ErrorNote,
  Header,
  ListRow,
  Loading,
  SearchBar,
  tap,
} from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { startTeamCall } from "@/lib/calls/actions";
import { space, useTheme } from "@/lib/theme";
import type { Person } from "@/lib/types";
import { useApi } from "@/lib/use-api";

/**
 * Pick colleagues for a team call. Without `callId`: start a new voice or video call (one person or a group).
 * With `callId`: add them to the call in progress (a 1:1 call becomes a group call).
 */
export default function CallPeople() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { boot } = useAuth();
  const { callId, video, exclude } = useLocalSearchParams<{
    callId?: string;
    video?: string;
    exclude?: string;
  }>();
  const people = useApi<Person[]>("/api/chat/people");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const adding = Boolean(callId);
  const isVideo = video === "1";

  const rows = useMemo(() => {
    const skip = new Set([
      String(boot?.user.id ?? ""),
      ...(exclude ? exclude.split(",") : []),
    ]);
    const s = q.trim().toLowerCase();
    return (people.data ?? []).filter(
      (p) =>
        !skip.has(String(p.id)) &&
        (!s || `${p.name} ${p.designation ?? ""}`.toLowerCase().includes(s)),
    );
  }, [people.data, q, boot?.user.id, exclude]);

  const toggle = (id: number) => {
    tap();
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  const go = async () => {
    if (!picked.length) return;
    setBusy(true);
    try {
      if (adding) {
        await api("/api/v1/calls", {
          body: { action: "invite", callId, userIds: picked.map(String) },
        });
        router.back();
      } else {
        router.back();
        await startTeamCall(
          picked.length === 1 ? { calleeId: picked[0] } : { userIds: picked },
          isVideo,
        );
      }
    } catch (e) {
      Alert.alert(adding ? "Could not add" : "Could not call", errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const label = adding
    ? picked.length
      ? `Add ${picked.length} to the call`
      : "Choose people to add"
    : !picked.length
      ? "Choose who to call"
      : picked.length > 1
        ? `Group ${isVideo ? "video" : "voice"} call (${picked.length + 1} people)`
        : `${isVideo ? "Video" : "Voice"} call`;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header
        title={
          adding ? "Add people" : isVideo ? "New video call" : "New voice call"
        }
        subtitle="Choose one or more colleagues"
        onBack={() => router.back()}
      />
      <View style={{ padding: space.lg }}>
        <SearchBar value={q} onChangeText={setQ} placeholder="Search people" />
      </View>
      <View style={{ flex: 1 }}>
        {people.loading ? (
          <Loading />
        ) : people.error && !people.data ? (
          <ErrorNote text={people.error} onRetry={() => void people.reload()} />
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(p) => String(p.id)}
            ItemSeparatorComponent={() => <Divider />}
            contentContainerStyle={{ paddingBottom: space.md }}
            ListEmptyComponent={
              <Empty
                icon="team"
                title={q ? "Nobody found" : "Nobody else to add"}
              />
            }
            renderItem={({ item }) => {
              const on = picked.includes(item.id);
              return (
                <ListRow
                  title={item.name}
                  subtitle={
                    item.designation || (item.online ? "online" : "SWK team")
                  }
                  left={<Avatar name={item.name} online={item.online} />}
                  right={
                    <Icon
                      name={on ? "checkCircle" : "circle"}
                      size={24}
                      color={on ? t.brand : t.textFaint}
                    />
                  }
                  onPress={() => toggle(item.id)}
                />
              );
            }}
          />
        )}
      </View>
      {/* A solid bar under the list, so the button never covers a name and nothing shows through it. */}
      <View
        style={{
          paddingHorizontal: space.lg,
          paddingTop: space.md,
          paddingBottom: Math.max(space.lg, insets.bottom + space.md),
          backgroundColor: t.bg,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: t.border,
        }}
      >
        <Button
          label={label}
          icon={adding ? "personAdd" : isVideo ? "video" : "call"}
          loading={busy}
          disabled={!picked.length}
          onPress={() => void go()}
        />
      </View>
    </View>
  );
}
