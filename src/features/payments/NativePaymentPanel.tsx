import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { AppButton, AppCard } from "../../components/AppPrimitives";
import { COLORS, FONTS } from "../../theme";
import { formatVenueTimestamp } from "../../utils/matchroomTime";

type Status = FunctionReturnType<typeof api.payments.getStatus>;
const PAYMENT_SIMULATION_UI_ENABLED = __DEV__
  && process.env.EXPO_PUBLIC_MATCHHAI_PAYMENT_SIMULATION_UI_ENABLED === "1";

export function PaymentStatus({ status }: { status: Status }) {
  const payment = status.payment;
  let message = "Quote ready. No test funds have been added.";
  if (payment?.successful && payment.applicationState === "applied" && payment.verificationState === "synthetic") {
    message = "Test funds added to your wallet.";
  } else if (payment?.applicationState === "pending") {
    message = "Simulated payment received. Wallet update pending. Recover this payment instead of starting another.";
  } else if (payment?.paymentState === "pending") {
    message = "Simulation pending. This page updates automatically; you can leave and reopen it from payment history.";
  } else if (payment?.paymentState === "failed") {
    message = "Simulation failed. No test funds were added.";
  } else if (payment?.paymentState === "expired") {
    message = "Simulation expired. No test funds were added.";
  } else if (payment?.paymentState === "cancelled") {
    message = "Simulation cancelled. No test funds were added.";
  }
  return <View style={styles.section}>
    <Text style={styles.title}>Simulation · Test funds only</Text>
    <Text style={styles.amount}>PKR {(status.quote.amountMinor / 100).toFixed(2)}</Text>
    <Text accessibilityRole="alert" style={styles.body}>{message}</Text>
    <Text style={styles.helper}>No real money is collected. These funds belong only to this test environment.</Text>
  </View>;
}

