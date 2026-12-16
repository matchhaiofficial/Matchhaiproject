import React, { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";

import { AdminEmptyStateCard, AdminInfoLine, AdminListCard, AdminPageHeader } from "../../src/components/AdminSurface";
import { COLORS, SPACING } from "../../src/theme";
import Screen from "../../src/components/Screen";
import { useTabBarClearance } from "../../src/hooks/useTabBarClearance";
import { useToast } from "../../src/hooks/useToast";
import { getAdminPaymentRefundsPage, SuperAdminPaymentRefund } from "../../src/services/convex/superAdminService";
import { formatVenueTimestamp } from "../../src/utils/matchroomTime";

function RefundCard({ item }: { item: SuperAdminPaymentRefund }) {
  return (
    <AdminListCard title={`PKR ${(item.amountMinor / 100).toLocaleString("en-US")}`} subtitle={item.ownerDisplayName} statusLabel={item.status}>
      <View style={styles.cardBody}>
        <AdminInfoLine label="Type" value={item.kind === "internal_wallet" ? "Matchhai wallet refund" : "Original payment instrument"} />
        <AdminInfoLine label="Provider / environment" value={`${item.provider || "Internal"} / ${item.environment || "N/A"}`} />
        <AdminInfoLine label="Original ledger" value={`${item.originalType || "Unknown"} · ${item.originalReference || item.originalWalletTransactionId}`} />
        <AdminInfoLine label="Refund ledger" value={item.refundWalletTransactionId || "No wallet credit recorded"} />
        <AdminInfoLine label="Provider reference" value={item.providerReference || "N/A"} />
        <AdminInfoLine label="Evidence" value={item.evidenceSource ? `${item.evidenceSource}: ${item.evidenceReference || "reference not recorded"}` : "N/A"} />
        <AdminInfoLine label="Reason" value={item.reason || "N/A"} />
        <AdminInfoLine label="Created" value={formatVenueTimestamp(item.createdAt)} />
        {item.completedAt ? <AdminInfoLine label="Completed" value={formatVenueTimestamp(item.completedAt)} /> : null}
      </View>
    </AdminListCard>
  );
}

export default function SuperAdminRefundsScreen() {
  const bottomPadding = useTabBarClearance(SPACING.lg);
  const { showToast } = useToast();
  const [rows, setRows] = useState<SuperAdminPaymentRefund[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);

  const load = useCallback(async (mode: "initial" | "refresh" | "more" = "initial") => {
    if (mode === "more" && (loadingMore || isDone)) return;
    if (mode === "initial") setLoading(true);
    else if (mode === "more") setLoadingMore(true);
    else setRefreshing(true);
    const result = await getAdminPaymentRefundsPage({ limit: 50, cursor: mode === "more" ? cursor : null });
    if (result.ok) {
      setRows((current) => mode === "more" ? [...current, ...result.data.page] : result.data.page);
      setCursor(result.data.continueCursor);
      setIsDone(result.data.isDone);
    } else showToast({ type: "error", title: "Refunds failed", message: result.message });
    if (mode === "initial") setLoading(false);
    else if (mode === "more") setLoadingMore(false);
    else setRefreshing(false);
  }, [cursor, isDone, loadingMore, showToast]);

  useFocusEffect(useCallback(() => { void load("initial"); }, [load]));

  return (
    <Screen style={styles.screen} contentStyle={styles.screenContent} scroll={false} edges={["top"]}>
      <AdminPageHeader title="Refund history" subtitle="Audited wallet refunds and manual PayFast Merchant Portal evidence" inlineTitle />
      {loading ? <View style={styles.loader}><ActivityIndicator color={COLORS.accent} /></View> : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <RefundCard item={item} />}
          ListEmptyComponent={<AdminEmptyStateCard title="No refund records" description="Wallet refunds and reconciled Merchant Portal refund evidence will appear here." icon="paymentWallet" />}
          contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={COLORS.accent} />}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={COLORS.accent} /> : null}
          onEndReached={() => load("more")}
          onEndReachedThreshold={0.4}
          showsVerticalScrollIndicator={false}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.backgroundDark },
  screenContent: { paddingTop: 0 },
  loader: { flex: 1, justifyContent: "center", alignItems: "center" },
  content: { gap: SPACING.md },
  cardBody: { gap: SPACING.sm },
});
