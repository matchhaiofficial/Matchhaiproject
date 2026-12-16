import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";

import { AdminEmptyStateCard, AdminInfoLine, AdminListCard, AdminPageHeader } from "../../src/components/AdminSurface";
import { AppButton, StatusPill } from "../../src/components/AppPrimitives";
import Screen from "../../src/components/Screen";
import { useTabBarClearance } from "../../src/hooks/useTabBarClearance";
import { useToast } from "../../src/hooks/useToast";
import { getPayFastIpnReviewEmptyDescription, type PayFastIpnReviewState } from "../../src/features/payments/payfastIpnReviewPresentation";
import { AdminPayFastIpnReviewRow, getPayFastIpnReviewPage } from "../../src/services/convex/superAdminService";
import { COLORS, SPACING } from "../../src/theme";
import { formatVenueTimestamp } from "../../src/utils/matchroomTime";

function ReviewRow({ item }: { item: AdminPayFastIpnReviewRow }) {
  const conflict = item.state === "conflict";
  const storedAttemptAmount = item.attemptAmountMinor !== null && Number.isSafeInteger(item.attemptAmountMinor)
    && item.attemptCurrency
    ? `${item.attemptCurrency} ${item.attemptAmountMinor < 0 ? "-" : ""}${Math.floor(Math.abs(item.attemptAmountMinor) / 100)}.${String(Math.abs(item.attemptAmountMinor) % 100).padStart(2, "0")}`
    : "Unavailable";
  return (
    <AdminListCard
      title={`Gateway transaction ${item.transactionId}`}
      subtitle={`${item.ownerDisplayName} · ${item.currency} ${item.reportedAmount}`}
      statusLabel={conflict ? "Conflict" : "Needs review"}
      statusTone={conflict ? "danger" : "warning"}
    >
      <View style={styles.rowBody}>
        <AdminInfoLine label="Basket ID" value={item.basketId || "Linked attempt unavailable"} />
        <AdminInfoLine label="Stored attempt amount" value={`${storedAttemptAmount} · not provider-confirmed`} />
        <AdminInfoLine label="Attempt status" value={item.attemptStatus || "No linked attempt"} />
        <AdminInfoLine label="Provider code" value={item.errorCode} />
        <AdminInfoLine label="QR type" value={item.qrType || "Not supplied"} />
        <AdminInfoLine label="Amount evidence" value={item.amountBinding === "static_qr"
          ? "Static QR digest present; manual review still required"
          : "Common hash does not bind the amount"} />
        {item.transactionAmount ? <AdminInfoLine label="Transaction amount" value={item.transactionAmount} /> : null}
        <AdminInfoLine label="Reported amount matches stored quote" value={item.amountMatchesQuote === null
          ? "Unknown; no linked quote" : item.amountMatchesQuote ? "Yes; this is not provider verification" : "No"} />
        <AdminInfoLine label="Validation data" value={item.hasValidationData ? "Present; see method-specific review" : "Not supplied"} />
        <AdminInfoLine label="First received" value={formatVenueTimestamp(item.firstReceivedAt)} />
        <AdminInfoLine label="Last received / deliveries" value={`${formatVenueTimestamp(item.lastReceivedAt)} · ${item.deliveryCount}`} />
        {item.conflictCount > 0 ? <AdminInfoLine label="Conflicts" value={String(item.conflictCount)} /> : null}
        <Text style={styles.issues}>{item.issueCodes.slice(0, 12).join(" · ") || "No additional issue codes"}</Text>
      </View>
    </AdminListCard>
  );
}

export default function PayFastIpnReviewScreen() {
  const bottomContentPadding = useTabBarClearance(SPACING.lg);
  const { showToast } = useToast();
  const [state, setState] = useState<PayFastIpnReviewState>("needs_review");
  const [rows, setRows] = useState<AdminPayFastIpnReviewRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestGeneration = useRef(0);
  const loadingMoreRef = useRef(false);

  const load = useCallback(async (mode: "initial" | "refresh" | "more" = "initial") => {
    if (mode === "more" && (loadingMoreRef.current || isDone)) return;
    const generation = mode === "more" ? requestGeneration.current : ++requestGeneration.current;
    if (mode === "initial" || mode === "refresh") {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
    if (mode === "initial") setLoading(true);
    else if (mode === "refresh") setRefreshing(true);
    else {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    }

    const result = await getPayFastIpnReviewPage({
      state,
      numItems: 50,
      cursor: mode === "more" ? cursor : null,
    });
    if (generation !== requestGeneration.current) return;
    if (result.ok) {
      setRows((current) => mode === "more"
        ? Array.from(new Map([...current, ...result.data.page].map((row) => [row.id, row])).values())
        : result.data.page);
      setCursor(result.data.continueCursor);
      setIsDone(result.data.isDone);
    } else {
      showToast({ type: "error", title: "Review evidence unavailable", message: result.message });
    }
    if (mode === "initial") setLoading(false);
    else if (mode === "refresh") setRefreshing(false);
    else {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [cursor, isDone, showToast, state]);

  const loadRef = useRef(load);
  loadRef.current = load;

  useFocusEffect(useCallback(() => {
    void loadRef.current("initial");
    return () => {
      requestGeneration.current += 1;
      loadingMoreRef.current = false;
    };
  }, [state]));

  const changeState = useCallback((next: PayFastIpnReviewState) => {
    requestGeneration.current += 1;
    loadingMoreRef.current = false;
    setState(next);
    setRows([]);
    setCursor(null);
    setIsDone(false);
    setLoading(true);
    setRefreshing(false);
    setLoadingMore(false);
  }, []);

  return (
    <Screen style={styles.screen} contentStyle={styles.screenContent} scroll={false} edges={["top"]}>
      <AdminPageHeader title="PayFast Callback Review" subtitle="Read-only callback evidence" onBack={() => router.back()} />
      <View style={styles.notice}>
        <StatusPill tone="warning" label="Unverified evidence" />
        <Text style={styles.noticeText}>
          These callback records do not prove payment. This screen cannot mark an attempt paid or credit a wallet.
        </Text>
      </View>
      <View style={styles.filters}>
        <AppButton size="sm" variant={state === "needs_review" ? "primary" : "secondary"}
          onPress={() => changeState("needs_review")}>Needs review</AppButton>
        <AppButton size="sm" variant={state === "conflict" ? "primary" : "secondary"}
          onPress={() => changeState("conflict")}>Conflicts</AppButton>
      </View>
      {loading ? (
        <View style={styles.loader}><ActivityIndicator color={COLORS.accent} /></View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.id}
          renderItem={({ item }) => <ReviewRow item={item} />}
          ListEmptyComponent={<AdminEmptyStateCard title="No callback evidence in this queue" description={getPayFastIpnReviewEmptyDescription(state)} />}
          contentContainerStyle={[styles.list, { paddingBottom: bottomContentPadding }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={COLORS.accent} />}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={COLORS.accent} /> : null}
          onEndReached={() => void load("more")}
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
  notice: { marginHorizontal: SPACING.lg, marginBottom: SPACING.sm, gap: SPACING.xs },
  noticeText: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 18 },
  filters: { flexDirection: "row", gap: SPACING.sm, marginHorizontal: SPACING.lg, marginBottom: SPACING.sm },
  loader: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { gap: SPACING.md, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xl },
  rowBody: { gap: SPACING.xs },
  issues: { color: COLORS.textSecondary, fontSize: 12, marginTop: SPACING.xs },
});
