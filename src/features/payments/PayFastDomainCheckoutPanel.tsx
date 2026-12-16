import { useAction, useMutation, useQuery } from "convex/react";
import React, { useRef, useState } from "react";
import { Text } from "react-native";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { AppButton, AppCard } from "../../components/AppPrimitives";
import { COLORS, FONTS } from "../../theme";
import { openPayFastLaunch } from "./payfastBrowserLaunch";

const DOMAIN_CHECKOUT_ENABLED = __DEV__ && process.env.EXPO_PUBLIC_PAYFAST_DOMAIN_CHECKOUT_ENABLED === "1";
const PRODUCTION_PILOT_UI_ENABLED = !__DEV__ && process.env.EXPO_PUBLIC_PAYFAST_PRODUCTION_PILOT_ENABLED === "1";
type Purpose = { kind: "booking_intent"; bookingIntentId: Id<"bookingIntents"> }
  | { kind: "team_challenge_hold"; challengeId: Id<"teamChallenges">; side: "teamA" | "teamB" };

/** Sandbox checkout or the explicitly gated production booking pilot. */
export function PayFastDomainCheckoutPanel({ purpose, enabled, readOnly = false, productionPilot = false }: { purpose: Purpose; enabled?: boolean; readOnly?: boolean; productionPilot?: boolean }) {
  const useProductionPilot = productionPilot && PRODUCTION_PILOT_UI_ENABLED && purpose.kind === "booking_intent";
  const isEnabled = enabled ?? (useProductionPilot || DOMAIN_CHECKOUT_ENABLED);
  const [attemptId, setAttemptId] = useState<Id<"paymentTransactions"> | null>(null);
  const [busy, setBusy] = useState(false);
  const [launchAttempted, setLaunchAttempted] = useState(false);
  const [message, setMessage] = useState("");
  const requestKeys = useRef<{ intent: string; attempt: string; pilot: string } | null>(null);
  const prepareBooking = useMutation(api.payments.prepareMyPayFastBookingAttempt);
  const prepareChallenge = useMutation(api.payments.prepareMyPayFastTeamChallengeAttempt);
  const prepareProductionBooking = useMutation(api.payments.prepareMyPayFastProductionBookingAttempt);
  const launchSandboxCheckout = useAction(api.payfastTokenAction.launchMySandboxHostedCheckout);
  const launchProductionCheckout = useAction(api.payfastTokenAction.launchMyProductionHostedCheckout);
  const status = useQuery(api.payments.getMyPayFastDomainStatus, isEnabled && !readOnly && attemptId ? { attemptId } : "skip");
  if (!isEnabled || (productionPilot && !useProductionPilot)) return null;
  if (readOnly) return <AppCard style={{ gap: 8 }}>
    <Text style={{ color: COLORS.text, fontFamily: FONTS.heading, fontSize: 15 }}>{useProductionPilot ? "PayFast production pilot" : "PayFast sandbox"}</Text>
    <Text style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 }}>
      {purpose.kind === "booking_intent" ? "PayFast payment option for booking." : "Captain funding option for this Team Challenge."}
    </Text>
    <Text style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 }}>
      Preview only · backend provider submission and token requests are disabled.
    </Text>
    <AppButton accessibilityRole="button" disabled>Prepare PayFast payment</AppButton>
  </AppCard>;

  const keys = () => requestKeys.current ?? (requestKeys.current = (() => {
    const key = `${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`;
    return { intent: `payfast-domain-intent:${key}`, attempt: `payfast-domain-attempt:${key}`, pilot: `payfast-pilot:${key}` };
  })());

  async function prepare() {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const request = keys();
      if (purpose.kind === "booking_intent" && useProductionPilot) {
        const prepared = await prepareProductionBooking({ bookingIntentId: purpose.bookingIntentId, intentRequestKey: request.intent,
          attemptRequestKey: request.attempt, pilotRequestKey: request.pilot });
        setAttemptId(prepared.attemptId);
      } else {
        const prepared = purpose.kind === "booking_intent"
          ? await prepareBooking({ bookingIntentId: purpose.bookingIntentId, intentRequestKey: request.intent, attemptRequestKey: request.attempt })
          : await prepareChallenge({ challengeId: purpose.challengeId, side: purpose.side, intentRequestKey: request.intent, attemptRequestKey: request.attempt });
        setAttemptId(prepared.attempt.attemptId);
      }
      setMessage(useProductionPilot ? "Production pilot attempt reserved under the server controlled limits." : "Sandbox attempt prepared. No provider request or wallet movement occurred.");
    } catch {
      setMessage("Preparation could not be confirmed. Retry only after checking the payment status.");
    } finally { setBusy(false); }
  }

  async function launch() {
    if (busy || launchAttempted || !attemptId) return;
    setLaunchAttempted(true);
    setBusy(true); setMessage("");
    try {
      const launch = useProductionPilot
        ? await launchProductionCheckout({ attemptId })
        : await launchSandboxCheckout({ attemptId });
      await openPayFastLaunch(launch.launchUrl, String(attemptId));
      setMessage("Checkout opened in the system browser. Browser return does not confirm payment; review the authenticated status here.");
    } catch {
      setMessage("Hosted Checkout launch was not confirmed. Check the payment status before retrying.");
    } finally { setBusy(false); }
  }

  return <>
    <AppCard style={{ gap: 8 }}>
      <Text style={{ color: COLORS.text, fontFamily: FONTS.heading, fontSize: 15 }}>{useProductionPilot ? "PayFast production pilot" : "PayFast sandbox"}</Text>
      <Text style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 }}>
        {purpose.kind === "booking_intent" ? "Verified payment reserves your selected seat." : "Verified payment credits your wallet, then applies the existing team hold."}
      </Text>
      {!attemptId ? <AppButton accessibilityRole="button" disabled={busy} loading={busy} onPress={() => void prepare()}>
        Prepare PayFast payment
      </AppButton> : <>
        <Text accessibilityLiveRegion="polite" style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 }}>
          Payment: {status?.paymentStatus || "checking"} · application: {status?.applicationState || "checking"} · fulfillment: {status?.fulfillmentState || "checking"}
        </Text>
        <AppButton accessibilityRole="button" disabled={busy || launchAttempted || status?.paymentStatus === "paid"} loading={busy} onPress={() => void launch()}>
          {launchAttempted ? "Checkout launch attempted; check status" : "Open PayFast Hosted Checkout"}
        </AppButton>
      </>}
      {message ? <Text accessibilityRole="alert" style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 }}>{message}</Text> : null}
    </AppCard>
    {attemptId ? <Text style={{ color: COLORS.textSecondary, paddingTop: 4 }}>Checkout uses the system browser. Return here to review backend status: {status?.paymentStatus || "checking"}.</Text> : null}
  </>;
}
