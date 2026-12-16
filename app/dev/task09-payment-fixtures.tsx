import React, { useState } from "react";
import { Redirect } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { AppButton, AppCard, StatusPill } from "../../src/components/AppPrimitives";
import Screen from "../../src/components/Screen";
import { PayFastDomainCheckoutPanel } from "../../src/features/payments/PayFastDomainCheckoutPanel";
import { COLORS, FONTS } from "../../src/theme";
import type { Id } from "../../convex/_generated/dataModel";

type FixtureTab = "booking" | "challenge";

/** Isolated visual fixture for TASK-09; it has no auth, query, mutation or payment side effects. */
export default function Task09PaymentUiFixtures() {
  const [tab, setTab] = useState<FixtureTab>("booking");
  if (!__DEV__) return <Redirect href="/auth/login" />;

  const heading = tab === "booking" ? "Review & Pay" : "Team Challenge";
  const amountTitle = tab === "booking" ? "Total due" : "Captain funding amount";
  const amount = tab === "booking" ? "PKR 300" : "PKR 600";

  return <Screen variant="stack" scroll={false} edges={["top", "bottom"]} contentStyle={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Text style={{ color: COLORS.text, fontFamily: FONTS.heading, fontSize: 22 }}>TASK-09 payment UI preview</Text>
      <AppCard style={{ gap: 6 }}>
        <StatusPill tone="warning" label="Isolated UI fixture" />
        <Text style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 12 }}>
          No staging records or server quote are used. Amounts below are synthetic display fixtures; all payment controls are disabled.
        </Text>
      </AppCard>

      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable onPress={() => setTab("booking")} accessibilityRole="tab" accessibilityState={{ selected: tab === "booking" }}>
          <StatusPill tone={tab === "booking" ? "info" : "neutral"} label="Booking" />
        </Pressable>
        <Pressable onPress={() => setTab("challenge")} accessibilityRole="tab" accessibilityState={{ selected: tab === "challenge" }}>
          <StatusPill tone={tab === "challenge" ? "info" : "neutral"} label="Team Challenge" />
        </Pressable>
      </View>

      <AppCard style={{ gap: 8 }}>
        <Text style={{ color: COLORS.text, fontFamily: FONTS.heading, fontSize: 18 }}>{heading}</Text>
        <Text style={{ color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 13 }}>
          {tab === "booking" ? "FC26 · one seat · Regular 1v1" : "FC26 · captain funds the selected team"}
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 8 }}>
          <Text style={{ color: COLORS.textSecondary }}>{amountTitle}</Text>
          <Text accessibilityLabel={`${amountTitle}: ${amount}`} style={{ color: COLORS.accent, fontFamily: FONTS.heading }}>{amount}</Text>
        </View>
        {tab === "booking" ? <>
          <Text style={{ color: COLORS.textSecondary }}>Price per seat: PKR 300</Text>
          <Text style={{ color: COLORS.textSecondary }}>Seats: 1</Text>
        </> : <>
          <Text style={{ color: COLORS.textSecondary }}>Payment status: Unpaid</Text>
          <Text style={{ color: COLORS.textSecondary }}>Application status: Not started</Text>
          <Text style={{ color: COLORS.textSecondary }}>Fulfillment status: Not started</Text>
        </>}
      </AppCard>

      <AppCard style={{ gap: 10 }}>
        <Text style={{ color: COLORS.text, fontFamily: FONTS.heading, fontSize: 16 }}>Payment method</Text>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: COLORS.text }}>MatchHai Wallet</Text><StatusPill tone="neutral" label="Preview" />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: COLORS.text }}>PayFast</Text><StatusPill tone="info" label="Option shown" />
        </View>
        <AppButton disabled>Pay now</AppButton>
      </AppCard>

      <PayFastDomainCheckoutPanel
        enabled
        readOnly
        purpose={tab === "booking"
          ? { kind: "booking_intent", bookingIntentId: "task09-fixture-booking" as Id<"bookingIntents"> }
          : { kind: "team_challenge_hold", challengeId: "task09-fixture-challenge" as Id<"teamChallenges">, side: "teamA" }}
      />

      <AppCard style={{ gap: 6 }}>
        <Text style={{ color: COLORS.text, fontFamily: FONTS.heading, fontSize: 15 }}>Loading and error states</Text>
        <Text style={{ color: COLORS.textSecondary }}>Loading: Checking payment status…</Text>
        <Text accessibilityRole="alert" style={{ color: COLORS.textSecondary }}>Error: Payment status could not be confirmed. Check status before retrying.</Text>
      </AppCard>
    </ScrollView>
  </Screen>;
}
