import React, { useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import Screen from "../../src/components/Screen";
import AppHeader from "../../src/components/AppHeader";
import { AppButton } from "../../src/components/AppPrimitives";
import { useToast } from "../../src/hooks/useToast";
import { COLORS, SPACING } from "../../src/theme";

export default function BookingSupportCaseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { showToast } = useToast();
  const [message, setMessage] = useState("");
  const caseId = String(id || "") as Id<"supportTickets">;
  const item = useQuery(api.support.getMyBookingSupportCase, id ? { ticketId: caseId } : "skip");
  const addInformation = useMutation(api.support.addBookingSupportInformation);
  const submit = async () => {
    try { await addInformation({ ticketId: caseId, message }); setMessage(""); showToast({ title: "Added", message: "Your information was added to the case.", type: "success" }); }
    catch (error: any) { showToast({ title: "Unable to add information", message: error?.message || "Please try again.", type: "error" }); }
  };
  return <Screen>
    <AppHeader title="Support Case" onBack={() => router.back()} />
    {item === undefined ? <ActivityIndicator color={COLORS.accent} /> : !item ? <Text style={{ color: COLORS.textSecondary, padding: SPACING.lg }}>Support case not found.</Text> : <ScrollView contentContainerStyle={{ padding: SPACING.lg, gap: 14 }}>
      <View style={{ padding: 16, borderRadius: 16, backgroundColor: COLORS.surface }}>
        <Text style={{ color: COLORS.text, fontWeight: "700" }}>{item.reference} · {String(item.status).replaceAll("_", " ")}</Text>
        <Text style={{ color: COLORS.textSecondary, marginTop: 8 }}>{item.issueSummary}</Text>
      </View>
      {item.events.map((event: any, index: number) => <View key={`${event.createdAt}-${index}`} style={{ padding: 14, borderRadius: 14, backgroundColor: COLORS.surface }}>
        <Text style={{ color: COLORS.textSecondary, fontSize: 12 }}>{event.eventType.replaceAll("_", " ")}</Text>
        <Text style={{ color: COLORS.text, marginTop: 5 }}>{event.message}</Text>
      </View>)}
      <TextInput value={message} onChangeText={setMessage} multiline maxLength={2000} placeholder="Add information to your case" placeholderTextColor={COLORS.textSecondary} style={{ minHeight: 100, color: COLORS.text, backgroundColor: COLORS.surface, borderRadius: 14, padding: 14, textAlignVertical: "top" }} />
      <AppButton variant="primary" size="lg" onPress={submit} disabled={!message.trim()}>Add information</AppButton>
    </ScrollView>}
  </Screen>;
}
