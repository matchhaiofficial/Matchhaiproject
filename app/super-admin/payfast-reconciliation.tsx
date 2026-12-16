import React, { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { Picker } from "@react-native-picker/picker";
import { useFocusEffect, router } from "expo-router";

import { AdminEmptyStateCard, AdminInfoLine, AdminListCard, AdminPageHeader } from "../../src/components/AdminSurface";
import { AppButton, StatusPill } from "../../src/components/AppPrimitives";
import Screen from "../../src/components/Screen";
import { useTabBarClearance } from "../../src/hooks/useTabBarClearance";
import { useToast } from "../../src/hooks/useToast";
import { AdminPayFastReconciliationRow, getPayFastReconciliationPage, reconcilePayFastProductionPayment,
  PayFastRefundEvidenceStatus, recordPayFastProductionRefundEvidence } from "../../src/services/convex/superAdminService";
import { COLORS, SPACING } from "../../src/theme";
import { formatVenueTimestamp } from "../../src/utils/matchroomTime";

function ReconciliationCard({ item, onReconciled }: { item: AdminPayFastReconciliationRow; onReconciled: () => void }) {
  const { showToast } = useToast();
  const [evidenceReference, setEvidenceReference] = useState("");
  const [refundReference, setRefundReference] = useState("");
  const [refundAmount, setRefundAmount] = useState(item.amountMinor === null ? "" : (item.amountMinor / 100).toFixed(2));
  const [refundEvidence, setRefundEvidence] = useState("");
  const [refundStatus, setRefundStatus] = useState<PayFastRefundEvidenceStatus>("pending_confirmation");
  const [refundBusy, setRefundBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const candidate = item.callbackEvidence.find((row) => row.state === "needs_review");
  const canReview = item.environment === "production" && item.merchantId === "795495" && !item.receiptId
    && item.attemptStatus === "pending" && item.amountMinor !== null && Boolean(candidate);
  const reconcile = async () => {
    if (!candidate || item.amountMinor === null || !evidenceReference.trim()) return;
    setBusy(true);
    const result = await reconcilePayFastProductionPayment({ inboxId: candidate.id, basketId: item.basketId,
      transactionId: candidate.transactionId, amountMinor: item.amountMinor, evidenceReference: evidenceReference.trim(),
      evidenceCheckedAt: Date.now() });
    setBusy(false);
    if (!result.ok) {
      showToast({ type: "error", title: "Evidence did not match", message: result.message });
      return;
    }
    setEvidenceReference("");
    showToast({ type: "success", title: "Payment reconciled", message: "Receipt application is queued." });
    onReconciled();
  };
  const recordRefund = async () => {
    if (!item.receiptId || !refundReference.trim() || !refundEvidence.trim()) return;
    const amountMinor = Math.round(Number(refundAmount) * 100);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      showToast({ type: "error", title: "Invalid amount", message: "Enter the refund amount in PKR." });
      return;
    }
    setRefundBusy(true);
    const result = await recordPayFastProductionRefundEvidence({ receiptId: item.receiptId,
      providerRefundReference: refundReference.trim(), amountMinor, status: refundStatus,
      evidenceReference: refundEvidence.trim(), evidenceCheckedAt: Date.now() });
    setRefundBusy(false);
    if (!result.ok) {
      showToast({ type: "error", title: "Refund evidence not recorded", message: result.message });
      return;
    }
    showToast({ type: "success", title: "Refund evidence recorded", message: `Portal status: ${result.data.status}. No wallet credit was issued.` });
    onReconciled();
  };
  return (
    <AdminListCard title={item.purpose.replaceAll("_", " ")} subtitle={item.ownerDisplayName} statusLabel={item.receiptId ? `${item.applicationState} / ${item.fulfillmentState || "n/a"}` : item.attemptStatus}>
      <View style={styles.details}>
        <AdminInfoLine label="Provider / environment" value={`${item.provider} / ${item.environment || "unknown"}`} />
        <AdminInfoLine label="Merchant / Basket ID" value={`${item.merchantId || "unknown"} / ${item.basketId}`} />
        <AdminInfoLine label="Original amount" value={item.amountMinor === null ? "Unknown" : `${item.currency} ${(item.amountMinor / 100).toFixed(2)}`} />
        <AdminInfoLine label="Attempt / token" value={`${item.attemptStatus} / ${item.tokenRequestState || "not recorded"}`} />
        <AdminInfoLine label="Receipt" value={item.receiptId ? `${item.receiptOutcome} · ${item.verification} · ${item.applicationState}` : "No verified receipt"} />
        <AdminInfoLine label="Fulfillment" value={item.fulfillmentState || "Not recorded"} />
        <AdminInfoLine label="Provider reference" value={item.providerReference || "N/A"} />
        <AdminInfoLine label="Created / updated" value={`${formatVenueTimestamp(item.createdAt)} · ${formatVenueTimestamp(item.updatedAt)}`} />
        {item.walletLedgerRecords.length ? <View style={styles.ledger}>
          <Text style={styles.label}>Linked wallet/domain ledger</Text>
          {item.walletLedgerRecords.map((entry) => <Text key={entry.id} style={styles.detailText}>
            {entry.type} · {entry.status} · {entry.amountMinor === null ? "unknown amount" : `${(entry.amountMinor / 100).toFixed(2)} PKR`} · {entry.reference || entry.id}
          </Text>)}
        </View> : null}
        {item.callbackEvidence.map((row) => <View key={row.id} style={styles.callback}>
          <StatusPill tone={row.state === "verified" ? "success" : row.state === "conflict" ? "danger" : "warning"} label={`IPN ${row.state}`} />
          <Text style={styles.detailText}>{row.transactionId} · {formatVenueTimestamp(row.receivedAt)}</Text>
          {row.issueCodes.length ? <Text style={styles.detailText}>{row.issueCodes.join(" · ")}</Text> : null}
        </View>)}
        {canReview ? <View style={styles.reviewForm}>
          <Text style={styles.detailText}>Match the Merchant ID, Basket ID, transaction ID, amount and PKR currency against the official PayFast Merchant Portal transaction detail. Enter its record reference below.</Text>
          <TextInput value={evidenceReference} onChangeText={setEvidenceReference} autoCapitalize="none" autoCorrect={false}
            placeholder="Merchant Portal record reference" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
          <AppButton variant="primary" loading={busy} disabled={busy || !evidenceReference.trim()} onPress={reconcile}>
            Reconcile Merchant Portal evidence
          </AppButton>
        </View> : <Text style={styles.notice}>Transactions without exact callback and Merchant Portal matches remain in review. This action cannot create an unrelated payment or arbitrary wallet credit.</Text>}
        {item.environment === "production" && item.merchantId === "795495" && item.receiptId && item.applicationState === "applied" ? <View style={styles.reviewForm}>
          <Text style={styles.label}>Record an original-instrument refund already handled in the PayFast Merchant Portal. This records evidence only; it does not call PayFast or change the wallet balance. Select Completed only when the Portal confirms the refund.</Text>
          <TextInput value={refundReference} onChangeText={setRefundReference} autoCapitalize="none" autoCorrect={false}
            placeholder="Provider refund reference" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
          <TextInput value={refundAmount} onChangeText={setRefundAmount} keyboardType="decimal-pad"
            placeholder="Refund amount in PKR" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
          <Picker selectedValue={refundStatus} onValueChange={(value) => setRefundStatus(value as PayFastRefundEvidenceStatus)}
            style={styles.picker} dropdownIconColor={COLORS.text}>
            <Picker.Item label="Pending confirmation" value="pending_confirmation" />
            <Picker.Item label="Completed in Portal" value="completed" />
            <Picker.Item label="Failed in Portal" value="failed" />
            <Picker.Item label="Disputed" value="disputed" />
            <Picker.Item label="Unresolved / unknown" value="unresolved" />
            <Picker.Item label="Needs review" value="needs_review" />
          </Picker>
          <TextInput value={refundEvidence} onChangeText={setRefundEvidence} autoCapitalize="none" autoCorrect={false}
            placeholder="Merchant Portal evidence reference" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
          <AppButton variant="primary" loading={refundBusy} disabled={refundBusy || !refundReference.trim() || !refundEvidence.trim()} onPress={recordRefund}>
            Record refund evidence
          </AppButton>
        </View> : null}
      </View>
    </AdminListCard>
  );
}

export default function PayFastReconciliationScreen() {
  const bottomPadding = useTabBarClearance(SPACING.lg);
  const { showToast } = useToast();
  const [rows, setRows] = useState<AdminPayFastReconciliationRow[]>([]);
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
    const result = await getPayFastReconciliationPage({ limit: 50, cursor: mode === "more" ? cursor : null });
    if (result.ok) {
      setRows((current) => mode === "more" ? [...current, ...result.data.page] : result.data.page);
      setCursor(result.data.continueCursor);
      setIsDone(result.data.isDone);
    } else showToast({ type: "error", title: "Reconciliation unavailable", message: result.message });
    if (mode === "initial") setLoading(false);
    else if (mode === "more") setLoadingMore(false);
    else setRefreshing(false);
  }, [cursor, isDone, loadingMore, showToast]);
  useFocusEffect(useCallback(() => { void load("initial"); }, [load]));
  return (
    <Screen style={styles.screen} contentStyle={styles.screenContent} scroll={false} edges={["top"]}>
      <AdminPageHeader title="PayFast reconciliation" subtitle="Bounded attempt, receipt, callback and ledger evidence" onBack={() => router.back()} />
      <View style={styles.navAction}>
        <AppButton variant="secondary" onPress={() => router.push("/super-admin/payfast-settlement" as any)}>Settlement evidence</AppButton>
      </View>
      {loading ? <View style={styles.loader}><ActivityIndicator color={COLORS.accent} /></View> : (
        <FlatList data={rows} keyExtractor={(item) => item.id} renderItem={({ item }) => <ReconciliationCard item={item} onReconciled={() => void load("refresh")} />}
          ListEmptyComponent={<AdminEmptyStateCard title="No PayFast attempts" description="PayFast payment evidence will appear here." icon="paymentWallet" />}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPadding }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={COLORS.accent} />}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={COLORS.accent} /> : null}
          onEndReached={() => load("more")} onEndReachedThreshold={0.4} showsVerticalScrollIndicator={false} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.backgroundDark }, screenContent: { paddingTop: 0 },
  loader: { flex: 1, justifyContent: "center", alignItems: "center" }, list: { gap: SPACING.md },
  details: { gap: SPACING.sm }, ledger: { gap: SPACING.xs }, callback: { gap: SPACING.xs, marginTop: SPACING.xs },
  label: { color: COLORS.textSecondary, fontSize: 12 }, detailText: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 17 },
  notice: { color: COLORS.warning, fontSize: 12, lineHeight: 17, marginTop: SPACING.xs },
  reviewForm: { gap: SPACING.sm, marginTop: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.inputBorder, borderRadius: 12 },
  input: { color: COLORS.text, borderColor: COLORS.inputBorder, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  picker: { color: COLORS.text, backgroundColor: COLORS.backgroundDark },
  navAction: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.sm },
});
