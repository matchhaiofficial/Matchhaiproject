import React from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import Screen from "../../src/components/Screen";
import AppHeader from "../../src/components/AppHeader";
import { COLORS, SPACING } from "../../src/theme";

export default function BookingSupportCasesScreen() {
  const router = useRouter();
  const cases = useQuery(api.support.listMyBookingSupportCases, {});
  return <Screen>
    <AppHeader title="Booking Support" onBack={() => router.back()} />
    {cases === undefined ? <ActivityIndicator color={COLORS.accent} /> : <ScrollView contentContainerStyle={{ padding: SPACING.lg, gap: 12 }}>
      {!cases.length ? <Text style={{ color: COLORS.textSecondary }}>Your Booking Support cases will appear here.</Text> : cases.map((item: any) => (
        <Pressable key={String(item._id)} onPress={() => router.push(`/support-cases/${String(item._id)}` as any)} style={{ padding: 16, borderRadius: 16, backgroundColor: COLORS.surface }}>
          <Text style={{ color: COLORS.text, fontWeight: "700" }}>{item.reference} · {String(item.status).replaceAll("_", " ")}</Text>
          <Text style={{ color: COLORS.textSecondary, marginTop: 6 }} numberOfLines={2}>{item.issueSummary}</Text>
        </Pressable>
      ))}
    </ScrollView>}
  </Screen>;
}
