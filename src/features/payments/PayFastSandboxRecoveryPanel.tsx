import { useAction, useMutation, useQuery } from "convex/react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useEffect, useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { AppButton, AppCard, StatusPill } from "../../components/AppPrimitives";
import { COLORS, FONTS } from "../../theme";
import { formatVenueTimestamp } from "../../utils/matchroomTime";
import { openPayFastLaunch } from "./payfastBrowserLaunch";

const PAYFAST_SANDBOX_UI_ENABLED = __DEV__
  && process.env.EXPO_PUBLIC_PAYFAST_SANDBOX_UI_ENABLED === "1";
const preparationDraftStorageKey = (ownerId: string) => `matchhai.payfast.sandboxPreparationDraft.v2:${ownerId}`;

type PreparationDraft = { amount: number; intentKey: string; attemptKey: string };

function parsePreparationDraft(value: string | null): PreparationDraft | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<PreparationDraft>;
    const amount = parsed.amount;
    const amountMinor = typeof amount === "number" && Number.isFinite(amount) ? Math.round(amount * 100) : NaN;
    if (typeof amount !== "number" || !Number.isFinite(amount) || !Number.isSafeInteger(amountMinor)
      || amountMinor <= 0 || amountMinor / 100 !== amount
      || typeof parsed.intentKey !== "string" || !parsed.intentKey.startsWith("payfast-sandbox-intent:")
      || typeof parsed.attemptKey !== "string" || !parsed.attemptKey.startsWith("payfast-sandbox-attempt:")) return null;
    return { amount, intentKey: parsed.intentKey, attemptKey: parsed.attemptKey };
  } catch {
    return null;
  }
}

const checkoutLabels = {
  not_requested: "Token not requested",
  token_requesting: "Token request in progress",
  token_issued: "Checkout token issued",
  token_outcome_unknown: "Token request outcome unknown",
} as const;

const callbackLabels = {
  none: "No callback evidence received",
  needs_review: "Callback received; review required",
  conflict: "Conflicting callback evidence; review required",
  verified: "Sandbox IPN verified; receipt awaiting application",
  failed: "Provider reported a failed payment",
  pending: "Provider outcome is still pending",
} as const;

function backendPaymentStatusLabel(status: string | undefined): string {
  switch (status) {
    case "not_verified":
    case "pending":
      return "Awaiting payment verification";
    case "paid":
      return "Verified successful payment";
    case "failed":
      return "Verified failed payment";
    case "conflict":
    case "review_required":
      return "Unresolved or conflicting provider evidence";
    case "cancelled":
    case "expired":
      return "Payment was not confirmed";
    default:
      return status ? `Backend status: ${status}` : "Checking the latest backend payment status…";
  }
}