// One bounded history page and one selected owned status subscription. No timer,
// forced refresh, financial input in URLs, local financial persistence or logging.
export default function NativePaymentPanel({ enabled = PAYMENT_SIMULATION_UI_ENABLED }: { enabled?: boolean }) {
  const capabilities = useQuery(api.payments.getCapabilities, enabled ? {} : "skip");
  const [cursor, setCursor] = useState<string | null>(null);
  const history = useQuery(api.payments.listMyHistory,
    enabled ? { paginationOpts: { numItems: 10, cursor } } : "skip");
  const [selectedId, setSelectedId] = useState<Id<"paymentIntents"> | null>(null);
  const status = useQuery(api.payments.getStatus, selectedId ? { intentId: selectedId } : "skip");
  const createIntent = useMutation(api.payments.createIntent);
  const initiate = useMutation(api.payments.initiate);
  const cancel = useMutation(api.payments.requestCancellation);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const draft = useRef<{ amount: number; key: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const writes = capabilities?.syntheticIntentCreation === true;
  const canStart = capabilities?.initiationAvailable === true;

  async function command(work: () => Promise<unknown>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try { await work(); }
    catch { setError("Could not confirm the request. Reopen this payment or retry the same request. No success has been assumed."); }
    finally { inFlight.current = false; setBusy(false); }
  }

  function quote() {
    // Reject rather than round/truncate customer money; server checks it again.
    const [whole, fraction = ""] = amount.split(".");
    const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || !Number.isSafeInteger(minor) || minor <= 0) {
      setError("Enter a positive PKR amount with up to two decimal places.");
      return;
    }
    void command(async () => {
      const value = minor / 100;
      if (!draft.current || draft.current.amount !== value) draft.current = {
        amount: value, key: `native:${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`,
      };
      const result = await createIntent({ purpose: { kind: "wallet_topup" }, amount: value, currency: "PKR", requestKey: draft.current.key });
      setSelectedId(result.intentId);
      draft.current = null;
    });
  }

  if (!enabled || !capabilities || (!writes && !history?.page.length && !selectedId && !cursor)) return null;
  const payment = status?.payment;
  const terminal = !!payment && ["failed", "expired", "cancelled"].includes(payment.paymentState);
  const received = payment?.verificationState === "synthetic";
  const canRecover = writes && !!payment && !terminal && !payment.successful;

  return <AppCard style={styles.card}>
    <Text style={styles.title}>Payment simulation</Text>
    <Text style={styles.helper}>Test funds only. Real payment methods are unavailable here.</Text>
    {canStart && <View style={styles.section}>
      <TextInput accessibilityLabel="Test top-up amount in PKR" keyboardType="decimal-pad" value={amount}
        onChangeText={setAmount} editable={!busy} placeholder="Amount in PKR" placeholderTextColor={COLORS.textSecondary} style={styles.input} />
      <AppButton accessibilityRole="button" onPress={quote} disabled={busy}>Review test top-up</AppButton>
    </View>}
    {!canStart && <Text style={styles.body}>New simulations are unavailable. Existing payment history remains available.</Text>}
    {selectedId && !status && <Text style={styles.body}>Loading payment status…</Text>}
    {status && <>
      <PaymentStatus status={status} />
      {!payment && <AppButton accessibilityRole="button" disabled={!canStart || busy} onPress={() => void command(() => initiate({ intentId: status.intentId }))}>Start simulation</AppButton>}
      {canRecover && <AppButton accessibilityRole="button" disabled={busy} onPress={() => void command(() => initiate({ intentId: status.intentId }))}>Recover simulation</AppButton>}
      {payment && !terminal && !received && writes && <AppButton accessibilityRole="button" variant="secondary" disabled={busy}
        onPress={() => void command(() => cancel({ intentId: status.intentId }))}>Cancel simulation</AppButton>}
    </>}
    {error && <Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
    <Text style={styles.title}>Simulation history</Text>
    {history === undefined ? <Text style={styles.body}>Loading history…</Text> : <>
      {!history.page.length && <AppCard variant="empty" style={styles.emptyHistory}>
        <Text style={styles.historyTitle}>No simulations yet</Text>
        <Text style={styles.body}>Test top-ups you start will appear here with their current status.</Text>
      </AppCard>}
      {history.page.map((item) => {
        const statusLabel = item.application === "applied"
          ? "Applied to test wallet"
          : item.application === "pending"
            ? "Received · wallet update pending"
            : item.status === "created" ? "Not started"
              : item.status === "pending" ? "Pending"
                : item.status.charAt(0).toUpperCase() + item.status.slice(1);
        return <Pressable key={item.intentId} accessibilityRole="button" disabled={busy}
          accessibilityLabel={`Open test payment ${item.intentId}`} accessibilityState={{ selected: selectedId === item.intentId }}
          onPress={() => { setSelectedId(item.intentId); setError(null); }} style={styles.historyPressable}>
          <View style={styles.historyRow}>
            <View style={styles.historyCopy}>
              <Text style={styles.historyTitle}>PKR {(item.amountMinor / 100).toFixed(2)}</Text>
              <Text style={styles.body}>{statusLabel}</Text>
              <Text style={styles.helper}>{formatVenueTimestamp(item.createdAt)}</Text>
              {item.reference ? <Text style={styles.helper}>Reference: {item.reference}</Text> : null}
            </View>
            <Text style={[styles.historyStatus, item.application === "applied" && styles.historyStatusApplied]}>{item.verification === "synthetic" ? "TEST" : ""}</Text>
          </View>
        </Pressable>;
      })}
      {!history.isDone && <AppButton accessibilityRole="button" variant="secondary" disabled={busy} onPress={() => setCursor(history.continueCursor)}>Older simulations</AppButton>}
      {cursor && <AppButton accessibilityRole="button" variant="ghost" disabled={busy} onPress={() => setCursor(null)}>Latest simulations</AppButton>}
    </>}
  </AppCard>;
}

const styles = StyleSheet.create({
  card: { gap: 12 }, section: { gap: 10 },
  emptyHistory: { gap: 6, alignItems: "flex-start" },
  historyPressable: { borderWidth: 1, borderColor: COLORS.cardBorder, backgroundColor: COLORS.cardDark, borderRadius: 12, padding: 12 },
  historyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  historyCopy: { flex: 1, gap: 4 },
  historyTitle: { color: COLORS.text, fontFamily: FONTS.heading, fontSize: 15 },
  historyStatus: { color: COLORS.textSecondary, fontFamily: FONTS.heading, fontSize: 11 },
  historyStatusApplied: { color: COLORS.success },
  title: { color: COLORS.text, fontFamily: FONTS.heading, fontSize: 16 },
  amount: { color: COLORS.text, fontFamily: FONTS.heading, fontSize: 24 },
  body: { color: COLORS.text, fontFamily: FONTS.interRegular, fontSize: 14 },
  helper: { color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 },
  input: { color: COLORS.text, borderWidth: 1, borderColor: COLORS.cardBorder, borderRadius: 12, padding: 12, fontFamily: FONTS.interRegular },
});
