import * as SecureStore from "expo-secure-store";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { AppCard } from "../../src/components/AppPrimitives";
import { COLORS, FONTS } from "../../src/theme";

export default function PayFastReturnScreen() {
  const params = useLocalSearchParams<{ attemptId?: string }>();
  const [storedId, setStoredId] = useState<string | null>(null);
  useEffect(() => { void SecureStore.getItemAsync("matchhai.payfast.lastSandboxAttempt.v1").then(setStoredId).catch(() => setStoredId(null)); }, []);
  const attemptId = typeof params.attemptId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(params.attemptId)
    ? params.attemptId : storedId;
  const status = useQuery(api.payments.getMyPayFastDomainStatus,
    attemptId ? { attemptId: attemptId as Id<"paymentTransactions"> } : "skip");
  return <View style={{ flex: 1, justifyContent: "center", padding: 20, backgroundColor: COLORS.background }}>
    <AppCard style={{ gap: 10 }}>
      <Text style={{ color: COLORS.text, fontFamily: FONTS.heading, fontSize: 18 }}>PayFast payment status</Text>
      <Text accessibilityLiveRegion="polite" style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular }}>
        {attemptId ? status?.paymentStatus ?? "Checking the authenticated payment status…" : "No recent payment attempt was found. Open payment history to review its status."}
      </Text>
      {status ? <Text style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 }}>
        Application: {status.applicationState} · fulfillment: {status.fulfillmentState}
      </Text> : null}
      <Text style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 }}>
        A browser return or cancellation is not proof of payment. Only authenticated backend status is shown here.
      </Text>
    </AppCard>
  </View>;
}