/** Owner-scoped, read-only sandbox recovery. No action here can start or verify a payment. */
export default function PayFastSandboxRecoveryPanel({
  ownerId,
  enabled = PAYFAST_SANDBOX_UI_ENABLED,
}: { ownerId: string; enabled?: boolean }) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draftStorageReady, setDraftStorageReady] = useState(false);
  const [draftStorageFailed, setDraftStorageFailed] = useState(false);
  const [amountLocked, setAmountLocked] = useState(false);
  const [draftLoadAttempt, setDraftLoadAttempt] = useState(0);
  const [activeCheckout, setActiveCheckout] = useState<{ attemptId: string } | null>(null);
  const [launchAttemptedIds, setLaunchAttemptedIds] = useState<string[]>([]);
  const inFlight = useRef(false);
  const launchInFlight = useRef(false);
  const requestDraft = useRef<PreparationDraft | null>(null);
  const prepareAttempt = useMutation(api.payments.prepareMyPayFastSandboxAttempt);
  const launchCheckout = useAction(api.payfastTokenAction.launchMySandboxHostedCheckout);
  const result = useQuery(api.payments.listMyPayFastSandboxAttempts,
    enabled ? { paginationOpts: { numItems: 10, cursor } } : "skip");
  const activeCheckoutStatus = activeCheckout
    ? result?.page.find((item) => item.attemptId === activeCheckout.attemptId)?.paymentStatus
    : undefined;

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setDraftStorageReady(false);
    setDraftStorageFailed(false);
    void AsyncStorage.getItem(preparationDraftStorageKey(ownerId)).then((stored) => {
      if (!active) return;
      const draft = parsePreparationDraft(stored);
      requestDraft.current = draft;
      setAmountLocked(draft !== null);
      if (draft) setAmount(draft.amount.toFixed(2));
      setDraftStorageReady(true);
    }).catch(() => {
      if (!active) return;
      setDraftStorageFailed(true);
    });
    return () => { active = false; };
  }, [draftLoadAttempt, enabled, ownerId]);

  if (!enabled) return null;

  async function prepare() {
    const [whole, fraction = ""] = amount.split(".");
    const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || !Number.isSafeInteger(minor) || minor <= 0) {
      setError("Enter a positive PKR amount with up to two decimal places.");
      setMessage(null);
      return;
    }
    if (inFlight.current || !draftStorageReady) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setMessage(null);
    const value = minor / 100;
    if (!requestDraft.current || requestDraft.current.amount !== value) {
      const id = `${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`;
      requestDraft.current = { amount: value, intentKey: `payfast-sandbox-intent:${id}`,
        attemptKey: `payfast-sandbox-attempt:${id}` };
    }
    setAmountLocked(true);
    const draft = requestDraft.current;
    try {
      await AsyncStorage.setItem(preparationDraftStorageKey(ownerId), JSON.stringify(draft));
    } catch {
      setError("Could not save this sandbox request identity. No attempt was started; restore storage access and retry.");
      inFlight.current = false;
      setBusy(false);
      return;
    }
    try {
      const prepared = await prepareAttempt({ amount: value, intentRequestKey: draft.intentKey, attemptRequestKey: draft.attemptKey });
      setMessage(`Sandbox attempt ${prepared.attempt.basketId} is prepared. No PayFast request was made and no funds were added.`);
      setAmount("");
      setAmountLocked(false);
      requestDraft.current = null;
      await AsyncStorage.removeItem(preparationDraftStorageKey(ownerId)).catch(() => {});
    } catch {
      setError("Could not confirm preparation. Retry this amount with the same request, or check sandbox history first.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function launch(attemptId: string) {
    if (launchInFlight.current || launchAttemptedIds.includes(attemptId)) return;
    launchInFlight.current = true;
    setBusy(true);
    setError(null);
    setMessage(null);
    setLaunchAttemptedIds((ids) => [...ids, attemptId]);
    try {
      const launch = await launchCheckout({ attemptId: attemptId as Id<"paymentTransactions"> });
      setActiveCheckout({ attemptId });
      await openPayFastLaunch(launch.launchUrl, attemptId);
      setMessage("Checkout opened in the system browser. Any browser return is unverified; callback evidence remains review-only.");
    } catch {
      setError("Checkout could not be confirmed. Check sandbox history before taking any further action; do not retry an uncertain request.");
    } finally {
      launchInFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <>
    <AppCard style={styles.card}>
      <View style={styles.heading}>
        <Text style={styles.title}>PayFast sandbox history</Text>
        <StatusPill tone="warning" label="Sandbox only" caps={false} />
      </View>
      <Text style={styles.body}>
        Verified sandbox receipts remain separate from wallet application. This history cannot add funds to your wallet.
      </Text>
      {activeCheckout ? <Text style={styles.helper}>Checkout is open in the system browser. Closing it preserves this attempt in PayFast sandbox history.</Text> : null}
      <View style={styles.prepareSection}>
        <Text style={styles.helper}>Prepare a sandbox attempt for integration work. This step does not contact PayFast.</Text>
        <TextInput accessibilityLabel="Sandbox top-up amount in PKR" keyboardType="decimal-pad"
          value={amount} onChangeText={setAmount} editable={!busy && !amountLocked} placeholder="Amount in PKR"
          placeholderTextColor={COLORS.textSecondary} style={styles.input} />
        <AppButton accessibilityRole="button" disabled={busy || !draftStorageReady} loading={busy} onPress={prepare}>
          Prepare sandbox attempt
        </AppButton>
        {draftStorageFailed ? <>
          <Text accessibilityRole="alert" style={styles.error}>Could not restore the saved sandbox request identity. No attempt can be started safely.</Text>
          <AppButton accessibilityRole="button" variant="secondary" onPress={() => setDraftLoadAttempt((attempt) => attempt + 1)}>
            Retry loading saved request
          </AppButton>
        </> : null}
        {message ? <Text accessibilityRole="alert" style={styles.helper}>{message}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      </View>
      {result === undefined ? <Text style={styles.helper}>Loading PayFast sandbox history…</Text> : <>
        {result.page.length === 0 && <Text style={styles.helper}>No PayFast sandbox attempts to review.</Text>}
        {result.page.map((item) => (
          <View key={item.attemptId} style={styles.attempt}>
            <Text style={styles.amount}>PKR {(item.amountMinor / 100).toFixed(2)}</Text>
            <Text style={styles.body}>Checkout: {checkoutLabels[item.checkoutState]}</Text>
            <Text style={styles.body}>Callback: {callbackLabels[item.callbackEvidence]}</Text>
            <Text style={styles.body}>Payment: {item.paymentStatus}</Text>
            <Text style={styles.helper}>Receipt application: {item.applicationState}</Text>
            <Text style={styles.helper}>Basket: {item.basketId}</Text>
            <Text style={styles.helper}>{formatVenueTimestamp(item.createdAt)}</Text>
            {item.amountMinor === 10000 && item.checkoutState === "not_requested"
              && item.callbackEvidence === "none" && !launchAttemptedIds.includes(item.attemptId)
              ? <AppButton accessibilityRole="button" disabled={busy} loading={busy}
                  onPress={() => void launch(item.attemptId)}>
                  Start one PKR 100 UAT checkout
                </AppButton> : null}
          </View>
        ))}
        {!result.isDone && <AppButton accessibilityRole="button" variant="secondary"
          onPress={() => setCursor(result.continueCursor)}>Older PayFast attempts</AppButton>}
        {cursor !== null && <AppButton accessibilityRole="button" variant="ghost"
          onPress={() => setCursor(null)}>Latest PayFast attempts</AppButton>}
      </>}
    </AppCard>
    {activeCheckout ? <AppCard style={styles.card}>
      <Text style={styles.title}>Hosted Checkout status</Text>
      <Text accessibilityLiveRegion="polite" style={styles.statusText}>
        {backendPaymentStatusLabel(activeCheckoutStatus)}. Browser returns and dismissal do not determine payment status.
      </Text>
    </AppCard> : null}
    </>
  );
}

const styles = {
  card: { gap: 10 },
  prepareSection: { gap: 8, borderWidth: 1, borderColor: COLORS.cardBorder, borderRadius: 12, padding: 12 },
  statusText: { color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12, paddingVertical: 8 },
  heading: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, gap: 8 },
  attempt: { gap: 4, borderWidth: 1, borderColor: COLORS.cardBorder, backgroundColor: COLORS.cardDark, borderRadius: 12, padding: 12 },
  input: { color: COLORS.text, borderWidth: 1, borderColor: COLORS.cardBorder, borderRadius: 12, padding: 12, fontFamily: FONTS.interRegular },
  title: { color: COLORS.text, fontFamily: FONTS.heading, fontSize: 16 },
  amount: { color: COLORS.text, fontFamily: FONTS.heading, fontSize: 17 },
  body: { color: COLORS.text, fontFamily: FONTS.interRegular, fontSize: 13 },
  error: { color: COLORS.error, fontFamily: FONTS.interRegular, fontSize: 12 },
  helper: { color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 },
};
