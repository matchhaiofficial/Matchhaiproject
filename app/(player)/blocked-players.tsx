import React, { Component, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Image, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMutation, usePaginatedQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useToast } from "../../src/hooks/useToast";
import AppHeader from "../../src/components/AppHeader";
import { AppButton, AppCard } from "../../src/components/AppPrimitives";
import { COLORS } from "../../src/theme";

class BlockedPlayersErrorBoundary extends Component<React.PropsWithChildren<{ onBack: () => void }>, { failed: boolean; retryKey: number }> {
  state = { failed: false, retryKey: 0 };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <View style={{ flex: 1, backgroundColor: COLORS.background }}>
          <AppHeader title="Blocked Players" onBack={this.props.onBack} />
          <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12 }}>
            <Text style={{ color: COLORS.text, textAlign: "center", fontSize: 16 }}>Blocked players could not be loaded.</Text>
            <AppButton onPress={() => this.setState((state) => ({ failed: false, retryKey: state.retryKey + 1 }))}>Retry</AppButton>
          </View>
        </View>
      );
    }
    return <React.Fragment key={this.state.retryKey}>{this.props.children}</React.Fragment>;
  }
}

export default function BlockedPlayersScreen() {
  const router = useRouter();
  return <BlockedPlayersErrorBoundary onBack={() => router.back()}><BlockedPlayersList /></BlockedPlayersErrorBoundary>;
}

function BlockedPlayersList() {
  const router = useRouter();
  const { showToast } = useToast();
  const [workingId, setWorkingId] = useState<string | null>(null);
  const { results, status, loadMore } = usePaginatedQuery(
    api.social.listBlocked,
    {},
    { initialNumItems: 25 },
  );
  const unblock = useMutation(api.social.unblockUser);

  const confirmUnblock = (player: (typeof results)[number]) => {
    Alert.alert(
      "Unblock this player?",
      "Eligible future interactions may resume. Old requests, invitations, and conversations will not be recreated.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unblock player",
          onPress: async () => {
            setWorkingId(player.userId);
            try {
              await unblock({ blockedUserId: player.userId as Id<"users"> });
              showToast({ type: "success", title: "Player unblocked", message: "Eligible future interactions may resume." });
            } catch {
              showToast({ type: "error", title: "Could not unblock player", message: "Please try again." });
            } finally {
              setWorkingId(null);
            }
          },
        },
      ],
    );
  };

  const loadingFirstPage = status === "LoadingFirstPage";
  const canLoadMore = status === "CanLoadMore";
  const loadingMore = status === "LoadingMore";

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <AppHeader title="Blocked Players" onBack={() => router.back()} />
      {loadingFirstPage ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={COLORS.accent} /></View>
      ) : (
        <FlatList
          contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
          data={results}
          keyExtractor={(item) => item.blockId}
          onEndReached={() => { if (canLoadMore) loadMore(25); }}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}><Text style={{ color: COLORS.text, fontSize: 18, fontWeight: "700" }}>No blocked players</Text><Text style={{ color: COLORS.textSecondary, marginTop: 8 }}>Players you block will appear here.</Text></View>}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={COLORS.accent} /> : canLoadMore ? <AppButton variant="secondary" onPress={() => loadMore(25)}>Load more</AppButton> : null}
          renderItem={({ item }) => (
            <AppCard style={{ padding: 14, flexDirection: "row", alignItems: "center", gap: 12 }}>
              {item.photoURL ? <Image source={{ uri: item.photoURL }} accessibilityLabel="Player avatar" style={{ width: 44, height: 44, borderRadius: 22 }} /> : <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surfaceHighlight }} />}
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: COLORS.text, fontWeight: "700" }}>{item.fullName || item.username || "Unavailable player"}</Text>
                {item.username ? <Text numberOfLines={1} style={{ color: COLORS.textSecondary, marginTop: 3 }}>@{item.username}</Text> : null}
              </View>
              <AppButton disabled={workingId === item.userId} loading={workingId === item.userId} variant="secondary" onPress={() => confirmUnblock(item)} accessibilityLabel={`Unblock ${item.username || "player"}`}>Unblock</AppButton>
            </AppCard>
          )}
        />
      )}
    </View>
  );
}
