import React, { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { Picker } from "@react-native-picker/picker";
import { useFocusEffect, router } from "expo-router";

import { AdminEmptyStateCard, AdminInfoLine, AdminListCard, AdminPageHeader } from "../../src/components/AdminSurface";
import { AppButton } from "../../src/components/AppPrimitives";
import Screen from "../../src/components/Screen";
import { useTabBarClearance } from "../../src/hooks/useTabBarClearance";
import { useToast } from "../../src/hooks/useToast";
import { getPayFastSettlementEvidencePage, PayFastSettlementEvidenceRow, PayFastSettlementEvidenceStatus,
  recordPayFastSettlementEvidence } from "../../src/services/convex/superAdminService";
import { COLORS, SPACING } from "../../src/theme";
import { formatVenueTimestamp } from "../../src/utils/matchroomTime";

const amountMinor = (raw: string, required = false) => {
  if (!raw.trim() && !required) return 0;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return null;
  const minor = value * 100;
  return Number.isSafeInteger(minor) ? minor : null;
};
const signedAmountMinor = (raw: string) => {
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  const minor = value * 100;
  return Number.isSafeInteger(minor) ? minor : null;
};
const ids = (raw: string) => raw.split(",").map((value) => value.trim()).filter(Boolean);

function SettlementCard({ item }: { item: PayFastSettlementEvidenceRow }) {
  return <AdminListCard title={item.settlementReference} subtitle={formatVenueTimestamp(item.settlementDate)} statusLabel={item.status}>
    <View style={styles.cardBody}>
      <AdminInfoLine label="Gross / refunds" value={`PKR ${(item.grossMinor / 100).toFixed(2)} / ${(item.refundedMinor / 100).toFixed(2)}`} />
      <AdminInfoLine label="Fees / tax / adjustment" value={`PKR ${(item.feeMinor / 100).toFixed(2)} / ${(item.taxMinor / 100).toFixed(2)} / ${(item.adjustmentMinor / 100).toFixed(2)}`} />
      <AdminInfoLine label="Net / bank reference" value={`PKR ${(item.netMinor / 100).toFixed(2)} / ${item.bankReference || "not recorded"}`} />
      <AdminInfoLine label="Linked receipts / refunds" value={`${item.paymentReceiptIds.length} / ${item.paymentRefundIds.length}`} />
      <AdminInfoLine label="Portal evidence" value={item.evidenceReference} />
      {item.discrepancyCodes.length ? <AdminInfoLine label="Discrepancies" value={item.discrepancyCodes.join(", ")} /> : null}
    </View>
  </AdminListCard>;
}

export default function PayFastSettlementEvidenceScreen() {
  const bottomPadding = useTabBarClearance(SPACING.lg);
  const { showToast } = useToast();
  const [rows, setRows] = useState<PayFastSettlementEvidenceRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [reference, setReference] = useState("");
  const [evidence, setEvidence] = useState("");
  const [bankReference, setBankReference] = useState("");
  const [receiptIds, setReceiptIds] = useState("");
  const [refundIds, setRefundIds] = useState("");
  const [status, setStatus] = useState<PayFastSettlementEvidenceStatus>("pending");
  const [gross, setGross] = useState("");
  const [refunded, setRefunded] = useState("0");
  const [fees, setFees] = useState("0");
  const [tax, setTax] = useState("0");
  const [adjustment, setAdjustment] = useState("0");
  const [net, setNet] = useState("");

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    const result = await getPayFastSettlementEvidencePage({ limit: 50 });
    if (result.ok) setRows(result.data.page);
    else showToast({ type: "error", title: "Settlement history unavailable", message: result.message });
    setRefreshing(false);
  }, [showToast]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const save = async () => {
    const receiptList = ids(receiptIds);
    const refundList = ids(refundIds);
    const values = [amountMinor(gross, true), amountMinor(refunded), amountMinor(fees), amountMinor(tax),
      amountMinor(adjustment), amountMinor(net, true)];
    if (!reference.trim() || !evidence.trim() || receiptList.length === 0 || values.some((value) => value === null)) {
      showToast({ type: "error", title: "Incomplete settlement record", message: "Enter Portal references, linked production receipt IDs, and valid PKR totals." });
      return;
    }
    setBusy(true);
    const result = await recordPayFastSettlementEvidence({ settlementReference: reference.trim(), settlementDate: Date.now(),
      paymentReceiptIds: receiptList, paymentRefundIds: refundList, grossMinor: values[0]!, refundedMinor: values[1]!,
      feeMinor: values[2]!, taxMinor: values[3]!, adjustmentMinor: signedAmountMinor(adjustment)!, netMinor: values[5]!,
      bankReference: bankReference.trim() || null, status, evidenceReference: evidence.trim(), evidenceCheckedAt: Date.now() });
    setBusy(false);
    if (!result.ok) {
      showToast({ type: "error", title: "Settlement evidence not recorded", message: result.message });
      return;
    }
    showToast({ type: result.data.status === "reconciled" ? "success" : "error", title: `Settlement ${result.data.status}`,
      message: result.data.discrepancyCodes.length ? result.data.discrepancyCodes.join(", ") : "Amounts match the linked receipt and refund records." });
    setReference(""); setEvidence(""); setBankReference(""); setReceiptIds(""); setRefundIds("");
    setGross(""); setNet(""); setRefunded("0"); setFees("0"); setTax("0"); setAdjustment("0");
    await load();
  };

  return <Screen style={styles.screen} contentStyle={styles.screenContent} scroll={false} edges={["top"]}>
    <AdminPageHeader title="PayFast settlement evidence" subtitle="Merchant Portal batch totals reconciled to applied receipts and confirmed refunds" onBack={() => router.back()} />
    <FlatList data={rows} keyExtractor={(item) => item.id} renderItem={({ item }) => <SettlementCard item={item} />}
      ListHeaderComponent={<View style={styles.form}>
        <Text style={styles.explainer}>Manual evidence entry only. This does not initiate or confirm a bank transfer. A batch is marked reconciled only when the linked receipt/refund totals and net arithmetic agree; discrepancies remain flagged.</Text>
        <TextInput value={reference} onChangeText={setReference} autoCapitalize="none" placeholder="Merchant settlement reference" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={evidence} onChangeText={setEvidence} autoCapitalize="none" placeholder="Merchant Portal evidence reference" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={bankReference} onChangeText={setBankReference} autoCapitalize="none" placeholder="Bank reference (optional; evidence only)" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={receiptIds} onChangeText={setReceiptIds} autoCapitalize="none" placeholder="Production receipt IDs, comma separated" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={refundIds} onChangeText={setRefundIds} autoCapitalize="none" placeholder="Confirmed PayFast refund IDs, comma separated" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={gross} onChangeText={setGross} keyboardType="decimal-pad" placeholder="Gross PKR" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={refunded} onChangeText={setRefunded} keyboardType="decimal-pad" placeholder="Refunded PKR" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={fees} onChangeText={setFees} keyboardType="decimal-pad" placeholder="Fees PKR" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={tax} onChangeText={setTax} keyboardType="decimal-pad" placeholder="Tax PKR" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={adjustment} onChangeText={setAdjustment} keyboardType="decimal-pad" placeholder="Adjustment PKR (positive or negative)" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <TextInput value={net} onChangeText={setNet} keyboardType="decimal-pad" placeholder="Net settlement PKR" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <Picker selectedValue={status} onValueChange={(value) => setStatus(value as PayFastSettlementEvidenceStatus)} style={styles.picker} dropdownIconColor={COLORS.text}>
          <Picker.Item label="Pending review" value="pending" /><Picker.Item label="Reconciled" value="reconciled" />
          <Picker.Item label="Disputed" value="disputed" /><Picker.Item label="Unresolved" value="unresolved" />
        </Picker>
        <AppButton variant="primary" loading={busy} disabled={busy} onPress={save}>Record settlement evidence</AppButton>
      </View>}
      ListEmptyComponent={<AdminEmptyStateCard title="No settlement records" description="Reviewed Merchant Portal settlement evidence will appear here." icon="paymentWallet" />}
      contentContainerStyle={[styles.list, { paddingBottom: bottomPadding }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={COLORS.accent} />}
      showsVerticalScrollIndicator={false} />
  </Screen>;
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: COLORS.backgroundDark }, screenContent: { paddingTop: 0 },
  list: { gap: SPACING.md, padding: SPACING.md }, form: { gap: SPACING.sm, padding: SPACING.md, borderColor: COLORS.inputBorder, borderWidth: 1, borderRadius: 12 },
  cardBody: { gap: SPACING.sm }, input: { color: COLORS.text, borderColor: COLORS.inputBorder, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  picker: { color: COLORS.text, backgroundColor: COLORS.backgroundDark }, explainer: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 17 },
});
